import json
from pathlib import Path

from PIL import Image

from backend.schemas import CampusSeed, NodesJson
from pipeline.config import REPO_ROOT
from pipeline.export import write_frame


def test_write_frame_creates_webp_and_thumb(tmp_path: Path):
    img = Image.new("RGB", (1280, 720), color=(40, 90, 140))
    out = tmp_path / "0000.webp"
    fb, tb, warnings = write_frame(img, out)
    assert out.exists()
    assert (tmp_path / "0000_t.webp").exists()
    assert fb <= 250 * 1024
    assert tb > 0
    assert warnings == []


def test_fixtures_contract_outputs():
    data_dir = REPO_ROOT / "data" / "fixtures"
    seed_path = data_dir / "seed" / "campus_seed.json"
    assert seed_path.exists()
    seed = CampusSeed.model_validate_json(seed_path.read_text(encoding="utf-8"))
    assert len(seed.levels) == 4
    assert len(seed.paths) == 11
    assert len(seed.links) == 8
    assert len(seed.places) == 5
    assert len(seed.buildings) == 2

    for lvl in seed.levels:
        assert (data_dir / lvl["plan_file"]).exists()

    for p in seed.paths:
        pid = p["id"]
        nj_path = data_dir / "paths" / pid / "nodes.json"
        assert nj_path.exists()
        nj = NodesJson.model_validate_json(nj_path.read_text(encoding="utf-8"))
        assert nj.node_count if hasattr(nj, "node_count") else len(nj.nodes) > 0
        f0 = data_dir / "frames" / pid / f"v{p['version']}" / "0000.webp"
        t0 = data_dir / "frames" / pid / f"v{p['version']}" / "0000_t.webp"
        assert f0.exists() and f0.stat().st_size <= 250 * 1024
        assert t0.exists()
