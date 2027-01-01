"""Public API endpoints (Section 7)."""

from __future__ import annotations

import math
import os
import unicodedata
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, HTTPException, Query
from sqlmodel import Session, select

from backend.db import get_engine
from backend.graph import GraphState, get_graph
from backend.models import Place, Setting
from backend.routing import NoRouteError, compute_route
from backend.schemas import (
    BuildingOut,
    ExteriorVideoConfig,
    HealthOut,
    LevelOut,
    LevelOverview,
    NearestNodeOut,
    NodeOut,
    OverviewLink,
    OverviewPath,
    PathOut,
    PathSummary,
    PlaceOut,
    RouteResponse,
    TilesInfo,
)
from pipeline.config import REPO_ROOT, load_config

router = APIRouter(prefix="/api", tags=["public"])

FLAG_BITS = {"gap_fill": 1, "exposure_jump": 2}


def _flags_bitmask(flags: list[str]) -> int:
    mask = 0
    for f in flags:
        mask |= FLAG_BITS.get(f, 0)
    return mask


def _norm(text: str) -> str:
    decomposed = unicodedata.normalize("NFKD", text)
    stripped = "".join(ch for ch in decomposed if not unicodedata.combining(ch))
    return stripped.casefold().strip()


def _media_base() -> str:
    env_url = os.environ.get("MEDIA_BASE_URL")
    if env_url:
        return env_url.rstrip("/")
    cfg = load_config()
    return str(cfg["project"]["media_base_url"]).rstrip("/")


def _place_to_out(pl: Place, graph: GraphState) -> PlaceOut:
    return PlaceOut(
        id=pl.id,
        name=pl.name,
        aliases=list(pl.aliases),
        category=pl.category,
        tags=list(pl.tags),
        path_id=pl.path_id,
        s_m=pl.s_m,
        level_id=pl.level_id,
        x=pl.x,
        y=pl.y,
        description=pl.description,
        node_id=graph.resolved_places.get(pl.id),
        building_id=pl.building_id,
    )


def _building_entrance_nodes(b_entrance_ids: list[str], graph: GraphState) -> list[str]:
    result: list[str] = []
    for lid in b_entrance_ids:
        pair = graph.resolved_links.get(lid)
        if not pair:
            continue
        na = graph.nodes_by_id.get(pair[0])
        nb = graph.nodes_by_id.get(pair[1])
        if na and graph.levels.get(na.level_id) and graph.levels[na.level_id].kind == "outdoor":
            result.append(na.id)
        elif nb and graph.levels.get(nb.level_id) and graph.levels[nb.level_id].kind == "outdoor":
            result.append(nb.id)
        elif na:
            result.append(na.id)
    return result


@router.get("/health", response_model=HealthOut)
def health() -> HealthOut:
    return HealthOut(ok=True)


@router.get("/settings")
def get_public_settings() -> dict[str, object]:
    cfg = load_config()
    with Session(get_engine()) as session:
        st = session.get(Setting, "start_node")
        return {
            "start_node": st.value if st else None,
            "viewer": cfg["viewer"],
            "brand": cfg.get("brand", {"name": "Campus walkthrough"}),
        }


@router.get("/exterior", response_model=Optional[ExteriorVideoConfig], response_model_exclude_none=True)
def get_exterior_video() -> Optional[ExteriorVideoConfig]:
    with Session(get_engine()) as session:
        st = session.get(Setting, "exterior_video")
        if not st or not st.value:
            return None
        return ExteriorVideoConfig.model_validate(st.value)


@router.get("/levels", response_model=list[LevelOut])
def list_levels() -> list[LevelOut]:
    graph = get_graph()
    base = _media_base()
    levels = sorted(graph.levels.values(), key=lambda l: (l.zone != "outdoor", l.zone, l.order, l.id))
    out: list[LevelOut] = []
    for lvl in levels:
        plan_url = f"{base}/{lvl.plan_file}" if lvl.plan_file else None
        tiles = (
            TilesInfo(
                url_template=f"{base}/tiles/{lvl.id}/{{z}}/{{x}}/{{y}}.webp",
                max_zoom=lvl.tiles_max_zoom,
            )
            if lvl.tiles_max_zoom is not None
            else None
        )
        out.append(
            LevelOut(
                id=lvl.id,
                name=lvl.name,
                kind=lvl.kind,  # type: ignore[arg-type]
                zone=lvl.zone,
                floor=lvl.floor_code,
                order=lvl.order,
                plan_url=plan_url,
                plan_w=lvl.plan_w,
                plan_h=lvl.plan_h,
                m_per_px=lvl.m_per_px,
                tiles=tiles,
                georef=lvl.georef,
                schematic=bool(getattr(lvl, "schematic", True)),
            )
        )
    return out


