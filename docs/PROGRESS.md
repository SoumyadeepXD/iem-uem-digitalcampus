## Done
- Phase 0: Complete (scaffold, schemas/naming/sidecar, geometry, fixtures, DB models & seeder).
- Phase 1 Task 1: Implemented `backend/ingest.py` (`ingest_path`) and idempotency test.
- Phase 1 Task 2: Implemented `backend/graph.py` (`rebuild_graph()`) with twin symmetry, junction/entrance/stairs/lift moves, routing adjacency, and broken-link detection.
- Phase 1 Task 3: Implemented `backend/geometry.py` (`propose_links(level_id)`) with collinear-overlap guard and unit tests.
- Phase 1 Task 4: Implemented `backend/routing.py` (Dijkstra) and `backend/instructions.py` (turn-by-turn instructions) with all route tests.
- Phase 1 Task 5: Implemented `backend/main.py` and `backend/routers/public.py` with all public endpoints, gzip, `/media` cache headers, and `/places` ranking tests.

## In progress
- None.

## Next
- Phase 1 Task 6: Generate frontend TypeScript API types via `make gen-api`.

## Known issues
- None.
