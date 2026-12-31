"""Idempotent database seeder: python -m backend.seed data/seed/campus_seed.json."""

from __future__ import annotations

import os
import sys
from pathlib import Path

from sqlalchemy import Engine
from sqlmodel import Session, delete

from backend.db import get_engine, init_db
from backend.models import Building, Job, Level, Link, Node, PathRecord, Place, Setting
from backend.schemas import CampusSeed, NodesJson
from pipeline.config import REPO_ROOT


def seed_database(
    seed_path: str | Path,
    engine: Engine | None = None,
    data_dir: Path | None = None,
) -> dict[str, int]:
    """Wipe and reload the database from campus_seed.json and nodes.json files."""
    if engine is None:
        engine = get_engine()
    if data_dir is None:
        env_data = os.environ.get("CAMPUS_DATA_DIR") or os.environ.get("CAMPUSTWIN_DATA_DIR")
        data_dir = Path(env_data) if env_data else (REPO_ROOT / "data")

    init_db(engine)
    seed_file = Path(seed_path)
    seed = CampusSeed.model_validate_json(seed_file.read_text(encoding="utf-8"))

    counts = {"levels": 0, "paths": 0, "nodes": 0, "links": 0, "places": 0, "buildings": 0}

    with Session(engine) as session:
        # Wipe in dependency order
        for model in (Node, Link, Place, Building, PathRecord, Level, Job, Setting):
            session.exec(delete(model))
        session.commit()

        for lvl in seed.levels:
            session.add(Level(**lvl))
            counts["levels"] += 1

        for p in seed.paths:
            path_rec = PathRecord(**p)
            session.add(path_rec)
            counts["paths"] += 1

            nj_path = data_dir / "paths" / path_rec.id / "nodes.json"
            if nj_path.exists():
                nj = NodesJson.model_validate_json(nj_path.read_text(encoding="utf-8"))
                for n in nj.nodes:
                    session.add(
                        Node(
                            id=f"{path_rec.id}:{n.idx:04d}",
                            path_id=path_rec.id,
                            idx=n.idx,
                            level_id=path_rec.level_id,
                            x=n.x,
                            y=n.y,
                            s_m=n.s_m,
                            heading=n.heading,
                            t_sec=n.t_sec,
                            src_frame=n.src_frame,
                            flags=n.flags,
                        )
                    )
                    counts["nodes"] += 1

        for lnk in seed.links:
            session.add(Link(**lnk))
            counts["links"] += 1

        for pl in seed.places:
            session.add(Place(**pl))
            counts["places"] += 1

        for bld in seed.buildings:
            session.add(Building(**bld))
            counts["buildings"] += 1

        for k, v in seed.settings.items():
            session.add(Setting(key=k, value=v))

        session.commit()

    return counts


def main() -> None:
    seed_arg = sys.argv[1] if len(sys.argv) > 1 else str(REPO_ROOT / "data" / "seed" / "campus_seed.json")
    counts = seed_database(seed_arg)
    print(f"Seeded DB: {counts}")


if __name__ == "__main__":
    main()
