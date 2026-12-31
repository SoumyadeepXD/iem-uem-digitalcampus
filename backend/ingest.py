"""Idempotent path ingest from nodes.json into SQLModel DB (Phase 1 Task 1)."""

from __future__ import annotations

from pathlib import Path

from sqlalchemy import Engine
from sqlmodel import Session, delete

from backend.db import get_engine
from backend.models import Node, PathRecord
from backend.schemas import NodesJson
from pipeline.config import REPO_ROOT


def ingest_path(
    path_id: str,
    nodes_json_path: str | Path | None = None,
    engine: Engine | None = None,
    data_dir: Path | None = None,
    status: str = "processed",
) -> int:
    """Ingest a path's nodes.json into Node rows idempotently.

    Replaces existing Node rows for `path_id` and updates `PathRecord` metadata
    (version, spacing_m, length_m, qa, status) in a single transaction.
    If the path is currently `published`, keep `published` status unless overridden.
    Returns the number of ingested nodes.
    """
    if engine is None:
        engine = get_engine()
    if data_dir is None:
        data_dir = REPO_ROOT / "data"

    nj_file = Path(nodes_json_path) if nodes_json_path is not None else (data_dir / "paths" / path_id / "nodes.json")
    if not nj_file.exists():
        raise FileNotFoundError(f"nodes.json not found for '{path_id}': {nj_file}")

    nj = NodesJson.model_validate_json(nj_file.read_text(encoding="utf-8"))
    if nj.path_id != path_id:
        raise ValueError(f"nodes.json path_id '{nj.path_id}' does not match '{path_id}'")

    with Session(engine) as session:
        path_rec = session.get(PathRecord, path_id)
        if path_rec is None:
            raise ValueError(f"PathRecord '{path_id}' not found in DB")

        # Verify frame files exist for nodes if frames dir is present
        frames_dir = data_dir / "frames" / path_id / f"v{nj.version}"
        if not frames_dir.exists():
            raise FileNotFoundError(f"Frames directory not found: {frames_dir}")

        # Replace nodes for this path idempotently
        session.exec(delete(Node).where(Node.path_id == path_id))

        for n in nj.nodes:
            session.add(
                Node(
                    id=f"{path_id}:{n.idx:04d}",
                    path_id=path_id,
                    idx=n.idx,
                    level_id=path_rec.level_id,
                    x=n.x,
                    y=n.y,
                    s_m=n.s_m,
                    heading=n.heading,
                    t_sec=n.t_sec,
                    src_frame=n.src_frame,
                    flags=list(n.flags),
                )
            )

        path_rec.version = nj.version
        path_rec.spacing_m = nj.spacing_m
        path_rec.length_m = nj.length_m
        qa_dict = nj.qa.model_dump()
        qa_dict["tiers"] = list(nj.tiers)
        path_rec.qa = qa_dict
        if path_rec.status != "published":
            path_rec.status = status
        session.add(path_rec)

        # Populate Place.building_id from B1/B2/B3 prefix if unset
        import re
        from sqlmodel import select
        from backend.models import Place

        for pl in session.exec(select(Place).where(Place.path_id == path_id)).all():
            if not pl.building_id:
                m = re.match(r"^(B[123])\b", pl.name.strip(), re.IGNORECASE)
                if m:
                    pl.building_id = m.group(1).lower()
                    session.add(pl)

        session.commit()

    return len(nj.nodes)
