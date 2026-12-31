## Done
- Phase 0–8: Complete.
- Phase 10: Walkthrough engine and performance complete.
  - Added `?perf=1` HUD & `window.__perf` (`src/engine/perf.ts`, `src/components/PerfHUD.tsx`) and recorded Before/After in `docs/PERF.md`.
  - Updated `config.yaml` (1.0 m indoor / 0.6 m room / 2.0 m outdoor spacing, 3-tier export, new `viewer.*`), `backend` contracts (`PathOut.tiers`, `Building.color`, `Place.building_id`, `GET /api/exterior`, `PUT /api/admin/exterior`).
  - Reprocessed all 38 HD real clips with `python -m pipeline.run --all --reprocess --from select`: `2,653` nodes (39.3% fewer), `move` max `69.8 KB`, `full` max `249.6 KB`, `0` broken links.
  - Built `frontend/src/engine/` (`walker.ts`, `scheduler.ts`, `cache.ts`, `frameWorker.ts`, `renderer.ts`, `engine.ts`), decoupled React via `useSyncExternalStore`, throttled `history.replaceState`, imperative minimap marker updates, and added Caddy HTTP/2 service to `docker-compose.yml` + `Caddyfile`.
  - Verified unit tests (`47` pytest, `18` vitest) and CDP Playwright perf test (`drawnFps: 64`, `frameGapP95Ms: 18.3`, `stalls: 0`, `longTasks: 0`).

## In progress
- None (Phase 10 complete; awaiting user to proceed to Phase 11).

## Next
- Phase 11: Map fix (`PlanMap` component, audit, resize/gesture/coord tests).

## Known issues
- None.
