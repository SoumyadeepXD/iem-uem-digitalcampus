from pathlib import Path

import cv2
import numpy as np

from pipeline.validate_clip import validate_clip
from tools.make_synthetic_clip import make_synthetic_clip


def test_validate_clip_good_and_bad(tmp_path: Path):
    clip_path, _ = make_synthetic_clip(tmp_path / "good")
    res_good = validate_clip(clip_path)
    assert res_good.ok is True
    assert res_good.errors == []
    # 1280x720 produces a <1920px warning
    assert len(res_good.warnings) == 1

    # Bad clip: portrait, short (2s), invalid name
    bad_path = tmp_path / "IMG_bad.mp4"
    writer = cv2.VideoWriter(str(bad_path), cv2.VideoWriter_fourcc(*"mp4v"), 15.0, (480, 640))
    frame = np.zeros((640, 480, 3), dtype=np.uint8)
    for _ in range(30):
        writer.write(frame)
    writer.release()

    res_bad = validate_clip(bad_path)
    assert res_bad.ok is False
    joined = "\n".join(res_bad.errors)
    warn_joined = "\n".join(res_bad.warnings)
    assert "Invalid clip filename" in joined
    assert "landscape" in joined
    assert "Resolution 480x640 is below 1280px" in warn_joined
    assert "Duration too short" in joined
    assert "FPS too low" in joined
