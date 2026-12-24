"""Distance mapping from video motion + anchors (Section 6.3)."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Optional, Sequence

from pipeline.config import load_config
from pipeline.geometry import cum_len


@dataclass
class DistanceMapResult:
    s_per_sample: list[Optional[float]]
    moving: list[bool]
    trim_start: float
    trim_end: float
    stationary_trimmed_sec: float


def map_distances(
    samples: list[dict[str, Any]],
    polyline: Sequence[Sequence[float]],
    m_per_px: float,
    anchors: list[dict[str, Any]] | None = None,
    trim_start_override: Optional[float] = None,
    trim_end_override: Optional[float] = None,
    cfg: dict[str, Any] | None = None,
) -> DistanceMapResult:
    """Map each analysis sample to distance s_m along polyline (or None outside trim)."""
    if cfg is None:
        cfg = load_config()
    acfg = cfg["analysis"]
    motion_min = float(acfg["motion_min"])
    min_pause_sec = float(acfg["min_pause_sec"])
    trim_margin_sec = float(acfg["trim_margin_sec"])

    n = len(samples)
    if n == 0:
        return DistanceMapResult([], [], 0.0, 0.0, 0.0)

    cum = cum_len(polyline, m_per_px)
    total_l = cum[-1] if cum else 0.0
    total_t = float(samples[-1]["t"])

    # 1. Moving mask + fill short stationary runs < min_pause_sec
    moving = [float(s["motion"]) >= motion_min for s in samples]
    i = 0
    while i < n:
        if not moving[i]:
            j = i
            while j < n and not moving[j]:
                j += 1
            # Only fill interior pauses (not leading/trailing stationary segments)
            if i > 0 and j < n:
                dur = float(samples[j]["t"]) - float(samples[i]["t"])
                if dur < min_pause_sec:
                    for k in range(i, j):
                        moving[k] = True
            i = j
        else:
            i += 1

    # 2. Auto trim
    moving_indices = [idx for idx, m in enumerate(moving) if m]
    if moving_indices:
        auto_start = max(0.0, float(samples[moving_indices[0]]["t"]) - trim_margin_sec)
        auto_end = min(total_t, float(samples[moving_indices[-1]]["t"]) + trim_margin_sec)
    else:
        auto_start = 0.0
        auto_end = total_t

    trim_start = trim_start_override if trim_start_override is not None else auto_start
    trim_end = trim_end_override if trim_end_override is not None else auto_end
    trim_start = max(0.0, min(trim_start, total_t))
    trim_end = max(trim_start, min(trim_end, total_t))

    stationary_trimmed_sec = round(max(0.0, trim_start) + max(0.0, total_t - trim_end), 2)

    # 3. Anchors list
    anchor_pts: list[tuple[float, float]] = [(trim_start, 0.0)]
    for a in anchors or []:
        v = int(a["vertex"])
        t_sec = float(a["t_sec"])
        if v < 0 or v >= len(cum):
            raise ValueError(f"Anchor vertex {v} out of range for polyline")
        anchor_pts.append((t_sec, cum[v]))
    anchor_pts.append((trim_end, total_l))

    anchor_pts.sort(key=lambda x: x[0])
    for idx in range(1, len(anchor_pts)):
        if anchor_pts[idx][1] < anchor_pts[idx - 1][1] - 1e-6:
            raise ValueError("anchors out of order")

    # 4. Piecewise distance mapping using cumulative moving time W(t)
    s_per_sample: list[Optional[float]] = [None] * n

    for seg_i in range(len(anchor_pts) - 1):
        ta, sa = anchor_pts[seg_i]
        tb, sb = anchor_pts[seg_i + 1]
        if tb <= ta:
            continue

        seg_indices = [
            idx
            for idx, smp in enumerate(samples)
            if ta - 1e-9 <= float(smp["t"]) <= tb + 1e-9
        ]
        if not seg_indices:
            continue

        # Compute cumulative moving seconds W(t) across seg_indices
        w_vals: list[float] = []
        w_acc = 0.0
        for pos, idx in enumerate(seg_indices):
            if pos > 0 and moving[idx]:
                dt = float(samples[idx]["t"]) - float(samples[seg_indices[pos - 1]]["t"])
                w_acc += max(0.0, dt)
            w_vals.append(w_acc)

        total_w = w_vals[-1]
        last_moving_s = sa
        for pos, idx in enumerate(seg_indices):
            t_cur = float(samples[idx]["t"])
            if total_w < 0.5:
                frac = (t_cur - ta) / (tb - ta)
                s_val = sa + (sb - sa) * frac
            else:
                if moving[idx]:
                    s_val = sa + (sb - sa) * (w_vals[pos] / total_w)
                    last_moving_s = s_val
                else:
                    s_val = last_moving_s
            s_per_sample[idx] = max(0.0, min(total_l, s_val))

    return DistanceMapResult(
        s_per_sample=s_per_sample,
        moving=moving,
        trim_start=trim_start,
        trim_end=trim_end,
        stationary_trimmed_sec=stationary_trimmed_sec,
    )
