import pytest

from pipeline.geometry import (
    angle_diff,
    cum_len,
    heading_at,
    heading_from_vector,
    project,
    sample,
    total_len,
)


def test_heading_cardinals():
    assert heading_from_vector(0, -1) == pytest.approx(0.0)    # up
    assert heading_from_vector(1, 0) == pytest.approx(90.0)    # right
    assert heading_from_vector(0, 1) == pytest.approx(180.0)   # down
    assert heading_from_vector(-1, 0) == pytest.approx(270.0)  # left


def test_angle_diff_wraparound():
    assert angle_diff(350, 10) == pytest.approx(20.0)
    assert angle_diff(10, 350) == pytest.approx(-20.0)
    assert angle_diff(0, 180) == pytest.approx(-180.0)
    assert angle_diff(90, 180) == pytest.approx(90.0)
    assert angle_diff(180, 90) == pytest.approx(-90.0)


def test_straight_line_cum_len_sample_project():
    poly = [(0.0, 0.0), (100.0, 0.0)]
    m_per_px = 0.1  # 10 m total
    assert cum_len(poly, m_per_px) == pytest.approx([0.0, 10.0])
    assert total_len(poly, m_per_px) == pytest.approx(10.0)

    # Clamping
    assert sample(poly, -5.0, m_per_px) == pytest.approx((0.0, 0.0))
    assert sample(poly, 20.0, m_per_px) == pytest.approx((100.0, 0.0))
    assert sample(poly, 5.0, m_per_px) == pytest.approx((50.0, 0.0))

    # Heading right = 90
    assert heading_at(poly, 5.0, m_per_px) == pytest.approx(90.0)

    # Projection
    proj = project(poly, (50.0, 20.0), m_per_px)
    assert proj.s == pytest.approx(5.0)
    assert proj.distance == pytest.approx(2.0)


def test_l_shape_polyline():
    # Down 10m, then right 10m (m_per_px = 0.1)
    poly = [(0.0, 0.0), (0.0, 100.0), (100.0, 100.0)]
    m_per_px = 0.1
    assert cum_len(poly, m_per_px) == pytest.approx([0.0, 10.0, 20.0])

    assert sample(poly, 15.0, m_per_px) == pytest.approx((50.0, 100.0))
    assert heading_at(poly, 3.0, m_per_px) == pytest.approx(180.0)
    assert heading_at(poly, 15.0, m_per_px) == pytest.approx(90.0)
    # At the corner (s=10), window 1.5 goes from (0, 85) to (15, 100) -> dx=15, dy=15 -> 135 deg
    assert heading_at(poly, 10.0, m_per_px, window_m=1.5) == pytest.approx(135.0)

    # Project near second segment
    s, dist = project(poly, (80.0, 110.0), m_per_px)
    assert s == pytest.approx(18.0)
    assert dist == pytest.approx(1.0)
