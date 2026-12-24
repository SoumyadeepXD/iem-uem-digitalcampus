## Done
- Phase 0–3: Complete.
- Phase 4 Task 1: Implemented `pipeline/analyze.py`, `pipeline/distance.py`, `pipeline/select.py`, `pipeline/export.py` (`export_path_frames`, `cleanup_old_versions`), and `pipeline/run.py`.
- Phase 4 Task 2: Implemented `pipeline/tile_plan.py` (Section 3.6) and unit test.
- Phase 4 Task 3: Implemented `tools/make_synthetic_clip.py` (30 fps, 1280x720 walking profile with pauses, blur, brightness jump, and `truth.json`).
- Phase 4 Task 4 & 5: Verified end-to-end synthetic clip pipeline (auto trim, pause dedupe, `s_m` accuracy <= 0.4 m, spacing, blur exclusion, `exposure_jump` flag, <= 250 KB WebP, idempotency, `--reprocess` version bump & cleanup, and sidecar junction hints).

## In progress
- None.

## Next
- Phase 4 Task 6: Implement `pipeline/validate_clip.py` (landscape, resolution, duration > 10 s, fps >= 24) with tests.

## Known issues
- None.
