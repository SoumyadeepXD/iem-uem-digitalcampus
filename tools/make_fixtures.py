"""Deterministic fixture campus generator (Section 9, Phase 0 Task 4)."""

from __future__ import annotations

import json
import math
import random
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw

from backend.schemas import NodesJson, NodesJsonNode, NodesJsonQA
from pipeline.config import REPO_ROOT, load_config
from pipeline.export import write_frame
from pipeline.geometry import heading_at, sample, total_len
from tools.fixture_renderer import render_perspective_frame

DATA_DIR = REPO_ROOT / "data" / "fixtures"


def _draw_plan_image(
    out_path: Path,
    w: int,
    h: int,
    title: str,
    buildings: list[tuple[str, tuple[int, int, int, int]]],
    polylines: list[tuple[str, list[list[float]]]],
) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    is_outdoor = "outdoor" in out_path.stem
    bg = (34, 48, 38) if is_outdoor else (36, 40, 48)
    img = Image.new("RGB", (w, h), bg)
    draw = ImageDraw.Draw(img)

    # Subtle grid
    grid_step = 100
    grid_col = (44, 60, 48) if is_outdoor else (46, 52, 62)
    for x in range(0, w, grid_step):
        draw.line([(x, 0), (x, h)], fill=grid_col, width=1)
    for y in range(0, h, grid_step):
        draw.line([(0, y), (w, y)], fill=grid_col, width=1)

    # Roads / corridors
    road_col = (70, 75, 82) if is_outdoor else (82, 88, 98)
    road_w = 34 if is_outdoor else 44
    for _, poly in polylines:
        pts = [(int(p[0]), int(p[1])) for p in poly]
        if len(pts) >= 2:
            draw.line(pts, fill=road_col, width=road_w)

    # Buildings (outdoor) or room outlines (indoor)
    for name, (x1, y1, x2, y2) in buildings:
        draw.rectangle([x1, y1, x2, y2], fill=(88, 96, 112), outline=(210, 215, 225), width=4)
        draw.text((x1 + 20, y1 + 20), name, fill=(255, 255, 255))

    draw.text((24, 20), title, fill=(220, 230, 240))
    img.save(out_path, format="PNG")


def _generate_nodes_for_path(
    path_id: str,
    level_id: str,
    polyline: list[list[float]],
    m_per_px: float,
    spacing_m: float,
    version: int,
    frames_dir: Path,
    cfg: dict[str, Any],
) -> tuple[NodesJson, float]:
    length_m = total_len(polyline, m_per_px)
    k_count = math.ceil(length_m / spacing_m)
    targets = [min(k * spacing_m, length_m) for k in range(k_count)]
    if not targets or abs(targets[-1] - length_m) > 1e-6:
        targets.append(length_m)

    nodes: list[NodesJsonNode] = []
    last_heading = 0.0
    for idx, s_m in enumerate(targets):
        x, y = sample(polyline, s_m, m_per_px)
        hdg = heading_at(polyline, s_m, m_per_px, fallback=last_heading)
        last_heading = hdg
        nodes.append(
            NodesJsonNode(
                idx=idx,
                s_m=round(s_m, 4),
                x=round(x, 2),
                y=round(y, 2),
                heading=round(hdg, 2),
                t_sec=round(s_m / 1.3, 2),
                src_frame=idx * 15,
                flags=[],
            )
        )
        img = render_perspective_frame(
            path_id=path_id,
            level_id=level_id,
            s_m=s_m,
            length_m=length_m,
            heading=hdg,
            idx=idx,
        )
        write_frame(img, frames_dir / f"{idx:04d}.webp", cfg=cfg, source_width=img.width)

    min_src_w = int(cfg["export"]["tiers"]["move"].get("min_source_width", 1100))
    tiers = ["t", "m", "f"] if 1280 >= min_src_w else ["t", "f"]
    gaps = [nodes[i].s_m - nodes[i - 1].s_m for i in range(1, len(nodes))]
    mean_sp = sum(gaps) / len(gaps) if gaps else spacing_m
    max_gap = max(gaps) if gaps else 0.0

    nj = NodesJson(
        path_id=path_id,
        version=version,
        spacing_m=spacing_m,
        length_m=round(length_m, 4),
        source="fixture",
        nodes=nodes,
        qa=NodesJsonQA(
            node_count=len(nodes),
            mean_spacing_m=round(mean_sp, 4),
            max_gap_m=round(max_gap, 4),
            tiers=tiers,
        ),
    )
    return nj, length_m


