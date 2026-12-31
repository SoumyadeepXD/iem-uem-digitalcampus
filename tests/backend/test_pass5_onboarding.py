import io
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from PIL import Image
from sqlmodel import Session

from backend.db import get_engine, init_db
from backend.main import app
from backend.models import Job, Level, PathRecord
from backend.seed import seed_database
from pipeline.config import REPO_ROOT


@pytest.fixture
def admin_client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    db_path = tmp_path / "pass5.db"
    fixtures_dir = REPO_ROOT / "data" / "fixtures"
    monkeypatch.setenv("CAMPUS_DB", str(db_path))
    monkeypatch.setenv("CAMPUS_DATA_DIR", str(tmp_path))
    monkeypatch.setenv("ADMIN_TOKEN", "testtoken")
    engine = get_engine(db_path)
    init_db(engine)
    seed_database(fixtures_dir / "seed" / "campus_seed.json", engine=engine, data_dir=fixtures_dir)
    with TestClient(app) as c:
        yield c, engine, tmp_path


def _png_bytes(w=1200, h=800) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (w, h), (30, 40, 50)).save(buf, format="PNG")
    return buf.getvalue()


def test_plan_replace_marks_needs_geometry_and_resets_scale(admin_client):
    client, engine, _ = admin_client
    headers = {"Authorization": "Bearer testtoken"}

    # Give blockA_g_path01 an anchor and video_file to verify they are preserved
    with Session(engine) as s:
        p = s.get(PathRecord, "blockA_g_path01")
        assert p is not None
        p.anchors = [{"vertex": 1, "t_sec": 12.5}]
        p.video_file = "blockA/blockA_g_path01.mp4"
        s.add(p)
        s.commit()

    r = client.post(
        "/api/admin/levels/blockA_g/plan",
        headers=headers,
        files={"file": ("plan.png", _png_bytes(), "image/png")},
    )
    assert r.status_code == 200

    with Session(engine) as s:
        lvl = s.get(Level, "blockA_g")
        assert lvl is not None and lvl.m_per_px is None
        p = s.get(PathRecord, "blockA_g_path01")
        assert p is not None
        assert p.status == "draft"
        assert p.polyline == []
        assert p.anchors == [{"vertex": 1, "t_sec": 12.5}]
        assert p.video_file == "blockA/blockA_g_path01.mp4"
        assert p.params.get("needs_geometry") is True

    # Validate reports needs_geometry for all 3 paths on blockA_g
    rep = client.get("/api/admin/validate", headers=headers).json()
    ng = [i for i in rep["issues"] if i["kind"] == "needs_geometry"]
    assert len(ng) == 3


def test_publish_gate_and_publish_ready(admin_client):
    client, _, _ = admin_client
    headers = {"Authorization": "Bearer testtoken"}

    # Replace plan -> m_per_px is null and paths need geometry
    client.post(
        "/api/admin/levels/blockA_g/plan",
        headers=headers,
        files={"file": ("plan.png", _png_bytes(), "image/png")},
    )

    # Cannot publish while uncalibrated
    r1 = client.patch(
        "/api/admin/paths/blockA_g_path01",
        headers=headers,
        json={"status": "published"},
    )
    assert r1.status_code == 400

    # Calibrate scale
    cal = client.post(
        "/api/admin/levels/blockA_g/calibrate",
        headers=headers,
        json={"p1": [0, 0], "p2": [1000, 0], "meters": 50.0},
    )
    assert cal.status_code == 200

    # Still cannot publish without hand-drawn polyline
    r2 = client.patch(
        "/api/admin/paths/blockA_g_path01",
        headers=headers,
        json={"status": "published"},
    )
    assert r2.status_code == 400

    # Draw polyline on blockA_g_path01 and blockA_g_path02
    r3 = client.patch(
        "/api/admin/paths/blockA_g_path01",
        headers=headers,
        json={"polyline": [[100, 400], [1100, 400]]},
    )
    assert r3.status_code == 200
    assert r3.json()["params"].get("needs_geometry") is False

    # Publish all ready paths on blockA_g
    pr = client.post("/api/admin/levels/blockA_g/publish-ready", headers=headers)
    assert pr.status_code == 200
    assert "blockA_g_path01" in pr.json()["published"]
    assert "blockA_g_path02" not in pr.json()["published"]


def test_job_concurrency_guard_and_propose_lifts(admin_client, monkeypatch: pytest.MonkeyPatch):
    client, engine, tmp_path = admin_client
    headers = {"Authorization": "Bearer testtoken"}

    # Create a dummy raw file so process endpoint accepts it
    raw_dir = tmp_path / "raw"
    (raw_dir / "blockA").mkdir(parents=True, exist_ok=True)
    clip = raw_dir / "blockA" / "blockA_g_path01.mp4"
    clip.write_bytes(b"")
    monkeypatch.setenv("CAMPUSTWIN_RAW_DIR", str(raw_dir))

    with Session(engine) as s:
        p = s.get(PathRecord, "blockA_g_path01")
        assert p is not None
        p.video_file = "blockA/blockA_g_path01.mp4"
        s.add(p)
        # Seed an active job for blockA_g_path01
        s.add(
            Job(
                id="proc_existing",
                kind="process_path",
                target="blockA_g_path01",
                status="running",
                progress=0.5,
                message="Running",
                log="",
                started="2027-01-01T00:00:00Z",
            )
        )
        s.commit()

    # Requesting another job for the same path returns the active job without spawning a second one
    r = client.post("/api/admin/paths/blockA_g_path01/process", headers=headers)
    assert r.status_code == 200
    assert r.json()["id"] == "proc_existing"

    jobs = client.get("/api/admin/jobs?kind=process_path", headers=headers).json()
    assert len([j for j in jobs if j["target"] == "blockA_g_path01"]) == 1

    # Propose lift links endpoint works cleanly
    pl = client.post("/api/admin/links/propose-lifts", headers=headers)
    assert pl.status_code == 200
    assert "created" in pl.json()

    # Backup now writes backups/campus_*.db and seed/campus_seed.json
    bk = client.post("/api/admin/backup", headers=headers)
    assert bk.status_code == 200
    assert Path(bk.json()["db_backup"]).exists()
    assert Path(bk.json()["seed_path"]).exists()

    # Backup retention keeps at most 20 newest campus_*.db files
    bdir = tmp_path / "backups"
    for i in range(25):
        (bdir / f"campus_20260101T0000{i:02d}Z.db").write_bytes(b"old")
    bk2 = client.post("/api/admin/backup", headers=headers)
    assert bk2.status_code == 200
    assert len(list(bdir.glob("campus_*.db"))) == 20
