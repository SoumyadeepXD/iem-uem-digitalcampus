"""Phase 8 step 3: Calibration preview on longest clip per (resolution, codec) group."""

from __future__ import annotations

import html
import json
import statistics
import subprocess
from collections import defaultdict
from pathlib import Path
from typing import Any

import cv2

from pipeline.analyze import analyze_clip
from pipeline.config import REPO_ROOT, load_config
from pipeline.distance import map_distances
from pipeline.naming import parse_clip_filename
from pipeline.select import select_frames


def _probe_group(path: Path) -> tuple[str, str, float]:
    cmd = [
        "ffprobe", "-v", "quiet", "-print_format", "json", "-show_format", "-show_streams", str(path),
    ]
    res = subprocess.run(cmd, capture_output=True, text=True, check=True)
    info = json.loads(res.stdout)
    vs = next(s for s in info["streams"] if s.get("codec_type") == "video")
    w, h = int(vs["width"]), int(vs["height"])
    codec = str(vs.get("codec_name", "unknown"))
    dur = float(vs.get("duration") or info.get("format", {}).get("duration") or 0.0)
    return f"{w}x{h}", codec, dur


def _svg_histogram(values: list[float], threshold: float, label: str, extra_thresh: float | None = None) -> str:
    if not values:
        return ""
    bins = 20
    lo, hi = min(values), max(values)
    if hi <= lo:
        hi = lo + 1.0
    # Clamp hi at 98th percentile for readability if there are extreme outliers
    s_vals = sorted(values)
    p98 = s_vals[min(len(s_vals) - 1, int(len(s_vals) * 0.98))]
    hi_plot = max(hi if hi <= p98 * 1.5 else p98, threshold * 1.5, (extra_thresh or 0) * 1.2)
    step = (hi_plot - lo) / bins
    counts = [0] * bins
    for v in values:
        b = min(bins - 1, max(0, int((v - lo) / step)))
        counts[b] += 1
    max_c = max(counts) or 1
    w, h = 420, 130
    bw = (w - 40) / bins
    bars = []
    for i, c in enumerate(counts):
        bh = int((c / max_c) * 85)
        x = 20 + i * bw
        y = 100 - bh
        bars.append(f'<rect x="{x:.1f}" y="{y}" width="{max(1.0, bw - 2):.1f}" height="{bh}" fill="#38bdf8" opacity="0.85" />')

    def _tx(val: float) -> float:
        return 20 + max(0.0, min(1.0, (val - lo) / (hi_plot - lo))) * (w - 40)

    t_x = _tx(threshold)
    lines = [
        f'<line x1="{t_x:.1f}" y1="10" x2="{t_x:.1f}" y2="105" stroke="#ef4444" stroke-width="2" />',
        f'<text x="{t_x + 3:.1f}" y="20" fill="#fca5a5" font-size="10">{html.escape(label)}={threshold:.1f}</text>',
    ]
    if extra_thresh is not None:
        ex = _tx(extra_thresh)
        lines.append(f'<line x1="{ex:.1f}" y1="10" x2="{ex:.1f}" y2="105" stroke="#f59e0b" stroke-width="2" stroke-dasharray="4 3" />')
        lines.append(f'<text x="{ex + 3:.1f}" y="32" fill="#fcd34d" font-size="10">eff={extra_thresh:.1f}</text>')

    return (
        f'<svg viewBox="0 0 {w} {h}" style="width:100%;max-width:460px;background:#18181b;border-radius:8px;border:1px solid #333;">'
        + "".join(bars)
        + "".join(lines)
        + f'<text x="20" y="120" fill="#a1a1aa" font-size="10">{lo:.1f}</text>'
        + f'<text x="{w - 55}" y="120" fill="#a1a1aa" font-size="10">{hi_plot:.1f}</text>'
        + "</svg>"
    )


