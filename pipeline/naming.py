"""Clip filename parsing, ID derivation, and version selection."""

from __future__ import annotations

import re
from dataclasses import dataclass
from pathlib import Path
from typing import Iterable, Literal

CLIP_FILENAME_RE = re.compile(
    r"^(?P<zone>[A-Za-z][A-Za-z0-9]*)_"
    r"(?P<floor>g|f\d{1,2}|b\d|na)_"
    r"path(?P<num>\d{2})"
    r"(?P<rev>_rev)?"
    r"(?:_v(?P<ver>\d+))?\.mp4$"
)


class InvalidClipNameError(ValueError):
    """Raised when a clip filename violates the naming contract."""


@dataclass(frozen=True)
class ParsedClipName:
    filename: str
    zone: str
    floor_code: str
    num: str
    is_reverse: bool
    version: int
    path_id: str
    base_path_id: str
    level_id: str
    level_kind: Literal["outdoor", "floor"]


def parse_clip_filename(filename_or_path: str | Path) -> ParsedClipName:
    """Parse a clip filename according to Section 3.1 contract."""
    name = Path(filename_or_path).name
    match = CLIP_FILENAME_RE.match(name)
    if not match:
        raise InvalidClipNameError(
            f"Invalid clip filename '{name}'. Expected: "
            "<zone>_<floor>_path<NN>[_rev][_v<N>].mp4 "
            "(e.g. blockA_f1_path01.mp4, outdoor_na_path07_rev.mp4)"
        )

    zone = match.group("zone")
    floor_code = match.group("floor")
    num = match.group("num")
    is_reverse = match.group("rev") is not None
    ver_str = match.group("ver")
    version = int(ver_str) if ver_str is not None else 0

    if zone == "outdoor" and floor_code != "na":
        raise InvalidClipNameError(
            f"Invalid clip filename '{name}': 'outdoor' zone must use floor 'na'."
        )
    if zone != "outdoor" and floor_code == "na":
        raise InvalidClipNameError(
            f"Invalid clip filename '{name}': floor 'na' is only valid for 'outdoor' zone."
        )

    base_path_id = f"{zone}_{floor_code}_path{num}"
    path_id = f"{base_path_id}_rev" if is_reverse else base_path_id
    level_id = f"{zone}_{floor_code}"
    level_kind: Literal["outdoor", "floor"] = "outdoor" if zone == "outdoor" else "floor"

    return ParsedClipName(
        filename=name,
        zone=zone,
        floor_code=floor_code,
        num=num,
        is_reverse=is_reverse,
        version=version,
        path_id=path_id,
        base_path_id=base_path_id,
        level_id=level_id,
        level_kind=level_kind,
    )


def select_latest_clips(paths: Iterable[str | Path]) -> dict[str, tuple[ParsedClipName, Path]]:
    """Group clip paths by path_id and return only the highest _v<N> per path_id."""
    selected: dict[str, tuple[ParsedClipName, Path]] = {}
    for p in paths:
        path_obj = Path(p)
        parsed = parse_clip_filename(path_obj)
        existing = selected.get(parsed.path_id)
        if existing is None or parsed.version > existing[0].version:
            selected[parsed.path_id] = (parsed, path_obj)
    return selected


def sidecar_path_for(clip_path: str | Path) -> Path:
    """Return the expected sidecar YAML path next to a clip."""
    p = Path(clip_path)
    return p.with_suffix(".yaml")
