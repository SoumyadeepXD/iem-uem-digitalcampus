"""Junction link proposal geometry (Section 6.7)."""

from __future__ import annotations

import math
import uuid
from dataclasses import dataclass
from typing import Any, Sequence

from sqlalchemy import Engine
from sqlmodel import Session, select

from backend.db import get_engine
from backend.models import Level, Link, PathRecord
from pipeline.config import load_config
from pipeline.geometry import project


@dataclass
class ProposeResult:
    created: list[Link]
    warnings: list[str]


def _seg_intersection(
    a1: Sequence[float],
    a2: Sequence[float],
    b1: Sequence[float],
    b2: Sequence[float],
) -> tuple[float, float] | None:
    """Return proper intersection point of segments a1-a2 and b1-b2, or None."""
    x1, y1 = float(a1[0]), float(a1[1])
    x2, y2 = float(a2[0]), float(a2[1])
    x3, y3 = float(b1[0]), float(b1[1])
    x4, y4 = float(b2[0]), float(b2[1])

    denom = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4)
    if abs(denom) < 1e-9:
        return None

    t = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / denom
    u = -((x1 - x2) * (y1 - y3) - (y1 - y2) * (x1 - x3)) / denom

    if 0.0 <= t <= 1.0 and 0.0 <= u <= 1.0:
        return (x1 + t * (x2 - x1), y1 + t * (y2 - y1))
    return None


def _segments_overlap_collinear(
    a1: Sequence[float],
    a2: Sequence[float],
    b1: Sequence[float],
    b2: Sequence[float],
    m_per_px: float,
) -> bool:
    """True if segments are within 0.5 m and parallel (<= 5 deg) for > 3 m."""
    dx1, dy1 = float(a2[0]) - float(a1[0]), float(a2[1]) - float(a1[1])
    dx2, dy2 = float(b2[0]) - float(b1[0]), float(b2[1]) - float(b1[1])
    len1 = math.hypot(dx1, dy1)
    len2 = math.hypot(dx2, dy2)
    if len1 < 1e-6 or len2 < 1e-6:
        return False

    cos_ang = max(-1.0, min(1.0, abs(dx1 * dx2 + dy1 * dy2) / (len1 * len2)))
    ang_deg = math.degrees(math.acos(cos_ang))
    if ang_deg > 5.0:
        return False

    # Project b1, b2 onto line of a1-a2
    ux, uy = dx1 / len1, dy1 / len1
    # Perpendicular distance from b1 to line a1-a2
    px1, py1 = float(b1[0]) - float(a1[0]), float(b1[1]) - float(a1[1])
    perp_px = abs(px1 * (-uy) + py1 * ux)
    if perp_px * m_per_px > 0.5:
        return False

    t1 = px1 * ux + py1 * uy
    px2, py2 = float(b2[0]) - float(a1[0]), float(b2[1]) - float(a1[1])
    t2 = px2 * ux + py2 * uy
    lo, hi = min(t1, t2), max(t1, t2)
    overlap_px = min(len1, hi) - max(0.0, lo)
    return (overlap_px * m_per_px) > 3.0


def _are_twins(a: PathRecord, b: PathRecord) -> bool:
    return a.reverse_of == b.id or b.reverse_of == a.id