def main() -> None:
    cfg = load_config()
    raw_dir = REPO_ROOT / "raw"
    cal_dir = raw_dir / "review" / "calibration"
    thumbs_root = cal_dir / "thumbs"
    work_root = REPO_ROOT / "data"

    clips = sorted(p for p in raw_dir.rglob("*.mp4") if "review" not in p.parts)
    groups: dict[tuple[str, str], list[tuple[Path, float]]] = defaultdict(list)
    for c in clips:
        res, codec, dur = _probe_group(c)
        groups[(res, codec)].append((c, dur))

    picked: list[tuple[tuple[str, str], Path, float]] = []
    for key in sorted(groups.keys()):
        best_path, best_dur = max(groups[key], key=lambda item: item[1])
        picked.append((key, best_path, best_dur))
    picked = picked[:4]

    print(f"Found {len(groups)} (resolution, codec) groups across {len(clips)} clips:")
    for key, arr in sorted(groups.items()):
        print(f"  Group {key}: {len(arr)} clips")

    for (res, codec), clip_path, dur in picked:
        parsed = parse_clip_filename(clip_path)
        clip_id = parsed.path_id
        print(f"\n=== Calibrating {clip_id} ({res}, {codec}, {dur:.2f}s) ===")

        analysis = analyze_clip(
            clip_path,
            path_id=f"cal_{clip_id}",
            cfg=cfg,
            data_dir=work_root,
            allow_low_res=True,
        )
        samples = analysis["samples"]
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
        sel_res.qa.stationary_trimmed_sec = dist_res.stationary_trimmed_sec

        # Export 20 evenly spaced selected frames
        nodes = sel_res.nodes
        n_count = len(nodes)
        if n_count <= 20:
            chosen_nodes = nodes
        else:
            idxs = [int(round(i * (n_count - 1) / 19)) for i in range(20)]
            chosen_nodes = [nodes[i] for i in idxs]

        tdir = thumbs_root / clip_id
        tdir.mkdir(parents=True, exist_ok=True)
        wanted_frames = {n.src_frame for n in chosen_nodes if n.src_frame is not None}

        cap = cv2.VideoCapture(str(clip_path))
        frame_images: dict[int, str] = {}
        f_idx = 0
        try:
            while wanted_frames:
                ok, frame = cap.read()
                if not ok:
                    break
                if f_idx in wanted_frames:
                    out_jpg = tdir / f"{f_idx:05d}.jpg"
                    h, w = frame.shape[:2]
                    tw = 480
                    th = max(1, round(h * (tw / w)))
                    resized = cv2.resize(frame, (tw, th), interpolation=cv2.INTER_AREA)
                    cv2.imwrite(str(out_jpg), resized, [cv2.IMWRITE_JPEG_QUALITY, 82])
                    frame_images[f_idx] = f"thumbs/{clip_id}/{out_jpg.name}"
                    wanted_frames.remove(f_idx)
                f_idx += 1
        finally:
            cap.release()

        smp_by_frame = {int(s["src_frame"]): s for s in samples}
        blurs = [float(s["blur"]) for s in samples]
        motions = [float(s["motion"]) for s in samples[1:]]
        med_blur = statistics.median(blurs) if blurs else 0.0
        med_motion = statistics.median(motions) if motions else 0.0
        moving_blurs = [
            float(samples[i]["blur"])
            for i, s_val in enumerate(dist_res.s_per_sample)
            if s_val is not None and dist_res.moving[i]
        ]
        blur_ref = statistics.median(moving_blurs) if moving_blurs else med_blur
        blur_eff = max(float(cfg["analysis"]["blur_abs_min"]), float(cfg["analysis"]["blur_rel_min"]) * blur_ref)
        gap_fill_cnt = sum(1 for n in nodes if "gap_fill" in n.flags)

        # Print metrics summary
        print(
            f"  node_count={sel_res.qa.node_count} mean_spacing={sel_res.qa.mean_spacing_m:.3f}m "
            f"max_gap={sel_res.qa.max_gap_m:.3f}m blur_dropped={sel_res.qa.blur_dropped_pct:.1f}% "
            f"trimmed={sel_res.qa.stationary_trimmed_sec:.2f}s exp_jumps={sel_res.qa.exposure_jumps} "
            f"gap_fill={gap_fill_cnt} med_blur={med_blur:.1f} blur_eff={blur_eff:.1f} med_motion={med_motion:.2f}"
        )
        print(f"  warnings={sel_res.qa.warnings}")

        # Build HTML
        blur_hist = _svg_histogram(blurs, float(cfg["analysis"]["blur_abs_min"]), "blur_abs_min", blur_eff)
        mot_hist = _svg_histogram(motions, float(cfg["analysis"]["motion_min"]), "motion_min")

        cards = []
        for n in chosen_nodes:
            smp = smp_by_frame.get(n.src_frame or -1, {})
            img_rel = frame_images.get(n.src_frame or -1, "")
            flags_str = ", ".join(n.flags) if n.flags else "ok"
            cards.append(
                f'<div style="border:1px solid #333;border-radius:8px;padding:8px;background:#18181b;">'
                f'<img src="{html.escape(img_rel)}" style="width:100%;border-radius:4px;" />'
                f'<div style="font-size:11px;margin-top:6px;color:#e4e4e7;">'
                f'<b>#{n.idx}</b> s={n.s_m:.2f}m t={n.t_sec}s (frame {n.src_frame})<br/>'
                f'blur={smp.get("blur", "?")} · mot={smp.get("motion", "?")} · br={smp.get("brightness", "?")}<br/>'
                f'flags: <span style="color:{"#fbbf24" if n.flags else "#4ade80"};">{html.escape(flags_str)}</span>'
                f'</div></div>'
            )

        html_doc = (
            "<!doctype html><html><head><meta charset='utf-8'>"
            f"<title>Calibration: {html.escape(clip_id)}</title></head>"
            "<body style='background:#09090b;color:#f4f4f5;font-family:system-ui;padding:20px;'>"
            f"<h1>Calibration: {html.escape(clip_id)} ({html.escape(res)}, {html.escape(codec)}, {dur:.1f}s)</h1>"
            "<table border='1' cellpadding='6' cellspacing='0' style='border-collapse:collapse;border-color:#333;font-size:13px;'>"
            "<tr><th>node_count</th><th>mean_spacing_m</th><th>max_gap_m</th><th>blur_dropped_pct</th>"
            "<th>stationary_trimmed_sec</th><th>exposure_jumps</th><th>gap_fill</th><th>med_blur (eff)</th><th>med_motion</th></tr>"
            f"<tr><td>{sel_res.qa.node_count}</td><td>{sel_res.qa.mean_spacing_m:.3f}</td>"
            f"<td>{sel_res.qa.max_gap_m:.3f}</td><td>{sel_res.qa.blur_dropped_pct:.1f}%</td>"
            f"<td>{sel_res.qa.stationary_trimmed_sec:.2f}s</td><td>{sel_res.qa.exposure_jumps}</td>"
            f"<td>{gap_fill_cnt}</td><td>{med_blur:.1f} ({blur_eff:.1f})</td><td>{med_motion:.2f}</td></tr>"
            "</table>"
            "<div style='display:grid;grid-template-columns:1fr 1fr;gap:16px;margin:16px 0;'>"
            f"<div><h3>Blur Histogram</h3>{blur_hist}</div>"
            f"<div><h3>Motion Histogram</h3>{mot_hist}</div>"
            "</div>"
            "<h2>20 Evenly Spaced Selected Frames</h2>"
            "<div style='display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:10px;'>"
            + "".join(cards)
            + "</div></body></html>"
        )
        out_html = cal_dir / f"{clip_id}.html"
        out_html.write_text(html_doc, encoding="utf-8")
        print(f"  HTML: {out_html}")


if __name__ == "__main__":
    main()
