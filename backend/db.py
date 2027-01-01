"""Database engine and session management."""

from __future__ import annotations

import os
from pathlib import Path
from typing import Iterator

from sqlalchemy import Engine, text
from sqlmodel import Session, SQLModel, create_engine

from pipeline.config import REPO_ROOT

DEFAULT_DB_PATH = REPO_ROOT / "data" / "campus.db"


def get_db_path() -> Path:
    env = os.environ.get("CAMPUS_DB") or os.environ.get("CAMPUSTWIN_DB")
    return Path(env) if env else DEFAULT_DB_PATH


def get_engine(db_path: str | Path | None = None) -> Engine:
    path = Path(db_path) if db_path is not None else get_db_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    return create_engine(
        f"sqlite:///{path}",
        connect_args={"check_same_thread": False},
    )


def init_db(engine: Engine) -> None:
    SQLModel.metadata.create_all(engine)
    # Lightweight additive column migrations for existing SQLite DBs
    with engine.begin() as conn:
        for tbl, col, ddl in (
            ("place", "building_id", "ALTER TABLE place ADD COLUMN building_id VARCHAR"),
            ("building", "color", "ALTER TABLE building ADD COLUMN color VARCHAR"),
            ("building", "entry_path_id", "ALTER TABLE building ADD COLUMN entry_path_id VARCHAR"),
            ("building", "entry_s_m", "ALTER TABLE building ADD COLUMN entry_s_m FLOAT"),
            ("level", "schematic", "ALTER TABLE level ADD COLUMN schematic BOOLEAN DEFAULT 1"),
        ):
            cols = {row[1] for row in conn.execute(text(f"PRAGMA table_info({tbl})")).fetchall()}
            if cols and col not in cols:
                conn.execute(text(ddl))


def get_session() -> Iterator[Session]:
    engine = get_engine()
    with Session(engine) as session:
        yield session
