## Done
- Phase 0: Complete.
- Phase 1: Complete.
- Phase 2 Task 1: Built Vite app shell, router, Tailwind, typed API client, `lib/geo.ts`, `lib/angles.ts`, Zustand store, and exposed `viewer` config in `/api/settings`.
- Phase 2 Task 2: Implemented `src/lib/moves.ts` (`getMoves`, `bucketForRel`) and vitest unit tests.
- Phase 2 Task 3: Implemented `src/components/FrameViewer.tsx` with A/B double-buffered crossfade, thumb-first loading, 400ms spinner, retry-once error badge, and 1x-3x zoom/pan.
- Phase 2 Task 4: Implemented `src/lib/moveControls.ts`, `src/components/MoveOverlay.tsx`, and `src/hooks/useStreetViewControls.ts` (keyboard, touch swipes, arrow overlays, hold-to-walk, side-panel entrance/stairs/lift buttons).
- Phase 2 Task 5: Implemented `src/lib/prefetch.ts` (`planPrefetch`, `ImageLRUCache`, `prefetchUrl`) and vitest unit tests.
- Phase 2 Task 6: Implemented `src/components/StreetViewHUD.tsx` (location chip, nearest place label, compass rose, search & map toggles).
- Phase 2 Task 7: Implemented `src/pages/StreetViewPage.tsx` with URL sync (`history.replaceState`), deep links (`/v/:nodeId`), prefetch runner, nearest-place lookup, and 404 page.

### Phase 2 Summary
- Acceptance checks (`make test`, `make lint`, `make build`) passed: 36 pytest tests + 11 vitest tests green.
- Street-view viewer core ready for desktop and 360px mobile viewports.

## In progress
- None (Phase 2 complete; awaiting user "go phase 3").

## Next
- Phase 3: Map, search, navigation.

## Known issues
- None.
