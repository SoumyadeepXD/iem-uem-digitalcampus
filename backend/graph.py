"""In-memory navigation graph engine (Sections 5, 6.6, 6.8)."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Optional

from sqlalchemy import Engine
from sqlmodel import Session, select

from backend.db import get_engine
from backend.models import Building, Level, Link, Node, PathRecord, Place
from backend.schemas import MoveOut
from pipeline.config import load_config


@dataclass
class GraphEdge:
    to: str
    cost: float
    geom_m: float
    kind: str  # walk | reverse_walk | turn | junction | entrance | stairs | lift
    link_id: Optional[str] = None


@dataclass
class GraphState:
    levels: dict[str, Level] = field(default_factory=dict)
    paths: dict[str, PathRecord] = field(default_factory=dict)
    nodes_by_path: dict[str, list[Node]] = field(default_factory=dict)
    nodes_by_id: dict[str, Node] = field(default_factory=dict)
    twin_of: dict[str, str] = field(default_factory=dict)
    twin_index: dict[str, list[int]] = field(default_factory=dict)
    moves: dict[str, dict[int, list[MoveOut]]] = field(default_factory=dict)
    adj: dict[str, list[GraphEdge]] = field(default_factory=dict)
    resolved_links: dict[str, tuple[str, str]] = field(default_factory=dict)
    broken_links: set[str] = field(default_factory=set)
    resolved_places: dict[str, str] = field(default_factory=dict)
    broken_places: set[str] = field(default_factory=set)
    buildings: dict[str, Building] = field(default_factory=dict)


_GRAPH_STATE: Optional[GraphState] = None


def get_graph() -> GraphState:
    global _GRAPH_STATE
    if _GRAPH_STATE is None:
        _GRAPH_STATE = rebuild_graph()
    return _GRAPH_STATE


def set_graph(state: GraphState) -> None:
    global _GRAPH_STATE
    _GRAPH_STATE = state


def resolve_anchor(
    nodes: list[Node],
    s_m: float,
    spacing_m: float,
    link_resolve_max_m: float,
) -> tuple[Optional[Node], float]:
    """Return (nearest_node, delta_s_m). Returns (None, inf) if nodes empty or beyond threshold."""
    if not nodes:
        return None, float("inf")
    best_node = min(nodes, key=lambda n: abs(n.s_m - s_m))
    dist = abs(best_node.s_m - s_m)
    threshold = max(2.0 * spacing_m, link_resolve_max_m)
    if dist > threshold:
        return None, dist
    return best_node, dist


def _zone_display_name(zone: str) -> str:
    z = zone.lower()
    if z == "block1":
        return "Block 1"
    if z == "block2":
        return "Block 2"
    if z == "block3":
        return "Block 3"
    if z == "block23":
        return "Block 2/3"
    return zone


def _vertical_move_label(
    kind: str,
    src_level: Optional[Level],
    dst_level: Optional[Level],
) -> str:
    prefix = "Lift" if kind == "lift" else "Stairs"
    if dst_level is None:
        return f"Take the {kind}"
    fc = dst_level.floor_code.lower()
    if fc == "g":
        floor_str = "ground floor"
    elif fc.startswith("f") and fc[1:].isdigit():
        floor_str = f"floor {fc[1:]}"
    else:
        floor_str = dst_level.name
    base = f"{prefix} to {floor_str}"
    if src_level is not None and src_level.zone != dst_level.zone:
        base = f"{base} ({_zone_display_name(dst_level.zone)})"
    return base


def _default_link_label(
    kind: str,
    src_level: Optional[Level],
    dst_level: Optional[Level],
    building_by_link: dict[str, Building],
    link_id: str,
) -> str:
    if kind == "entrance":
        if dst_level and dst_level.kind == "outdoor":
            return "Exit to outdoors"
        bld = building_by_link.get(link_id)
        if bld:
            return f"Enter {bld.name}"
        if dst_level:
            return f"Enter {dst_level.zone}"
        return "Enter building"
    if kind in ("stairs", "lift"):
        return _vertical_move_label(kind, src_level, dst_level)
    return kind.capitalize()


def rebuild_graph(
    engine: Engine | None = None,
    cfg: dict[str, Any] | None = None,
    published_only: bool = True,
) -> GraphState:
    """Rebuild the in-memory navigation graph from the database."""
    if engine is None:
        engine = get_engine()
    if cfg is None:
        cfg = load_config()

    geom_cfg = cfg["geometry"]
    routing_cfg = cfg["routing"]
    link_resolve_max_m = float(geom_cfg["link_resolve_max_m"])

    state = GraphState()

    with Session(engine) as session:
        levels = session.exec(select(Level)).all()
        state.levels = {lvl.id: lvl for lvl in levels}

        path_stmt = select(PathRecord)
        if published_only:
            path_stmt = path_stmt.where(PathRecord.status == "published")
        paths = session.exec(path_stmt).all()
        state.paths = {p.id: p for p in paths}

        for pid in state.paths:
            nodes = list(
                session.exec(
                    select(Node).where(Node.path_id == pid).order_by(Node.idx)
                ).all()
            )
            state.nodes_by_path[pid] = nodes
            state.moves[pid] = {}
            for n in nodes:
                state.nodes_by_id[n.id] = n
                state.adj[n.id] = []

        links = session.exec(select(Link).where(Link.status == "confirmed")).all()
        places = session.exec(select(Place)).all()
        buildings = session.exec(select(Building)).all()
        state.buildings = {b.id: b for b in buildings}

    building_by_link: dict[str, Building] = {}
    for b in state.buildings.values():
        for lid in b.entrance_link_ids:
            building_by_link[lid] = b

    # 1. Twins (Section 6.6)
    for pid, p in state.paths.items():
        if p.reverse_of and p.reverse_of in state.paths:
            base_id = p.reverse_of
            state.twin_of[pid] = base_id
            state.twin_of[base_id] = pid

    for pid, twin_id in state.twin_of.items():
        nodes_p = state.nodes_by_path.get(pid, [])
        nodes_r = state.nodes_by_path.get(twin_id, [])
        if not nodes_p or not nodes_r:
            continue
        lp = state.paths[pid].length_m or (nodes_p[-1].s_m if nodes_p else 0.0)
        lr = state.paths[twin_id].length_m or (nodes_r[-1].s_m if nodes_r else 0.0)
        mapping: list[int] = []
        for np_node in nodes_p:
            f = (np_node.s_m / lp) if lp > 1e-9 else 0.0
            target_s = (1.0 - f) * lr
            best_r = min(nodes_r, key=lambda nr: abs(nr.s_m - target_s))
            mapping.append(best_r.idx)
        state.twin_index[pid] = mapping

    # 2. Base path walking edges + twin moves
    rev_factor = float(routing_cfg["reverse_walk_cost_factor"])
    turn_cost = float(routing_cfg["turn_around_cost_m"])

    for pid, nodes in state.nodes_by_path.items():
        has_twin = pid in state.twin_of
        for i, n in enumerate(nodes):
            if i + 1 < len(nodes):
                nxt = nodes[i + 1]
                ds = max(0.0, nxt.s_m - n.s_m)
                state.adj[n.id].append(GraphEdge(to=nxt.id, cost=ds, geom_m=ds, kind="walk"))
            if not has_twin and i - 1 >= 0:
                prv = nodes[i - 1]
                ds = max(0.0, n.s_m - prv.s_m)
                state.adj[n.id].append(
                    GraphEdge(to=prv.id, cost=ds * rev_factor, geom_m=ds, kind="reverse_walk")
                )
            if has_twin:
                twin_id = state.twin_of[pid]
                twin_nodes = state.nodes_by_path.get(twin_id, [])
                t_idx_list = state.twin_index.get(pid, [])
                if i < len(t_idx_list) and twin_nodes:
                    t_idx = t_idx_list[i]
                    twin_node = twin_nodes[t_idx]
                    opp_b = (n.heading + 180.0) % 360.0
                    node_moves = state.moves[pid].setdefault(n.idx, [])
                    node_moves.append(
                        MoveOut(k="turn", to=twin_node.id, b=opp_b, label="Turn around", rw=False)
                    )
                    if t_idx + 1 < len(twin_nodes):
                        back_node = twin_nodes[t_idx + 1]
                        node_moves.append(
                            MoveOut(k="back", to=back_node.id, b=opp_b, label="Step back", rw=False)
                        )
                    state.adj[n.id].append(
                        GraphEdge(to=twin_node.id, cost=turn_cost, geom_m=0.0, kind="turn")
                    )

    # 3. Resolve links & add junction / entrance / stairs / lift moves + edges
    j_cost = float(routing_cfg["junction_cost_m"])
    e_cost = float(routing_cfg["entrance_cost_m"])
    s_cost_per_floor = float(routing_cfg["stairs_cost_m_per_floor"])
    l_cost = float(routing_cfg["lift_cost_m"])

    def _add_junction_moves(from_node: Node, to_pid: str, to_idx: int) -> None:
        to_nodes = state.nodes_by_path[to_pid]
        to_path = state.paths[to_pid]
        to_node = to_nodes[to_idx]
        if to_pid == from_node.path_id:
            return
        from_moves = state.moves[from_node.path_id].setdefault(from_node.idx, [])

        # Forward onto B
        if to_idx < len(to_nodes) - 1:
            from_moves.append(
                MoveOut(
                    k="junction",
                    to=to_node.id,
                    b=to_node.heading,
                    label=f"Toward {to_path.label_end}",
                    rw=False,
                )
            )
        # Backward onto B
        if to_pid in state.twin_of:
            twin_pid = state.twin_of[to_pid]
            t_list = state.twin_index.get(to_pid, [])
            if to_idx < len(t_list):
                t_node = state.nodes_by_path[twin_pid][t_list[to_idx]]
                from_moves.append(
                    MoveOut(
                        k="junction",
                        to=t_node.id,
                        b=(to_node.heading + 180.0) % 360.0,
                        label=f"Toward {to_path.label_start}",
                        rw=False,
                    )
                )
        elif to_idx > 0:
            prev_node = to_nodes[to_idx - 1]
            from_moves.append(
                MoveOut(
                    k="junction",
                    to=prev_node.id,
                    b=(to_node.heading + 180.0) % 360.0,
                    label=f"Toward {to_path.label_start}",
                    rw=True,
                )
            )

    for lnk in links:
        pa = state.paths.get(lnk.path_a)
        pb = state.paths.get(lnk.path_b)
        if pa is None or pb is None:
            state.broken_links.add(lnk.id)
            continue
        na, _ = resolve_anchor(state.nodes_by_path[pa.id], lnk.s_a, pa.spacing_m, link_resolve_max_m)
        nb, _ = resolve_anchor(state.nodes_by_path[pb.id], lnk.s_b, pb.spacing_m, link_resolve_max_m)
        if na is None or nb is None:
            state.broken_links.add(lnk.id)
            continue

        state.resolved_links[lnk.id] = (na.id, nb.id)

        if lnk.kind == "junction":
            _add_junction_moves(na, pb.id, nb.idx)
            _add_junction_moves(nb, pa.id, na.idx)
            state.adj[na.id].append(GraphEdge(to=nb.id, cost=j_cost, geom_m=0.0, kind="junction", link_id=lnk.id))
            state.adj[nb.id].append(GraphEdge(to=na.id, cost=j_cost, geom_m=0.0, kind="junction", link_id=lnk.id))
        else:
            lvl_a = state.levels.get(pa.level_id)
            lvl_b = state.levels.get(pb.level_id)
            if lnk.kind in ("stairs", "lift"):
                lbl_ab = _vertical_move_label(lnk.kind, lvl_a, lvl_b)
                lbl_ba = _vertical_move_label(lnk.kind, lvl_b, lvl_a)
            else:
                lbl_ab = lnk.label or _default_link_label(lnk.kind, lvl_a, lvl_b, building_by_link, lnk.id)
                lbl_ba = (
                    "Exit to outdoors"
                    if lnk.kind == "entrance" and lvl_a and lvl_a.kind == "outdoor"
                    else _default_link_label(lnk.kind, lvl_b, lvl_a, building_by_link, lnk.id)
                )
            state.moves[na.path_id].setdefault(na.idx, []).append(
                MoveOut(k=lnk.kind, to=nb.id, b=na.heading, label=lbl_ab, rw=False)  # type: ignore[arg-type]
            )
            state.moves[nb.path_id].setdefault(nb.idx, []).append(
                MoveOut(k=lnk.kind, to=na.id, b=nb.heading, label=lbl_ba, rw=False)  # type: ignore[arg-type]
            )
            if lnk.kind == "entrance":
                cost = e_cost
            elif lnk.kind == "stairs":
                floor_diff = abs((lvl_a.order if lvl_a else 0) - (lvl_b.order if lvl_b else 0))
                cost = s_cost_per_floor * max(1, floor_diff)
            else:
                cost = l_cost
            state.adj[na.id].append(GraphEdge(to=nb.id, cost=cost, geom_m=0.0, kind=lnk.kind, link_id=lnk.id))
            state.adj[nb.id].append(GraphEdge(to=na.id, cost=cost, geom_m=0.0, kind=lnk.kind, link_id=lnk.id))

    # 4. Resolve places
    for pl in places:
        p = state.paths.get(pl.path_id)
        if p is None:
            state.broken_places.add(pl.id)
            continue
        np_node, _ = resolve_anchor(state.nodes_by_path[p.id], pl.s_m, p.spacing_m, link_resolve_max_m)
        if np_node is None:
            state.broken_places.add(pl.id)
            continue
        state.resolved_places[pl.id] = np_node.id

    set_graph(state)
    return state
