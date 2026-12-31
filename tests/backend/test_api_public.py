import gzip
import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session

from backend.db import get_engine
from backend.graph import rebuild_graph
from backend.main import app
from backend.models import Place
from backend.seed import seed_database
from pipeline.config import REPO_ROOT


@pytest.fixture
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    db_path = tmp_path / "api_test.db"
    fixtures_dir = REPO_ROOT / "data" / "fixtures"
    monkeypatch.setenv("CAMPUS_DB", str(db_path))
    monkeypatch.setenv("CAMPUS_DATA_DIR", str(fixtures_dir))
    engine = get_engine(db_path)
    seed_database(fixtures_dir / "seed" / "campus_seed.json", engine=engine, data_dir=fixtures_dir)
    rebuild_graph(engine=engine)
    with TestClient(app) as c:
        yield c


def test_health_levels_overview(client: TestClient):
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json() == {"ok": True}

    lvls = client.get("/api/levels").json()
    assert len(lvls) == 4
    assert lvls[0]["id"] == "outdoor_na"

    ov = client.get("/api/levels/outdoor_na/overview").json()
    assert len(ov["paths"]) == 6
    assert len(ov["buildings"]) == 2
    assert len(ov["links"]) >= 4


def test_path_compact_payload_under_15kb_gzipped(client: TestClient):
    r = client.get("/api/paths/blockA_g_path01", headers={"Accept-Encoding": "gzip"})
    assert r.status_code == 200
    data = r.json()
    assert data["node_count"] == len(data["nodes"])
    assert data["twin_of"] == "blockA_g_path01_rev"
    # Verify compressed size < 15 KB
    gz = gzip.compress(json.dumps(data).encode("utf-8"))
    assert len(gz) < 15 * 1024


def test_node_nearest_building_route_and_media_headers(client: TestClient):
    rn = client.get("/api/nodes/blockA_g_path01:0010")
    assert rn.status_code == 200
    assert rn.json()["frame_url"].endswith("/frames/blockA_g_path01/v1/0010.webp")

    near = client.get("/api/nearest?level=outdoor_na&x=1250&y=900&limit=2").json()
    assert len(near) == 2

    blds = client.get("/api/buildings").json()
    assert len(blds) == 2
    assert all(len(b["entrance_node_ids"]) >= 1 for b in blds)

    rt = client.get("/api/route?from=block-a-entrance&to=block-a-lab-101")
    assert rt.status_code == 200
    assert 31.0 <= rt.json()["distance_m"] <= 35.0

    rt404 = client.get("/api/route?from=block-a-seminar-hall&to=block-a-lab-101&accessible=true")
    assert rt404.status_code == 404
    assert rt404.json()["detail"] == "no accessible route"

    # Media cache headers
    m_frame = client.get("/media/frames/blockA_g_path01/v1/0000.webp")
    assert m_frame.status_code == 200
    assert "immutable" in m_frame.headers.get("cache-control", "")

    m_plan = client.get("/media/plans/outdoor_na.png")
    assert m_plan.status_code == 200
    assert "max-age=3600" in m_plan.headers.get("cache-control", "")


def test_places_ranking_prefix_beats_substring_and_alias(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    db_path = tmp_path / "places_rank.db"
    fixtures_dir = REPO_ROOT / "data" / "fixtures"
    monkeypatch.setenv("CAMPUS_DB", str(db_path))
    monkeypatch.setenv("CAMPUS_DATA_DIR", str(fixtures_dir))
    engine = get_engine(db_path)
    seed_database(fixtures_dir / "seed" / "campus_seed.json", engine=engine, data_dir=fixtures_dir)

    with Session(engine) as s:
        s.add(
            Place(
                id="lab-cafe",
                name="Lab Café",
                aliases=["Coffee Spot"],
                category="food",
                tags=[],
                path_id="blockA_g_path01",
                s_m=10.0,
                level_id="blockA_g",
                x=300.0,
                y=400.0,
                description="",
            )
        )
        s.add(
            Place(
                id="main-collaboration",
                name="Collaboration Hub",
                aliases=["lab annex"],
                category="study",
                tags=[],
                path_id="blockA_g_path01",
                s_m=20.0,
                level_id="blockA_g",
                x=500.0,
                y=400.0,
                description="",
            )
        )
        s.commit()

    rebuild_graph(engine=engine)
    with TestClient(app) as c:
        res = c.get("/api/places?q=lab").json()
        ids = [p["id"] for p in res]
        # "Lab Café" (name prefix) > "Block A Lab 101" (word prefix) > "Collaboration Hub" (alias match)
        assert ids.index("lab-cafe") < ids.index("block-a-lab-101")
        assert ids.index("block-a-lab-101") < ids.index("main-collaboration")

        # Diacritics-insensitive alias/name match
        res_cafe = c.get("/api/places?q=cafe").json()
        assert any(p["id"] == "lab-cafe" for p in res_cafe)
        res_alias = c.get("/api/places?q=coffee").json()
        assert res_alias[0]["id"] == "lab-cafe"
