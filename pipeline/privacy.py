"""Optional privacy face-blurring using OpenCV YuNet (Phase 7 Task 2)."""

from __future__ import annotations

from pathlib import Path
from typing import Optional

import cv2
import numpy as np

from pipeline.config import REPO_ROOT

DEFAULT_YUNET_PATH = REPO_ROOT / "models" / "face_detection_yunet_2023mar.onnx"
_DETECTOR_CACHE: dict[str, cv2.FaceDetectorYN] = {}


def blur_faces_bgr(
    bgr: np.ndarray,
    model_path: Optional[Path] = None,
    pad_ratio: float = 0.20,
) -> np.ndarray:
    """Detect and blur faces in a BGR image using cv2.FaceDetectorYN.

    Note: Automated face detection is best-effort and not 100% exhaustive.
    """
    mpath = model_path or DEFAULT_YUNET_PATH
    if not mpath.exists():
        raise FileNotFoundError(
            f"YuNet model not found at {mpath}. "
            "Download face_detection_yunet_2023mar.onnx into models/ or set privacy.blur_faces: false."
        )

    h, w = bgr.shape[:2]
    key = str(mpath)
    detector = _DETECTOR_CACHE.get(key)
    if detector is None:
        detector = cv2.FaceDetectorYN.create(str(mpath), "", (w, h), 0.6, 0.3, 5000)
        _DETECTOR_CACHE[key] = detector
    else:
        detector.setInputSize((w, h))

    _, faces = detector.detect(bgr)
    if faces is None or len(faces) == 0:
        return bgr

    out = bgr.copy()
    for det in faces:
        x, y, bw, bh = int(det[0]), int(det[1]), int(det[2]), int(det[3])
        px = int(bw * pad_ratio)
        py = int(bh * pad_ratio)
        x1 = max(0, x - px)
        y1 = max(0, y - py)
        x2 = min(w, x + bw + px)
        y2 = min(h, y + bh + py)
        if x2 > x1 and y2 > y1:
            roi = out[y1:y2, x1:x2]
            out[y1:y2, x1:x2] = cv2.GaussianBlur(roi, (51, 51), 30)
    return out
