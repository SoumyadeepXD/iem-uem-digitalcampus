"""Synthetic clip generator for pipeline verification (Phase 4 Task 3)."""

from __future__ import annotations

import json
import random
from pathlib import Path
from typing import Any

import cv2
import numpy as np

from tools.fixture_renderer import render_perspective_frame


def _build_walking_profile(
    length_m: float = 50.0,
    fps: int = 30,
    v_cruise: float = 1.2,
    accel_sec: float = 0.25,
) -> tuple[list[float], float, float]:
    """Return (s_per_frame, trim_start_true, trim_end_true)."""
    s_vals: list[float] = []

    # 1. 2s stationary at start
    for _ in range(2 * fps):
        s_vals.append(0.0)
    trim_start_true = 2.0

    # 2. Accelerate to v_cruise over accel_sec
    n_acc = int(round(accel_sec * fps))
    a = v_cruise / accel_sec
    for k in range(1, n_acc + 1):
        t = k / fps
        s_vals.append(0.5 * a * t * t)

    # 3. Constant v_cruise until s = 20.0 m
    s_cur = s_vals[-1]
    ds = v_cruise / fps
    while s_cur + ds < 20.0:
        s_cur += ds
        s_vals.append(s_cur)
    s_vals.append(20.0)

    # 4. 3s pause at s = 20.0 m
    for _ in range(3 * fps):
        s_vals.append(20.0)

    # 5. Continue at v_cruise to length_m
    s_cur = 20.0
    while s_cur + ds < length_m:
        s_cur += ds
        s_vals.append(s_cur)
    s_vals.append(length_m)
    trim_end_true = len(s_vals) / fps

    # 6. 2s stationary at end
    for _ in range(2 * fps):
        s_vals.append(length_m)

    return s_vals, trim_start_true, trim_end_true


def make_synthetic_clip(
    out_dir: str | Path,
    filename: str = "blockA_g_path01.mp4",
    with_junction_hint: bool = False,
) -> tuple[Path, Path]:
    """Generate synthetic clip, sidecar YAML, and truth.json in out_dir."""
    out_path = Path(out_dir)
    out_path.mkdir(parents=True, exist_ok=True)
    clip_path = out_path / filename
    sidecar_path = clip_path.with_suffix(".yaml")
    truth_path = out_path / "truth.json"

    fps = 30
    width, height = 1280, 720
    length_m = 50.0
    s_vals, trim_start_true, trim_end_true = _build_walking_profile(length_m=length_m, fps=fps)

    # Deterministic ~5% blurred frames (spaced so adjacent analysis samples aren't both blurred)
    rng = random.Random(123)
    blurred_frames: set[int] = set()
    for f_idx in range(len(s_vals)):
        # Target ~5% overall; avoid consecutive 15-frame blocks so max_gap stays tight
        if f_idx % 20 == 5:
            blurred_frames.add(f_idx)
        elif rng.random() < 0.005 and all(abs(f_idx - b) > 10 for b in blurred_frames):
            blurred_frames.add(f_idx)

    # One sudden brightness jump (+40) lasting 1s around s=32m
    jump_start = next((i for i, s in enumerate(s_vals) if s >= 32.0), len(s_vals) // 2)
    brightness_jump_frames = set(range(jump_start, min(len(s_vals), jump_start + fps)))

    fourcc = cv2.VideoWriter_fourcc(*"mp4v")
    writer = cv2.VideoWriter(str(clip_path), fourcc, float(fps), (width, height))
    if not writer.isOpened():
        raise RuntimeError(f"Failed to open VideoWriter for {clip_path}")

    # Cache rendered frames by rounded s_m? No, render smoothly, or quantize to 0.02m for speed
    try:
        for f_idx, s_m in enumerate(s_vals):
            pil_img = render_perspective_frame(
                path_id="blockA_g_path01",
                level_id="blockA_g",
                s_m=s_m,
                length_m=length_m,
                heading=90.0,
                idx=None,
                width=width,
                height=height,
            )
            bgr = cv2.cvtColor(np.array(pil_img), cv2.COLOR_RGB2BGR)

            if f_idx in blurred_frames:
                bgr = cv2.GaussianBlur(bgr, (0, 0), sigmaX=6.0, sigmaY=6.0)
            if f_idx in brightness_jump_frames:
                bgr = np.clip(bgr.astype(np.int16) + 40, 0, 255).astype(np.uint8)

            writer.write(bgr)
    finally:
        writer.release()

    hint_block = ""
    if with_junction_hint:
        # Around s=25m (halfway), find t_sec
        t_25 = next((i / fps for i, s in enumerate(s_vals) if s >= 25.0), 25.0)
        hint_block = f"junctions:\n  - time_sec: {t_25:.2f}\n    links_to: blockA_g_path02\n"

    sidecar_path.write_text(
        f"start_label: Block A Entrance\n"
        f"end_label: East Wing\n"
        f"length_m: {length_m}\n"
        f"spacing_m: 0.6\n"
        f"{hint_block}"
        f'notes: "synthetic clip"\n',
        encoding="utf-8",
    )

    truth: dict[str, Any] = {
        "fps": fps,
        "length_m": length_m,
        "trim_start_true": trim_start_true,
        "trim_end_true": trim_end_true,
        "s_per_frame": [round(s, 4) for s in s_vals],
        "blurred_frames": sorted(blurred_frames),
        "brightness_jump_frames": sorted(brightness_jump_frames),
    }
    truth_path.write_text(json.dumps(truth), encoding="utf-8")
    return clip_path, truth_path


if __name__ == "__main__":
    c, t = make_synthetic_clip("data/work/synthetic_clip")
    print(f"Created synthetic clip: {c} and truth: {t}")
