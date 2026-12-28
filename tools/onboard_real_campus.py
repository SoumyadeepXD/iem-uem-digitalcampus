"""Phase 8 Steps 4-7: Onboard real campus footage with schematic placeholder plans."""

from __future__ import annotations

import json
import math
import uuid
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw
from sqlmodel import Session, delete

from backend.db import get_engine, init_db
from backend.geometry import propose_links
from backend.graph import rebuild_graph
from backend.models import Building, Job, Level, Link, Node, PathRecord, Place, Setting
from backend.validate import validate_campus
from pipeline.analyze import probe_video
from pipeline.config import REPO_ROOT, load_config
from pipeline.geometry import total_len
from pipeline.naming import InvalidClipNameError, parse_clip_filename, select_latest_clips, sidecar_path_for
from pipeline.run import process_clip
from pipeline.sidecar import load_sidecar

DATA_DIR = REPO_ROOT / "data"
RAW_DIR = REPO_ROOT / "raw"


def _draw_schematic_plan(
    out_path: Path,
    w: int,
    h: int,
    title: str,
    polylines: list[tuple[str, list[list[float]]]],
    boxes: list[tuple[str, tuple[int, int, int, int]]] = (),
) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    is_outdoor = "outdoor" in out_path.stem
    bg = (30, 44, 34) if is_outdoor else (34, 38, 46)
    img = Image.new("RGB", (w, h), bg)
    draw = ImageDraw.Draw(img)

    for x in range(0, w, 100):
        draw.line([(x, 0), (x, h)], fill=(45, 52, 62), width=1)
    for y in range(0, h, 100):
        draw.line([(0, y), (w, y)], fill=(45, 52, 62), width=1)

    for name, (x1, y1, x2, y2) in boxes:
        draw.rectangle([x1, y1, x2, y2], fill=(80, 88, 104), outline=(200, 210, 220), width=3)
        draw.text((x1 + 16, y1 + 16), name, fill=(255, 255, 255))

    for pid, poly in polylines:
        if len(poly) >= 2:
            pts = [(int(p[0]), int(p[1])) for p in poly]
            draw.line(pts, fill=(85, 95, 110), width=26)
            draw.text((pts[0][0] + 6, pts[0][1] - 16), pid, fill=(180, 220, 255))

    draw.text((24, 20), title, fill=(230, 240, 250))
    img.save(out_path, format="PNG")


def _layout_polyline(
    path_id: str,
    zone: str,
    num: int,
    duration_sec: float,
    w: int,
    h: int,
    m_per_px: float,
) -> list[list[float]]:
    """Generate a clean, non-overlapping schematic polyline matching clip duration."""
    target_m = max(5.0, duration_sec * 1.0)
    target_px = target_m / m_per_px

    if zone == "block23":
        cx, cy = w * 0.5, h * 0.5
        if num == 1:
            # Left wing main
            dx = min(target_px, cx - 100)
            return [[cx, cy], [cx - dx, cy]]
        if num == 2:
            # Left wing secondary (L-shape up-left from junction near start)
            leg1 = min(target_px * 0.35, cy - 100)
            leg2 = min(target_px * 0.65, cx - 100)
            return [[cx - 80, cy], [cx - 80, cy - leg1], [cx - 80 - leg2, cy - leg1]]
        if num == 11:
            # Right wing main
            dx = min(target_px, w - cx - 100)
            return [[cx, cy], [cx + dx, cy]]
        if num == 12:
            # Right wing secondary (L-shape down-right from junction near start)
            leg1 = min(target_px * 0.35, h - cy - 100)
            leg2 = min(target_px * 0.65, w - cx - 100)
            return [[cx + 80, cy], [cx + 80, cy + leg1], [cx + 80 + leg2, cy + leg1]]
    elif zone == "block3":
        cx, cy = w * 0.5, h * 0.5
        if num == 1:
            dx = min(target_px, cx - 100)
            return [[cx, cy], [cx - dx, cy]]
        if num == 2:
            dy = min(target_px, cy - 100)
            return [[cx - 60, cy], [cx - 60, cy - dy]]
        if num == 3:
            dy = min(target_px, h - cy - 100)
            return [[cx - 120, cy], [cx - 120, cy + dy]]
        if num == 11:
            dx = min(target_px, w - cx - 100)
            return [[cx, cy], [cx + dx, cy]]
        if num == 12:
            dy = min(target_px, cy - 100)
            return [[cx + 60, cy], [cx + 60, cy - dy]]
    else:
        # block1
        sx, sy = 200.0, h * 0.5
        if num == 1:
            dx = min(target_px, w - sx - 100)
            return [[sx, sy], [sx + dx, sy]]
        if num == 2:
            dy = min(target_px, sy - 80)
            return [[sx + 100, sy], [sx + 100, sy - dy]]
        if num == 3:
            dy = min(target_px, h - sy - 80)
            return [[sx + 180, sy], [sx + 180, sy + dy]]
        if num == 4:
            dx = min(target_px, w - sx - 300)
            return [[sx + 260, sy], [sx + 260, sy - 120], [sx + 260 + dx, sy - 120]]

    return [[200.0, h * 0.5], [200.0 + min(target_px, w - 300), h * 0.5]]


