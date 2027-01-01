from pathlib import Path

from sqlmodel import Session

from backend.db import get_engine
from backend.graph import rebuild_graph
from backend.models import Link
from backend.seed import seed_database
from pipeline.config import REPO_ROOT


def _seed_temp_db(tmp_path: Path):
    db_path = tmp_path / "graph_test.db"
    engine = get_engine(db_path)
    fixtures_dir = REPO_ROOT / "data" / "fixtures"
    seed_database(fixtures_dir / "seed" / "campus_seed.json", engine=engine, data_dir=fixtures_dir)
    return engine


def test_twin_index_symmetry(tmp_path: Path):
    engine = _seed_temp_db(tmp_path)
    g = rebuild_graph(engine=engine)

    assert g.twin_of["outdoor_na_path01"] == "outdoor_na_path01_rev"
    assert g.twin_of["outdoor_na_path01_rev"] == "outdoor_na_path01"
    assert g.twin_of["blockA_g_path01"] == "blockA_g_path01_rev"

    # Start of path01 maps to end of path01_rev, and vice versa
    p01_nodes = g.nodes_by_path["outdoor_na_path01"]
    p01_rev_nodes = g.nodes_by_path["outdoor_na_path01_rev"]
    assert g.twin_index["outdoor_na_path01"][0] == len(p01_rev_nodes) - 1
    assert g.twin_index["outdoor_na_path01"][-1] == 0

    # Check twin turn & back moves exist on node 0
    moves_0 = g.moves["outdoor_na_path01"][0]
    kinds = {m.k for m in moves_0}
    assert "turn" in kinds
    # At node 0, twin is at last node of rev so t+1 doesn't exist; at node 10, back exists
    moves_10 = g.moves["outdoor_na_path01"][10]
    assert {m.k for m in moves_10} >= {"turn", "back"}
    assert len(p01_nodes) == len(p01_rev_nodes)


def test_junction_moves_t_junction_and_end_join(tmp_path: Path):
    engine = _seed_temp_db(tmp_path)
    g = rebuild_graph(engine=engine)

    # T-junction: outdoor_na_path01 x outdoor_na_path02 at s_a=157.5, s_b=105.0
    na_id, nb_id = g.resolved_links["link_j_p01_p02"]
    na = g.nodes_by_id[na_id]
    nb = g.nodes_by_id[nb_id]
    moves_on_a = [m for m in g.moves[na.path_id][na.idx] if m.k == "junction"]
    # path02 has no twin, and nb is in the middle -> forward onto path02 + backward (rw=True) onto path02
    assert len(moves_on_a) == 2
    assert any(not m.rw for m in moves_on_a)
    assert any(m.rw for m in moves_on_a)

    # End-join: outdoor_na_path02 (end, s_a=240.0) x outdoor_na_path03 (end, s_b=292.5)
    na2_id, nb2_id = g.resolved_links["link_j_p02_p03"]
    na2 = g.nodes_by_id[na2_id]
    moves_from_2_to_3 = [m for m in g.moves[na2.path_id][na2.idx] if m.k == "junction"]
    # At end of path03, only backward (rw=True) onto path03 is available
    assert len(moves_from_2_to_3) == 1
    assert moves_from_2_to_3[0].rw is True


def test_entrance_and_stairs_bidirectional_and_broken_link(tmp_path: Path):
    engine = _seed_temp_db(tmp_path)

    # Add a broken link far beyond any path length
    with Session(engine) as s:
        s.add(
            Link(
                id="link_broken_test",
                kind="junction",
                path_a="outdoor_na_path04",
                s_a=9999.0,
                path_b="outdoor_na_path05",
                s_b=0.0,
                status="confirmed",
            )
        )
        s.commit()

    g = rebuild_graph(engine=engine)
    assert "link_broken_test" in g.broken_links
    assert "link_broken_test" not in g.resolved_links

    # Entrance bidirectional
    ea_id, eb_id = g.resolved_links["link_e_blockA"]
    ea = g.nodes_by_id[ea_id]
    eb = g.nodes_by_id[eb_id]
    assert any(m.k == "entrance" and m.to == eb_id for m in g.moves[ea.path_id][ea.idx])
    assert any(m.k == "entrance" and m.to == ea_id for m in g.moves[eb.path_id][eb.idx])

    # Stairs bidirectional
    sa_id, sb_id = g.resolved_links["link_s_blockA"]
    sa = g.nodes_by_id[sa_id]
    sb = g.nodes_by_id[sb_id]
    assert any(m.k == "stairs" and m.to == sb_id for m in g.moves[sa.path_id][sa.idx])
    assert any(m.k == "stairs" and m.to == sa_id for m in g.moves[sb.path_id][sb.idx])


def test_vertical_move_labels_both_directions_and_cross_zone(tmp_path: Path):
    from backend.graph import _vertical_move_label
    from backend.models import Level

    engine = _seed_temp_db(tmp_path)
    with Session(engine) as s:
        s.add(
            Link(
                id="link_lift_same_zone",
                kind="lift",
                path_a="blockA_g_path02",
                s_a=15.0,
                path_b="blockA_f1_path01",
                s_b=0.0,
                status="confirmed",
                label="Stale stored label",
            )
        )
        s.add(
            Link(
                id="link_lift_cross_zone",
                kind="lift",
                path_a="blockA_f1_path01",
                s_a=0.0,
                path_b="library_g_path01",
                s_b=0.0,
                status="confirmed",
                label="Stale cross-zone label",
            )
        )
        s.commit()

    g = rebuild_graph(engine=engine)
    la_id, lb_id = g.resolved_links["link_lift_same_zone"]
    la = g.nodes_by_id[la_id]
    lb = g.nodes_by_id[lb_id]
    assert any(m.k == "lift" and m.to == lb_id and m.label == "Lift to floor 1" for m in g.moves[la.path_id][la.idx])
    assert any(m.k == "lift" and m.to == la_id and m.label == "Lift to ground floor" for m in g.moves[lb.path_id][lb.idx])

    ca_id, cb_id = g.resolved_links["link_lift_cross_zone"]
    ca = g.nodes_by_id[ca_id]
    cb = g.nodes_by_id[cb_id]
    assert any(m.k == "lift" and m.to == cb_id and m.label == "Lift to ground floor (library)" for m in g.moves[ca.path_id][ca.idx])
    assert any(m.k == "lift" and m.to == ca_id and m.label == "Lift to floor 1 (blockA)" for m in g.moves[cb.path_id][cb.idx])

    l23_f4 = Level(id="block23_f4", name="B23 F4", kind="floor", zone="block23", floor_code="f4", order=4)
    l3_f5 = Level(id="block3_f5", name="B3 F5", kind="floor", zone="block3", floor_code="f5", order=5)
    assert _vertical_move_label("lift", l23_f4, l3_f5) == "Lift to floor 5 (Block 3)"
    assert _vertical_move_label("lift", l3_f5, l23_f4) == "Lift to floor 4 (Block 2/3)"
