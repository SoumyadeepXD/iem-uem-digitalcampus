from pathlib import Path

import numpy as np

from pipeline import privacy


class _FakeDetector:
    def setInputSize(self, _size):
        pass

    def detect(self, _img):
        # Return one face box [x, y, w, h, ...]
        return 1, np.array([[20.0, 20.0, 40.0, 40.0]], dtype=np.float32)


def test_blur_faces_bgr_blurs_padded_box(tmp_path: Path, monkeypatch):
    fake_model = tmp_path / "yunet.onnx"
    fake_model.write_bytes(b"stub")

    monkeypatch.setattr(privacy, "_DETECTOR_CACHE", {str(fake_model): _FakeDetector()})

    img = np.zeros((100, 100, 3), dtype=np.uint8)
    # Draw high-frequency checkerboard inside face region
    img[20:60, 20:60] = 255
    img[20:60:2, 20:60:2] = 0

    out = privacy.blur_faces_bgr(img, model_path=fake_model, pad_ratio=0.2)
    assert out.shape == img.shape
    # Center of face region should be smoothed (variance reduced)
    assert np.var(out[25:55, 25:55]) < np.var(img[25:55, 25:55])
