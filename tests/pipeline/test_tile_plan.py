from pathlib import Path

from PIL import Image

from pipeline.tile_plan import tile_plan_image


def test_tile_plan_image(tmp_path: Path):
    plan = tmp_path / "big_plan.png"
    Image.new("RGB", (600, 400), color=(40, 80, 120)).save(plan)

    max_zoom = tile_plan_image(plan, "test_lvl", data_dir=tmp_path)
    # ceil(log2(600/256)) = ceil(1.22) = 2
    assert max_zoom == 2
    assert (tmp_path / "tiles" / "test_lvl" / "0" / "0" / "0.webp").exists()
    assert (tmp_path / "tiles" / "test_lvl" / "2" / "2" / "1.webp").exists()
    t = Image.open(tmp_path / "tiles" / "test_lvl" / "2" / "2" / "1.webp")
    assert t.size == (256, 256)
