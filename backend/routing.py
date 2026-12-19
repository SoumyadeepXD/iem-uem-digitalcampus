"""Dijkstra routing over the in-memory campus graph (Section 6.9)."""

from __future__ import annotations

import heapq
from typing import Any

from backend.graph import GraphEdge, GraphState
from backend.instructions import generate_instructions
from backend.schemas import RouteResponse, RouteSegment, RouteTransition
from pipeline.config import load_config


class NoRouteError(Exception):
    """Raised when no route exists between endpoints."""

    def __init__(self, detail: str = "no route"):
        super().__init__(detail)
        self.detail = detail


def resolve_endpoint(graph: GraphState, target: str) -> tuple[str, str]:
    """Resolve a node_id or place_id to (node_id, display_label)."""
    if target in graph.nodes_by_id:
        return target, target
    if target in graph.resolved_places:
        node_id = graph.resolved_places[target]
        return node_id, target
    raise NoRouteError("no route")


def compute_route(
    graph: GraphState,
    from_target: str,
    to_target: str,
    accessible: bool = False,
    dest_display_name: str | None = None,
    cfg: dict[str, Any] | None = None,
) -> RouteResponse:
    """Compute shortest route using Dijkstra's algorithm."""
    if cfg is None:
        cfg = load_config()
    walk_speed = float(cfg["routing"]["walk_speed_mps"])

    start_id, _ = resolve_endpoint(graph, from_target)
    goal_id, goal_label = resolve_endpoint(graph, to_target)
    if dest_display_name is None:
        dest_display_name = goal_label

    if start_id == goal_id:
        n = graph.nodes_by_id[start_id]
        seg = RouteSegment(path_id=n.path_id, from_idx=n.idx, to_idx=n.idx, step=1, length_m=0.0)
        insts = generate_instructions(graph, [seg], [], dest_display_name, cfg=cfg)
        return RouteResponse(
            distance_m=0.0,
            est_seconds=0.0,
            segments=[seg],
            transitions=[],
            instructions=insts,
        )

    dist: dict[str, float] = {start_id: 0.0}
    prev: dict[str, tuple[str, GraphEdge]] = {}
    pq: list[tuple[float, str]] = [(0.0, start_id)]

    while pq:
        d, u = heapq.heappop(pq)
        if d > dist.get(u, float("inf")):
            continue
        if u == goal_id:
            break
        for edge in graph.adj.get(u, ()):
            if accessible and edge.kind == "stairs":
                continue
            nd = d + edge.cost
            if nd < dist.get(edge.to, float("inf")):
                dist[edge.to] = nd
                prev[edge.to] = (u, edge)
                heapq.heappush(pq, (nd, edge.to))

    if goal_id not in dist:
        raise NoRouteError("no accessible route" if accessible else "no route")

    # Reconstruct node + edge sequence
    node_seq: list[str] = [goal_id]
    edge_seq: list[GraphEdge] = []
    cur = goal_id
    while cur != start_id:
        p_node, edge = prev[cur]
        edge_seq.append(edge)
        node_seq.append(p_node)
        cur = p_node
    node_seq.reverse()
    edge_seq.reverse()

    # Compress into segments + transitions
    segments: list[RouteSegment] = []
    transitions: list[RouteTransition] = []

    first_node = graph.nodes_by_id[node_seq[0]]
    cur_path = first_node.path_id
    cur_from_idx = first_node.idx
    cur_to_idx = first_node.idx
    cur_step: int | None = None
    cur_len = 0.0

    for i, edge in enumerate(edge_seq):
        u_node = graph.nodes_by_id[node_seq[i]]
        v_node = graph.nodes_by_id[node_seq[i + 1]]

        if edge.kind in ("walk", "reverse_walk") and v_node.path_id == cur_path:
            step = 1 if edge.kind == "walk" else -1
            if cur_step is None or cur_step == step:
                cur_step = step
                cur_to_idx = v_node.idx
                cur_len += edge.geom_m
                continue

        # Flush current segment and record transition
        seg_idx = len(segments)
        segments.append(
            RouteSegment(
                path_id=cur_path,
                from_idx=cur_from_idx,
                to_idx=cur_to_idx,
                step=1 if cur_step is None else (1 if cur_step >= 0 else -1),
                length_m=round(cur_len, 3),
            )
        )
        tr_kind = edge.kind if edge.kind in ("junction", "entrance", "stairs", "lift", "turn") else "turn"
        transitions.append(
            RouteTransition(
                after_segment=seg_idx,
                kind=tr_kind,  # type: ignore[arg-type]
                from_node=u_node.id,
                to_node=v_node.id,
            )
        )
        cur_path = v_node.path_id
        cur_from_idx = v_node.idx
        cur_to_idx = v_node.idx
        cur_step = None
        cur_len = 0.0

    segments.append(
        RouteSegment(
            path_id=cur_path,
            from_idx=cur_from_idx,
            to_idx=cur_to_idx,
            step=1 if cur_step is None else (1 if cur_step >= 0 else -1),
            length_m=round(cur_len, 3),
        )
    )

    total_distance = round(sum(s.length_m for s in segments), 2)
    est_seconds = round(total_distance / walk_speed, 1)
    instructions = generate_instructions(graph, segments, transitions, dest_display_name, cfg=cfg)

    return RouteResponse(
        distance_m=total_distance,
        est_seconds=est_seconds,
        segments=segments,
        transitions=transitions,
        instructions=instructions,
    )
