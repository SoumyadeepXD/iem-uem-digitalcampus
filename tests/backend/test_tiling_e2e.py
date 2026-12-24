import io
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from backend.db import get_engine, init_db
from backend.graph import rebuild_graph
from backend.main import app


def test_upload_large_plan_triggers_tiling_and_serves_tiles(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
):
    db_path = tmp_path / "tiling.db"
    data_dir = tmp_path / "data"
    monkeypatch.setenv("CAMPUSTWIN_DB", str(db_path))
    monkeypatch.setenv("CAMPUSTWIN_DATA_DIR", str(data_dir))
    monkeypatch.setenv("ADMIN_TOKEN", "tiletoken")

    engine = get_engine(db_path)
    init_db(engine)
    rebuild_graph(engine=engine)

    with TestClient(app) as c:
        h = {"Authorization": "Bearer tiletoken"}
        c.post(
            "/api/admin/levels",
            headers=h,
            json={
                "id": "outdoor_na",
                "name": "Campus Grounds",
                "kind": "outdoor",
                "zone": "outdoor",
                "floor_code": "na",
                "order": 0,
                "georef": [1e-5, 0.0, 12.9, 0.0, 1e-5, 77.5],
            },
        )

        # Generate a 12000x8000 placeholder image (solid color compresses super fast in PNG)
        buf = io.BytesIO()
        Image.new("RGB", (12000, 8000), (40, 70, 50)).save(buf, format="PNG")
        res = c.post(
            "/api/admin/levels/outdoor_na/plan",
            headers=h,
            files={"file": ("orthomosaic.png", buf.getvalue(), "image/png")},
        )
        assert res.status_code == 200
        job_id = res.json()["job_id"]
        assert job_id is not None

        for _ in range(120):
            rj = c.get(f"/api/admin/jobs/{job_id}", headers=h).json()
            if rj["status"] in ("done", "failed"):
                break
            time.sleep(0.25)
        assert rj["status"] == "done"

        lvls = c.get("/api/levels").json()
        assert lvls[0]["tiles"] is not None
        assert lvls[0]["tiles"]["max_zoom"] == 6  # ceil(log2(12000/256)) = 6
        assert lvls[0]["georef"] == [1e-5, 0.0, 12.9, 0.0, 1e-5, 77.5]

        # Verify tile served with immutable cache header
        t_resp = c.get("/media/tiles/outdoor_na/0/0/0.webp")
        assert t_resp.status_code == 200
        assert "immutable" in t_resp.headers.get("cache-control", "")
