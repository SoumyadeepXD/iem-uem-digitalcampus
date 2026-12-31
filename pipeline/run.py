"""End-to-end clip processing pipeline (Phases 4 & 10)."""

from __future__ import annotations

import argparse
import json
import uuid
from pathlib import Path
from typing import Any, Callable, Literal, Optional

from sqlalchemy import Engine
from sqlmodel import Session, select

from backend.db import get_engine, init_db
from backend.graph import rebuild_graph
from backend.ingest import ingest_path
from backend.models import Level, Link, PathRecord
from backend.validate import validate_campus
from pipeline.analyze import analyze_clip
from pipeline.config import REPO_ROOT, load_config
from pipeline.distance import map_distances
from pipeline.export import cleanup_old_versions, export_path_frames
from pipeline.geometry import project, total_len
from pipeline.naming import parse_clip_filename, sidecar_path_for
from pipeline.select import select_frames
from pipeline.sidecar import SidecarData, load_sidecar

ProgressCallback = Callable[[float, str], None]


def _propose_sidecar_junction_hints(
    session: Session,
    path_rec: PathRecord,
    sidecar: SidecarData,
    samples: list[dict[str, Any]],
    s_per_sample: list[Optional[float]],
    m_per_px: float,
    dedupe_m: float,
    warnings: list[str],
) -> list[Link]:
    created: list[Link] = []
    if not sidecar.junctions:
        return created

    from pipeline.geometry import sample as sample_poly

    existing = list(session.exec(select(Link).where(Link.kind == "junction")).all())
    for hint in sidecar.junctions:
        target = session.get(PathRecord, hint.links_to)
        if target is None or len(target.polyline) < 2:
            warnings.append(f"junction hint target '{hint.links_to}' not found or has no polyline")
            continue

        valid_pairs = [
            (float(samples[i]["t"]), float(s_val))
            for i, s_val in enumerate(s_per_sample)
            if s_val is not None
        ]
        if not valid_pairs:
            continue
        _, s_a = min(valid_pairs, key=lambda item: abs(item[0] - hint.time_sec))
        pt = sample_poly(path_rec.polyline, s_a, m_per_px)
        proj = project(target.polyline, pt, m_per_px)
        if proj.distance > 5.0:
            warnings.append(
                f"junction hint to {target.id} at t={hint.time_sec}s is {proj.distance:.1f}m (>5m) away"
            )
            continue

        s_b = round(proj.s, 3)
        s_a_r = round(s_a, 3)
        dup = any(
            (l.path_a == path_rec.id and l.path_b == target.id and abs(l.s_a - s_a_r) <= dedupe_m and abs(l.s_b - s_b) <= dedupe_m)
            or (l.path_a == target.id and l.path_b == path_rec.id and abs(l.s_a - s_b) <= dedupe_m and abs(l.s_b - s_a_r) <= dedupe_m)
            for l in existing + created
        )
        if dup:
            continue

        lnk = Link(
            id=f"hint_{uuid.uuid4().hex[:10]}",
            kind="junction",
            path_a=path_rec.id,
            s_a=s_a_r,
            path_b=target.id,
            s_b=s_b,
            status="proposed",
            label=None,
        )
        session.add(lnk)
        created.append(lnk)

    return created


def default_spacing_for_path(
    level_kind: str,
    path_num_str: str,
    cfg: dict[str, Any],
) -> float:
    sel_cfg = cfg["selection"]
    sp_cfg = sel_cfg["spacing_m"]
    if level_kind == "outdoor":
        return float(sp_cfg["outdoor"])
    room_min_nn = int(sel_cfg.get("room_path_min_nn", 21))
    if int(path_num_str) >= room_min_nn:
        return float(sp_cfg["room"])
    return float(sp_cfg["indoor"])