@router.get("/levels/{level_id}/overview", response_model=LevelOverview)
def level_overview(level_id: str) -> LevelOverview:
    graph = get_graph()
    if level_id not in graph.levels:
        raise HTTPException(status_code=404, detail="level not found")

    ov_paths = [
        OverviewPath(
            id=p.id,
            polyline=p.polyline,
            label_start=p.label_start,
            label_end=p.label_end,
            twin_of=graph.twin_of.get(p.id),
        )
        for p in graph.paths.values()
        if p.level_id == level_id
    ]

    with Session(get_engine()) as session:
        places = session.exec(select(Place).where(Place.level_id == level_id)).all()

    ov_links: list[OverviewLink] = []
    for lid, (na_id, nb_id) in graph.resolved_links.items():
        na = graph.nodes_by_id.get(na_id)
        nb = graph.nodes_by_id.get(nb_id)
        if not na or not nb:
            continue
        if na.level_id == level_id or nb.level_id == level_id:
            ref = na if na.level_id == level_id else nb
            # Determine link kind from graph adj
            kind = "junction"
            for e in graph.adj.get(na_id, ()):
                if e.link_id == lid:
                    kind = e.kind
                    break
            ov_links.append(
                OverviewLink(
                    id=lid,
                    kind=kind,  # type: ignore[arg-type]
                    x=ref.x,
                    y=ref.y,
                    a=na_id,
                    b=nb_id,
                )
            )

    ov_places = [
        _place_to_out(pl, graph)
        for pl in places
        if pl.path_id in graph.paths
    ]
    ov_buildings = [
        BuildingOut(
            id=b.id,
            name=b.name,
            level_id=b.level_id,
            polygon=b.polygon,
            entrance_link_ids=list(b.entrance_link_ids),
            entrance_node_ids=_building_entrance_nodes(b.entrance_link_ids, graph),
            floors=list(b.floors),
            gallery=list(b.gallery),
            color=b.color,
            entry_path_id=b.entry_path_id,
            entry_s_m=b.entry_s_m,
        )
        for b in graph.buildings.values()
        if b.level_id == level_id
    ]

    return LevelOverview(
        paths=ov_paths,
        links=ov_links,
        places=ov_places,
        buildings=ov_buildings,
    )


@router.get("/paths/{path_id}", response_model=PathOut)
def get_path(path_id: str) -> PathOut:
    graph = get_graph()
    p = graph.paths.get(path_id)
    if p is None:
        raise HTTPException(status_code=404, detail="path not found")

    nodes = graph.nodes_by_path.get(path_id, [])
    base = _media_base()
    compact_nodes = [
        [n.idx, round(n.x, 2), round(n.y, 2), round(n.s_m, 3), round(n.heading, 2), _flags_bitmask(n.flags)]
        for n in nodes
    ]
    moves_dict = {str(idx): mlist for idx, mlist in graph.moves.get(path_id, {}).items()}
    tiers = list(p.qa.get("tiers", [])) if isinstance(p.qa, dict) and p.qa.get("tiers") else None
    if tiers is None:
        data_env = os.environ.get("CAMPUS_DATA_DIR") or os.environ.get("CAMPUSTWIN_DATA_DIR")
        data_dir = Path(data_env) if data_env else (REPO_ROOT / "data")
        m_file = data_dir / "frames" / p.id / f"v{p.version}" / "0000_m.webp"
        tiers = ["t", "m", "f"] if m_file.exists() else ["t", "f"]

    return PathOut(
        id=p.id,
        level_id=p.level_id,
        zone=p.zone,
        floor=p.floor_code,
        label_start=p.label_start,
        label_end=p.label_end,
        length_m=p.length_m,
        version=p.version,
        spacing_m=p.spacing_m,
        node_count=len(nodes),
        frame_base=f"{base}/frames/{p.id}/v{p.version}/",
        tiers=tiers,
        nodes=compact_nodes,
        twin_of=graph.twin_of.get(p.id),
        moves=moves_dict,
    )


@router.get("/nodes/{node_id}", response_model=NodeOut)
def get_node(node_id: str) -> NodeOut:
    graph = get_graph()
    n = graph.nodes_by_id.get(node_id)
    if n is None:
        raise HTTPException(status_code=404, detail="node not found")
    p = graph.paths[n.path_id]
    base = _media_base()
    frame_base = f"{base}/frames/{p.id}/v{p.version}"
    return NodeOut(
        id=n.id,
        path_id=n.path_id,
        idx=n.idx,
        level_id=n.level_id,
        x=n.x,
        y=n.y,
        s_m=n.s_m,
        heading=n.heading,
        flags=list(n.flags),
        frame_url=f"{frame_base}/{n.idx:04d}.webp",
        thumb_url=f"{frame_base}/{n.idx:04d}_t.webp",
        moves=graph.moves.get(n.path_id, {}).get(n.idx, []),
        path=PathSummary(
            id=p.id,
            level_id=p.level_id,
            zone=p.zone,
            floor=p.floor_code,
            label_start=p.label_start,
            label_end=p.label_end,
            length_m=p.length_m,
            version=p.version,
            spacing_m=p.spacing_m,
            twin_of=graph.twin_of.get(p.id),
        ),
    )


