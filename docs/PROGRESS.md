## Done
- Phase 0–8: Complete.
- Phase 10: Walkthrough engine and performance complete.
  - Added `?perf=1` HUD & `window.__perf` (`src/engine/perf.ts`, `src/components/PerfHUD.tsx`) and recorded Before/After in `docs/PERF.md`.
  - Updated `config.yaml` (1.0 m indoor / 0.6 m room / 2.0 m outdoor spacing, 3-tier export, new `viewer.*`), `backend` contracts (`PathOut.tiers`, `Building.color`, `Place.building_id`, `GET /api/exterior`, `PUT /api/admin/exterior`).
  - Reprocessed all 38 HD real clips with `python -m pipeline.run --all --reprocess --from select`: `2,653` nodes (39.3% fewer), `move` max `69.8 KB`, `full` max `249.6 KB`, `0` broken links.
  - Built `frontend/src/engine/` (`walker.ts`, `scheduler.ts`, `cache.ts`, `frameWorker.ts`, `renderer.ts`, `engine.ts`), decoupled React via `useSyncExternalStore`, throttled `history.replaceState`, imperative minimap marker updates, and added Caddy HTTP/2 service to `docker-compose.yml` + `Caddyfile`.
  - Verified unit tests (`47` pytest, `18` vitest) and CDP Playwright perf test (`drawnFps: 64`, `frameGapP95Ms: 18.3`, `stalls: 0`, `longTasks: 0`).
- Phase 11: Map fix complete.
  - Audited all four map surfaces at `1440x900` and `390x844` on real and fixture data (`docs/MAP_AUDIT.md`).
  - Built unified `frontend/src/components/PlanMap.tsx` (`L.CRS.Simple`, `preferCanvas: true`, shared `L.canvas({ padding: 0.5 })`, `smoothFactor: 1.5`, `ResizeObserver` + `transitionend` + rAF `invalidateSize`, `key={level.id}`, `fitBounds` once per level, 1x1 transparent `errorTileUrl`, north-up only with rotating view cone, imperative marker updates panning only outside central 60%, scale bar in meters, north indicator, zoom-culled place labels, 18% fill / 2px outline building polygons).
  - Migrated `HomePage.tsx`, `MiniMap.tsx` (removed `heading_up` mode, non-interactive minimap, vertical right-edge level switcher, auto-level-switch), `AdminLevelsPage.tsx`, `AdminPathEditorPage.tsx`, `AdminLinksPage.tsx`, `AdminPlacesPage.tsx`, and `AdminBuildingsPage.tsx` to `PlanMap`.
  - Verified `geo.ts` unit tests (`7` in `lib.test.ts`), `make test` (`47` pytest, `22` vitest), `make lint`, `make build`, and Playwright `e2e/map.spec.ts` (`4 passed` on both real and fixture DBs).
- Phase 12: UI redesign complete.
  - Installed `lucide-react`, `@fontsource/barlow`, `@fontsource/atkinson-hyperlegible`, and `@axe-core/playwright`; created `frontend/src/ui/tokens.css`, `tailwind.config.ts`, and `src/ui/` signage primitives (`Plate.tsx`, `FloorPlate.tsx`, `buildingColors.ts`, `SignButton.tsx`, `Chip.tsx`, `Sheet.tsx`).
  - Built `src/viewer/` (`ViewerPage.tsx`, `WalkPad.tsx`, `FloorDecals.tsx`, `DoorSigns.tsx`, `LevelsChip.tsx`, `FirstRunHint.tsx`, `HelpOverlay.tsx`, `signLayout.ts`), `src/home/` (`HomePage.tsx`, `BuildingSheet.tsx`, `ExteriorPlayer.tsx`), `src/search/` (`SearchBar.tsx`, `PlaceSheet.tsx`), and `src/route/` (`RouteSheet.tsx`, `RouteBanner.tsx`), and gated `PerfHUD.tsx` to `?perf=1`.
  - Verified unit tests (`3` in `ui.test.ts`), `make test` (`47` pytest, `25` vitest), `make lint`, `make build`, and Playwright `e2e/ui_redesign.spec.ts` (`2 passed`: screenshots at `390x844`, `844x390`, `1440x900`, zero serious/critical axe-core violations, keyboard-only search/directions/walkthrough, and 4x CPU responsiveness).

## In progress
- None (Phase 12 complete; awaiting user review).

## Next
- User review of Phase 12 screenshots and UI.

## Known issues
- None.