def process_clip(
    clip_path: str | Path,
    spacing_override: Optional[float] = None,
    reprocess: bool = False,
    from_step: Literal["analyze", "distance", "select"] = "analyze",
    engine: Engine | None = None,
    data_dir: Path | None = None,
    cfg: dict[str, Any] | None = None,
    on_progress: Optional[ProgressCallback] = None,
) -> dict[str, Any]:
    """Run full pipeline for a single clip idempotently."""
    if cfg is None:
        cfg = load_config()
    if data_dir is None:
        data_dir = REPO_ROOT / "data"
    if engine is None:
        engine = get_engine()
    init_db(engine)

    clip = Path(clip_path)
    parsed = parse_clip_filename(clip)
    sc_path = sidecar_path_for(clip)
    sidecar = load_sidecar(sc_path)

    with Session(engine) as session:
        level = session.get(Level, parsed.level_id)
        if level is None:
            raise ValueError(f"Level '{parsed.level_id}' not found in DB")
        if level.m_per_px is None or level.m_per_px <= 0:
            raise ValueError(f"Level '{parsed.level_id}' is not calibrated (m_per_px missing)")
        m_per_px = float(level.m_per_px)

        path_rec = session.get(PathRecord, parsed.path_id)
        if path_rec is None:
            raise ValueError(f"PathRecord '{parsed.path_id}' not found in DB")
        if len(path_rec.polyline) < 2:
            raise ValueError(f"Path '{parsed.path_id}' has no polyline drawn")

        cur_version = path_rec.version
        nj_file = data_dir / "paths" / parsed.path_id / "nodes.json"
        frames_dir = data_dir / "frames" / parsed.path_id / f"v{cur_version}"
        analysis_file = data_dir / "work" / parsed.path_id / "analysis.json"

        if from_step in ("select", "distance") and analysis_file.exists():
            analysis = json.loads(analysis_file.read_text(encoding="utf-8"))
        else:
            analysis = analyze_clip(
                clip,
                parsed.path_id,
                cfg=cfg,
                data_dir=data_dir,
                force=False,
                allow_low_res=int(parsed.num) >= int(cfg.get("selection", {}).get("room_path_min_nn", 21)),
                on_progress=(lambda f, m: on_progress(0.4 * f, m)) if on_progress else None,
            )

        if (
            not reprocess
            and cur_version >= 1
            and nj_file.exists()
            and frames_dir.exists()
            and path_rec.qa.get("cache_key") == analysis["cache_key"]
        ):
            if on_progress:
                on_progress(1.0, "Up to date (skipped)")
            return {"path_id": parsed.path_id, "version": cur_version, "skipped": True, "qa": path_rec.qa}

        new_version = max(1, cur_version + 1) if (reprocess or cur_version > 0) else 1
        default_sp = default_spacing_for_path(level.kind, parsed.num, cfg)
        spacing_m = float(spacing_override or sidecar.spacing_m or default_sp)
        length_m = total_len(path_rec.polyline, m_per_px)

        dist_res = map_distances(
            samples=analysis["samples"],
            polyline=path_rec.polyline,
            m_per_px=m_per_px,
            anchors=path_rec.anchors,
            trim_start_override=sidecar.trim_start_sec,
            trim_end_override=sidecar.trim_end_sec,
            cfg=cfg,
        )
        if on_progress:
            on_progress(0.55, "Mapped distances")

        sel_res = select_frames(
            samples=analysis["samples"],
            s_per_sample=dist_res.s_per_sample,
            moving=dist_res.moving,
            polyline=path_rec.polyline,
            m_per_px=m_per_px,
            spacing_m=spacing_m,
            sidecar_length_m=sidecar.length_m,
            cfg=cfg,
            param_overrides=path_rec.params,
        )
        sel_res.qa.stationary_trimmed_sec = dist_res.stationary_trimmed_sec
        sel_res.qa.warnings = list(analysis.get("warnings", [])) + sel_res.qa.warnings
        if on_progress:
            on_progress(0.7, f"Selected {len(sel_res.nodes)} frames")

        export_path_frames(
            clip_path=clip,
            path_id=parsed.path_id,
            version=new_version,
            spacing_m=spacing_m,
            length_m=length_m,
            nodes=sel_res.nodes,
            qa=sel_res.qa,
            target_dims=(int(analysis["width"]), int(analysis["height"])),
            cfg=cfg,
            data_dir=data_dir,
            on_progress=(lambda f, m: on_progress(0.7 + 0.25 * f, m)) if on_progress else None,
        )

        qa_dict = sel_res.qa.model_dump()
        qa_dict["cache_key"] = analysis["cache_key"]
        path_rec.qa = qa_dict
        session.add(path_rec)
        _propose_sidecar_junction_hints(
            session=session,
            path_rec=path_rec,
            sidecar=sidecar,
            samples=analysis["samples"],
            s_per_sample=dist_res.s_per_sample,
            m_per_px=m_per_px,
            dedupe_m=float(cfg["geometry"]["junction_dedupe_m"]),
            warnings=qa_dict["warnings"],
        )
        session.commit()

    ingest_path(parsed.path_id, engine=engine, data_dir=data_dir, status="processed")
    with Session(engine) as session:
        pr = session.get(PathRecord, parsed.path_id)
        if pr:
            pr.qa = {**pr.qa, "cache_key": analysis["cache_key"]}
            session.add(pr)
            session.commit()

    cleanup_old_versions(parsed.path_id, keep_version=new_version, data_dir=data_dir)
    rebuild_graph(engine=engine, cfg=cfg)

    if on_progress:
        on_progress(1.0, "Done")
    return {"path_id": parsed.path_id, "version": new_version, "skipped": False, "qa": qa_dict}


