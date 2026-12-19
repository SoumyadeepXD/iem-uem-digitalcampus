"""Turn-by-turn route instruction generator (Section 6.10)."""

from __future__ import annotations

from typing import Any

from backend.graph import GraphState
from backend.models import Building, Node
from backend.schemas import RouteInstruction, RouteSegment, RouteTransition
from pipeline.config import load_config
from pipeline.geometry import angle_diff


def _effective_bearing(node: Node, step: int) -> float:
    return node.heading if step == 1 else (node.heading + 180.0) % 360.0


def _building_for_entrance(graph: GraphState, from_node: Node, to_node: Node) -> Building | None:
    for b in graph.buildings.values():
        if from_node.level_id in b.floors or to_node.level_id in b.floors:
            return b
    return None


def generate_instructions(
    graph: GraphState,
    segments: list[RouteSegment],
    transitions: list[RouteTransition],
    dest_label: str,
    cfg: dict[str, Any] | None = None,
) -> list[RouteInstruction]:
    """Generate human-readable navigation instructions for a route."""
    if cfg is None:
        cfg = load_config()
    rc = cfg["routing"]
    straight_deg = float(rc["straight_deg"])
    slight_deg = float(rc["slight_deg"])
    uturn_deg = float(rc["uturn_deg"])

    if not segments:
        return []

    raw_instructions: list[RouteInstruction] = []

    for i, tr in enumerate(transitions):
        seg_before = segments[tr.after_segment]
        seg_after = segments[tr.after_segment + 1]
        from_node = graph.nodes_by_id[tr.from_node]
        to_node = graph.nodes_by_id[tr.to_node]
        leg_dist = round(seg_before.length_m, 1)

        if tr.kind == "junction":
            b_end = _effective_bearing(from_node, seg_before.step)
            b_start = _effective_bearing(to_node, seg_after.step)
            t = angle_diff(b_end, b_start)
            abs_t = abs(t)
            if abs_t < straight_deg:
                verb, icon = "Continue straight", "straight"
            elif abs_t < slight_deg:
                verb = "Bear right" if t > 0 else "Bear left"
                icon = "bear_right" if t > 0 else "bear_left"
            elif abs_t < uturn_deg:
                verb = "Turn right" if t > 0 else "Turn left"
                icon = "turn_right" if t > 0 else "turn_left"
            else:
                verb, icon = "Turn around", "uturn"

            target_path = graph.paths[seg_after.path_id]
            toward_label = target_path.label_end if seg_after.step == 1 else target_path.label_start
            text = f"{verb} toward {toward_label}"
            raw_instructions.append(
                RouteInstruction(text=text, node_id=tr.from_node, distance_m=leg_dist, icon=icon)
            )
        elif tr.kind == "entrance":
            dst_lvl = graph.levels.get(to_node.level_id)
            if dst_lvl and dst_lvl.kind == "outdoor":
                text = "Exit to outdoors"
            else:
                bld = _building_for_entrance(graph, from_node, to_node)
                bname = bld.name if bld else (dst_lvl.zone if dst_lvl else "building")
                text = f"Enter {bname}"
            raw_instructions.append(
                RouteInstruction(text=text, node_id=tr.from_node, distance_m=leg_dist, icon="entrance")
            )
        elif tr.kind == "stairs":
            src_lvl = graph.levels.get(from_node.level_id)
            dst_lvl = graph.levels.get(to_node.level_id)
            if src_lvl and dst_lvl and dst_lvl.order > src_lvl.order:
                text = f"Take the stairs up to {dst_lvl.name}"
                icon = "stairs_up"
            elif dst_lvl:
                text = f"Take the stairs down to {dst_lvl.name}"
                icon = "stairs_down"
            else:
                text = "Take the stairs"
                icon = "stairs_up"
            raw_instructions.append(
                RouteInstruction(text=text, node_id=tr.from_node, distance_m=leg_dist, icon=icon)
            )
        elif tr.kind == "lift":
            dst_lvl = graph.levels.get(to_node.level_id)
            text = f"Take the lift to {dst_lvl.name}" if dst_lvl else "Take the lift"
            raw_instructions.append(
                RouteInstruction(text=text, node_id=tr.from_node, distance_m=leg_dist, icon="lift")
            )
        elif tr.kind == "turn":
            raw_instructions.append(
                RouteInstruction(text="Turn around", node_id=tr.from_node, distance_m=leg_dist, icon="uturn")
            )

    # Merge consecutive "Continue straight"
    merged: list[RouteInstruction] = []
    for inst in raw_instructions:
        if (
            merged
            and inst.text.startswith("Continue straight")
            and merged[-1].text.startswith("Continue straight")
        ):
            merged[-1] = RouteInstruction(
                text=inst.text,
                node_id=merged[-1].node_id,
                distance_m=round(merged[-1].distance_m + inst.distance_m, 1),
                icon="straight",
            )
        else:
            merged.append(inst)

    last_seg = segments[-1]
    last_node_id = f"{last_seg.path_id}:{last_seg.to_idx:04d}"
    merged.append(
        RouteInstruction(
            text=f"You have arrived at {dest_label}",
            node_id=last_node_id,
            distance_m=round(last_seg.length_m, 1),
            icon="arrive",
        )
    )
    return merged
