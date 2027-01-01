"""Pydantic schemas for API, pipeline contracts, and seed data (Sections 5 & 7)."""

from __future__ import annotations

from typing import Any, Literal, Optional

from pydantic import BaseModel, Field


class HealthOut(BaseModel):
    ok: bool = True


class TilesInfo(BaseModel):
    url_template: str
    max_zoom: int


class LevelOut(BaseModel):
    id: str
    name: str
    kind: Literal["outdoor", "floor"]
    zone: str
    floor: str
    order: int
    plan_url: Optional[str] = None
    plan_w: int
    plan_h: int
    m_per_px: Optional[float] = None
    tiles: Optional[TilesInfo] = None
    georef: Optional[list[float]] = None
    schematic: bool = True


class LevelCreate(BaseModel):
    id: str
    name: str
    kind: Literal["outdoor", "floor"]
    zone: str
    floor_code: str
    order: int = 0
    m_per_px: Optional[float] = None
    georef: Optional[list[float]] = None
    schematic: bool = True


class LevelUpdate(BaseModel):
    name: Optional[str] = None
    kind: Optional[Literal["outdoor", "floor"]] = None
    zone: Optional[str] = None
    floor_code: Optional[str] = None
    order: Optional[int] = None
    m_per_px: Optional[float] = None
    georef: Optional[list[float]] = None
    schematic: Optional[bool] = None


class CalibrateRequest(BaseModel):
    p1: list[float] = Field(min_length=2, max_length=2)
    p2: list[float] = Field(min_length=2, max_length=2)
    meters: float = Field(gt=0.0)


class AnchorPoint(BaseModel):
    vertex: int = Field(ge=0)
    t_sec: float = Field(ge=0.0)


class MoveOut(BaseModel):
    k: Literal["junction", "entrance", "stairs", "lift", "turn", "back"]
    to: str
    b: float
    label: str
    rw: bool = False


class PathOut(BaseModel):
    id: str
    level_id: str
    zone: str
    floor: str
    label_start: str
    label_end: str
    length_m: float
    version: int
    spacing_m: float
    node_count: int
    frame_base: str
    tiers: list[str] = Field(default_factory=lambda: ["t", "f"])
    nodes: list[list[float | int]]
    twin_of: Optional[str] = None
    moves: dict[str, list[MoveOut]] = Field(default_factory=dict)


class PathAdminOut(BaseModel):
    id: str
    zone: str
    level_id: str
    floor_code: str
    label_start: str
    label_end: str
    polyline: list[list[float]]
    length_m: float
    anchors: list[AnchorPoint] = Field(default_factory=list)
    spacing_m: float
    reverse_of: Optional[str] = None
    video_file: Optional[str] = None
    version: int
    status: Literal["draft", "processed", "published"]
    params: dict[str, Any] = Field(default_factory=dict)
    qa: dict[str, Any] = Field(default_factory=dict)


class PathUpdate(BaseModel):
    label_start: Optional[str] = None
    label_end: Optional[str] = None
    polyline: Optional[list[list[float]]] = None
    anchors: Optional[list[AnchorPoint]] = None
    spacing_m: Optional[float] = Field(default=None, gt=0.0)
    reverse_of: Optional[str] = None
    status: Optional[Literal["draft", "processed", "published"]] = None
    params: Optional[dict[str, Any]] = None


class PathSummary(BaseModel):
    id: str
    level_id: str
    zone: str
    floor: str
    label_start: str
    label_end: str
    length_m: float
    version: int
    spacing_m: float
    twin_of: Optional[str] = None


class NodeOut(BaseModel):
    id: str
    path_id: str
    idx: int
    level_id: str
    x: float
    y: float
    s_m: float
    heading: float
    flags: list[str] = Field(default_factory=list)
    frame_url: str
    thumb_url: str
    moves: list[MoveOut] = Field(default_factory=list)
    path: PathSummary


class NearestNodeOut(BaseModel):
    node_id: str
    path_id: str
    idx: int
    x: float
    y: float
    s_m: float
    heading: float
    distance_px: float
    distance_m: Optional[float] = None


class LinkOut(BaseModel):
    id: str
    kind: Literal["junction", "entrance", "stairs", "lift"]
    path_a: str
    s_a: float
    path_b: str
    s_b: float
    status: Literal["proposed", "confirmed"]
    label: Optional[str] = None


class LinkCreate(BaseModel):
    kind: Literal["junction", "entrance", "stairs", "lift"]
    path_a: str
    s_a: float = Field(ge=0.0)
    path_b: str
    s_b: float = Field(ge=0.0)
    status: Literal["proposed", "confirmed"] = "confirmed"
    label: Optional[str] = None


class LinkUpdate(BaseModel):
    kind: Optional[Literal["junction", "entrance", "stairs", "lift"]] = None
    s_a: Optional[float] = Field(default=None, ge=0.0)
    s_b: Optional[float] = Field(default=None, ge=0.0)
    status: Optional[Literal["proposed", "confirmed"]] = None
    label: Optional[str] = None


