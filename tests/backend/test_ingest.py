from pathlib import Path

from sqlmodel import Session, select

from backend.db import get_engine
from backend.ingest import ingest_path
from backend.models import Node, PathRecord
from backend.seed import seed_database
from pipeline.config import REPO_ROOT


def test_ingest_path_is_idempotent(tmp_path: Path):
    db_path = tmp_path / "ingest_test.db"
    fixtures_dir = REPO_ROOT / "data" / "fixtures"
    engine = get_engine(db_path)
    seed_database(fixtures_dir / "seed" / "campus_seed.json", engine=engine, data_dir=fixtures_dir)

    with Session(engine) as s:
        before_count = len(s.exec(select(Node).where(Node.path_id == "blockA_g_path01")).all())
        total_before = len(s.exec(select(Node)).all())

    n1 = ingest_path("blockA_g_path01", engine=engine, data_dir=fixtures_dir)
    n2 = ingest_path("blockA_g_path01", engine=engine, data_dir=fixtures_dir)

    assert n1 == before_count
    assert n2 == before_count

    with Session(engine) as s:
        after_count = len(s.exec(select(Node).where(Node.path_id == "blockA_g_path01")).all())
        total_after = len(s.exec(select(Node)).all())
        p = s.get(PathRecord, "blockA_g_path01")
        assert p is not None
        assert p.status == "published"  # published status preserved

    assert after_count == before_count
    assert total_after == total_before
