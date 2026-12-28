"""Phase 8 calibration sweep across all 66 clips + block23_f4_path11 gap & backtrack investigation."""

from __future__ import annotations

import csv
import html
import statistics
from pathlib import Path
from typing import Any

import cv2
import numpy as np

from pipeline.analyze import analyze_clip
from pipeline.config import REPO_ROOT, load_config
from pipeline.distance import map_distances
from pipeline.naming import parse_clip_filename
from pipeline.select import select_frames


def _dhash_64(bgr: np.ndarray) -> int:
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    small = cv2.resize(gray, (9, 8), interpolation=cv2.INTER_AREA)
    diff = small[:, 1:] > small[:, :-1]
    val = 0
    for bit in diff.flatten():
        val = (val << 1) | int(bit)
    return val


def detect_backtrack(clip_path: Path, interval_sec: float = 1.0) -> tuple[bool, list[str]]:
    """Sample clip every interval_sec via frame seek; flag if >=4s sequence matches an earlier >=8s away."""
    cap = cv2.VideoCapture(str(clip_path))
    if not cap.isOpened():
        return False, []
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT)) or 0
    dur = total_frames / fps if fps > 0 else 0.0
    if dur < 12.0:
        cap.release()
        return False, []

    step_frames = max(1, int(round(fps * interval_sec)))
    samples: list[tuple[float, int]] = []
    fidx = 0
    try:
        while fidx < total_frames:
            cap.set(cv2.CAP_PROP_POS_FRAMES, fidx)
            ok, frame = cap.read()
            if not ok:
                break
            samples.append((fidx / fps, _dhash_64(frame)))
            fidx += step_frames
    finally:
        cap.release()

    n = len(samples)
    hits: list[str] = []
    # Check 4-second runs matching >= 8s apart (either forward or reversed)
    run_len = 4
    if n >= run_len + 8:
        for i in range(n - run_len):
            for j in range(i + 8, n - run_len + 1):
                fwd = all((samples[i + k][1] ^ samples[j + k][1]).bit_count() <= 10 for k in range(run_len))
                rev = all((samples[i + k][1] ^ samples[j + run_len - 1 - k][1]).bit_count() <= 10 for k in range(run_len))
                if fwd or rev:
                    kind = "reverse" if rev else "repeat"
                    hits.append(f"{kind} t={samples[i][0]:.0f}s vs t={samples[j][0]:.0f}s")
                    break
            if len(hits) >= 3:
                break
    return len(hits) > 0, hits