class PlaceOut(BaseModel):
    id: str
    name: str
    aliases: list[str] = Field(default_factory=list)
    category: str
    tags: list[str] = Field(default_factory=list)
    path_id: str
    s_m: float
    level_id: str
    x: float
    y: float
    description: str = ""
    node_id: Optional[str] = None
    building_id: Optional[str] = None


class PlaceCreate(BaseModel):
    name: str
    aliases: list[str] = Field(default_factory=list)
    category: str = "other"
    tags: list[str] = Field(default_factory=list)
    path_id: str
    s_m: float = Field(ge=0.0)
    description: str = ""


class PlaceUpdate(BaseModel):
    name: Optional[str] = None
    aliases: Optional[list[str]] = None
    category: Optional[str] = None
    tags: Optional[list[str]] = None
    path_id: Optional[str] = None
    s_m: Optional[float] = Field(default=None, ge=0.0)
    description: Optional[str] = None


class BuildingOut(BaseModel):
    id: str
    name: str
    level_id: str
    polygon: list[list[float]]
    entrance_link_ids: list[str] = Field(default_factory=list)
    entrance_node_ids: list[str] = Field(default_factory=list)
    floors: list[str] = Field(default_factory=list)
    gallery: list[str] = Field(default_factory=list)
    color: Optional[str] = None
    entry_path_id: Optional[str] = None
    entry_s_m: Optional[float] = None


class BuildingCreate(BaseModel):
    name: str
    level_id: str
    polygon: list[list[float]]
    entrance_link_ids: list[str] = Field(default_factory=list)
    floors: list[str] = Field(default_factory=list)
    gallery: list[str] = Field(default_factory=list)
    color: Optional[str] = None
    entry_path_id: Optional[str] = None
    entry_s_m: Optional[float] = None


class BuildingUpdate(BaseModel):
    name: Optional[str] = None
    polygon: Optional[list[list[float]]] = None
    entrance_link_ids: Optional[list[str]] = None
    floors: Optional[list[str]] = None
    gallery: Optional[list[str]] = None
    color: Optional[str] = None
    entry_path_id: Optional[str] = None
    entry_s_m: Optional[float] = None


class ExteriorChapter(BaseModel):
    building_id: str
    label: str
    t_sec: float = Field(ge=0.0)


class ExteriorVideoConfig(BaseModel):
    url: str
    poster: str = ""
    chapters: list[ExteriorChapter] = Field(default_factory=list)
    projection: Optional[Literal["flat", "equirect"]] = None


class OverviewPath(BaseModel):
    id: str
    polyline: list[list[float]]
    label_start: str
    label_end: str
    twin_of: Optional[str] = None


class OverviewLink(BaseModel):
    id: str
    kind: Literal["junction", "entrance", "stairs", "lift"]
    x: float
    y: float
    a: str
    b: str


class LevelOverview(BaseModel):
    paths: list[OverviewPath]
    links: list[OverviewLink]
    places: list[PlaceOut]
    buildings: list[BuildingOut]


class RouteSegment(BaseModel):
    path_id: str
    from_idx: int
    to_idx: int
    step: Literal[1, -1]
    length_m: float


class RouteTransition(BaseModel):
    after_segment: int
    kind: Literal["junction", "entrance", "stairs", "lift", "turn"]
    from_node: str
    to_node: str


class RouteInstruction(BaseModel):
    text: str
    node_id: str
    distance_m: float
    icon: str


class RouteResponse(BaseModel):
    distance_m: float
    est_seconds: float
    segments: list[RouteSegment]
    transitions: list[RouteTransition]
    instructions: list[RouteInstruction]


class JobOut(BaseModel):
    id: str
    kind: str
    target: str
    status: Literal["queued", "running", "done", "failed"]
    progress: float
    message: str
    log: str
    started: Optional[str] = None
    finished: Optional[str] = None


class NodesJsonNode(BaseModel):
    idx: int
    s_m: float
    x: float
    y: float
    heading: float
    t_sec: Optional[float] = None
    src_frame: Optional[int] = None
    flags: list[str] = Field(default_factory=list)


class NodesJsonQA(BaseModel):
    node_count: int
    mean_spacing_m: float
    max_gap_m: float
    blur_dropped_pct: float = 0.0
    stationary_trimmed_sec: float = 0.0
    exposure_jumps: int = 0
    length_mismatch_pct: float = 0.0
    warnings: list[str] = Field(default_factory=list)


class NodesJson(BaseModel):
    path_id: str
    version: int
    spacing_m: float
    length_m: float
    source: Literal["clip", "fixture"]
    tiers: list[str] = Field(default_factory=lambda: ["t", "f"])
    nodes: list[NodesJsonNode]
    qa: NodesJsonQA


class ValidationIssue(BaseModel):
    kind: str
    entity_id: str
    message: str
    editor_path: str


class ValidationReport(BaseModel):
    ok: bool
    issues: list[ValidationIssue] = Field(default_factory=list)
    components: list[list[str]] = Field(default_factory=list)
    unreachable_places: list[str] = Field(default_factory=list)


class CampusSeed(BaseModel):
    levels: list[dict[str, Any]]
    paths: list[dict[str, Any]]
    links: list[dict[str, Any]]
    places: list[dict[str, Any]]
    buildings: list[dict[str, Any]]
    settings: dict[str, Any] = Field(default_factory=dict)
