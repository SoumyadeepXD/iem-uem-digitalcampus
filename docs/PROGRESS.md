## Done
- Phase 0: Complete.
- Phase 1: Complete.
- Phase 2: Complete.
- Phase 3 Task 1: Implemented `src/components/MiniMap.tsx` (Leaflet CRS.Simple, untiled/tiled plan support, heading-up/north-up view cone, route polyline, place pins, level auto-switch, expanded click-to-teleport).
- Phase 3 Task 2: Implemented `src/components/SearchPanel.tsx` (150ms debounced search, keyboard navigation, place card with Go to / Navigate here + accessible toggle).
- Phase 3 Task 3: Implemented `src/lib/routeWalk.ts`, `src/lib/routeWalk.test.ts`, `src/components/RoutePanel.tsx`, instruction banner, and auto-walk with pause-on-input.
- Phase 3 Task 4: Added floor/level switcher to expanded `MiniMap` overlay.

### Phase 3 Summary
- Acceptance checks (`make test`, `make lint`, `make build`) passed: 36 pytest tests + 13 vitest tests green.
- Full map, search, route planning, instruction banner, auto-walk, and level-switching features wired into `StreetViewPage`.

## In progress
- None (Phase 3 complete; awaiting user "go phase 4").

## Next
- Phase 4: Real pipeline (built and tested against a synthetic clip).

## Known issues
- None.
