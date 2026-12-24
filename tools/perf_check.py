"""Performance checklist runner on the fixture campus (Phase 7 Task 1)."""

from __future__ import annotations

import gzip
import json
from pathlib import Path

from fastapi.testclient import TestClient

from backend.db import get_engine
from backend.graph import rebuild_graph
from backend.main import app
from pipeline.config import REPO_ROOT, load_config


def run_perf_check() -> None:
    cfg = load_config()
    max_kb = int(cfg["export"]["max_kb"])
    data_dir = REPO_ROOT / "data"

    # 1. All WebP frames <= export.max_kb
    frames = list((data_dir / "frames").rglob("*.webp"))
    assert frames, "No frames found in data/frames; run `make fixtures` first."
    oversized = [f for f in frames if f.stat().st_size > max_kb * 1024]
    assert not oversized, f"Frames exceed {max_kb} KB: {oversized[:5]}"

    # 2. Check API gzip payload size and /media cache headers
    engine = get_engine()
    rebuild_graph(engine=engine)
    with TestClient(app) as client:
        lvls = client.get("/api/levels").json()
        assert len(lvls) >= 1

        paths_checked = 0
        for p_id in ("blockA_g_path01", "outdoor_na_path01"):
            r = client.get(f"/api/paths/{p_id}")
            assert r.status_code == 200
            gz_len = len(gzip.compress(json.dumps(r.json()).encode("utf-8")))
            assert gz_len < 25 * 1024, f"{p_id} gzipped payload too large: {gz_len} B"
            paths_checked += 1

        m_frame = client.get("/media/frames/blockA_g_path01/v1/0000.webp")
        assert m_frame.status_code == 200
        assert "immutable" in m_frame.headers.get("cache-control", "")

        m_plan = client.get("/media/plans/outdoor_na.png")
        assert m_plan.status_code == 200
        assert "max-age=3600" in m_plan.headers.get("cache-control", "")

    print(
        f"PERF CHECK OK: {len(frames)} WebP files <= {max_kb} KB, "
        f"{paths_checked} path payloads gzipped OK, cache headers verified."
    )


if __name__ == "__main__":
    run_perf_check()
