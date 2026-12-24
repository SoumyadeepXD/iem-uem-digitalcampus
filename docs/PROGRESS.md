## Done
- Phase 0–6: Complete.
- Phase 7 Task 1: Added `tools/perf_check.py` verifying all 2,956 WebP files <= 250 KB, gzipped path payloads, and `/media` cache headers.
- Phase 7 Task 2: Added `pipeline/privacy.py` (`blur_faces_bgr` using OpenCV `cv2.FaceDetectorYN`), wired into `pipeline/export.py` (off by default via `privacy.blur_faces: false`), and unit test `tests/pipeline/test_privacy.py`.
- Phase 7 Task 3: Added `frontend/playwright.config.ts` and `frontend/e2e/smoke.spec.ts` (5/5 smoke tests passing).
- Phase 7 Task 4: Added offline status banner in `App.tsx`, empty states in `HomePage.tsx`, and `MEDIA_BASE_URL` env override.
- Phase 7 Task 5: Added `Dockerfile`, `docker-compose.yml`, and FastAPI static SPA serving of `frontend/dist` in `backend/main.py`.
- Phase 7 Task 6: Wrote `README.md`, `docs/capture-guide.md`, `docs/admin-guide.md`, and `docs/deploy.md`.

### Phase 7 Summary
- Acceptance checks passed: 43 pytest tests, 13 vitest tests, 5 Playwright e2e smoke tests, `make lint`, `make build`, and `tools.perf_check` all green.

## In progress
- None (Phase 7 complete; awaiting real footage for Phase 8).

## Next
- Phase 8: Merge with real footage (when user provides footage in `/raw/<zone>/`).

## Known issues
- None.
