import io
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from backend.db import get_engine, init_db
from backend.graph import rebuild_graph
from backend.main import app
from tools.make_synthetic_clip import make_synthetic_clip


@pytest.fixture
def admin_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    db_path = tmp_path / "admin_test.db"
    data_dir = tmp_path / "data"
    raw_dir = tmp_path / "raw"
    monkeypatch.setenv("CAMPUSTWIN_DB", str(db_path))
    monkeypatch.setenv("CAMPUSTWIN_DATA_DIR", str(data_dir))
    monkeypatch.setenv("CAMPUSTWIN_RAW_DIR", str(raw_dir))
    monkeypatch.setenv("ADMIN_TOKEN", "secret123")
    engine = get_engine(db_path)
    init_db(engine)
    rebuild_graph(engine=engine)
    with TestClient(app) as c:
        yield c, data_dir, raw_dir


def test_admin_auth_rejects_bad_token(admin_env):
    c, _, _ = admin_env
    assert c.get("/api/admin/levels").status_code == 401
    assert c.get("/api/admin/levels", headers={"Authorization": "Bearer wrong"}).status_code == 401
    assert c.get("/api/admin/levels", headers={"Authorization": "Bearer secret123"}).status_code == 200


def test_admin_end_to_end_onboarding_and_range_video(admin_env):
    c, data_dir, raw_dir = admin_env
    h = {"Authorization": "Bearer secret123"}

    # 1. Create level + upload plan + calibrate
    r = c.post(
        "/api/admin/levels",
        headers=h,
        json={"id": "blockA_g", "name": "Block A Ground", "kind": "floor", "zone": "blockA", "floor_code": "g", "order": 0},
    )
    assert r.status_code == 200

    buf = io.BytesIO()
    Image.new("RGB", (1200, 800), (40, 40, 50)).save(buf, format="PNG")
    buf.seek(0)
    r_plan = c.post(
        "/api/admin/levels/blockA_g/plan",
        headers=h,
        files={"file": ("plan.png", buf.getvalue(), "image/png")},
    )
    assert r_plan.status_code == 200
    assert r_plan.json()["level"]["plan_w"] == 1200
    assert r_plan.json()["job_id"] is None

    r_cal = c.post(
        "/api/admin/levels/blockA_g/calibrate",
        headers=h,
        json={"p1": [100, 400], "p2": [1100, 400], "meters": 50.0},
    )
    assert r_cal.status_code == 200
    assert r_cal.json()["m_per_px"] == pytest.approx(0.05)

    # 2. Create synthetic clip in raw/blockA and scan
    make_synthetic_clip(raw_dir / "blockA", filename="blockA_g_path01.mp4")
    r_scan = c.post("/api/admin/paths/scan", headers=h)
    assert r_scan.status_code == 200
    assert len(r_scan.json()["scanned"]) == 1

    # Raw video range request
    r_range = c.get("/media/raw/blockA/blockA_g_path01.mp4", headers={**h, "Range": "bytes=0-1023"})
    assert r_range.status_code == 206
    assert len(r_range.content) == 1024

    # 3. Draw polyline & process
    r_patch = c.patch(
        "/api/admin/paths/blockA_g_path01",
        headers=h,
        json={"polyline": [[100, 400], [1100, 400]]},
    )
    assert r_patch.status_code == 200
    assert r_patch.json()["length_m"] == pytest.approx(50.0)

    r_proc = c.post("/api/admin/paths/blockA_g_path01/process", headers=h)
    assert r_proc.status_code == 200
    job_id = r_proc.json()["id"]

    for _ in range(120):
        rj = c.get(f"/api/admin/jobs/{job_id}", headers=h).json()
        if rj["status"] in ("done", "failed"):
            break
        time.sleep(0.25)
    assert rj["status"] == "done"

    # Draft/processed path is NOT visible in public API yet
    assert c.get("/api/paths/blockA_g_path01").status_code == 404

    # 4. Add place (and check slug collision) + publish
    r_pl1 = c.post(
        "/api/admin/places",
        headers=h,
        json={"name": "Lab 101", "category": "lab", "path_id": "blockA_g_path01", "s_m": 10.0},
    )
    assert r_pl1.status_code == 200
    assert r_pl1.json()["id"] == "lab-101"

    r_pl2 = c.post(
        "/api/admin/places",
        headers=h,
        json={"name": "Lab 101", "category": "lab", "path_id": "blockA_g_path01", "s_m": 20.0},
    )
    assert r_pl2.status_code == 200
    assert r_pl2.json()["id"] == "lab-101-2"

    # Validate before publish flags duplicate place & orphan path
    val = c.get("/api/admin/validate", headers=h).json()
    issue_kinds = {i["kind"] for i in val["issues"]}
    assert "duplicate_place" in issue_kinds
    assert "orphan_path" in issue_kinds

    # Publish & verify public API
    c.patch("/api/admin/paths/blockA_g_path01", headers=h, json={"status": "published"})
    assert c.get("/api/paths/blockA_g_path01").status_code == 200

    # Export seed
    r_exp = c.post("/api/admin/export-seed", headers=h)
    assert r_exp.status_code == 200
    assert (data_dir / "seed" / "campus_seed.json").exists()
