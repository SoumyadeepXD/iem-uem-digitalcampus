from pathlib import Path

from sqlmodel import Session, delete

from backend.db import get_engine
from backend.geometry import propose_links
from backend.models import Link, PathRecord
from backend.seed import seed_database
from pipeline.config import REPO_ROOT


def test_propose_links_outdoor_fixtures(tmp_path: Path):
    db_path = tmp_path / "propose_test.db"
    engine = get_engine(db_path)
    fixtures_dir = REPO_ROOT / "data" / "fixtures"
    seed_database(fixtures_dir / "seed" / "campus_seed.json", engine=engine, data_dir=fixtures_dir)

    # Clear existing links so propose_links proposes from scratch
    with Session(engine) as s:
        s.exec(delete(Link))
        s.commit()

    res = propose_links("outdoor_na", engine=engine)
    pairs = {tuple(sorted([lnk.path_a, lnk.path_b])) for lnk in res.created}

    # Must propose the 4 outdoor junctions
    assert ("outdoor_na_path01", "outdoor_na_path02") in pairs
    assert ("outdoor_na_path01", "outdoor_na_path04") in pairs
    assert ("outdoor_na_path01", "outdoor_na_path05") in pairs
    assert ("outdoor_na_path02", "outdoor_na_path03") in pairs

    # Must NOT propose twin pairs
    assert ("outdoor_na_path01", "outdoor_na_path01_rev") not in pairs

    # Re-running must be idempotent (skip existing equivalent links)
    res2 = propose_links("outdoor_na", engine=engine)
    assert len(res2.created) == 0


def test_propose_links_collinear_overlap_guard(tmp_path: Path):
    db_path = tmp_path / "overlap_test.db"
    engine = get_engine(db_path)
    fixtures_dir = REPO_ROOT / "data" / "fixtures"
    seed_database(fixtures_dir / "seed" / "campus_seed.json", engine=engine, data_dir=fixtures_dir)

    with Session(engine) as s:
        s.add(
            PathRecord(
                id="outdoor_na_path99",
                zone="outdoor",
                level_id="outdoor_na",
                floor_code="na",
                label_start="A",
                label_end="B",
                polyline=[[200, 901], [2800, 901]],
                length_m=390.0,
                spacing_m=1.2,
                status="published",
            )
        )
        s.commit()

    res = propose_links("outdoor_na", engine=engine)
    assert any("outdoor_na_path99" in w for w in res.warnings)
