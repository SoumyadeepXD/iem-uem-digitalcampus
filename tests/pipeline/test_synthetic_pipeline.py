import json
from pathlib import Path

from sqlmodel import Session, select

from backend.db import get_engine
from backend.models import Link, PathRecord
from backend.schemas import NodesJson
from backend.seed import seed_database
from pipeline.config import REPO_ROOT
from pipeline.distance import map_distances
from pipeline.run import process_clip
from tools.make_synthetic_clip import make_synthetic_clip


def test_synthetic_clip_end_to_end(tmp_path: Path):
    data_dir = tmp_path / "data"
    clip_dir = tmp_path / "raw"
    db_path = tmp_path / "synth.db"

    # Seed DB into temp data_dir/db
    engine = get_engine(db_path)
    fixtures_dir = REPO_ROOT / "data" / "fixtures"
    seed_database(fixtures_dir / "seed" / "campus_seed.json", engine=engine, data_dir=fixtures_dir)

    # Reset blockA_g_path01 version=0 and remove existing junction link so hint proposes it
    with Session(engine) as s:
        p = s.get(PathRecord, "blockA_g_path01")
        assert p is not None
        p.version = 0
        p.status = "draft"
        p.qa = {}
        s.add(p)
        existing_j = s.get(Link, "link_j_bag_01_02")
        if existing_j:
            s.delete(existing_j)
        s.commit()

    clip_path, truth_path = make_synthetic_clip(clip_dir, with_junction_hint=True)
    truth = json.loads(truth_path.read_text(encoding="utf-8"))
    s_true = truth["s_per_frame"]
    blurred = set(truth["blurred_frames"])

    res1 = process_clip(clip_path, engine=engine, data_dir=data_dir)
    assert res1["skipped"] is False
    v1 = res1["version"]
    assert v1 == 1

    # Check analysis & auto trim
    analysis = json.loads((data_dir / "work" / "blockA_g_path01" / "analysis.json").read_text())
    with Session(engine) as s:
        p = s.get(PathRecord, "blockA_g_path01")
        assert p is not None
        dist = map_distances(analysis["samples"], p.polyline, 0.05)

    assert abs(dist.trim_start - truth["trim_start_true"]) <= 0.5
    assert abs(dist.trim_end - truth["trim_end_true"]) <= 0.5

    # Check nodes.json contract & quality assertions
    nj = NodesJson.model_validate_json(
        (data_dir / "paths" / "blockA_g_path01" / "nodes.json").read_text()
    )
    src_frames = [n.src_frame for n in nj.nodes]
    assert len(src_frames) == len(set(src_frames))  # no duplicates at pause

    for n in nj.nodes:
        assert n.src_frame is not None
        assert n.src_frame not in blurred
        assert abs(n.s_m - s_true[n.src_frame]) <= 0.4
        frame_file = data_dir / "frames" / "blockA_g_path01" / f"v{v1}" / f"{n.idx:04d}.webp"
        assert frame_file.exists()
        assert frame_file.stat().st_size <= 250 * 1024

    assert 0.6 * 0.85 <= nj.qa.mean_spacing_m <= 0.6 * 1.15
    assert nj.qa.max_gap_m <= 1.5 * 0.6
    assert nj.qa.exposure_jumps >= 1
    assert any("exposure_jump" in n.flags for n in nj.nodes)

    # Task 5: sidecar junction hint proposed a link to blockA_g_path02
    with Session(engine) as s:
        proposed = s.exec(
            select(Link).where(
                Link.status == "proposed",
                Link.path_a == "blockA_g_path01",
                Link.path_b == "blockA_g_path02",
            )
        ).all()
        assert len(proposed) >= 1

    # Idempotent re-run performs no work
    res2 = process_clip(clip_path, engine=engine, data_dir=data_dir)
    assert res2["skipped"] is True
    assert res2["version"] == v1

    # Reprocess bumps version and deletes old folder
    res3 = process_clip(clip_path, reprocess=True, engine=engine, data_dir=data_dir)
    assert res3["skipped"] is False
    assert res3["version"] == v1 + 1
    assert not (data_dir / "frames" / "blockA_g_path01" / f"v{v1}").exists()
    assert (data_dir / "frames" / "blockA_g_path01" / f"v{v1 + 1}" / "0000.webp").exists()
