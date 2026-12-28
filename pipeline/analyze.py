"""Video analysis pass (Section 6.2)."""

from __future__ import annotations

import hashlib
import json
import subprocess
from pathlib import Path
from typing import Any, Callable, Optional

import cv2
import numpy as np

from pipeline.config import REPO_ROOT, load_config

ProgressCallback = Callable[[float, str], None]


def probe_video(clip_path: Path) -> dict[str, Any]:
    """Run ffprobe on clip_path and return rotated width, height, src_fps, duration_sec."""
    cmd = [
        "ffprobe",
        "-v",
        "quiet",
        "-print_format",
        "json",
        "-show_format",
        "-show_streams",
        str(clip_path),
    ]
    res = subprocess.run(cmd, capture_output=True, text=True, check=True)
    info = json.loads(res.stdout)

    vstream = next(
        (s for s in info.get("streams", []) if s.get("codec_type") == "video"),
        None,
    )
    if vstream is None:
        raise ValueError(f"No video stream found in {clip_path}")

    w = int(vstream["width"])
    h = int(vstream["height"])

    # Check rotation metadata
    rot = 0
    tags = vstream.get("tags") or {}
    if "rotate" in tags:
        try:
            rot = int(tags["rotate"])
        except (TypeError, ValueError):
            rot = 0
    for sd in vstream.get("side_data_list", []):
        if "rotation" in sd:
            try:
                rot = int(sd["rotation"])
            except (TypeError, ValueError):
                pass
    if abs(rot) % 180 == 90:
        w, h = h, w

    # Parse r_frame_rate or avg_frame_rate
    fps_str = vstream.get("avg_frame_rate") or vstream.get("r_frame_rate") or "30/1"
    num, _, den = fps_str.partition("/")
    src_fps = float(num) / float(den) if den and float(den) != 0 else float(num)

    duration_sec = float(
        vstream.get("duration") or info.get("format", {}).get("duration") or 0.0
    )

    return {
        "width": w,
        "height": h,
        "src_fps": src_fps,
        "duration_sec": duration_sec,
    }


def _compute_cache_key(clip_path: Path, analysis_cfg: dict[str, Any]) -> str:
    st = clip_path.stat()
    measurement_params = {
        "fps": analysis_cfg.get("fps"),
        "width": analysis_cfg.get("width"),
        "motion_width": analysis_cfg.get("motion_width"),
    }
    payload = json.dumps(
        {
            "size": st.st_size,
            "mtime_ns": st.st_mtime_ns,
            "measurement": measurement_params,
        },
        sort_keys=True,
    )
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def analyze_clip(
    clip_path: str | Path,
    path_id: str,
    cfg: dict[str, Any] | None = None,
    data_dir: Path | None = None,
    force: bool = False,
    on_progress: Optional[ProgressCallback] = None,
    allow_low_res: bool = False,
) -> dict[str, Any]:
    """Analyze a video clip and cache results to data/work/<path_id>/analysis.json."""
    if cfg is None:
        cfg = load_config()
    if data_dir is None:
        data_dir = REPO_ROOT / "data"

    clip = Path(clip_path)
    if not clip.exists():
        raise FileNotFoundError(f"Clip not found: {clip}")

    acfg = cfg["analysis"]
    work_dir = data_dir / "work" / path_id
    work_dir.mkdir(parents=True, exist_ok=True)
    out_file = work_dir / "analysis.json"

    cache_key = _compute_cache_key(clip, acfg)
    if not force and out_file.exists():
        try:
            cached = json.loads(out_file.read_text(encoding="utf-8"))
            if cached.get("cache_key") == cache_key:
                if on_progress:
                    on_progress(1.0, "Using cached analysis")
                return cached
        except Exception:
            pass

    probe = probe_video(clip)
    w, h = probe["width"], probe["height"]
    if w <= h:
        raise ValueError(f"Clip must be landscape (got {w}x{h}): {clip.name}")
    if w < 1280 and not allow_low_res:
        raise ValueError(f"Clip width must be >= 1280 px (got {w}x{h}): {clip.name}")

    warnings: list[str] = []
    if w < 1920:
        warnings.append(f"Clip width {w}px is below capture target 1920px")

    src_fps = float(probe["src_fps"])
    target_fps = float(acfg["fps"])
    step = max(1, round(src_fps / target_fps))
    a_width = int(acfg["width"])
    m_width = int(acfg["motion_width"])

    cap = cv2.VideoCapture(str(clip))
    if not cap.isOpened():
        raise RuntimeError(f"OpenCV failed to open {clip}")

    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT)) or max(
        1, int(round(probe["duration_sec"] * src_fps))
    )

    samples: list[dict[str, Any]] = []
    prev_motion_gray: Optional[np.ndarray] = None
    src_idx = 0
    kept_idx = 0

    try:
        while True:
            ok, frame = cap.read()
            if not ok:
                break

            if src_idx % step == 0:
                fh, fw = frame.shape[:2]
                if (fw, fh) != (w, h) and (fh, fw) == (w, h):
                    frame = cv2.rotate(frame, cv2.ROTATE_90_CLOCKWISE)
                    fh, fw = frame.shape[:2]

                gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)

                # Blur & brightness at analysis.width
                a_h = max(1, round(fh * (a_width / fw)))
                gray_a = cv2.resize(gray, (a_width, a_h), interpolation=cv2.INTER_AREA)
                blur = float(cv2.Laplacian(gray_a, cv2.CV_64F).var())
                brightness = float(gray_a.mean())

                # Motion at analysis.motion_width
                m_h = max(1, round(fh * (m_width / fw)))
                gray_m = cv2.resize(gray, (m_width, m_h), interpolation=cv2.INTER_AREA)
                gray_m = cv2.GaussianBlur(gray_m, (3, 3), 0)
                if prev_motion_gray is None:
                    motion = 0.0
                else:
                    motion = float(np.mean(cv2.absdiff(gray_m, prev_motion_gray)))
                prev_motion_gray = gray_m

                samples.append(
                    {
                        "i": kept_idx,
                        "t": round(src_idx / src_fps, 4),
                        "src_frame": src_idx,
                        "blur": round(blur, 3),
                        "brightness": round(brightness, 3),
                        "motion": round(motion, 4),
                    }
                )
                kept_idx += 1

                if on_progress and kept_idx % 10 == 0:
                    on_progress(min(0.99, src_idx / max(1, total_frames)), f"Analyzed {src_idx}/{total_frames} frames")

            src_idx += 1
    finally:
        cap.release()

    result = {
        "cache_key": cache_key,
        "fps": target_fps,
        "src_fps": src_fps,
        "width": w,
        "height": h,
        "duration_sec": probe["duration_sec"] or (src_idx / src_fps),
        "warnings": warnings,
        "samples": samples,
    }
    out_file.write_text(json.dumps(result), encoding="utf-8")
    if on_progress:
        on_progress(1.0, f"Analysis complete ({len(samples)} samples)")
    return result