@router.get("/nearest", response_model=list[NearestNodeOut])
def nearest_nodes(
    level: str = Query(...),
    x: float = Query(...),
    y: float = Query(...),
    limit: int = Query(1, ge=1, le=50),
) -> list[NearestNodeOut]:
    graph = get_graph()
    lvl = graph.levels.get(level)
    if lvl is None:
        raise HTTPException(status_code=404, detail="level not found")

    candidates: list[tuple[float, NearestNodeOut]] = []
    for p in graph.paths.values():
        if p.level_id != level:
            continue
        for n in graph.nodes_by_path.get(p.id, []):
            dist_px = math.hypot(n.x - x, n.y - y)
            dist_m = round(dist_px * lvl.m_per_px, 3) if lvl.m_per_px else None
            candidates.append(
                (
                    dist_px,
                    NearestNodeOut(
                        node_id=n.id,
                        path_id=n.path_id,
                        idx=n.idx,
                        x=n.x,
                        y=n.y,
                        s_m=n.s_m,
                        heading=n.heading,
                        distance_px=round(dist_px, 2),
                        distance_m=dist_m,
                    ),
                )
            )
    candidates.sort(key=lambda item: item[0])
    return [item[1] for item in candidates[:limit]]


@router.get("/places", response_model=list[PlaceOut])
def search_places(
    q: str = Query(""),
    level: Optional[str] = Query(None),
    limit: int = Query(10, ge=1, le=100),
) -> list[PlaceOut]:
    graph = get_graph()
    with Session(get_engine()) as session:
        stmt = select(Place)
        if level:
            stmt = stmt.where(Place.level_id == level)
        places = [pl for pl in session.exec(stmt).all() if pl.path_id in graph.paths]

    nq = _norm(q)
    if not nq:
        places.sort(key=lambda p: _norm(p.name))
        return [_place_to_out(pl, graph) for pl in places[:limit]]

    ranked: list[tuple[int, str, Place]] = []
    for pl in places:
        n_name = _norm(pl.name)
        n_aliases = [_norm(a) for a in pl.aliases]
        n_tags = [_norm(t) for t in pl.tags]
        n_desc = _norm(pl.description)
        words = n_name.split()

        if n_name == nq:
            rank = 0
        elif n_name.startswith(nq):
            rank = 1
        elif any(w.startswith(nq) for w in words):
            rank = 2
        elif any(a == nq or a.startswith(nq) for a in n_aliases):
            rank = 3
        elif (
            nq in n_name
            or any(nq in a for a in n_aliases)
            or any(nq in t for t in n_tags)
            or nq in n_desc
        ):
            rank = 4
        else:
            continue
        ranked.append((rank, n_name, pl))

    ranked.sort(key=lambda item: (item[0], item[1]))
    return [_place_to_out(item[2], graph) for item in ranked[:limit]]


@router.get("/places/{place_id}", response_model=PlaceOut)
def get_place(place_id: str) -> PlaceOut:
    graph = get_graph()
    with Session(get_engine()) as session:
        pl = session.get(Place, place_id)
    if pl is None or pl.path_id not in graph.paths:
        raise HTTPException(status_code=404, detail="place not found")
    return _place_to_out(pl, graph)


@router.get("/buildings", response_model=list[BuildingOut])
def list_buildings() -> list[BuildingOut]:
    graph = get_graph()
    return [
        BuildingOut(
            id=b.id,
            name=b.name,
            level_id=b.level_id,
            polygon=b.polygon,
            entrance_link_ids=list(b.entrance_link_ids),
            entrance_node_ids=_building_entrance_nodes(b.entrance_link_ids, graph),
            floors=list(b.floors),
            gallery=list(b.gallery),
            color=b.color,
            entry_path_id=b.entry_path_id,
            entry_s_m=b.entry_s_m,
        )
        for b in sorted(graph.buildings.values(), key=lambda x: x.name)
    ]


@router.get("/buildings/{building_id}", response_model=BuildingOut)
def get_building(building_id: str) -> BuildingOut:
    graph = get_graph()
    b = graph.buildings.get(building_id)
    if b is None:
        raise HTTPException(status_code=404, detail="building not found")
    return BuildingOut(
        id=b.id,
        name=b.name,
        level_id=b.level_id,
        polygon=b.polygon,
        entrance_link_ids=list(b.entrance_link_ids),
        entrance_node_ids=_building_entrance_nodes(b.entrance_link_ids, graph),
        floors=list(b.floors),
        gallery=list(b.gallery),
        color=b.color,
        entry_path_id=b.entry_path_id,
        entry_s_m=b.entry_s_m,
    )


@router.get("/route", response_model=RouteResponse)
def route(
    from_: str = Query(..., alias="from"),
    to: str = Query(...),
    accessible: bool = Query(False),
) -> RouteResponse:
    graph = get_graph()
    dest_name = None
    if to in graph.resolved_places:
        with Session(get_engine()) as session:
            pl = session.get(Place, to)
            if pl:
                dest_name = pl.name
    try:
        return compute_route(
            graph=graph,
            from_target=from_,
            to_target=to,
            accessible=accessible,
            dest_display_name=dest_name,
        )
    except NoRouteError as exc:
        raise HTTPException(status_code=404, detail=exc.detail)