def propose_links(
    level_id: str,
    engine: Engine | None = None,
    cfg: dict[str, Any] | None = None,
    save: bool = True,
) -> ProposeResult:
    """Propose junction links on a level per Section 6.7."""
    if engine is None:
        engine = get_engine()
    if cfg is None:
        cfg = load_config()

    snap_m = float(cfg["geometry"]["snap_m"])
    dedupe_m = float(cfg["geometry"]["junction_dedupe_m"])

    with Session(engine, expire_on_commit=False) as session:
        level = session.get(Level, level_id)
        if level is None:
            raise ValueError(f"Level '{level_id}' not found")
        if level.m_per_px is None or level.m_per_px <= 0:
            raise ValueError(f"Level '{level_id}' is not calibrated (m_per_px is null)")
        m_per_px = float(level.m_per_px)

        paths = list(
            session.exec(
                select(PathRecord).where(PathRecord.level_id == level_id).order_by(PathRecord.id)
            ).all()
        )
        existing_links = list(session.exec(select(Link).where(Link.kind == "junction")).all())

        created: list[Link] = []
        warnings: list[str] = []

        for i in range(len(paths)):
            for j in range(i + 1, len(paths)):
                pa = paths[i]
                pb = paths[j]
                if _are_twins(pa, pb):
                    continue
                if len(pa.polyline) < 2 or len(pb.polyline) < 2:
                    continue

                # 3. Collinear-overlap guard
                overlaps = False
                for ia in range(len(pa.polyline) - 1):
                    for ib in range(len(pb.polyline) - 1):
                        if _segments_overlap_collinear(
                            pa.polyline[ia],
                            pa.polyline[ia + 1],
                            pb.polyline[ib],
                            pb.polyline[ib + 1],
                            m_per_px,
                        ):
                            overlaps = True
                            break
                    if overlaps:
                        break
                if overlaps:
                    warnings.append(f"overlapping paths {pa.id},{pb.id}")
                    continue

                candidates: list[tuple[float, float]] = []

                # 1. Segment-segment intersections
                for ia in range(len(pa.polyline) - 1):
                    for ib in range(len(pb.polyline) - 1):
                        pt = _seg_intersection(
                            pa.polyline[ia],
                            pa.polyline[ia + 1],
                            pb.polyline[ib],
                            pb.polyline[ib + 1],
                        )
                        if pt is not None:
                            candidates.append(pt)

                # 2. Endpoints within snap_m
                for ep in (pa.polyline[0], pa.polyline[-1]):
                    proj = project(pb.polyline, ep, m_per_px)
                    if proj.distance <= snap_m:
                        # P = projection onto B; approximate with ep (within snap_m) or sample on B
                        from pipeline.geometry import sample

                        candidates.append(sample(pb.polyline, proj.s, m_per_px))

                for ep in (pb.polyline[0], pb.polyline[-1]):
                    proj = project(pa.polyline, ep, m_per_px)
                    if proj.distance <= snap_m:
                        from pipeline.geometry import sample

                        candidates.append(sample(pa.polyline, proj.s, m_per_px))

                # 4. Dedupe proposals within junction_dedupe_m
                deduped: list[tuple[float, float]] = []
                for pt in candidates:
                    if all(
                        math.hypot(pt[0] - q[0], pt[1] - q[1]) * m_per_px > dedupe_m
                        for q in deduped
                    ):
                        deduped.append(pt)

                # 5. Convert to Link(kind=junction, status=proposed) if no equivalent exists
                for pt in deduped:
                    sa = round(project(pa.polyline, pt, m_per_px).s, 3)
                    sb = round(project(pb.polyline, pt, m_per_px).s, 3)

                    dup_exists = False
                    for lnk in existing_links + created:
                        if lnk.path_a == pa.id and lnk.path_b == pb.id:
                            if abs(lnk.s_a - sa) <= dedupe_m and abs(lnk.s_b - sb) <= dedupe_m:
                                dup_exists = True
                                break
                        elif lnk.path_a == pb.id and lnk.path_b == pa.id:
                            if abs(lnk.s_a - sb) <= dedupe_m and abs(lnk.s_b - sa) <= dedupe_m:
                                dup_exists = True
                                break

                    if dup_exists:
                        continue

                    new_link = Link(
                        id=f"prop_{uuid.uuid4().hex[:10]}",
                        kind="junction",
                        path_a=pa.id,
                        s_a=sa,
                        path_b=pb.id,
                        s_b=sb,
                        status="proposed",
                        label=None,
                    )
                    created.append(new_link)
                    if save:
                        session.add(new_link)

        if save and created:
            session.commit()

    return ProposeResult(created=created, warnings=warnings)
