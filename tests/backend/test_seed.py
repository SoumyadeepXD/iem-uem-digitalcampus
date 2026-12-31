from pathlib import Path

from sqlmodel import Session, select

from backend.db import get_engine
from backend.models import Building, Level, Link, Node, PathRecord, Place
from backend.seed import seed_database
from pipeline.config import REPO_ROOT


def test_seed_is_idempotent(tmp_path: Path):
    db_path = tmp_path / "test_campus.db"
    engine = get_engine(db_path)
    fixtures_dir = REPO_ROOT / "data" / "fixtures"
    seed_file = fixtures_dir / "seed" / "campus_seed.json"

    c1 = seed_database(seed_file, engine=engine, data_dir=fixtures_dir)
    c2 = seed_database(seed_file, engine=engine, data_dir=fixtures_dir)

    assert c1 == c2
    assert c1["levels"] == 4
    assert c1["paths"] == 11
    assert c1["links"] == 8
    assert c1["places"] == 5
    assert c1["buildings"] == 2
    assert c1["nodes"] > 500

    with Session(engine) as s:
        assert len(s.exec(select(Level)).all()) == 4
        assert len(s.exec(select(PathRecord)).all()) == 11
        assert len(s.exec(select(Node)).all()) == c1["nodes"]
        assert len(s.exec(select(Link)).all()) == 8
        assert len(s.exec(select(Place)).all()) == 5
        assert len(s.exec(select(Building)).all()) == 2
