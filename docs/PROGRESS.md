## Done
- Phase 0–5: Complete.
- Phase 6 Task 1, 3, 4: Implemented `frontend/src/pages/HomePage.tsx` (outdoor Leaflet map with tiled/untiled support, building polygons with hover/click card, category place pins collapsing to dots at low zoom, drone gallery lightbox, optional affine georef cursor readout, search box, and "Start walking" button) and wired `/` in `App.tsx`.
- Phase 6 Task 2: Implemented `tests/backend/test_tiling_e2e.py` verifying 12000x8000 plan upload → background tiling job (`max_zoom=6`) → `/api/levels` & `/media/tiles/...` immutable serving.

### Phase 6 Summary
- Acceptance checks (`make test`, `make lint`, `make build`) passed: 42 pytest tests + 13 vitest tests green.

## In progress
- None (Phase 6 complete; awaiting user "go phase 7").

## Next
- Phase 7: Hardening and deploy.

## Known issues
- None.
