"""Sidecar YAML validation according to Section 3.2."""

from __future__ import annotations

from pathlib import Path
from typing import Literal, Optional

import yaml
from pydantic import BaseModel, Field, field_validator, model_validator


class JunctionHint(BaseModel):
    time_sec: float = Field(ge=0.0)
    links_to: str = Field(min_length=1)


class SidecarPlace(BaseModel):
    name: str = Field(min_length=1)
    aliases: list[str] = Field(default_factory=list)
    at: Literal["start", "end"] = "end"
    category: str = "room"


class SidecarData(BaseModel):
    start_label: str = Field(min_length=1)
    end_label: str = Field(min_length=1)
    length_m: Optional[float] = Field(default=None, gt=0.0)
    trim_start_sec: Optional[float] = Field(default=None, ge=0.0)
    trim_end_sec: Optional[float] = Field(default=None, ge=0.0)
    spacing_m: Optional[float] = Field(default=None, gt=0.0)
    reverse_of: Optional[str] = Field(default=None, min_length=1)
    junctions: list[JunctionHint] = Field(default_factory=list)
    place: Optional[SidecarPlace] = None
    notes: str = ""

    @field_validator("start_label", "end_label")
    @classmethod
    def _strip_non_empty(cls, v: str) -> str:
        stripped = v.strip()
        if not stripped:
            raise ValueError("must not be empty")
        return stripped

    @model_validator(mode="after")
    def _check_trim_order(self) -> "SidecarData":
        if (
            self.trim_start_sec is not None
            and self.trim_end_sec is not None
            and self.trim_end_sec <= self.trim_start_sec
        ):
            raise ValueError("trim_end_sec must be greater than trim_start_sec")
        return self


def load_sidecar(path: str | Path) -> SidecarData:
    """Load and validate a sidecar YAML file."""
    p = Path(path)
    if not p.exists():
        raise FileNotFoundError(f"Sidecar YAML not found: {p}")
    with p.open("r", encoding="utf-8") as f:
        raw = yaml.safe_load(f)
    if not isinstance(raw, dict):
        raise ValueError(f"Sidecar YAML must be a mapping: {p}")
    return SidecarData.model_validate(raw)
