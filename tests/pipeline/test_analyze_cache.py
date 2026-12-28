import copy
from pathlib import Path

from pipeline import analyze
from pipeline.config import load_config
from tools.make_synthetic_clip import make_synthetic_clip


def test_analysis_cache_key_ignores_thresholds(tmp_path: Path, monkeypatch):
    clip_path, _ = make_synthetic_clip(tmp_path / "raw")
    data_dir = tmp_path / "data"
    cfg1 = copy.deepcopy(load_config())
    cfg2 = copy.deepcopy(cfg1)

    # Change thresholds only -> must hit cache without re-decoding
    cfg2["analysis"]["blur_abs_min"] = 99.0
    cfg2["analysis"]["blur_rel_min"] = 0.25
    cfg2["analysis"]["motion_min"] = 2.5
    cfg2["analysis"]["min_pause_sec"] = 1.5
    cfg2["analysis"]["trim_margin_sec"] = 0.5
    cfg2["analysis"]["brightness_min"] = 10
    cfg2["analysis"]["brightness_max"] = 240

    r1 = analyze.analyze_clip(clip_path, "test_cache", cfg=cfg1, data_dir=data_dir)

    # Make VideoCapture fail if called on second run
    def _fail_open(*_args, **_kwargs):
        raise AssertionError("VideoCapture should not be called when only thresholds change")

    monkeypatch.setattr(analyze.cv2, "VideoCapture", _fail_open)
    r2 = analyze.analyze_clip(clip_path, "test_cache", cfg=cfg2, data_dir=data_dir)
    assert r1["cache_key"] == r2["cache_key"]

    # Changing measurement param (width) must change cache key
    cfg3 = copy.deepcopy(cfg1)
    cfg3["analysis"]["width"] = 320
    assert analyze._compute_cache_key(clip_path, cfg3["analysis"]) != r1["cache_key"]
