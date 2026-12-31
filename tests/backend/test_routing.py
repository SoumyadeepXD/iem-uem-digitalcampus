from pathlib import Path

import pytest

from backend.db import get_engine
from backend.graph import rebuild_graph
from backend.routing import NoRouteError, compute_route
from backend.seed import seed_database
from pipeline.config import REPO_ROOT


@pytest.fixture
def fixture_graph(tmp_path: Path):
    db_path = tmp_path / "route_test.db"
    engine = get_engine(db_path)
    fixtures_dir = REPO_ROOT / "data" / "fixtures"
    seed_database(fixtures_dir / "seed" / "campus_seed.json", engine=engine, data_dir=fixtures_dir)
    return rebuild_graph(engine=engine)


def test_route_block_a_entrance_to_lab_101(fixture_graph):
    # Block A Entrance -> Block A Lab 101 ≈ 25 + 8 = 33 m
    route = compute_route(
        fixture_graph,
        "block-a-entrance",
        "block-a-lab-101",
        dest_display_name="Block A Lab 101",
    )
    assert route.distance_m == pytest.approx(33.0, abs=2.0)
    kinds = [t.kind for t in route.transitions]
    assert "entrance" in kinds
    assert "junction" in kinds
    assert any("Enter Block A" in inst.text for inst in route.instructions)
    assert route.instructions[-1].text == "You have arrived at Block A Lab 101"


def test_route_seminar_hall_to_lab_101_uses_stairs_and_reverse_walk(fixture_graph):
    # Block A Seminar Hall -> Block A Lab 101 ≈ 35 + 7 = 42 m
    route = compute_route(
        fixture_graph,
        "block-a-seminar-hall",
        "block-a-lab-101",
        dest_display_name="Block A Lab 101",
    )
    assert route.distance_m == pytest.approx(42.0, abs=2.0)
    assert any(t.kind == "stairs" for t in route.transitions)
    assert any(s.step == -1 for s in route.segments)


def test_route_library_to_central_crossing(fixture_graph):
    route = compute_route(
        fixture_graph,
        "library",
        "central-crossing",
        dest_display_name="Central Crossing",
    )
    # 20m (library_g_path01 rev) + 27m (path05 rev) + 82.5m (path01_rev from 240 to 157.5) ≈ 129.5 m
    assert route.distance_m == pytest.approx(129.5, abs=2.5)
    assert any(t.kind == "entrance" for t in route.transitions)
    assert any("Exit to outdoors" in inst.text for inst in route.instructions)


def test_route_accessible_excludes_stairs(fixture_graph):
    with pytest.raises(NoRouteError) as exc:
        compute_route(
            fixture_graph,
            "block-a-seminar-hall",
            "block-a-lab-101",
            accessible=True,
        )
    assert exc.value.detail == "no accessible route"


def test_route_uses_twin_instead_of_reverse_walk(fixture_graph):
    # Traveling east-to-west on outdoor_na_path01 uses outdoor_na_path01_rev (step == 1), never step == -1
    route = compute_route(
        fixture_graph,
        "outdoor_na_path01:0150",
        "outdoor_na_path01:0050",
    )
    assert all(s.step == 1 for s in route.segments)
    assert any(s.path_id == "outdoor_na_path01_rev" for s in route.segments)
