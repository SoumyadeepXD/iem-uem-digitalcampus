"""Polyline geometry, heading, and angle utilities (Sections 3.3 & 6.1)."""

from __future__ import annotations

import math
from typing import NamedTuple, Sequence

from pipeline.config import load_config

Point = tuple[float, float] | Sequence[float]


class Projection(NamedTuple):
    s: float
    distance: float


def heading_from_vector(dx: float, dy: float) -> float:
    """Return heading in [0, 360) degrees clockwise from plan-up (y-down)."""
    deg = math.degrees(math.atan2(dx, -dy))
    return (deg + 360.0) % 360.0


def angle_diff(a: float, b: float) -> float:
    """Return signed difference (b - a) in [-180, 180). Positive = right."""
    return ((b - a + 540.0) % 360.0) - 180.0


def cum_len(polyline: Sequence[Point], m_per_px: float) -> list[float]:
    """Return cumulative length in meters at each vertex of polyline."""
    if not polyline:
        return []
    cum = [0.0]
    for i in range(1, len(polyline)):
        dx = float(polyline[i][0]) - float(polyline[i - 1][0])
        dy = float(polyline[i][1]) - float(polyline[i - 1][1])
        cum.append(cum[-1] + math.hypot(dx, dy) * m_per_px)
    return cum


def total_len(polyline: Sequence[Point], m_per_px: float) -> float:
    """Return total polyline length in meters."""
    cum = cum_len(polyline, m_per_px)
    return cum[-1] if cum else 0.0


def sample(polyline: Sequence[Point], s_m: float, m_per_px: float) -> tuple[float, float]:
    """Sample (x, y) in plan pixels at distance s_m along polyline (clamped to [0, L])."""
    if not polyline:
        raise ValueError("Polyline must not be empty")
    if len(polyline) == 1:
        return (float(polyline[0][0]), float(polyline[0][1]))

    cum = cum_len(polyline, m_per_px)
    total = cum[-1]
    if total <= 0.0 or s_m <= 0.0:
        return (float(polyline[0][0]), float(polyline[0][1]))
    if s_m >= total:
        return (float(polyline[-1][0]), float(polyline[-1][1]))

    for i in range(1, len(cum)):
        if s_m <= cum[i]:
            seg_len = cum[i] - cum[i - 1]
            if seg_len <= 1e-12:
                return (float(polyline[i][0]), float(polyline[i][1]))
            t = (s_m - cum[i - 1]) / seg_len
            x = float(polyline[i - 1][0]) + t * (float(polyline[i][0]) - float(polyline[i - 1][0]))
            y = float(polyline[i - 1][1]) + t * (float(polyline[i][1]) - float(polyline[i - 1][1]))
            return (x, y)

    return (float(polyline[-1][0]), float(polyline[-1][1]))


def heading_at(
    polyline: Sequence[Point],
    s_m: float,
    m_per_px: float,
    window_m: float | None = None,
    fallback: float = 0.0,
) -> float:
    """Compute heading at distance s_m using a +/- window_m chord along polyline."""
    if len(polyline) < 2:
        return fallback
    if window_m is None:
        window_m = float(load_config()["geometry"]["heading_window_m"])

    total = total_len(polyline, m_per_px)
    if total <= 1e-12:
        return fallback

    s_clamped = max(0.0, min(s_m, total))
    sa = max(0.0, s_clamped - window_m)
    sb = min(total, s_clamped + window_m)
    xa, ya = sample(polyline, sa, m_per_px)
    xb, yb = sample(polyline, sb, m_per_px)
    dx, dy = xb - xa, yb - ya
    if math.hypot(dx, dy) > 1e-9:
        return heading_from_vector(dx, dy)

    # Fallback to local segment direction if chord collapsed
    cum = cum_len(polyline, m_per_px)
    for i in range(1, len(cum)):
        if s_clamped <= cum[i] or i == len(cum) - 1:
            sdx = float(polyline[i][0]) - float(polyline[i - 1][0])
            sdy = float(polyline[i][1]) - float(polyline[i - 1][1])
            if math.hypot(sdx, sdy) > 1e-9:
                return heading_from_vector(sdx, sdy)
    return fallback


def project(polyline: Sequence[Point], point: Point, m_per_px: float) -> Projection:
    """Project point (x, y) onto polyline, returning Projection(s_m, distance_m)."""
    if not polyline:
        raise ValueError("Polyline must not be empty")
    px, py = float(point[0]), float(point[1])
    if len(polyline) == 1:
        dx = px - float(polyline[0][0])
        dy = py - float(polyline[0][1])
        return Projection(0.0, math.hypot(dx, dy) * m_per_px)

    cum = cum_len(polyline, m_per_px)
    best_s = 0.0
    best_dist_px = float("inf")

    for i in range(1, len(polyline)):
        ax, ay = float(polyline[i - 1][0]), float(polyline[i - 1][1])
        bx, by = float(polyline[i][0]), float(polyline[i][1])
        vx, vy = bx - ax, by - ay
        seg_len_sq = vx * vx + vy * vy
        if seg_len_sq <= 1e-12:
            t = 0.0
        else:
            t = max(0.0, min(1.0, ((px - ax) * vx + (py - ay) * vy) / seg_len_sq))
        cx = ax + t * vx
        cy = ay + t * vy
        dist_px = math.hypot(px - cx, py - cy)
        if dist_px < best_dist_px:
            best_dist_px = dist_px
            best_s = cum[i - 1] + t * (cum[i] - cum[i - 1])

    return Projection(best_s, best_dist_px * m_per_px)
