"""Frame selection and QA metrics (Section 6.4)."""

from __future__ import annotations

import math
import statistics
from dataclasses import dataclass
from typing import Any, Optional, Sequence

from backend.schemas import NodesJsonNode, NodesJsonQA
from pipeline.config import load_config
from pipeline.geometry import heading_at, sample, total_len


@dataclass
class SelectionResult:
    nodes: list[NodesJsonNode]
    qa: NodesJsonQA


def select_frames(
    samples: list[dict[str, Any]],
    s_per_sample: list[Optional[float]],
    moving: list[bool],
    polyline: Sequence[Sequence[float]],
    m_per_px: float,
    spacing_m: float,
    sidecar_length_m: Optional[float] = None,
    cfg: dict[str, Any] | None = None,
    param_overrides: dict[str, Any] | None = None,
) -> SelectionResult:
    """Select optimal frames at spacing_m intervals along polyline."""
    if cfg is None:
        cfg = load_config()
    acfg = dict(cfg["analysis"])
    scfg = dict(cfg["selection"])
    if param_overrides:
        if "blur_abs_min" in param_overrides:
            acfg["blur_abs_min"] = param_overrides["blur_abs_min"]
        if "motion_min" in param_overrides:
            acfg["motion_min"] = param_overrides["motion_min"]

    blur_abs_min = float(acfg["blur_abs_min"])
    blur_rel_min = float(acfg["blur_rel_min"])
    b_min = float(acfg["brightness_min"])
    b_max = float(acfg["brightness_max"])
    center_penalty = float(scfg["center_penalty"])
    max_gap_warn_factor = float(scfg["max_gap_warn_factor"])

    length_m = total_len(polyline, m_per_px)

    moving_in_trim = [
        i for i, s_val in enumerate(s_per_sample) if s_val is not None and moving[i]
    ]
    if not moving_in_trim:
        raise ValueError("No moving samples found inside trimmed interval")

    blur_ref = statistics.median(float(samples[i]["blur"]) for i in moving_in_trim)
    blur_ref = max(blur_ref, 1e-6)
    blur_min_eff = max(blur_abs_min, blur_rel_min * blur_ref)

    ok_flags = {}
    for i in moving_in_trim:
        smp = samples[i]
        ok_flags[i] = (
            float(smp["blur"]) >= blur_min_eff
            and b_min <= float(smp["brightness"]) <= b_max
        )

    blur_dropped = sum(1 for i in moving_in_trim if not ok_flags[i])
    blur_dropped_pct = round(100.0 * blur_dropped / len(moving_in_trim), 2)

    # Targets: p_k = k * d for k = 0..K-1, plus final p_K = L
    k_count = max(1, math.ceil(length_m / spacing_m))
    targets = [k * spacing_m for k in range(k_count)]
    if abs(targets[-1] - length_m) > 1e-6:
        targets.append(length_m)

    chosen: list[tuple[int, list[str]]] = []
    warnings: list[str] = []

    for pk in targets:
        # Strict candidates: moving, |s_i - p_k| <= d/2, ok_i
        strict = [
            i
            for i in moving_in_trim
            if abs(float(s_per_sample[i]) - pk) <= spacing_m * 0.5 and ok_flags[i]
        ]
        if strict:
            best = max(
                strict,
                key=lambda i: (float(samples[i]["blur"]) / blur_ref)
                - center_penalty * abs(float(s_per_sample[i]) - pk) / spacing_m,
            )
            flags: list[str] = []
        else:
            # Relaxed: within d of p_k, valid brightness, prefer moving
            relaxed = [
                i
                for i in moving_in_trim
                if abs(float(s_per_sample[i]) - pk) <= spacing_m
                and b_min <= float(samples[i]["brightness"]) <= b_max
            ]
            if not relaxed:
                relaxed = [
                    i
                    for i, s_val in enumerate(s_per_sample)
                    if s_val is not None
                    and abs(s_val - pk) <= spacing_m
                    and b_min <= float(samples[i]["brightness"]) <= b_max
                ]
            if not relaxed:
                warnings.append(f"gap at target s={pk:.2f}m")
                continue
            best = max(relaxed, key=lambda i: float(samples[i]["blur"]))
            flags = ["gap_fill"]

        # Dedupe consecutive identical sample
        if chosen and chosen[-1][0] == best:
            continue
        chosen.append((best, flags))

    nodes: list[NodesJsonNode] = []
    last_heading = 0.0
    prev_brightness: Optional[float] = None
    exposure_jumps = 0

    for idx, (sample_idx, flags) in enumerate(chosen):
        smp = samples[sample_idx]
        s_val = float(s_per_sample[sample_idx])  # actual s of chosen sample
        x, y = sample(polyline, s_val, m_per_px)
        hdg = heading_at(polyline, s_val, m_per_px, fallback=last_heading)
        last_heading = hdg

        br = float(smp["brightness"])
        if prev_brightness is not None and abs(br - prev_brightness) > 25.0:
            if "exposure_jump" not in flags:
                flags.append("exposure_jump")
            exposure_jumps += 1
        prev_brightness = br

        nodes.append(
            NodesJsonNode(
                idx=idx,
                s_m=round(s_val, 4),
                x=round(x, 2),
                y=round(y, 2),
                heading=round(hdg, 2),
                t_sec=round(float(smp["t"]), 3),
                src_frame=int(smp["src_frame"]),
                flags=flags,
            )
        )

    gaps = [nodes[i].s_m - nodes[i - 1].s_m for i in range(1, len(nodes))]
    mean_sp = round(sum(gaps) / len(gaps), 4) if gaps else spacing_m
    max_gap = round(max(gaps), 4) if gaps else 0.0
    if max_gap > max_gap_warn_factor * spacing_m:
        warnings.append(
            f"max_gap_m={max_gap:.2f}m exceeds {max_gap_warn_factor}x spacing ({spacing_m}m)"
        )

    length_mismatch_pct = 0.0
    if sidecar_length_m and sidecar_length_m > 0:
        length_mismatch_pct = round(
            abs(length_m - sidecar_length_m) / sidecar_length_m * 100.0, 2
        )
        if length_mismatch_pct > 10.0:
            warnings.append(
                f"polyline length {length_m:.1f}m differs from sidecar {sidecar_length_m:.1f}m by {length_mismatch_pct:.1f}%"
            )

    qa = NodesJsonQA(
        node_count=len(nodes),
        mean_spacing_m=mean_sp,
        max_gap_m=max_gap,
        blur_dropped_pct=blur_dropped_pct,
        stationary_trimmed_sec=0.0,  # filled by caller
        exposure_jumps=exposure_jumps,
        length_mismatch_pct=length_mismatch_pct,
        warnings=warnings,
    )
    return SelectionResult(nodes=nodes, qa=qa)
