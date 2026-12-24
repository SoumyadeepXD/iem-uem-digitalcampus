"""Frame export utilities (Section 3.5 & 6.5)."""

from __future__ import annotations

import io
import logging
import shutil
from pathlib import Path
from typing import Any, Callable, Optional

import cv2
import numpy as np
from PIL import Image

from backend.schemas import NodesJson, NodesJsonNode, NodesJsonQA
from pipeline.config import REPO_ROOT, load_config

logger = logging.getLogger(__name__)
ProgressCallback = Callable[[float, str], None]


def _to_pil_rgb(image: Image.Image | np.ndarray) -> Image.Image:
    if isinstance(image, Image.Image):
        return image.convert("RGB")
    if isinstance(image, np.ndarray):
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
    """Write a WebP frame and its _t.webp thumbnail under export.max_kb."""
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


def export_path_frames(
    clip_path: str | Path,
    path_id: str,
    version: int,
    spacing_m: float,
    length_m: float,
    nodes: list[NodesJsonNode],
    qa: NodesJsonQA,
    target_dims: tuple[int, int] | None = None,
    cfg: dict[str, Any] | None = None,
    data_dir: Path | None = None,
    on_progress: Optional[ProgressCallback] = None,
) -> Path:
    """Decode clip once sequentially, export chosen frames to v<version>/, write nodes.json."""
    if cfg is None:
        cfg = load_config()
    if data_dir is None:
        data_dir = REPO_ROOT / "data"

    frames_dir = data_dir / "frames" / path_id / f"v{version}"
    frames_dir.mkdir(parents=True, exist_ok=True)

    by_src_frame: dict[int, list[NodesJsonNode]] = {}
    for n in nodes:
        if n.src_frame is not None:
            by_src_frame.setdefault(n.src_frame, []).append(n)

    needed = set(by_src_frame.keys())
    cap = cv2.VideoCapture(str(clip_path))
    if not cap.isOpened():
        raise RuntimeError(f"Failed to open clip for export: {clip_path}")

    exported = 0
    src_idx = 0
    try:
        while needed:
            ok, frame = cap.read()
            if not ok:
                break
            if src_idx in needed:
                fh, fw = frame.shape[:2]
                if target_dims and (fw, fh) != target_dims and (fh, fw) == target_dims:
                    frame = cv2.rotate(frame, cv2.ROTATE_90_CLOCKWISE)

                for n in by_src_frame[src_idx]:
                    out_file = frames_dir / f"{n.idx:04d}.webp"
                    if cfg.get("privacy", {}).get("blur_faces", False):
                        from pipeline.privacy import blur_faces_bgr

                        frame = blur_faces_bgr(frame)
                    _, _, warns = write_frame(frame, out_file, cfg=cfg)
                    qa.warnings.extend(warns)
                    exported += 1
                needed.remove(src_idx)
                if on_progress:
                    on_progress(exported / max(1, len(nodes)), f"Exported {exported}/{len(nodes)} frames")
            src_idx += 1
    finally:
        cap.release()

    if needed:
        raise RuntimeError(f"Failed to decode {len(needed)} selected frames from {clip_path}")

    nj = NodesJson(
        path_id=path_id,
        version=version,
        spacing_m=spacing_m,
        length_m=round(length_m, 4),
        source="clip",
        nodes=nodes,
        qa=qa,
    )
    nj_path = data_dir / "paths" / path_id / "nodes.json"
    nj_path.parent.mkdir(parents=True, exist_ok=True)
    nj_path.write_text(nj.model_dump_json(indent=2), encoding="utf-8")
    return nj_path


def cleanup_old_versions(path_id: str, keep_version: int, data_dir: Path | None = None) -> None:
    """Delete older version folders under data/frames/<path_id>/ after successful ingest."""
    if data_dir is None:
        data_dir = REPO_ROOT / "data"
    base = data_dir / "frames" / path_id
    if not base.exists():
        return
    keep_name = f"v{keep_version}"
    for child in base.iterdir():
        if child.is_dir() and child.name.startswith("v") and child.name != keep_name:
            shutil.rmtree(child, ignore_errors=True)
