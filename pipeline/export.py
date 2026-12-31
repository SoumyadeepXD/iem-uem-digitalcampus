"""Frame export utilities with 3-tier WebP support (Sections 3.5, 6.5, 10.3)."""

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


def _encode_tier(
    pil_img: Image.Image,
    target_width: int,
    q_start: int,
    q_min: int,
    q_step: int,
    max_kb: int,
    label: str,
) -> tuple[bytes, list[str]]:
    w, h = pil_img.size
    if w > target_width:
        new_h = max(1, round(h * (target_width / w)))
        resized = pil_img.resize((target_width, new_h), Image.Resampling.LANCZOS)
    else:
        resized = pil_img

    max_bytes = max_kb * 1024
    quality = q_start
    encoded = b""
    while True:
        buf = io.BytesIO()
        resized.save(buf, format="WEBP", quality=quality, method=4)
        encoded = buf.getvalue()
        if len(encoded) <= max_bytes or quality <= q_min:
            break
        quality = max(q_min, quality - q_step)

    warnings: list[str] = []
    if len(encoded) > max_bytes:
        msg = f"{label}: {len(encoded) // 1024} KB exceeds max_kb={max_kb}"
        logger.warning(msg)
        warnings.append(msg)
    return encoded, warnings


def write_frame(
    image: Image.Image | np.ndarray,
    out_path: str | Path,
    cfg: dict[str, Any] | None = None,
    source_width: int | None = None,
) -> tuple[int, int, list[str]]:
    """Write WebP tiers: full (<idx>.webp), optional move (<idx>_m.webp), thumb (<idx>_t.webp).

    Returns (full_bytes, thumb_bytes, warnings).
    """
    if cfg is None:
        cfg = load_config()
    tiers_cfg = cfg["export"]["tiers"]
    full_cfg = tiers_cfg["full"]
    move_cfg = tiers_cfg["move"]
    thumb_cfg = tiers_cfg["thumb"]

    out = Path(out_path)
    out.parent.mkdir(parents=True, exist_ok=True)
    move_out = out.with_name(f"{out.stem}_m.webp")
    thumb_out = out.with_name(f"{out.stem}_t.webp")

    pil_img = _to_pil_rgb(image)
    src_w = source_width if source_width is not None else pil_img.size[0]
    warnings: list[str] = []

    # 1. Full tier
    full_bytes, w_full = _encode_tier(
        pil_img,
        int(full_cfg["width"]),
        int(full_cfg["quality_start"]),
        int(full_cfg["quality_min"]),
        int(full_cfg["quality_step"]),
        int(full_cfg["max_kb"]),
        out.name,
    )
    out.write_bytes(full_bytes)
    warnings.extend(w_full)

    # 2. Move tier (skipped when source_width < min_source_width)
    min_src_w = int(move_cfg.get("min_source_width", 1100))
    if src_w >= min_src_w:
        move_bytes, w_move = _encode_tier(
            pil_img,
            int(move_cfg["width"]),
            int(move_cfg["quality_start"]),
            int(move_cfg["quality_min"]),
            int(move_cfg["quality_step"]),
            int(move_cfg["max_kb"]),
            move_out.name,
        )
        move_out.write_bytes(move_bytes)
        warnings.extend(w_move)
    elif move_out.exists():
        move_out.unlink()

    # 3. Thumb tier
    tw = int(thumb_cfg["width"])
    tq = int(thumb_cfg["quality"])
    w, h = pil_img.size
    if w > tw:
        th = max(1, round(h * (tw / w)))
        thumb_img = pil_img.resize((tw, th), Image.Resampling.LANCZOS)
    else:
        thumb_img = pil_img
    tbuf = io.BytesIO()
    thumb_img.save(tbuf, format="WEBP", quality=tq, method=4)
    thumb_bytes = tbuf.getvalue()
    thumb_out.write_bytes(thumb_bytes)

    return len(full_bytes), len(thumb_bytes), warnings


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

    min_src_w = int(cfg["export"]["tiers"]["move"].get("min_source_width", 1100))
    src_width_seen: Optional[int] = target_dims[0] if target_dims else None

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
                    fh, fw = frame.shape[:2]
                if src_width_seen is None:
                    src_width_seen = fw

                for n in by_src_frame[src_idx]:
                    out_file = frames_dir / f"{n.idx:04d}.webp"
                    if cfg.get("privacy", {}).get("blur_faces", False):
                        from pipeline.privacy import blur_faces_bgr

                        frame = blur_faces_bgr(frame)
                    _, _, warns = write_frame(frame, out_file, cfg=cfg, source_width=fw)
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

    tiers = ["t", "m", "f"] if (src_width_seen or 0) >= min_src_w else ["t", "f"]
    nj = NodesJson(
        path_id=path_id,
        version=version,
        spacing_m=spacing_m,
        length_m=round(length_m, 4),
        source="clip",
        tiers=tiers,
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
