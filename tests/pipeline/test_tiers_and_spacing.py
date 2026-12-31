from pathlib import Path

from fastapi.testclient import TestClient
from PIL import Image

from backend.db import get_engine
from backend.graph import rebuild_graph
from backend.main import app
from backend.seed import seed_database
from pipeline.config import REPO_ROOT, load_config
from pipeline.export import write_frame
from pipeline.run import default_spacing_for_path


def test_write_frame_three_tiers_and_low_res_skip(tmp_path: Path):
    img = Image.new("RGB", (1920, 1080), (40, 80, 120))
    out = tmp_path / "0000.webp"
    fb, tb, warns = write_frame(img, out, source_width=1920)
    assert warns == []
    assert out.exists() and fb <= 250 * 1024
    m_out = tmp_path / "0000_m.webp"
    assert m_out.exists() and m_out.stat().st_size <= 70 * 1024
    assert (tmp_path / "0000_t.webp").exists() and tb > 0

    # Low-res source (< 1100 px) skips move tier
    out_low = tmp_path / "low" / "0000.webp"
    write_frame(Image.new("RGB", (848, 478), (40, 80, 120)), out_low, source_width=848)
    assert out_low.exists()
    assert not (tmp_path / "low" / "0000_m.webp").exists()
    assert (tmp_path / "low" / "0000_t.webp").exists()


def test_spacing_rule():
    cfg = load_config()
    assert default_spacing_for_path("floor", "01", cfg) == 1.0
    assert default_spacing_for_path("floor", "20", cfg) == 1.0
    assert default_spacing_for_path("floor", "21", cfg) == 0.6
    assert default_spacing_for_path("floor", "28", cfg) == 0.6
    assert default_spacing_for_path("outdoor", "01", cfg) == 2.0


def test_path_tiers_and_exterior_api(tmp_path: Path, monkeypatch):
    db_path = tmp_path / "tiers_api.db"
    monkeypatch.setenv("CAMPUSTWIN_DB", str(db_path))
    monkeypatch.setenv("ADMIN_TOKEN", "exttoken")
    engine = get_engine(db_path)
    fixtures_dir = REPO_ROOT / "data" / "fixtures"
    seed_database(fixtures_dir / "seed" / "campus_seed.json", engine=engine, data_dir=fixtures_dir)
    rebuild_graph(engine=engine)

    with TestClient(app) as c:
        r_p = c.get("/api/paths/blockA_g_path01")
        assert r_p.status_code == 200
        assert "tiers" in r_p.json()
        assert "f" in r_p.json()["tiers"]

        assert c.get("/api/exterior").status_code == 200
        assert c.get("/api/exterior").json() is None

        payload = {
            "url": "/media/exterior/exterior_1080.mp4",
            "poster": "/media/exterior/poster.jpg",
            "chapters": [{"building_id": "b1", "label": "B1", "t_sec": 3.5}],
        }
        r_put = c.put(
            "/api/admin/exterior",
            headers={"Authorization": "Bearer exttoken"},
            json=payload,
        )
        assert r_put.status_code == 200
        assert c.get("/api/exterior").json() == payload
