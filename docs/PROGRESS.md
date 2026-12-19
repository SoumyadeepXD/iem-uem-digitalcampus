## Done
- Phase 0: Complete (scaffold, schemas/naming/sidecar, geometry, fixtures, DB models & seeder).
- Phase 1 Task 1: Implemented `backend/ingest.py` (`ingest_path`) and idempotency test.
- Phase 1 Task 2: Implemented `backend/graph.py` (`rebuild_graph()`) with twin symmetry, junction/entrance/stairs/lift moves, routing adjacency, and broken-link detection.
- Phase 1 Task 3: Implemented `backend/geometry.py` (`propose_links(level_id)`) with collinear-overlap guard and unit tests.
- Phase 1 Task 4: Implemented `backend/routing.py` (Dijkstra) and `backend/instructions.py` (turn-by-turn instructions) with all route tests.

## In progress
- None.

## Next
- Phase 1 Task 5: Implement all public API endpoints (`backend/main.py`, `backend/routers/public.py`) with gzip, `/media` cache headers, and `/places` ranking tests.

## Known issues
- None.