def run_all_paths(
    reprocess: bool = False,
    from_step: Literal["analyze", "distance", "select"] = "analyze",
    spacing_override: Optional[float] = None,
    raw_dir: Path | None = None,
    data_dir: Path | None = None,
    engine: Engine | None = None,
) -> None:
    if raw_dir is None:
        raw_dir = REPO_ROOT / "raw"
    if data_dir is None:
        data_dir = REPO_ROOT / "data"
    if engine is None:
        engine = get_engine()

    with Session(engine) as session:
        paths = list(
            session.exec(
                select(PathRecord).where(PathRecord.video_file.is_not(None)).order_by(PathRecord.id)  # type: ignore[union-attr]
            ).all()
        )

    print(f"Processing {len(paths)} paths (reprocess={reprocess}, from={from_step})...")
    for idx, p in enumerate(paths, 1):
        assert p.video_file is not None
        clip_abs = raw_dir / p.video_file
        if not clip_abs.exists():
            print(f"[{idx}/{len(paths)}] SKIP {p.id}: missing {clip_abs}")
            continue
        res = process_clip(
            clip_abs,
            spacing_override=spacing_override,
            reprocess=reprocess,
            from_step=from_step,
            engine=engine,
            data_dir=data_dir,
        )
        print(f"[{idx}/{len(paths)}] {p.id} -> v{res['version']} skipped={res['skipped']} nodes={res['qa'].get('node_count')}")

    rebuild_graph(engine=engine)
    rep = validate_campus(engine=engine, data_dir=data_dir)
    broken = [i for i in rep.issues if i.kind == "broken_link"]
    print(f"Validate: ok={rep.ok}, issues={len(rep.issues)}, broken_links={len(broken)}, components={len(rep.components)}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Process CampusTwin video clips")
    parser.add_argument("clip", nargs="?", default=None, help="Path to clip .mp4")
    parser.add_argument("--all", action="store_true", help="Process all paths in DB with video_file")
    parser.add_argument("--spacing", type=float, default=None, help="Override spacing_m")
    parser.add_argument("--reprocess", action="store_true", help="Force re-export and bump version")
    parser.add_argument("--from", dest="from_step", choices=["analyze", "distance", "select"], default="analyze")
    args = parser.parse_args()

    if args.all:
        run_all_paths(reprocess=args.reprocess, from_step=args.from_step, spacing_override=args.spacing)
        return

    if not args.clip:
        parser.error("Either clip path or --all is required")

    res = process_clip(
        args.clip,
        spacing_override=args.spacing,
        reprocess=args.reprocess,
        from_step=args.from_step,
        on_progress=lambda p, msg: print(f"[{int(p * 100):3d}%] {msg}"),
    )
    print(f"Result: {res['path_id']} v{res['version']} skipped={res['skipped']}")


if __name__ == "__main__":
    main()
