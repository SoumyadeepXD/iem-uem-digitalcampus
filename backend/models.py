"""SQLModel database tables (Section 5)."""

from __future__ import annotations

from typing import Any, Optional

from sqlalchemy import JSON, Column, Text
from sqlmodel import Field, SQLModel


class Level(SQLModel, table=True):
    id: str = Field(primary_key=True)
    name: str
    kind: str  # 'outdoor' | 'floor'
    zone: str
    floor_code: str
    order: int = 0
    plan_file: Optional[str] = None
    plan_w: int = 0
    plan_h: int = 0
    m_per_px: Optional[float] = None
    tiles_max_zoom: Optional[int] = None
    georef: Optional[list[float]] = Field(default=None, sa_column=Column(JSON))
    schematic: bool = Field(default=True)


class PathRecord(SQLModel, table=True):
    __tablename__ = "path"

    id: str = Field(primary_key=True)
    zone: str
    level_id: str = Field(foreign_key="level.id", index=True)
    floor_code: str
    label_start: str
    label_end: str
    polyline: list[list[float]] = Field(default_factory=list, sa_column=Column(JSON))
    length_m: float = 0.0
    anchors: list[dict[str, Any]] = Field(default_factory=list, sa_column=Column(JSON))
    spacing_m: float = 0.6
    reverse_of: Optional[str] = None
    video_file: Optional[str] = None
    version: int = 0
    status: str = "draft"  # 'draft' | 'processed' | 'published'
    params: dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON))
    qa: dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON))


class Node(SQLModel, table=True):
    id: str = Field(primary_key=True)
    path_id: str = Field(foreign_key="path.id", index=True)
    idx: int = Field(index=True)
    level_id: str = Field(index=True)
    x: float
    y: float
    s_m: float
    heading: float
    t_sec: Optional[float] = None
    src_frame: Optional[int] = None
    flags: list[str] = Field(default_factory=list, sa_column=Column(JSON))


class Link(SQLModel, table=True):
    id: str = Field(primary_key=True)
    kind: str  # 'junction' | 'entrance' | 'stairs' | 'lift'
    path_a: str = Field(index=True)
    s_a: float
    path_b: str = Field(index=True)
    s_b: float
    status: str = "proposed"  # 'proposed' | 'confirmed'
    label: Optional[str] = None


class Place(SQLModel, table=True):
    id: str = Field(primary_key=True)
    name: str
    aliases: list[str] = Field(default_factory=list, sa_column=Column(JSON))
    category: str = "other"
    tags: list[str] = Field(default_factory=list, sa_column=Column(JSON))
    path_id: str = Field(index=True)
    s_m: float
    level_id: str = Field(index=True)
    x: float
    y: float
    description: str = ""
    building_id: Optional[str] = None


class Building(SQLModel, table=True):
    id: str = Field(primary_key=True)
    name: str
    level_id: str = Field(index=True)
    polygon: list[list[float]] = Field(default_factory=list, sa_column=Column(JSON))
    entrance_link_ids: list[str] = Field(default_factory=list, sa_column=Column(JSON))
    floors: list[str] = Field(default_factory=list, sa_column=Column(JSON))
    gallery: list[str] = Field(default_factory=list, sa_column=Column(JSON))
    color: Optional[str] = None
    entry_path_id: Optional[str] = None
    entry_s_m: Optional[float] = None


class Job(SQLModel, table=True):
    id: str = Field(primary_key=True)
    kind: str
    target: str
    status: str = "queued"  # 'queued' | 'running' | 'done' | 'failed'
    progress: float = 0.0
    message: str = ""
    log: str = Field(default="", sa_column=Column(Text))
    started: Optional[str] = None
    finished: Optional[str] = None


class Setting(SQLModel, table=True):
    key: str = Field(primary_key=True)
    value: Any = Field(default=None, sa_column=Column(JSON))
