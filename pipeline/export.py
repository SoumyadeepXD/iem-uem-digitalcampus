"""Frame export utilities (Section 3.5 & 6.5)."""

from __future__ import annotations

import io
import logging
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image

from pipeline.config import load_config

logger = logging.getLogger(__name__)


def _to_pil_rgb(image: Image.Image | np.ndarray) -> Image.Image:
    if isinstance(image, Image.Image):
        return image.convert("RGB")
    if isinstance(image, np.ndarray):
        # OpenCV arrays are BGR
        if image.ndim == 3 and image.shape[2] >= 3:
            rgb = image[:, :, 2::-1]
            return Image.fromarray(rgb, mode="RGB")
        if image.ndim == 2:
            return Image.fromarray(image, mode="L").convert("RGB")
    raise TypeError(f"Unsupported image type: {type(image)}")


def write_frame(
    image: Image.Image | np.ndarray,
    out_path: str | Path,
    cfg: dict[str, Any] | None = None,
) -> tuple[int, int, list[str]]:
    """Write a WebP frame and its _t.webp thumbnail under export.max_kb.

    Returns (frame_bytes, thumb_bytes, warnings).
    """
    if cfg is None:
        cfg = load_config()
    exp = cfg["export"]
    max_width = int(exp["max_width"])
    q_start = int(exp["quality_start"])
    q_min = int(exp["quality_min"])
    q_step = int(exp["quality_step"])
    max_bytes = int(exp["max_kb"]) * 1024
    thumb_width = int(exp["thumb_width"])
    thumb_quality = int(exp["thumb_quality"])

    out = Path(out_path)
    out.parent.mkdir(parents=True, exist_ok=True)
    thumb_out = out.with_name(f"{out.stem}_t.webp")

    pil_img = _to_pil_rgb(image)
    w, h = pil_img.size

    if w > max_width:
        new_h = max(1, round(h * (max_width / w)))
        main_img = pil_img.resize((max_width, new_h), Image.Resampling.LANCZOS)
    else:
        main_img = pil_img

    warnings: list[str] = []
    quality = q_start
    encoded_bytes = b""
    while True:
        buf = io.BytesIO()
        main_img.save(buf, format="WEBP", quality=quality, method=4)
        encoded_bytes = buf.getvalue()
        if len(encoded_bytes) <= max_bytes or quality <= q_min:
            break
        quality = max(q_min, quality - q_step)

    if len(encoded_bytes) > max_bytes:
        msg = f"{out.name}: {len(encoded_bytes) // 1024} KB exceeds export.max_kb={exp['max_kb']}"
        logger.warning(msg)
        warnings.append(msg)

    out.write_bytes(encoded_bytes)

    # Thumbnail
    mw, mh = main_img.size
    if mw > thumb_width:
        th = max(1, round(mh * (thumb_width / mw)))
        thumb_img = main_img.resize((thumb_width, th), Image.Resampling.LANCZOS)
    else:
        thumb_img = main_img

    tbuf = io.BytesIO()
    thumb_img.save(tbuf, format="WEBP", quality=thumb_quality, method=4)
    thumb_bytes = tbuf.getvalue()
    thumb_out.write_bytes(thumb_bytes)

    return len(encoded_bytes), len(thumb_bytes), warnings