def _investigate_f4_path11(
    clip_path: Path,
    analysis: dict[str, Any],
    dist_res: Any,
    sel_res: Any,
    cfg: dict[str, Any],
    cal_dir: Path,
    backtrack_hits: list[str],
) -> None:
    samples = analysis["samples"]
    nodes = sel_res.nodes
    acfg = cfg["analysis"]
    b_min = float(acfg["brightness_min"])
    b_max = float(acfg["brightness_max"])
    moving_blurs = [
        float(samples[i]["blur"])
        for i, s_val in enumerate(dist_res.s_per_sample)
        if s_val is not None and dist_res.moving[i]
    ]
    blur_ref = statistics.median(moving_blurs) if moving_blurs else 1.0
    blur_eff = max(float(acfg["blur_abs_min"]), float(acfg["blur_rel_min"]) * blur_ref)

    gaps = []
    for i in range(1, len(nodes)):
        na, nb = nodes[i - 1], nodes[i]
        gap_m = nb.s_m - na.s_m
        gaps.append((gap_m, na, nb))
    gaps.sort(key=lambda x: x[0], reverse=True)
    top5 = gaps[:5]

    print("\n=== block23_f4_path11: 5 Largest Gaps ===")
    gap_rows_html: list[str] = []
    for rank, (gap_m, na, nb) in enumerate(top5, start=1):
        mid_smps = [
            (i, s)
            for i, s in enumerate(samples)
            if (na.t_sec or 0) < float(s["t"]) < (nb.t_sec or 0)
        ]
        causes = []
        if any(float(s["blur"]) < blur_eff for _, s in mid_smps):
            causes.append("blur run")
        if any(not dist_res.moving[i] for i, _ in mid_smps):
            causes.append("pause")
        if any(not (b_min <= float(s["brightness"]) <= b_max) for _, s in mid_smps):
            causes.append("brightness")
        cause_str = " + ".join(causes) if causes else "sparse samples"
        print(
            f"  #{rank}: gap={gap_m:.3f}m | t={na.t_sec:.2f}s..{nb.t_sec:.2f}s | "
            f"s={na.s_m:.2f}m..{nb.s_m:.2f}m | samples_between={len(mid_smps)} | cause={cause_str}"
        )
        gap_rows_html.append(
            f"<tr><td>#{rank}</td><td>{gap_m:.3f} m</td><td>{na.t_sec:.2f}s – {nb.t_sec:.2f}s</td>"
            f"<td>{na.s_m:.2f}m – {nb.s_m:.2f}m</td><td>{len(mid_smps)}</td><td>{html.escape(cause_str)}</td></tr>"
        )

    # Export frames around the largest gap
    _, g_a, g_b = top5[0]
    t_lo = max(0.0, (g_a.t_sec or 0.0) - 1.5)
    t_hi = (g_b.t_sec or 0.0) + 1.5
    win_samples = [
        (i, s) for i, s in enumerate(samples) if t_lo <= float(s["t"]) <= t_hi
    ]
    chosen_frames = {n.src_frame for n in nodes}

    tdir = cal_dir / "thumbs" / "gaps_f4_path11"
    tdir.mkdir(parents=True, exist_ok=True)
    wanted = {int(s["src_frame"]) for _, s in win_samples}
    cap = cv2.VideoCapture(str(clip_path))
    img_map: dict[int, str] = {}
    fidx = 0
    try:
        while wanted:
            ok, frame = cap.read()
            if not ok:
                break
            if fidx in wanted:
                out_jpg = tdir / f"{fidx:05d}.jpg"
                h, w = frame.shape[:2]
                tw = 360
                th = max(1, round(h * (tw / w)))
                cv2.imwrite(str(out_jpg), cv2.resize(frame, (tw, th)), [cv2.IMWRITE_JPEG_QUALITY, 80])
                img_map[fidx] = f"thumbs/gaps_f4_path11/{out_jpg.name}"
                wanted.remove(fidx)
            fidx += 1
    finally:
        cap.release()

    cards = []
    for i, s in win_samples:
        sf = int(s["src_frame"])
        is_chosen = sf in chosen_frames
        is_blur = float(s["blur"]) < blur_eff
        is_stat = not dist_res.moving[i]
        tag = "CHOSEN" if is_chosen else ("LOW BLUR" if is_blur else ("STATIONARY" if is_stat else "skipped"))
        col = "#22c55e" if is_chosen else ("#ef4444" if is_blur else "#a1a1aa")
        cards.append(
            f'<div style="border:2px solid {col};border-radius:8px;padding:6px;background:#18181b;">'
            f'<img src="{html.escape(img_map.get(sf, ""))}" style="width:100%;border-radius:4px;" />'
            f'<div style="font-size:11px;margin-top:4px;">'
            f'<b style="color:{col};">{tag}</b> · t={s["t"]}s (f={sf})<br/>'
            f'blur={s["blur"]} (eff={blur_eff:.1f}) · mot={s["motion"]} · br={s["brightness"]}'
            f'</div></div>'
        )

    bt_html = (
        f"<p style='color:#fbbf24;'><b>Backtrack/turnaround detected:</b> {html.escape('; '.join(backtrack_hits))}</p>"
        if backtrack_hits
        else "<p style='color:#4ade80;'><b>Backtrack/turnaround check:</b> None detected.</p>"
    )

    out_html = cal_dir / "gaps_f4_path11.html"
    out_html.write_text(
        "<!doctype html><html><head><meta charset='utf-8'><title>block23_f4_path11 Gaps</title></head>"
        "<body style='background:#09090b;color:#f4f4f5;font-family:system-ui;padding:20px;'>"
        "<h1>block23_f4_path11 — 5 Largest Gaps & Backtrack Check</h1>"
        + bt_html
        + "<table border='1' cellpadding='6' cellspacing='0' style='border-collapse:collapse;border-color:#333;font-size:13px;margin-bottom:16px;'>"
        "<tr><th>Rank</th><th>Gap</th><th>Time</th><th>Dummy s_m</th><th>Samples</th><th>Cause</th></tr>"
        + "".join(gap_rows_html)
        + "</table>"
        f"<h2>Frames Around Largest Gap ({g_a.t_sec:.2f}s – {g_b.t_sec:.2f}s)</h2>"
        "<div style='display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px;'>"
        + "".join(cards)
        + "</div></body></html>",
        encoding="utf-8",
    )
    print(f"  Wrote {out_html}")
    print(f"  Backtrack hits: {backtrack_hits}")


