## Done
- Phase 0 Task 1: Scaffolded repo layout, `.gitignore`, `Makefile`, `config.yaml`, `docs/`, `pipeline`, `backend`, `tools`, `tests`, and `frontend` Vite app.
- Phase 0 Task 2: Implemented `backend/schemas.py`, `pipeline/config.py`, `pipeline/naming.py`, `pipeline/sidecar.py`, and unit tests.
- Phase 0 Task 3: Implemented `pipeline/geometry.py` (`heading_from_vector`, `angle_diff`, `cum_len`, `total_len`, `sample`, `heading_at`, `project`) and unit tests.
- Phase 0 Task 4: Implemented `pipeline/export.py` (`write_frame`), `tools/fixture_renderer.py`, `tools/make_fixtures.py`, and contract tests.
- Phase 0 Task 5: Implemented `backend/models.py`, `backend/db.py`, `backend/seed.py`, and idempotent seed tests.

### Phase 0 Summary
- Acceptance checks (`make fixtures && make seed && make test` and `make lint`) passed.
- Fixture campus generated: 4 levels, 11 paths, 1,478 nodes/frames (plus thumbnails), 8 links, 5 places, 2 buildings, written to `data/seed/campus_seed.json` and seeded into `data/campus.db`.
- 21 pytest tests and 1 vitest test passing.

## In progress
- None (Phase 0 complete; awaiting user "go phase 1").

## Next
- Phase 1: Backend — ingest, graph engine, routing, API.

## Known issues
- None.
