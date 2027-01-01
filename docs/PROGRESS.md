## Done
- Phase 0–8: Complete.
- Phase 10: Walkthrough engine and performance complete (`docs/PERF.md`, `frontend/src/engine/`, 3-tier WebP export, Caddy HTTP/2 service).
- Phase 11: Unified `PlanMap` (`docs/MAP_AUDIT.md`, `frontend/src/components/PlanMap.tsx`, north-up view cone, `ResizeObserver`, scale bar, level switcher).
- Phase 12: Campus wayfinding signage UI redesign (`frontend/src/ui/`, `src/viewer/`, `src/home/`, `src/search/`, `src/route/`, `axe-core` verified).
- Pass 4, 5, 5b, 5c, Finish Pass, Small Fixes 1–3, Final Pass: motion blending (`blend.ts`), fixed `window.__perf` metrics, real-DB vs fixture-DB separation (`CAMPUS_DB` / `CAMPUS_DATA_DIR`), `Geometry queue`, `Link by video`, schematic mode, lobby group connectivity & labels, Block 1 stairs & lobby links, automated DB backups (retaining newest 20).
- Phase 13 & 13b: Lift call buttons (`LiftCallPlate`), brushed-steel DOM/CSS/WAAPI lift door animation (`LiftTransition`), stairs vertical wipe (`StairsTransition`), optional Web Audio chime (`liftSound.ts`), lobby-group `findLiftZoneMoves` across `next`/`prev` and `junction` links (`0.5 m`), real DB lift-zone verification, and Playwright tests (`e2e/lift.spec.ts`, `e2e/lift.real.spec.ts`).

## In progress
- None.

## Next
- Optional: place a complete `uem_campus_walkthrough.mp4` in `data/exterior/` and transcode to `exterior_1080.mp4` + `poster.jpg` to enable the Home "3D view" tab.
- Optional: link the 28 room clips (`block23_*_path21+`) to their corridor doors via `/admin/link-video`.

## Known issues
- `data/exterior/uem_campus_walkthrough.mp4` (512 KB) is truncated (`moov atom not found`), so the 3D exterior tab is currently hidden.
- 28 room clips (`block23_*_path21+`) remain unlinked `orphan_path`s in `data/campus.db` until linked via `/admin/link-video` (they remain accessible via "Walk here").
