"""Admin API endpoints (Section 7 & Phase 5)."""

from __future__ import annotations

import hmac
import json
import math
import os
import re
import shutil
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Literal, Optional

from fastapi import APIRouter, Depends, File, Header, HTTPException, Query, Request, UploadFile
from fastapi.responses import StreamingResponse
from PIL import Image
from sqlmodel import Session, delete, select

from backend.db import get_db_path, get_engine
from backend.geometry import propose_links
from backend.graph import rebuild_graph
from backend.models import Building, Job, Level, Link, Node, PathRecord, Place, Setting
from backend.schemas import (
    BuildingCreate,
    BuildingOut,
    BuildingUpdate,
    CalibrateRequest,
    ExteriorVideoConfig,
    JobOut,
    LevelCreate,
    LevelOut,
    LevelUpdate,
    LinkCreate,
    LinkOut,
    LinkUpdate,
    PathAdminOut,
    PathUpdate,
    PlaceCreate,
    PlaceOut,
    PlaceUpdate,
    TilesInfo,
    ValidationReport,
)
from backend.validate import validate_campus
from pipeline.config import REPO_ROOT, load_config
from pipeline.geometry import sample as sample_poly
from pipeline.geometry import total_len
from pipeline.naming import InvalidClipNameError, parse_clip_filename, select_latest_clips, sidecar_path_for
from pipeline.run import process_clip
from pipeline.sidecar import load_sidecar
from pipeline.tile_plan import tile_plan_image

Image.MAX_IMAGE_PIXELS = None


def _data_dir() -> Path:
    env = os.environ.get("CAMPUS_DATA_DIR") or os.environ.get("CAMPUSTWIN_DATA_DIR")
    return Path(env) if env else (REPO_ROOT / "data")


def _raw_dir() -> Path:
    env = os.environ.get("CAMPUSTWIN_RAW_DIR")
    return Path(env) if env else (REPO_ROOT / "raw")


def _verify_token(token: Optional[str]) -> None:
    expected = os.environ.get("ADMIN_TOKEN", "")
    if not expected:
        raise HTTPException(status_code=401, detail="admin routes disabled (ADMIN_TOKEN unset)")
    if not token or not hmac.compare_digest(token, expected):
        raise HTTPException(status_code=401, detail="unauthorized")


def require_admin(authorization: Optional[str] = Header(None)) -> None:
    if not authorization or not authorization.startswith("Bearer "):
        _verify_token(None)
        return
    _verify_token(authorization[7:].strip())


router = APIRouter(prefix="/api/admin", tags=["admin"], dependencies=[Depends(require_admin)])


