"""Performance checklist runner (Phases 7 & 10)."""

from __future__ import annotations

import gzip
import json
from pathlib import Path

from fastapi.testclient import TestClient
from sqlmodel import Session, select

from backend.db import get_engine, init_db
from backend.graph import rebuild_graph
from backend.main import app
from backend.models import Node, PathRecord
from pipeline.config import REPO_ROOT, load_config


def run_perf_check() -> None:
    cfg = load_config()
    tiers_cfg = cfg["export"]["tiers"]
    full_max_kb = int(tiers_cfg["full"]["max_kb"])
    move_max_kb = int(tiers_cfg["move"]["max_kb"])
    data_dir = REPO_ROOT / "data"

    # Categorize WebP files by tier
    all_webp = list((data_dir / "frames").rglob("*.webp"))
    assert all_webp, "No frames found in data/frames"

    by_tier: dict[str, list[Path]] = {"f": [], "m": [], "t": []}
    for f in all_webp:
        if f.stem.endswith("_m"):
            by_tier["m"].append(f)
        elif f.stem.endswith("_t"):
            by_tier["t"].append(f)
        else:
            by_tier["f"].append(f)

    oversized_f = [f for f in by_tier["f"] if f.stat().st_size > full_max_kb * 1024]
    oversized_m = [f for f in by_tier["m"] if f.stat().st_size > move_max_kb * 1024]
    assert not oversized_f, f"Full frames exceed {full_max_kb} KB: {oversized_f[:5]}"
    assert not oversized_m, f"Move frames exceed {move_max_kb} KB: {oversized_m[:5]}"

    engine = get_engine()
    init_db(engine)
    with Session(engine) as s:
        node_count = len(s.exec(select(Node)).all())
        sample_pid = s.exec(select(PathRecord.id).where(PathRecord.status == "published")).first()

    print(f"Total DB nodes: {node_count}")
    for tier, files in by_tier.items():
        total_mb = sum(f.stat().st_size for f in files) / (1024 * 1024)
        max_kb = max((f.stat().st_size for f in files), default=0) / 1024
        print(f"  Tier {tier}: {len(files)} files, {total_mb:.2f} MB total, max {max_kb:.1f} KB")

    rebuild_graph(engine=engine)
    with TestClient(app) as client:
        lvls = client.get("/api/levels").json()
        assert len(lvls) >= 1
        if sample_pid:
            r = client.get(f"/api/paths/{sample_pid}")
            assert r.status_code == 200
            data = r.json()
            assert "tiers" in data
            gz_len = len(gzip.compress(json.dumps(data).encode("utf-8")))
            assert gz_len < 30 * 1024, f"{sample_pid} gzipped payload too large: {gz_len} B"

    print("PERF CHECK OK")


if __name__ == "__main__":
    run_perf_check()
