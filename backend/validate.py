"""Campus graph and data integrity validation (Phase 5 Task 9)."""

from __future__ import annotations

from collections import Counter, defaultdict, deque
from pathlib import Path
import re

from sqlalchemy import Engine
from sqlmodel import Session, select

from backend.db import get_engine
from backend.graph import rebuild_graph
from backend.models import Level, Link, Node, PathRecord, Place
from backend.schemas import ValidationIssue, ValidationReport
from pipeline.config import REPO_ROOT, load_config


def validate_campus(
    engine: Engine | None = None,
    data_dir: Path | None = None,
) -> ValidationReport:
    if engine is None:
        engine = get_engine()
    if data_dir is None:
        data_dir = REPO_ROOT / "data"

    cfg = load_config()
    issues: list[ValidationIssue] = []

    # Build full graph including draft/processed paths to inspect connectivity
    graph = rebuild_graph(engine=engine, cfg=cfg, published_only=False)

    with Session(engine) as session:
        levels = list(session.exec(select(Level)).all())
        paths = list(session.exec(select(PathRecord)).all())
        links = list(session.exec(select(Link)).all())
        places = list(session.exec(select(Place)).all())
        nodes = list(session.exec(select(Node)).all())

    # 1. Levels without m_per_px
    for lvl in levels:
        if lvl.m_per_px is None or lvl.m_per_px <= 0:
            issues.append(
                ValidationIssue(
                    kind="uncalibrated_level",
                    entity_id=lvl.id,
                    message=f"Level '{lvl.name}' has no m_per_px scale calibration",
                    editor_path="/admin/levels",
                )
            )

    # 2. Broken links & unpublished paths referenced by links
    path_by_id = {p.id: p for p in paths}
    linked_paths: set[str] = set()
    for lnk in links:
        if lnk.status == "confirmed":
            linked_paths.add(lnk.path_a)
            linked_paths.add(lnk.path_b)
        if lnk.id in graph.broken_links:
            issues.append(
                ValidationIssue(
                    kind="broken_link",
                    entity_id=lnk.id,
                    message=f"Link {lnk.id} ({lnk.path_a} <-> {lnk.path_b}) fails anchor resolution",
                    editor_path="/admin/links",
                )
            )
        for pid in (lnk.path_a, lnk.path_b):
            p = path_by_id.get(pid)
            if p and p.status != "published":
                issues.append(
                    ValidationIssue(
                        kind="unpublished_linked_path",
                        entity_id=pid,
                        message=f"Link {lnk.id} references unpublished path '{pid}' (status={p.status})",
                        editor_path=f"/admin/paths/{pid}",
                    )
                )

    # 3. Orphan paths (no links and not a twin of a linked path) & dead ends
    lift_or_stairs_paths: set[str] = set()
    for lnk in links:
        if lnk.kind in ("lift", "stairs"):
            lift_or_stairs_paths.add(lnk.path_a)
            lift_or_stairs_paths.add(lnk.path_b)

    covered_lobby_paths = set(lift_or_stairs_paths)
    for lnk in links:
        if lnk.kind == "junction" and lnk.status == "confirmed":
            if lnk.path_a in lift_or_stairs_paths and re.search(r"_path(?:01|11)(?:_rev)?$", lnk.path_b):
                covered_lobby_paths.add(lnk.path_b)
            if lnk.path_b in lift_or_stairs_paths and re.search(r"_path(?:01|11)(?:_rev)?$", lnk.path_a):
                covered_lobby_paths.add(lnk.path_a)

    for p in paths:
        if bool((p.params or {}).get("needs_geometry")) or len(p.polyline) < 2:
            issues.append(
                ValidationIssue(
                    kind="needs_geometry",
                    entity_id=p.id,
                    message=f"Path '{p.id}' needs geometry",
                    editor_path=f"/admin/paths/{p.id}",
                )
            )
        is_linked = p.id in linked_paths or (p.reverse_of in linked_paths if p.reverse_of else False)
        if not is_linked:
            issues.append(
                ValidationIssue(
                    kind="orphan_path",
                    entity_id=p.id,
                    message=f"Path '{p.id}' has no links",
                    editor_path=f"/admin/paths/{p.id}",
                )
            )
        if re.search(r"_path(?:01|11)(?:_rev)?$", p.id) and p.id not in covered_lobby_paths:
            issues.append(
                ValidationIssue(
                    kind="implicit_lift_link",
                    entity_id=p.id,
                    message=f"implicit lift link: Path '{p.id}' uses fallback lift/stairs chip without an explicit lift link",
                    editor_path="/admin/links",
                )
            )

    # 4. Duplicate place names
    name_counts = Counter(pl.name.strip().casefold() for pl in places)
    for pl in places:
        if name_counts[pl.name.strip().casefold()] > 1:
            issues.append(
                ValidationIssue(
                    kind="duplicate_place",
                    entity_id=pl.id,
                    message=f"Duplicate place name '{pl.name}'",
                    editor_path="/admin/places",
                )
            )

    # 5. Nodes missing frame files
    missing_frames_by_path: dict[str, int] = defaultdict(int)
    for n in nodes:
        p = path_by_id.get(n.path_id)
        if not p:
            continue
        f_path = data_dir / "frames" / p.id / f"v{p.version}" / f"{n.idx:04d}.webp"
        if not f_path.exists():
            missing_frames_by_path[p.id] += 1
    for pid, cnt in missing_frames_by_path.items():
        issues.append(
            ValidationIssue(
                kind="missing_frames",
                entity_id=pid,
                message=f"Path '{pid}' is missing {cnt} frame file(s)",
                editor_path=f"/admin/paths/{pid}",
            )
        )

    # 6. Graph connected components (over paths via confirmed links & twins)
    padj: dict[str, set[str]] = {p.id: set() for p in paths}
    for pid, tid in graph.twin_of.items():
        if pid in padj and tid in padj:
            padj[pid].add(tid)
            padj[tid].add(pid)
    for lnk in links:
        if lnk.status == "confirmed" and lnk.id not in graph.broken_links:
            if lnk.path_a in padj and lnk.path_b in padj:
                padj[lnk.path_a].add(lnk.path_b)
                padj[lnk.path_b].add(lnk.path_a)

    visited: set[str] = set()
    components: list[list[str]] = []
    for pid in sorted(padj.keys()):
        if pid in visited:
            continue
        comp: list[str] = []
        q = deque([pid])
        visited.add(pid)
        while q:
            cur = q.popleft()
            comp.append(cur)
            for nxt in padj[cur]:
                if nxt not in visited:
                    visited.add(nxt)
                    q.append(nxt)
        components.append(sorted(comp))

    components.sort(key=len, reverse=True)
    largest = set(components[0]) if components else set()
    unreachable_places = [pl.name for pl in places if pl.path_id not in largest]

    # Rebuild public graph back to published_only=True
    rebuild_graph(engine=engine, cfg=cfg, published_only=True)

    return ValidationReport(
        ok=(len(issues) == 0 and len(unreachable_places) == 0),
        issues=issues,
        components=components,
        unreachable_places=unreachable_places,
    )