def generate_fixtures(data_dir: Path = DATA_DIR) -> Path:
    random.seed(42)
    cfg = load_config()
    sp_outdoor = float(cfg["selection"]["spacing_m"]["outdoor"])
    sp_indoor = float(cfg["selection"]["spacing_m"]["indoor"])

    levels = [
        {
            "id": "outdoor_na",
            "name": "Campus Grounds",
            "kind": "outdoor",
            "zone": "outdoor",
            "floor_code": "na",
            "order": 0,
            "plan_file": "plans/outdoor_na.png",
            "plan_w": 3000,
            "plan_h": 2000,
            "m_per_px": 0.15,
            "tiles_max_zoom": None,
            "georef": None,
        },
        {
            "id": "blockA_g",
            "name": "Block A — Ground Floor",
            "kind": "floor",
            "zone": "blockA",
            "floor_code": "g",
            "order": 0,
            "plan_file": "plans/blockA_g.png",
            "plan_w": 1200,
            "plan_h": 800,
            "m_per_px": 0.05,
            "tiles_max_zoom": None,
            "georef": None,
        },
        {
            "id": "blockA_f1",
            "name": "Block A — Floor 1",
            "kind": "floor",
            "zone": "blockA",
            "floor_code": "f1",
            "order": 1,
            "plan_file": "plans/blockA_f1.png",
            "plan_w": 1200,
            "plan_h": 800,
            "m_per_px": 0.05,
            "tiles_max_zoom": None,
            "georef": None,
        },
        {
            "id": "library_g",
            "name": "Library — Ground Floor",
            "kind": "floor",
            "zone": "library",
            "floor_code": "g",
            "order": 0,
            "plan_file": "plans/library_g.png",
            "plan_w": 1000,
            "plan_h": 700,
            "m_per_px": 0.05,
            "tiles_max_zoom": None,
            "georef": None,
        },
    ]
    level_map = {lvl["id"]: lvl for lvl in levels}

    paths_spec = [
        ("outdoor_na_path01", "outdoor", "outdoor_na", "na", "West Gate", "East Gate", [[200, 900], [2800, 900]], None),
        ("outdoor_na_path01_rev", "outdoor", "outdoor_na", "na", "East Gate", "West Gate", [[2800, 900], [200, 900]], "outdoor_na_path01"),
        ("outdoor_na_path02", "outdoor", "outdoor_na", "na", "North Avenue", "South Avenue", [[1250, 200], [1250, 1800]], None),
        ("outdoor_na_path03", "outdoor", "outdoor_na", "na", "West Gate", "South Avenue", [[200, 900], [200, 1800], [1250, 1800]], None),
        ("outdoor_na_path04", "outdoor", "outdoor_na", "na", "Main Road", "Block A Entrance", [[700, 900], [700, 720]], None),
        ("outdoor_na_path05", "outdoor", "outdoor_na", "na", "Main Road", "Library Entrance", [[1800, 900], [1800, 720]], None),
        ("blockA_g_path01", "blockA", "blockA_g", "g", "Block A Entrance", "East Wing", [[100, 400], [1100, 400]], None),
        ("blockA_g_path01_rev", "blockA", "blockA_g", "g", "East Wing", "Block A Entrance", [[1100, 400], [100, 400]], "blockA_g_path01"),
        ("blockA_g_path02", "blockA", "blockA_g", "g", "Main Corridor", "Stairwell", [[600, 400], [600, 100]], None),
        ("blockA_f1_path01", "blockA", "blockA_f1", "f1", "Stairwell", "Seminar Hall", [[600, 100], [600, 400], [1100, 400]], None),
        ("library_g_path01", "library", "library_g", "g", "Library Entrance", "Reading Room", [[100, 350], [900, 350]], None),
    ]

    # Draw plan PNGs
    _draw_plan_image(
        data_dir / "plans" / "outdoor_na.png",
        3000,
        2000,
        "Campus Grounds (outdoor_na)",
        [("Block A", (400, 300, 1000, 700)), ("Library", (1500, 300, 2100, 700))],
        [(p[0], p[6]) for p in paths_spec if p[2] == "outdoor_na" and not p[7]],
    )
    _draw_plan_image(
        data_dir / "plans" / "blockA_g.png",
        1200,
        800,
        "Block A Ground (blockA_g)",
        [("Lab 101", (640, 180, 900, 340))],
        [(p[0], p[6]) for p in paths_spec if p[2] == "blockA_g" and not p[7]],
    )
    _draw_plan_image(
        data_dir / "plans" / "blockA_f1.png",
        1200,
        800,
        "Block A Floor 1 (blockA_f1)",
        [("Seminar Hall", (850, 150, 1140, 340))],
        [(p[0], p[6]) for p in paths_spec if p[2] == "blockA_f1"],
    )
    _draw_plan_image(
        data_dir / "plans" / "library_g.png",
        1000,
        700,
        "Library Ground (library_g)",
        [("Reading Hall", (300, 100, 750, 290))],
        [(p[0], p[6]) for p in paths_spec if p[2] == "library_g"],
    )

    path_records: list[dict[str, Any]] = []
    for pid, zone, lvl_id, floor_code, l_start, l_end, poly, rev_of in paths_spec:
        lvl = level_map[lvl_id]
        sp = sp_outdoor if lvl["kind"] == "outdoor" else sp_indoor
        version = 1
        frames_dir = data_dir / "frames" / pid / f"v{version}"
        nodes_json, length_m = _generate_nodes_for_path(
            path_id=pid,
            level_id=lvl_id,
            polyline=poly,
            m_per_px=lvl["m_per_px"],
            spacing_m=sp,
            version=version,
            frames_dir=frames_dir,
            cfg=cfg,
        )
        nj_path = data_dir / "paths" / pid / "nodes.json"
        nj_path.parent.mkdir(parents=True, exist_ok=True)
        nj_path.write_text(nodes_json.model_dump_json(indent=2), encoding="utf-8")

        path_records.append(
            {
                "id": pid,
                "zone": zone,
                "level_id": lvl_id,
                "floor_code": floor_code,
                "label_start": l_start,
                "label_end": l_end,
                "polyline": poly,
                "length_m": round(length_m, 4),
                "anchors": [],
                "spacing_m": sp,
                "reverse_of": rev_of,
                "video_file": None,
                "version": version,
                "status": "published",
                "params": {},
                "qa": nodes_json.qa.model_dump(),
                "qa": nodes_json.qa.model_dump(),
            }
        )

    links = [
        {"id": "link_j_p01_p02", "kind": "junction", "path_a": "outdoor_na_path01", "s_a": 157.5, "path_b": "outdoor_na_path02", "s_b": 105.0, "status": "confirmed", "label": "Central Crossing"},
        {"id": "link_j_p01_p04", "kind": "junction", "path_a": "outdoor_na_path01", "s_a": 75.0, "path_b": "outdoor_na_path04", "s_b": 0.0, "status": "confirmed", "label": "Block A Turnoff"},
        {"id": "link_j_p01_p05", "kind": "junction", "path_a": "outdoor_na_path01", "s_a": 240.0, "path_b": "outdoor_na_path05", "s_b": 0.0, "status": "confirmed", "label": "Library Turnoff"},
        {"id": "link_j_p02_p03", "kind": "junction", "path_a": "outdoor_na_path02", "s_a": 240.0, "path_b": "outdoor_na_path03", "s_b": 292.5, "status": "confirmed", "label": "South Junction"},
        {"id": "link_j_bag_01_02", "kind": "junction", "path_a": "blockA_g_path01", "s_a": 25.0, "path_b": "blockA_g_path02", "s_b": 0.0, "status": "confirmed", "label": "Corridor Junction"},
        {"id": "link_e_blockA", "kind": "entrance", "path_a": "outdoor_na_path04", "s_a": 27.0, "path_b": "blockA_g_path01", "s_b": 0.0, "status": "confirmed", "label": "Enter Block A"},
        {"id": "link_e_library", "kind": "entrance", "path_a": "outdoor_na_path05", "s_a": 27.0, "path_b": "library_g_path01", "s_b": 0.0, "status": "confirmed", "label": "Enter Library"},
        {"id": "link_s_blockA", "kind": "stairs", "path_a": "blockA_g_path02", "s_a": 15.0, "path_b": "blockA_f1_path01", "s_b": 0.0, "status": "confirmed", "label": "Stairs to Floor 1"},
    ]

    def _place(pid: str, name: str, cat: str, path_id: str, s_m: float, lvl_id: str, desc: str) -> dict[str, Any]:
        poly = next(p[6] for p in paths_spec if p[0] == path_id)
        m_px = level_map[lvl_id]["m_per_px"]
        x, y = sample(poly, s_m, m_px)
        return {
            "id": pid,
            "name": name,
            "aliases": [],
            "category": cat,
            "tags": [],
            "path_id": path_id,
            "s_m": s_m,
            "level_id": lvl_id,
            "x": round(x, 2),
            "y": round(y, 2),
            "description": desc,
        }

    places = [
        _place("central-crossing", "Central Crossing", "landmark", "outdoor_na_path01", 157.5, "outdoor_na", "Main campus crossroads."),
        _place("block-a-entrance", "Block A Entrance", "entrance", "outdoor_na_path04", 27.0, "outdoor_na", "Main entrance to Block A."),
        _place("library", "Library", "building", "library_g_path01", 20.0, "library_g", "Central campus library."),
        _place("block-a-lab-101", "Block A Lab 101", "lab", "blockA_g_path02", 8.0, "blockA_g", "Ground floor teaching lab."),
        _place("block-a-seminar-hall", "Block A Seminar Hall", "hall", "blockA_f1_path01", 35.0, "blockA_f1", "First floor seminar hall."),
    ]

    buildings = [
        {
            "id": "block-a",
            "name": "Block A",
            "level_id": "outdoor_na",
            "polygon": [[400, 300], [1000, 300], [1000, 700], [400, 700]],
            "entrance_link_ids": ["link_e_blockA"],
            "floors": ["blockA_g", "blockA_f1"],
            "gallery": [],
        },
        {
            "id": "library",
            "name": "Library",
            "level_id": "outdoor_na",
            "polygon": [[1500, 300], [2100, 300], [2100, 700], [1500, 700]],
            "entrance_link_ids": ["link_e_library"],
            "floors": ["library_g"],
            "gallery": [],
        },
    ]

    seed_data = {
        "levels": levels,
        "paths": path_records,
        "links": links,
        "places": places,
        "buildings": buildings,
        "settings": {"start_node": "outdoor_na_path01:0000"},
    }
    seed_path = data_dir / "seed" / "campus_seed.json"
    seed_path.parent.mkdir(parents=True, exist_ok=True)
    seed_path.write_text(json.dumps(seed_data, indent=2), encoding="utf-8")
    return seed_path


if __name__ == "__main__":
    out = generate_fixtures()
    print(f"Generated fixtures and seed at {out}")