def _slugify(name: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
    return s or "item"


def _unique_slug(session: Session, model: type[Place] | type[Building], name: str) -> str:
    base = _slugify(name)
    candidate = base
    n = 2
    while session.get(model, candidate) is not None:
        candidate = f"{base}-{n}"
        n += 1
    return candidate


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _level_to_out(lvl: Level) -> LevelOut:
    base = str(load_config()["project"]["media_base_url"]).rstrip("/")
    return LevelOut(
        id=lvl.id,
        name=lvl.name,
        kind=lvl.kind,  # type: ignore[arg-type]
        zone=lvl.zone,
        floor=lvl.floor_code,
        order=lvl.order,
        plan_url=f"{base}/{lvl.plan_file}" if lvl.plan_file else None,
        plan_w=lvl.plan_w,
        plan_h=lvl.plan_h,
        m_per_px=lvl.m_per_px,
        tiles=TilesInfo(url_template=f"{base}/tiles/{lvl.id}/{{z}}/{{x}}/{{y}}.webp", max_zoom=lvl.tiles_max_zoom)
        if lvl.tiles_max_zoom is not None
        else None,
        georef=lvl.georef,
        schematic=bool(getattr(lvl, "schematic", True)),
    )


def _path_to_admin_out(p: PathRecord) -> PathAdminOut:
    return PathAdminOut(
        id=p.id,
        zone=p.zone,
        level_id=p.level_id,
        floor_code=p.floor_code,
        label_start=p.label_start,
        label_end=p.label_end,
        polyline=p.polyline,
        length_m=p.length_m,
        anchors=p.anchors,  # type: ignore[arg-type]
        spacing_m=p.spacing_m,
        reverse_of=p.reverse_of,
        video_file=p.video_file,
        version=p.version,
        status=p.status,  # type: ignore[arg-type]
        params=p.params,
        qa=p.qa,
    )


# --- Levels ---

@router.get("/levels", response_model=list[LevelOut])
def admin_list_levels() -> list[LevelOut]:
    with Session(get_engine()) as session:
        lvls = session.exec(select(Level)).all()
    lvls_sorted = sorted(lvls, key=lambda l: (l.zone != "outdoor", l.zone, l.order, l.id))
    return [_level_to_out(l) for l in lvls_sorted]


@router.post("/levels", response_model=LevelOut)
def admin_create_level(body: LevelCreate) -> LevelOut:
    with Session(get_engine()) as session:
        if session.get(Level, body.id) is not None:
            raise HTTPException(status_code=409, detail="level already exists")
        lvl = Level(
            id=body.id,
            name=body.name,
            kind=body.kind,
            zone=body.zone,
            floor_code=body.floor_code,
            order=body.order,
            m_per_px=body.m_per_px,
            georef=body.georef,
        )
        session.add(lvl)
        session.commit()
        session.refresh(lvl)
    rebuild_graph(engine=get_engine())
    return _level_to_out(lvl)


@router.patch("/levels/{level_id}", response_model=LevelOut)
def admin_update_level(level_id: str, body: LevelUpdate) -> LevelOut:
    with Session(get_engine()) as session:
        lvl = session.get(Level, level_id)
        if lvl is None:
            raise HTTPException(status_code=404, detail="level not found")
        for field, val in body.model_dump(exclude_unset=True).items():
            setattr(lvl, field, val)
        session.add(lvl)
        session.commit()
        session.refresh(lvl)
    rebuild_graph(engine=get_engine())
    return _level_to_out(lvl)


@router.delete("/levels/{level_id}")
def admin_delete_level(level_id: str) -> dict[str, bool]:
    with Session(get_engine()) as session:
        lvl = session.get(Level, level_id)
        if lvl is None:
            raise HTTPException(status_code=404, detail="level not found")
        session.delete(lvl)
        session.commit()
    rebuild_graph(engine=get_engine())
    return {"ok": True}


_PROC_SEM_LOCK = threading.Lock()
_PROC_SEMS: dict[int, threading.BoundedSemaphore] = {}


def _get_process_semaphore() -> threading.BoundedSemaphore:
    limit = max(1, int(load_config().get("admin", {}).get("max_parallel_jobs", 2)))
    with _PROC_SEM_LOCK:
        sem = _PROC_SEMS.get(limit)
        if sem is None:
            sem = threading.BoundedSemaphore(limit)
            _PROC_SEMS[limit] = sem
        return sem


def _write_backup(engine: Any, data_dir: Path) -> dict[str, str]:
    ts = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    backups_dir = data_dir / "backups"
    backups_dir.mkdir(parents=True, exist_ok=True)
    db_src = get_db_path()
    db_backup = backups_dir / f"campus_{ts}.db"
    if db_src.exists():
        shutil.copy2(db_src, db_backup)
    else:
        db_backup.write_bytes(b"")

    with Session(engine) as session:
        levels = [l.model_dump() for l in session.exec(select(Level)).all()]
        paths = [p.model_dump() for p in session.exec(select(PathRecord)).all()]
        links = [l.model_dump() for l in session.exec(select(Link)).all()]
        places = [pl.model_dump() for pl in session.exec(select(Place)).all()]
        buildings = [b.model_dump() for b in session.exec(select(Building)).all()]
        settings = {s.key: s.value for s in session.exec(select(Setting)).all()}

    seed_path = data_dir / "seed" / "campus_seed.json"
    seed_path.parent.mkdir(parents=True, exist_ok=True)
    seed_path.write_text(
        json.dumps(
            {
                "levels": levels,
                "paths": paths,
                "links": links,
                "places": places,
                "buildings": buildings,
                "settings": settings,
            },
            indent=2,
        ),
        encoding="utf-8",
    )

    # Backup retention: keep newest 20 campus_*.db files
    existing_backups = sorted(backups_dir.glob("campus_*.db"), key=lambda p: p.name)
    for old_b in existing_backups[:-20]:
        old_b.unlink(missing_ok=True)

    return {"db_backup": str(db_backup), "seed_path": str(seed_path)}


@router.post("/levels/{level_id}/plan")
async def admin_upload_plan(level_id: str, file: UploadFile = File(...)) -> dict[str, Any]:
    data_dir = _data_dir()
    engine = get_engine()
    with Session(engine) as session:
        lvl = session.get(Level, level_id)
        if lvl is None:
            raise HTTPException(status_code=404, detail="level not found")

    _write_backup(engine, data_dir)

    plans_dir = data_dir / "plans"
    plans_dir.mkdir(parents=True, exist_ok=True)
    plan_rel = f"plans/{level_id}.png"
    plan_abs = data_dir / plan_rel
    content = await file.read()
    plan_abs.write_bytes(content)

    # Convert/inspect dimensions
    with Image.open(plan_abs) as im:
        w, h = im.size
        if im.format != "PNG":
            im.save(plan_abs, format="PNG")

    with Session(engine) as session:
        lvl = session.get(Level, level_id)
        assert lvl is not None
        lvl.plan_file = plan_rel
        lvl.plan_w = w
        lvl.plan_h = h
        lvl.m_per_px = None
        if max(w, h) <= 4096:
            lvl.tiles_max_zoom = None
        session.add(lvl)

        level_paths = list(session.exec(select(PathRecord).where(PathRecord.level_id == level_id)).all())
        for lp in level_paths:
            lp.status = "draft"
            lp.polyline = []
            lp.length_m = 0.0
            params = dict(lp.params or {})
            params["needs_geometry"] = True
            lp.params = params
            session.add(lp)

        session.commit()
        session.refresh(lvl)

    rebuild_graph(engine=engine)

    job_id: Optional[str] = None
    if max(w, h) > 4096:
        job_id = f"tile_{uuid.uuid4().hex[:8]}"
        with Session(engine) as session:
            session.add(
                Job(
                    id=job_id,
                    kind="tile_plan",
                    target=level_id,
                    status="queued",
                    progress=0.0,
                    message="Queued plan tiling",
                    log="",
                    started=_now_iso(),
                )
            )
            session.commit()

        def _run_tile() -> None:
            eng = get_engine()
            try:
                with Session(eng) as s:
                    j = s.get(Job, job_id)
                    if j:
                        j.status = "running"
                        s.add(j)
                        s.commit()

                def _prog(p: float, msg: str) -> None:
                    with Session(eng) as s:
                        j = s.get(Job, job_id)
                        if j:
                            j.progress = p
                            j.message = msg
                            j.log += msg + "\n"
                            s.add(j)
                            s.commit()

                max_z = tile_plan_image(plan_abs, level_id, data_dir=data_dir, on_progress=_prog)
                with Session(eng) as s:
                    l_rec = s.get(Level, level_id)
                    if l_rec:
                        l_rec.tiles_max_zoom = max_z
                        s.add(l_rec)
                    j = s.get(Job, job_id)
                    if j:
                        j.status = "done"
                        j.progress = 1.0
                        j.message = f"Tiled max_zoom={max_z}"
                        j.finished = _now_iso()
                        s.add(j)
                    s.commit()
                rebuild_graph(engine=eng)
            except Exception as exc:
                with Session(eng) as s:
                    j = s.get(Job, job_id)
                    if j:
                        j.status = "failed"
                        j.message = str(exc)
                        j.log += f"ERROR: {exc}\n"
                        j.finished = _now_iso()
                        s.add(j)
                        s.commit()

        threading.Thread(target=_run_tile, daemon=True).start()

    rebuild_graph(engine=engine)
    return {"level": _level_to_out(lvl).model_dump(), "job_id": job_id}


@router.post("/levels/{level_id}/calibrate", response_model=LevelOut)
def admin_calibrate_level(level_id: str, body: CalibrateRequest) -> LevelOut:
    dist_px = math.hypot(body.p2[0] - body.p1[0], body.p2[1] - body.p1[1])
    if dist_px <= 1e-6:
        raise HTTPException(status_code=400, detail="calibration points must be distinct")
    m_per_px = body.meters / dist_px

    with Session(get_engine()) as session:
        lvl = session.get(Level, level_id)
        if lvl is None:
            raise HTTPException(status_code=404, detail="level not found")
        lvl.m_per_px = m_per_px
        session.add(lvl)

        # Update path lengths on this level
        paths = session.exec(select(PathRecord).where(PathRecord.level_id == level_id)).all()
        for p in paths:
            if len(p.polyline) >= 2:
                p.length_m = round(total_len(p.polyline, m_per_px), 4)
                session.add(p)

        session.commit()
        session.refresh(lvl)

    rebuild_graph(engine=get_engine())
    return _level_to_out(lvl)


# --- Paths ---

@router.post("/paths/scan")
def admin_scan_raw() -> dict[str, Any]:
    raw_root = _raw_dir()
    cfg = load_config()
    engine = get_engine()

    warnings: list[str] = []
    valid_files: list[Path] = []
    if raw_root.exists():
        for mp4 in sorted(raw_root.rglob("*.mp4")):
            try:
                parse_clip_filename(mp4)
                valid_files.append(mp4)
            except InvalidClipNameError as exc:
                warnings.append(str(exc))

    selected = select_latest_clips(valid_files)
    scanned: list[dict[str, Any]] = []

    with Session(engine) as session:
        for path_id, (parsed, clip_path) in selected.items():
            rel_video = str(clip_path.relative_to(raw_root))
            sc_file = sidecar_path_for(clip_path)
            item_warnings: list[str] = []

            sidecar = None
            if not sc_file.exists():
                item_warnings.append(f"Missing sidecar {sc_file.name}")
            else:
                try:
                    sidecar = load_sidecar(sc_file)
                except Exception as exc:
                    item_warnings.append(f"Invalid sidecar {sc_file.name}: {exc}")

            lvl = session.get(Level, parsed.level_id)
            if lvl is None:
                item_warnings.append(f"Missing level '{parsed.level_id}'")
            elif not lvl.plan_file:
                item_warnings.append(f"Missing plan image for '{parsed.level_id}'")

            existing = session.get(PathRecord, path_id)
            default_sp = float(
                cfg["selection"]["spacing_m"]["outdoor" if parsed.level_kind == "outdoor" else "indoor"]
            )
            rev_of = (
                (sidecar.reverse_of if sidecar and sidecar.reverse_of else None)
                or (parsed.base_path_id if parsed.is_reverse else None)
            )

            # Ensure level exists minimally only? No, keep warning if missing level; create draft only if level exists
            if lvl is not None:
                if existing is None:
                    poly: list[list[float]] = []
                    if rev_of:
                        base_p = session.get(PathRecord, rev_of)
                        if base_p and len(base_p.polyline) >= 2:
                            poly = [list(pt) for pt in reversed(base_p.polyline)]
                    length_m = round(total_len(poly, lvl.m_per_px), 4) if (len(poly) >= 2 and lvl.m_per_px) else 0.0
                    existing = PathRecord(
                        id=path_id,
                        zone=parsed.zone,
                        level_id=parsed.level_id,
                        floor_code=parsed.floor_code,
                        label_start=sidecar.start_label if sidecar else "Start",
                        label_end=sidecar.end_label if sidecar else "End",
                        polyline=poly,
                        length_m=length_m,
                        spacing_m=float(sidecar.spacing_m) if (sidecar and sidecar.spacing_m) else default_sp,
                        reverse_of=rev_of,
                        video_file=rel_video,
                        status="draft",
                    )
                    session.add(existing)
                else:
                    existing.video_file = rel_video
                    if sidecar:
                        existing.label_start = sidecar.start_label
                        existing.label_end = sidecar.end_label
                        if sidecar.spacing_m:
                            existing.spacing_m = float(sidecar.spacing_m)
                    if rev_of and not existing.reverse_of:
                        existing.reverse_of = rev_of
                    session.add(existing)

            scanned.append(
                {
                    "path_id": path_id,
                    "video_file": rel_video,
                    "level_id": parsed.level_id,
                    "status": existing.status if existing else "missing_level",
                    "warnings": item_warnings,
                }
            )
            warnings.extend(f"{path_id}: {w}" for w in item_warnings)

        session.commit()

    return {"scanned": scanned, "warnings": warnings}


@router.get("/paths", response_model=list[PathAdminOut])
def admin_list_paths(include_draft: int = Query(1)) -> list[PathAdminOut]:
    with Session(get_engine()) as session:
        stmt = select(PathRecord)
        if not include_draft:
            stmt = stmt.where(PathRecord.status == "published")
        paths = session.exec(stmt.order_by(PathRecord.id)).all()
    return [_path_to_admin_out(p) for p in paths]


def _job_to_out(j: Job) -> JobOut:
    return JobOut(
        id=j.id,
        kind=j.kind,
        target=j.target,
        status=j.status,  # type: ignore[arg-type]
        progress=j.progress,
        message=j.message,
        log="\n".join(j.log.splitlines()[-40:]),
        started=j.started,
        finished=j.finished,
    )


def _enqueue_process_job(
    path_id: str,
    reprocess: bool = True,
    from_step: Literal["analyze", "distance", "select"] = "analyze",
) -> JobOut:
    engine = get_engine()
    raw_root = _raw_dir()
    data_dir = _data_dir()

    with Session(engine) as session:
        p = session.get(PathRecord, path_id)
        if p is None:
            raise HTTPException(status_code=404, detail="path not found")
        if not p.video_file:
            raise HTTPException(status_code=400, detail="path has no video_file")
        clip_abs = raw_root / p.video_file
        if not clip_abs.exists():
            raise HTTPException(status_code=404, detail=f"video file not found: {p.video_file}")

        # Never run two jobs for the same path at once
        active = session.exec(
            select(Job).where(
                Job.kind == "process_path",
                Job.target == path_id,
                Job.status.in_(["queued", "running"]),  # type: ignore[attr-defined]
            )
        ).first()
        if active is not None:
            return _job_to_out(active)

        job_id = f"proc_{uuid.uuid4().hex[:8]}"
        job = Job(
            id=job_id,
            kind="process_path",
            target=path_id,
            status="queued",
            progress=0.0,
            message=f"Queued ({from_step})",
            log="",
            started=_now_iso(),
        )
        session.add(job)
        session.commit()
        session.refresh(job)

    def _run_proc() -> None:
        eng = get_engine()
        sem = _get_process_semaphore()
        with sem:
            try:
                with Session(eng) as s:
                    j = s.get(Job, job_id)
                    if j:
                        j.status = "running"
                        s.add(j)
                        s.commit()

                def _prog(frac: float, msg: str) -> None:
                    with Session(eng) as s:
                        j = s.get(Job, job_id)
                        if j:
                            j.progress = round(frac, 3)
                            j.message = msg
                            j.log += msg + "\n"
                            s.add(j)
                            s.commit()

                res = process_clip(
                    clip_abs,
                    reprocess=reprocess,
                    from_step=from_step,
                    engine=eng,
                    data_dir=data_dir,
                    on_progress=_prog,
                )
                with Session(eng) as s:
                    j = s.get(Job, job_id)
                    if j:
                        j.status = "done"
                        j.progress = 1.0
                        j.message = f"Processed v{res['version']}"
                        j.finished = _now_iso()
                        s.add(j)
                        s.commit()
            except Exception as exc:
                with Session(eng) as s:
                    j = s.get(Job, job_id)
                    if j:
                        j.status = "failed"
                        j.message = str(exc)
                        j.log += f"ERROR: {exc}\n"
                        j.finished = _now_iso()
                        s.add(j)
                        s.commit()

    threading.Thread(target=_run_proc, daemon=True).start()
    return _job_to_out(job)


@router.patch("/paths/{path_id}", response_model=PathAdminOut)
def admin_update_path(path_id: str, body: PathUpdate) -> PathAdminOut:
    should_reprocess = False
    with Session(get_engine()) as session:
        p = session.get(PathRecord, path_id)
        if p is None:
            raise HTTPException(status_code=404, detail="path not found")
        lvl = session.get(Level, p.level_id)

        updates = body.model_dump(exclude_unset=True)
        if "anchors" in updates and updates["anchors"] is not None:
            updates["anchors"] = [
                a.model_dump() if hasattr(a, "model_dump") else a for a in updates["anchors"]
            ]

        geom_changed = "polyline" in updates or "anchors" in updates

        if "polyline" in updates and updates["polyline"] is not None:
            params = dict(p.params or {})
            if len(updates["polyline"]) >= 2:
                params["needs_geometry"] = False
                params["polyline_source"] = "hand_drawn"
            else:
                params["needs_geometry"] = True
            p.params = params

        if updates.get("status") == "published":
            if lvl is None or lvl.m_per_px is None or lvl.m_per_px <= 0:
                raise HTTPException(status_code=400, detail="level m_per_px must be calibrated before publishing")
            poly_candidate = updates.get("polyline", p.polyline)
            params_now = dict(p.params or {})
            is_schematic = bool(getattr(lvl, "schematic", True))
            if len(poly_candidate) < 2 or bool(params_now.get("needs_geometry")) or (
                not is_schematic and params_now.get("polyline_source") == "auto_generated"
            ):
                raise HTTPException(status_code=400, detail="path polyline must be hand-drawn before publishing")

        for field, val in updates.items():
            setattr(p, field, val)

        if len(p.polyline) >= 2 and lvl and lvl.m_per_px:
            p.length_m = round(total_len(p.polyline, lvl.m_per_px), 4)

        if geom_changed and p.video_file and len(p.polyline) >= 2 and lvl and lvl.m_per_px:
            if (_raw_dir() / p.video_file).exists():
                should_reprocess = True

        session.add(p)
        session.commit()
        session.refresh(p)

    rebuild_graph(engine=get_engine())
    if should_reprocess:
        _enqueue_process_job(path_id, reprocess=True, from_step="distance")
    return _path_to_admin_out(p)


@router.post("/levels/{level_id}/publish-ready")
def admin_publish_ready_on_level(level_id: str) -> dict[str, Any]:
    engine = get_engine()
    published: list[str] = []
    with Session(engine) as session:
        lvl = session.get(Level, level_id)
        if lvl is None:
            raise HTTPException(status_code=404, detail="level not found")
        if lvl.m_per_px is None or lvl.m_per_px <= 0:
            raise HTTPException(status_code=400, detail="level m_per_px must be calibrated before publishing")
        paths = list(session.exec(select(PathRecord).where(PathRecord.level_id == level_id)).all())
        is_schematic = bool(getattr(lvl, "schematic", True))
        for p in paths:
            params = dict(p.params or {})
            if (
                len(p.polyline) >= 2
                and not bool(params.get("needs_geometry"))
                and (is_schematic or params.get("polyline_source") != "auto_generated")
            ):
                p.status = "published"
                session.add(p)
                published.append(p.id)
        session.commit()

    rebuild_graph(engine=engine)
    return {"published": published, "count": len(published)}


@router.post("/publish-all-ready")
def admin_publish_all_ready() -> dict[str, Any]:
    engine = get_engine()
    published: list[str] = []
    with Session(engine) as session:
        levels = {l.id: l for l in session.exec(select(Level)).all()}
        for p in session.exec(select(PathRecord)).all():
            lvl = levels.get(p.level_id)
            if not lvl or lvl.m_per_px is None or lvl.m_per_px <= 0:
                continue
            params = dict(p.params or {})
            is_schematic = bool(getattr(lvl, "schematic", True))
            if (
                len(p.polyline) >= 2
                and not bool(params.get("needs_geometry"))
                and (is_schematic or params.get("polyline_source") != "auto_generated")
            ):
                p.status = "published"
                session.add(p)
                published.append(p.id)
        session.commit()
    rebuild_graph(engine=engine)
    return {"published": published, "count": len(published)}


@router.post("/paths/{path_id}/process", response_model=JobOut)
def admin_process_path(
    path_id: str,
    reprocess: bool = Query(True),
    from_step: Literal["analyze", "distance", "select"] = Query("analyze"),
) -> JobOut:
    return _enqueue_process_job(path_id, reprocess=reprocess, from_step=from_step)


@router.get("/jobs", response_model=list[JobOut])
def admin_list_jobs(kind: Optional[str] = Query(None), limit: int = Query(50)) -> list[JobOut]:
    with Session(get_engine()) as session:
        stmt = select(Job)
        if kind:
            stmt = stmt.where(Job.kind == kind)
        jobs = session.exec(stmt.order_by(Job.started.desc()).limit(limit)).all()  # type: ignore[attr-defined]
        return [_job_to_out(j) for j in jobs]


@router.get("/jobs/{job_id}", response_model=JobOut)
def admin_get_job(job_id: str) -> JobOut:
    with Session(get_engine()) as session:
        j = session.get(Job, job_id)
        if j is None:
            raise HTTPException(status_code=404, detail="job not found")
        log_tail = "\n".join(j.log.splitlines()[-40:])
        return JobOut(
            id=j.id,
            kind=j.kind,
            target=j.target,
            status=j.status,  # type: ignore[arg-type]
            progress=j.progress,
            message=j.message,
            log=log_tail,
            started=j.started,
            finished=j.finished,
        )


# --- Links ---

@router.get("/links", response_model=list[LinkOut])
def admin_list_links() -> list[LinkOut]:
    with Session(get_engine()) as session:
        links = session.exec(select(Link)).all()
    return [
        LinkOut(
            id=l.id,
            kind=l.kind,  # type: ignore[arg-type]
            path_a=l.path_a,
            s_a=l.s_a,
            path_b=l.path_b,
            s_b=l.s_b,
            status=l.status,  # type: ignore[arg-type]
            label=l.label,
        )
        for l in links
    ]


@router.post("/links/propose")
def admin_propose_links(level: str = Query(...)) -> dict[str, Any]:
    res = propose_links(level, engine=get_engine())
    return {
        "created": [
            LinkOut(
                id=l.id,
                kind=l.kind,  # type: ignore[arg-type]
                path_a=l.path_a,
                s_a=l.s_a,
                path_b=l.path_b,
                s_b=l.s_b,
                status=l.status,  # type: ignore[arg-type]
                label=l.label,
            ).model_dump()
            for l in res.created
        ],
        "warnings": res.warnings,
    }


@router.post("/links/propose-lifts")
def admin_propose_lift_links() -> dict[str, Any]:
    pairs = [
        ("block23_g", "block23_f1", "Floor 1"),
        ("block23_f1", "block23_f2", "Floor 2"),
        ("block23_f2", "block23_f3", "Floor 3"),
        ("block23_f3", "block23_f4", "Floor 4"),
        ("block23_f4", "block3_f5", "Floor 5 (Block 3)"),
        ("block3_f5", "block3_f6", "Floor 6 (Block 3)"),
    ]
    created: list[Link] = []
    warnings: list[str] = []
    with Session(get_engine()) as session:
        paths_by_id = {p.id: p for p in session.exec(select(PathRecord)).all()}
        existing_links = list(session.exec(select(Link)).all())

        def lobby_path(lvl_id: str) -> str | None:
            for nn in ("01", "11"):
                pid = f"{lvl_id}_path{nn}"
                if pid in paths_by_id:
                    return pid
            return None

        for lvl_a, lvl_b, label_b in pairs:
            pa = lobby_path(lvl_a)
            pb = lobby_path(lvl_b)
            if not pa or not pb:
                warnings.append(f"Missing lobby path for {lvl_a} <-> {lvl_b}")
                continue
            already = any(
                lnk.kind == "lift"
                and {lnk.path_a, lnk.path_b} == {pa, pb}
                for lnk in existing_links
            )
            if already:
                continue
            lnk = Link(
                id=f"lift_{pa}_{pb}",
                kind="lift",
                path_a=pa,
                s_a=0.0,
                path_b=pb,
                s_b=0.0,
                status="proposed",
                label=f"Lift to {label_b}",
            )
            session.add(lnk)
            existing_links.append(lnk)
            created.append(lnk)
        session.commit()
        for l in created:
            session.refresh(l)

    rebuild_graph(engine=get_engine())
    return {
        "created": [
            LinkOut(
                id=l.id,
                kind=l.kind,  # type: ignore[arg-type]
                path_a=l.path_a,
                s_a=l.s_a,
                path_b=l.path_b,
                s_b=l.s_b,
                status=l.status,  # type: ignore[arg-type]
                label=l.label,
            ).model_dump()
            for l in created
        ],
        "warnings": warnings,
    }


def _time_to_s(path_rec: PathRecord, t_sec: float, lvl: Optional[Level], data_dir: Path) -> float:
    from pipeline.distance import map_distances
    analysis_file = data_dir / "work" / path_rec.id / "analysis.json"
    if analysis_file.exists() and lvl and lvl.m_per_px and len(path_rec.polyline) >= 2:
        analysis = json.loads(analysis_file.read_text(encoding="utf-8"))
        samples = analysis.get("samples", [])
        if samples:
            cfg = load_config()
            s_list, _, _ = map_distances(samples, path_rec.polyline, lvl.m_per_px, path_rec.anchors, cfg=cfg)
            best_s = 0.0
            best_dt = float("inf")
            for samp, s_val in zip(samples, s_list):
                if s_val is None:
                    continue
                dt = abs(float(samp["t"]) - t_sec)
                if dt < best_dt:
                    best_dt = dt
                    best_s = float(s_val)
            return round(best_s, 3)
    return max(0.0, min(path_rec.length_m, round(t_sec * 1.0, 3)))


@router.post("/links/auto-confirm")
def admin_auto_confirm_links() -> dict[str, Any]:
    """Confirm lobby junctions (path01, path02, path11, path12 at s=0) on block23/block3 and all lift links."""
    lift_res = admin_propose_lift_links()
    engine = get_engine()
    confirmed_lifts = 0
    created_lobby = 0
    confirmed_lobby = 0

    with Session(engine) as session:
        levels = list(session.exec(select(Level)).all())
        paths_by_id = {p.id: p for p in session.exec(select(PathRecord)).all()}
        existing_links = list(session.exec(select(Link)).all())

        # Confirm all lift links
        for lnk in existing_links:
            if lnk.kind == "lift" and lnk.status != "confirmed":
                lnk.status = "confirmed"
                session.add(lnk)
                confirmed_lifts += 1

        # Lobby junctions on block23 and block3 floors between path01, path02, path11, path12 at s=0
        lobby_nums = ("01", "02", "11", "12")
        for lvl in levels:
            if lvl.zone not in ("block23", "block3"):
                continue
            present = [f"{lvl.id}_path{n}" for n in lobby_nums if f"{lvl.id}_path{n}" in paths_by_id]
            for i in range(len(present)):
                for j in range(i + 1, len(present)):
                    pa, pb = present[i], present[j]
                    match = next(
                        (l for l in existing_links if {l.path_a, l.path_b} == {pa, pb}),
                        None,
                    )
                    if match is not None:
                        if match.status != "confirmed":
                            match.status = "confirmed"
                            session.add(match)
                            confirmed_lobby += 1
                    else:
                        lnk = Link(
                            id=f"lobby_{pa}_{pb}",
                            kind="junction",
                            path_a=pa,
                            s_a=0.0,
                            path_b=pb,
                            s_b=0.0,
                            status="confirmed",
                            label="Lobby junction",
                        )
                        session.add(lnk)
                        existing_links.append(lnk)
                        created_lobby += 1
        session.commit()

    rebuild_graph(engine=engine)
    return {
        "ok": True,
        "lifts_proposed": len(lift_res["created"]),
        "lifts_confirmed": confirmed_lifts,
        "lobby_created": created_lobby,
        "lobby_confirmed": confirmed_lobby,
    }


@router.post("/links/by-video")
def admin_link_by_video(body: dict[str, Any]) -> dict[str, Any]:
    """Link room->corridor (with 6m perpendicular branch) or corridor->corridor by video scrubber time."""
    from pipeline.geometry import heading_at, sample as sample_poly

    engine = get_engine()
    data_dir = _data_dir()
    mode = str(body.get("mode", "room"))

    with Session(engine) as session:
        if mode == "corridor":
            pa_id = str(body["path_a"])
            pb_id = str(body["path_b"])
            ta = float(body.get("t_sec_a", 0.0))
            tb = float(body.get("t_sec_b", 0.0))
            pa = session.get(PathRecord, pa_id)
            pb = session.get(PathRecord, pb_id)
            if not pa or not pb:
                raise HTTPException(status_code=404, detail="path not found")
            la = session.get(Level, pa.level_id)
            lb = session.get(Level, pb.level_id)
            sa = _time_to_s(pa, ta, la, data_dir)
            sb = _time_to_s(pb, tb, lb, data_dir)
            lnk = Link(
                id=f"vid_{uuid.uuid4().hex[:10]}",
                kind="junction",
                path_a=pa_id,
                s_a=sa,
                path_b=pb_id,
                s_b=sb,
                status="confirmed",
                label=str(body.get("label") or f"{pa_id} <-> {pb_id}"),
            )
            session.add(lnk)
            session.commit()
            session.refresh(lnk)
            rebuild_graph(engine=engine)
            return {"ok": True, "link_id": lnk.id, "s_a": sa, "s_b": sb}

        room_id = str(body["room_path_id"])
        corr_id = str(body["corridor_path_id"])
        t_sec = float(body.get("t_sec", 0.0))
        room = session.get(PathRecord, room_id)
        corr = session.get(PathRecord, corr_id)
        if not room or not corr:
            raise HTTPException(status_code=404, detail="path not found")
        lvl = session.get(Level, corr.level_id)
        s_corr = _time_to_s(corr, t_sec, lvl, data_dir)

        # Generate 6m perpendicular branch off corridor at s_corr
        if len(corr.polyline) >= 2 and lvl and lvl.m_per_px:
            door_x, door_y = sample_poly(corr.polyline, s_corr, lvl.m_per_px)
            hdg = heading_at(corr.polyline, s_corr, lvl.m_per_px, window_m=1.5)
            perp_rad = math.radians((hdg + 90.0) % 360.0)
            dx_px = math.sin(perp_rad) * (6.0 / lvl.m_per_px)
            dy_px = -math.cos(perp_rad) * (6.0 / lvl.m_per_px)
            end_x = round(door_x + dx_px, 2)
            end_y = round(door_y + dy_px, 2)
            room.polyline = [[round(door_x, 2), round(door_y, 2)], [end_x, end_y]]
            params = dict(room.params or {})
            params["needs_geometry"] = False
            params["polyline_source"] = "auto_generated"
            room.params = params
            session.add(room)

            for pl in session.exec(select(Place).where(Place.path_id == room_id)).all():
                pl.x = end_x
                pl.y = end_y
                session.add(pl)

        lnk = Link(
            id=f"vid_{room_id}",
            kind="junction",
            path_a=corr_id,
            s_a=s_corr,
            path_b=room_id,
            s_b=0.0,
            status="confirmed",
            label=room.label_end or room_id,
        )
        existing = session.get(Link, lnk.id)
        if existing:
            existing.path_a = corr_id
            existing.s_a = s_corr
            existing.status = "confirmed"
            session.add(existing)
        else:
            session.add(lnk)
        session.commit()

    rebuild_graph(engine=engine)
    return {"ok": True, "link_id": lnk.id, "s_corridor": s_corr}


@router.post("/links", response_model=LinkOut)
def admin_create_link(body: LinkCreate) -> LinkOut:
    with Session(get_engine()) as session:
        lnk = Link(
            id=f"lnk_{uuid.uuid4().hex[:10]}",
            kind=body.kind,
            path_a=body.path_a,
            s_a=body.s_a,
            path_b=body.path_b,
            s_b=body.s_b,
            status=body.status,
            label=body.label,
        )
        session.add(lnk)
        session.commit()
        session.refresh(lnk)
    rebuild_graph(engine=get_engine())
    return LinkOut(
        id=lnk.id,
        kind=lnk.kind,  # type: ignore[arg-type]
        path_a=lnk.path_a,
        s_a=lnk.s_a,
        path_b=lnk.path_b,
        s_b=lnk.s_b,
        status=lnk.status,  # type: ignore[arg-type]
        label=lnk.label,
    )


@router.patch("/links/{link_id}", response_model=LinkOut)
def admin_update_link(link_id: str, body: LinkUpdate) -> LinkOut:
    with Session(get_engine()) as session:
        lnk = session.get(Link, link_id)
        if lnk is None:
            raise HTTPException(status_code=404, detail="link not found")
        for field, val in body.model_dump(exclude_unset=True).items():
            setattr(lnk, field, val)
        session.add(lnk)
        session.commit()
        session.refresh(lnk)
    rebuild_graph(engine=get_engine())
    return LinkOut(
        id=lnk.id,
        kind=lnk.kind,  # type: ignore[arg-type]
        path_a=lnk.path_a,
        s_a=lnk.s_a,
        path_b=lnk.path_b,
        s_b=lnk.s_b,
        status=lnk.status,  # type: ignore[arg-type]
        label=lnk.label,
    )


@router.delete("/links/{link_id}")
def admin_delete_link(link_id: str) -> dict[str, bool]:
    with Session(get_engine()) as session:
        lnk = session.get(Link, link_id)
        if lnk is None:
            raise HTTPException(status_code=404, detail="link not found")
        session.delete(lnk)
        session.commit()
    rebuild_graph(engine=get_engine())
    return {"ok": True}


# --- Places ---

@router.get("/places", response_model=list[PlaceOut])
def admin_list_places() -> list[PlaceOut]:
    with Session(get_engine()) as session:
        places = session.exec(select(Place)).all()
    return [
        PlaceOut(
            id=pl.id,
            name=pl.name,
            aliases=pl.aliases,
            category=pl.category,
            tags=pl.tags,
            path_id=pl.path_id,
            s_m=pl.s_m,
            level_id=pl.level_id,
            x=pl.x,
            y=pl.y,
            description=pl.description,
        )
        for pl in places
    ]


def _infer_building_id(name: str) -> Optional[str]:
    m = re.match(r"^(B[123])\b", name.strip(), re.IGNORECASE)
    return m.group(1).lower() if m else None


@router.post("/places", response_model=PlaceOut)
def admin_create_place(body: PlaceCreate) -> PlaceOut:
    with Session(get_engine()) as session:
        p = session.get(PathRecord, body.path_id)
        if p is None:
            raise HTTPException(status_code=404, detail="path not found")
        lvl = session.get(Level, p.level_id)
        m_per_px = lvl.m_per_px if (lvl and lvl.m_per_px) else 1.0
        x, y = sample_poly(p.polyline, body.s_m, m_per_px) if len(p.polyline) >= 2 else (0.0, 0.0)
        pid = _unique_slug(session, Place, body.name)
        pl = Place(
            id=pid,
            name=body.name,
            aliases=body.aliases,
            category=body.category,
            tags=body.tags,
            path_id=body.path_id,
            s_m=body.s_m,
            level_id=p.level_id,
            x=round(x, 2),
            y=round(y, 2),
            description=body.description,
            building_id=_infer_building_id(body.name),
        )
        session.add(pl)
        session.commit()
        session.refresh(pl)
    rebuild_graph(engine=get_engine())
    return PlaceOut(
        id=pl.id,
        name=pl.name,
        aliases=pl.aliases,
        category=pl.category,
        tags=pl.tags,
        path_id=pl.path_id,
        s_m=pl.s_m,
        level_id=pl.level_id,
        x=pl.x,
        y=pl.y,
        description=pl.description,
        building_id=pl.building_id,
    )


@router.patch("/places/{place_id}", response_model=PlaceOut)
def admin_update_place(place_id: str, body: PlaceUpdate) -> PlaceOut:
    with Session(get_engine()) as session:
        pl = session.get(Place, place_id)
        if pl is None:
            raise HTTPException(status_code=404, detail="place not found")
        for field, val in body.model_dump(exclude_unset=True).items():
            setattr(pl, field, val)
        p = session.get(PathRecord, pl.path_id)
        if p and len(p.polyline) >= 2:
            lvl = session.get(Level, p.level_id)
            m_per_px = lvl.m_per_px if (lvl and lvl.m_per_px) else 1.0
            x, y = sample_poly(p.polyline, pl.s_m, m_per_px)
            pl.x, pl.y, pl.level_id = round(x, 2), round(y, 2), p.level_id
        session.add(pl)
        session.commit()
        session.refresh(pl)
    rebuild_graph(engine=get_engine())
    return PlaceOut(
        id=pl.id,
        name=pl.name,
        aliases=pl.aliases,
        category=pl.category,
        tags=pl.tags,
        path_id=pl.path_id,
        s_m=pl.s_m,
        level_id=pl.level_id,
        x=pl.x,
        y=pl.y,
        description=pl.description,
    )


@router.delete("/places/{place_id}")
def admin_delete_place(place_id: str) -> dict[str, bool]:
    with Session(get_engine()) as session:
        pl = session.get(Place, place_id)
        if pl is None:
            raise HTTPException(status_code=404, detail="place not found")
        session.delete(pl)
        session.commit()
    rebuild_graph(engine=get_engine())
    return {"ok": True}


# --- Buildings ---

@router.get("/buildings", response_model=list[BuildingOut])
def admin_list_buildings() -> list[BuildingOut]:
    with Session(get_engine()) as session:
        blds = session.exec(select(Building)).all()
    return [
        BuildingOut(
            id=b.id,
            name=b.name,
            level_id=b.level_id,
            polygon=b.polygon,
            entrance_link_ids=b.entrance_link_ids,
            floors=b.floors,
            gallery=b.gallery,
            color=b.color,
            entry_path_id=b.entry_path_id,
            entry_s_m=b.entry_s_m,
        )
        for b in blds
    ]


@router.post("/buildings", response_model=BuildingOut)
def admin_create_building(body: BuildingCreate) -> BuildingOut:
    with Session(get_engine()) as session:
        bid = _unique_slug(session, Building, body.name)
        b = Building(
            id=bid,
            name=body.name,
            level_id=body.level_id,
            polygon=body.polygon,
            entrance_link_ids=body.entrance_link_ids,
            floors=body.floors,
            gallery=body.gallery,
            color=body.color,
            entry_path_id=body.entry_path_id,
            entry_s_m=body.entry_s_m,
        )
        session.add(b)
        session.commit()
        session.refresh(b)
    rebuild_graph(engine=get_engine())
    return BuildingOut(
        id=b.id,
        name=b.name,
        level_id=b.level_id,
        polygon=b.polygon,
        entrance_link_ids=b.entrance_link_ids,
        floors=b.floors,
        gallery=b.gallery,
        color=b.color,
        entry_path_id=b.entry_path_id,
        entry_s_m=b.entry_s_m,
    )


@router.patch("/buildings/{building_id}", response_model=BuildingOut)
def admin_update_building(building_id: str, body: BuildingUpdate) -> BuildingOut:
    with Session(get_engine()) as session:
        b = session.get(Building, building_id)
        if b is None:
            raise HTTPException(status_code=404, detail="building not found")
        for field, val in body.model_dump(exclude_unset=True).items():
            setattr(b, field, val)
        session.add(b)
        session.commit()
        session.refresh(b)
    rebuild_graph(engine=get_engine())
    return BuildingOut(
        id=b.id,
        name=b.name,
        level_id=b.level_id,
        polygon=b.polygon,
        entrance_link_ids=b.entrance_link_ids,
        floors=b.floors,
        gallery=b.gallery,
        color=b.color,
        entry_path_id=b.entry_path_id,
        entry_s_m=b.entry_s_m,
    )


@router.delete("/buildings/{building_id}")
def admin_delete_building(building_id: str) -> dict[str, bool]:
    with Session(get_engine()) as session:
        b = session.get(Building, building_id)
        if b is None:
            raise HTTPException(status_code=404, detail="building not found")
        session.delete(b)
        session.commit()
    rebuild_graph(engine=get_engine())
    return {"ok": True}


# --- Validate, Export Seed, Rebuild ---

@router.put("/exterior", response_model=ExteriorVideoConfig)
def admin_put_exterior(body: ExteriorVideoConfig) -> ExteriorVideoConfig:
    with Session(get_engine()) as session:
        st = session.get(Setting, "exterior_video")
        if st is None:
            st = Setting(key="exterior_video", value=body.model_dump())
        else:
            st.value = body.model_dump()
        session.add(st)
        session.commit()
    return body


@router.get("/validate", response_model=ValidationReport)
def admin_validate() -> ValidationReport:
    return validate_campus(engine=get_engine(), data_dir=_data_dir())


@router.post("/export-seed")
def admin_export_seed() -> dict[str, Any]:
    res = _write_backup(get_engine(), _data_dir())
    return {"ok": True, "path": res["seed_path"], "db_backup": res["db_backup"]}


@router.post("/backup")
def admin_backup_now() -> dict[str, Any]:
    res = _write_backup(get_engine(), _data_dir())
    return {"ok": True, **res}


@router.post("/rebuild")
def admin_rebuild() -> dict[str, bool]:
    rebuild_graph(engine=get_engine())
    return {"ok": True}


# --- Raw video range streaming (admin only) ---

raw_router = APIRouter(tags=["admin-media"])


@raw_router.get("/media/raw/{zone}/{filename}")
def stream_raw_video(
    zone: str,
    filename: str,
    request: Request,
    authorization: Optional[str] = Header(None),
    token: Optional[str] = Query(None),
):
    bearer = authorization[7:].strip() if authorization and authorization.startswith("Bearer ") else token
    _verify_token(bearer)

    raw_root = _raw_dir().resolve()
    target = (raw_root / zone / filename).resolve()
    if not str(target).startswith(str(raw_root) + os.sep) or not target.is_file():
        raise HTTPException(status_code=404, detail="raw video not found")

    file_size = target.stat().st_size
    range_header = request.headers.get("range")
    if range_header and range_header.startswith("bytes="):
        spec = range_header[6:].strip()
        start_str, _, end_str = spec.partition("-")
        start = int(start_str) if start_str else 0
        end = int(end_str) if end_str else file_size - 1
        end = min(end, file_size - 1)
        if start > end or start >= file_size:
            raise HTTPException(status_code=416, detail="invalid range")
        length = end - start + 1

        def _iter_range():
            with target.open("rb") as f:
                f.seek(start)
                rem = length
                while rem > 0:
                    chunk = f.read(min(65536, rem))
                    if not chunk:
                        break
                    rem -= len(chunk)
                    yield chunk

        return StreamingResponse(
            _iter_range(),
            status_code=206,
            media_type="video/mp4",
            headers={
                "Content-Range": f"bytes {start}-{end}/{file_size}",
                "Accept-Ranges": "bytes",
                "Content-Length": str(length),
            },
        )

    def _iter_all():
        with target.open("rb") as f:
            while True:
                chunk = f.read(65536)
                if not chunk:
                    break
                yield chunk

    return StreamingResponse(
        _iter_all(),
        media_type="video/mp4",
        headers={"Accept-Ranges": "bytes", "Content-Length": str(file_size)},
    )