def onboard_real_campus() -> None:
    cfg = load_config()
    engine = get_engine()
    init_db(engine)

    # 1. Define real campus levels
    levels_spec = [
        ("outdoor_na", "Campus Grounds (Placeholder)", "outdoor", "outdoor", "na", 0, 2000, 1400, 0.15),
        ("block1_g", "Block 1 — Ground", "floor", "block1", "g", 0, 1600, 900, 0.06),
        ("block1_f1", "Block 1 — Floor 1", "floor", "block1", "f1", 1, 1600, 900, 0.06),
        ("block1_f2", "Block 1 — Floor 2", "floor", "block1", "f2", 2, 1600, 900, 0.06),
        ("block1_f3", "Block 1 — Floor 3", "floor", "block1", "f3", 3, 1600, 900, 0.06),
        ("block1_f4", "Block 1 — Floor 4", "floor", "block1", "f4", 4, 1600, 900, 0.06),
        ("block23_g", "Block 2/3 — Ground", "floor", "block23", "g", 0, 2400, 1200, 0.15),
        ("block23_f1", "Block 2/3 — Floor 1", "floor", "block23", "f1", 1, 2400, 1200, 0.15),
        ("block23_f2", "Block 2/3 — Floor 2", "floor", "block23", "f2", 2, 2400, 1200, 0.15),
        ("block23_f3", "Block 2/3 — Floor 3", "floor", "block23", "f3", 3, 2400, 1200, 0.15),
        ("block23_f4", "Block 2/3 — Floor 4", "floor", "block23", "f4", 4, 2400, 1200, 0.15),
        ("block3_f5", "Block 3 — Floor 5 (Terrace)", "floor", "block3", "f5", 5, 2000, 1000, 0.10),
        ("block3_f6", "Block 3 — Floor 6 (Terrace)", "floor", "block3", "f6", 6, 2000, 1000, 0.10),
    ]
    lvl_lookup = {l[0]: l for l in levels_spec}

    # 2. Scan HD clips (>= 1280px)
    valid_mp4s: list[Path] = []
    for mp4 in sorted(RAW_DIR.rglob("*.mp4")):
        try:
            parse_clip_filename(mp4)
            valid_mp4s.append(mp4)
        except InvalidClipNameError:
            continue
    selected = select_latest_clips(valid_mp4s)

    hd_clips: list[tuple[str, Any, Path, float]] = []
    skipped_lowres: list[str] = []
    for pid, (parsed, clip_path) in sorted(selected.items()):
        info = probe_video(clip_path)
        if info["width"] < 1280:
            skipped_lowres.append(f"{pid} ({info['width']}x{info['height']})")
            continue
        hd_clips.append((pid, parsed, clip_path, float(info["duration_sec"])))

    print(f"Found {len(hd_clips)} HD clips (>=1280px), skipped {len(skipped_lowres)} low-res room clips.")

    # 3. Reset DB cleanly and insert levels + paths
    with Session(engine) as session:
        for model in (Node, Link, Place, Building, PathRecord, Level, Job, Setting):
            session.exec(delete(model))
        session.commit()

        for lid, name, kind, zone, fcode, order, w, h, m_px in levels_spec:
            session.add(
                Level(
                    id=lid,
                    name=name,
                    kind=kind,
                    zone=zone,
                    floor_code=fcode,
                    order=order,
                    plan_file=f"plans/{lid}.png",
                    plan_w=w,
                    plan_h=h,
                    m_per_px=m_px,
                )
            )
        session.commit()

    polys_by_level: dict[str, list[tuple[str, list[list[float]]]]] = {l[0]: [] for l in levels_spec}
    with Session(engine) as session:
        for pid, parsed, clip_path, dur in hd_clips:
            lvl_tuple = lvl_lookup[parsed.level_id]
            _, _, _, _, _, _, w, h, m_px = lvl_tuple
            sc = load_sidecar(sidecar_path_for(clip_path))
            poly = _layout_polyline(pid, parsed.zone, int(parsed.num), dur, w, h, m_px)
            polys_by_level[parsed.level_id].append((pid, poly))
            sp = float(sc.spacing_m or cfg["selection"]["spacing_m"]["indoor"])
            session.add(
                PathRecord(
                    id=pid,
                    zone=parsed.zone,
                    level_id=parsed.level_id,
                    floor_code=parsed.floor_code,
                    label_start=sc.start_label if "TODO" not in sc.start_label else f"{parsed.level_id} Start",
                    label_end=sc.end_label if "TODO" not in sc.end_label else f"{parsed.level_id} End",
                    polyline=poly,
                    length_m=round(total_len(poly, m_px), 4),
                    spacing_m=sp,
                    video_file=str(clip_path.relative_to(RAW_DIR)),
                    status="draft",
                )
            )
        session.commit()

    # Draw placeholder plans
    _draw_schematic_plan(
        DATA_DIR / "plans" / "outdoor_na.png",
        2000,
        1400,
        "Campus Grounds (Placeholder)",
        [],
        [("Block 1", (300, 400, 800, 900)), ("Block 2/3", (1050, 350, 1750, 950))],
    )
    for lid, name, _, _, _, _, w, h, _ in levels_spec[1:]:
        _draw_schematic_plan(DATA_DIR / "plans" / f"{lid}.png", w, h, name, polys_by_level[lid])

    # 4. Process all 38 HD clips
    for i, (pid, _, clip_path, _) in enumerate(hd_clips, 1):
        print(f"[{i}/{len(hd_clips)}] Processing {pid}...")
        res = process_clip(clip_path, engine=engine, data_dir=DATA_DIR, cfg=cfg)
        print(f"  -> v{res['version']} skipped={res['skipped']} nodes={res['qa'].get('node_count')}")

    # 5. Propose and confirm junctions on each level
    for lid, *_ in levels_spec[1:]:
        propose_links(lid, engine=engine, cfg=cfg)

    with Session(engine) as session:
        for lnk in session.exec(select(Link) if False else __import__("sqlmodel").select(Link)).all():
            lnk.status = "confirmed"
            session.add(lnk)

        # Stairs / Lift links between consecutive floors
        floor_chains = [
            [
                ("block1_g_path01", "block1_f1_path01", "Stairs to Floor 1"),
                ("block1_f1_path01", "block1_f2_path01", "Stairs to Floor 2"),
                ("block1_f2_path01", "block1_f3_path01", "Stairs to Floor 3"),
                ("block1_f3_path01", "block1_f4_path01", "Stairs to Floor 4"),
            ],
            [
                ("block23_g_path01", "block23_f1_path01", "Lift/Stairs to Floor 1"),
                ("block23_f1_path01", "block23_f2_path01", "Lift/Stairs to Floor 2"),
                ("block23_f2_path01", "block23_f3_path01", "Lift/Stairs to Floor 3"),
                ("block23_f3_path01", "block23_f4_path11", "Lift/Stairs to Floor 4"),
                ("block23_f4_path11", "block3_f5_path01", "Stairs to Floor 5 (Block 3)"),
                ("block3_f5_path01", "block3_f6_path01", "Stairs to Floor 6 (Block 3)"),
            ],
        ]
        for chain in floor_chains:
            for pa, pb, lbl in chain:
                session.add(
                    Link(
                        id=f"stairs_{pa}_{pb}",
                        kind="stairs",
                        path_a=pa,
                        s_a=0.0,
                        path_b=pb,
                        s_b=0.0,
                        status="confirmed",
                        label=lbl,
                    )
                )

        # Places on each floor
        for pid, parsed, _, _ in hd_clips:
            if parsed.num in ("01", "11"):
                p_rec = session.get(PathRecord, pid)
                if p_rec and p_rec.polyline:
                    session.add(
                        Place(
                            id=f"{parsed.level_id}-{parsed.num}",
                            name=f"{parsed.zone.upper()} {parsed.floor_code.upper()} ({'Right' if parsed.num == '11' else 'Main'})",
                            aliases=[],
                            category="hall",
                            tags=[parsed.zone, parsed.floor_code],
                            path_id=pid,
                            s_m=0.0,
                            level_id=parsed.level_id,
                            x=p_rec.polyline[0][0],
                            y=p_rec.polyline[0][1],
                            description=f"Auto-onboarded {pid}",
                        )
                    )

        # Buildings
        session.add(
            Building(
                id="block-1",
                name="Block 1",
                level_id="outdoor_na",
                polygon=[[300, 400], [800, 400], [800, 900], [300, 900]],
                entrance_link_ids=[],
                floors=["block1_g", "block1_f1", "block1_f2", "block1_f3", "block1_f4"],
                gallery=[],
            )
        )
        session.add(
            Building(
                id="block-23",
                name="Block 2 & 3",
                level_id="outdoor_na",
                polygon=[[1050, 350], [1750, 350], [1750, 950], [1050, 950]],
                entrance_link_ids=[],
                floors=["block23_g", "block23_f1", "block23_f2", "block23_f3", "block23_f4", "block3_f5", "block3_f6"],
                gallery=[],
            )
        )

        # Publish all processed paths
        for p_rec in session.exec(__import__("sqlmodel").select(PathRecord)).all():
            if p_rec.version > 0:
                p_rec.status = "published"
                session.add(p_rec)

        session.add(Setting(key="start_node", value="block23_g_path01:0000"))
        session.commit()

    rebuild_graph(engine=engine, cfg=cfg)
    report = validate_campus(engine=engine, data_dir=DATA_DIR)
    print(f"Validation ok={report.ok}, issues={len(report.issues)}, components={len(report.components)}, unreachable={report.unreachable_places}")
    for iss in report.issues[:10]:
        print(f"  ISSUE [{iss.kind}] {iss.message}")


if __name__ == "__main__":
    onboard_real_campus()