def main() -> None:
    load_config.cache_clear()
    cfg = load_config()
    raw_dir = REPO_ROOT / "raw"
    cal_dir = raw_dir / "review" / "calibration"
    cal_dir.mkdir(parents=True, exist_ok=True)
    work_root = REPO_ROOT / "data"

    clips = sorted(p for p in raw_dir.rglob("*.mp4") if "review" not in p.parts)
    rows: list[dict[str, Any]] = []

    for clip_path in clips:
        parsed = parse_clip_filename(clip_path)
        clip_id = parsed.path_id
        analysis = analyze_clip(
            clip_path,
            path_id=f"cal_{clip_id}",
            cfg=cfg,
            data_dir=work_root,
            allow_low_res=True,
        )
        samples = analysis["samples"]
        dur = float(analysis["duration_sec"])
        res_str = f"{analysis['width']}x{analysis['height']}"
        m_per_px = 0.05
        length_m = max(1.0, dur * 1.0)
        dummy_poly = [[0.0, 0.0], [length_m / m_per_px, 0.0]]
        spacing_m = float(cfg["selection"]["spacing_m"]["indoor"])

        dist_res = map_distances(samples, dummy_poly, m_per_px, cfg=cfg)
        sel_res = select_frames(
            samples=samples,
            s_per_sample=dist_res.s_per_sample,
            moving=dist_res.moving,
            polyline=dummy_poly,
            m_per_px=m_per_px,
            spacing_m=spacing_m,
            cfg=cfg,
        )
        gap_fill_cnt = sum(1 for n in sel_res.nodes if "gap_fill" in n.flags)
        bt_suspected, bt_hits = detect_backtrack(clip_path)

        if clip_id == "block23_f4_path11":
            _investigate_f4_path11(clip_path, analysis, dist_res, sel_res, cfg, cal_dir, bt_hits)

        warn_gap = sel_res.qa.max_gap_m > 1.5 * spacing_m
        warn_blur = sel_res.qa.blur_dropped_pct > 10.0
        warn_gf = (gap_fill_cnt / max(1, sel_res.qa.node_count)) > 0.05
        flagged = warn_gap or warn_blur or warn_gf or bt_suspected

        rows.append({
            "clip": clip_id,
            "resolution": res_str,
            "duration": round(dur, 2),
            "node_count": sel_res.qa.node_count,
            "blur_dropped_pct": sel_res.qa.blur_dropped_pct,
            "gap_fill": gap_fill_cnt,
            "max_gap_m": round(sel_res.qa.max_gap_m, 3),
            "exposure_jumps": sel_res.qa.exposure_jumps,
            "stationary_trimmed_sec": dist_res.stationary_trimmed_sec,
            "backtrack_suspected": "yes" if bt_suspected else "no",
            "_flagged": flagged,
            "_severity": (int(warn_gap) + int(warn_blur) + int(warn_gf) + int(bt_suspected), sel_res.qa.max_gap_m),
        })

    rows.sort(key=lambda r: r["_severity"], reverse=True)

    sum_csv = cal_dir / "summary.csv"
    cols = [
        "clip", "resolution", "duration", "node_count", "blur_dropped_pct",
        "gap_fill", "max_gap_m", "exposure_jumps", "stationary_trimmed_sec", "backtrack_suspected",
    ]
    with sum_csv.open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=cols)
        w.writeheader()
        for r in rows:
            w.writerow({k: r[k] for k in cols})

    html_rows = []
    for r in rows:
        bg = "background:#451a03;" if r["_flagged"] else ""
        cells = "".join(f"<td>{html.escape(str(r[k]))}</td>" for k in cols)
        html_rows.append(f"<tr style='{bg}'>{cells}</tr>")

    sum_html = cal_dir / "summary.html"
    sum_html.write_text(
        "<!doctype html><html><head><meta charset='utf-8'><title>Calibration Summary (66 clips)</title></head>"
        "<body style='background:#09090b;color:#f4f4f5;font-family:system-ui;padding:20px;'>"
        "<h1>Calibration Summary (66 clips, blur_abs_min=60, blur_rel_min=0.35, motion_min=1.5)</h1>"
        "<p style='font-size:13px;color:#a1a1aa;'>Highlighted rows: max_gap_m &gt; 0.90m, blur_dropped_pct &gt; 10%, gap_fill &gt; 5% of nodes, or backtrack_suspected.</p>"
        "<table border='1' cellpadding='6' cellspacing='0' style='border-collapse:collapse;border-color:#333;font-size:12px;'>"
        "<tr>" + "".join(f"<th>{c}</th>" for c in cols) + "</tr>"
        + "".join(html_rows)
        + "</table></body></html>",
        encoding="utf-8",
    )
    print(f"\nWrote {sum_csv} and {sum_html} ({sum(1 for r in rows if r['_flagged'])}/{len(rows)} highlighted)")


if __name__ == "__main__":
    main()
