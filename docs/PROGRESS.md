## Done
- Phase 0–4: Complete.
- Phase 5 Step 1: Implemented `backend/validate.py`, `backend/routers/admin.py`, `tests/backend/test_api_admin.py`, and updated `frontend/src/api/schema.d.ts`.
- Phase 5 Step 2: Implemented `frontend/src/api/adminClient.ts`, `AdminLayout.tsx`, `AdminLevelsPage.tsx`, and `AdminScanPage.tsx`.
- Phase 5 Step 3: Implemented `AdminPathEditorPage.tsx`.
- Phase 5 Step 4: Implemented `AdminLinksPage.tsx`.
- Phase 5 Step 5: Implemented `AdminPlacesPage.tsx`, `AdminBuildingsPage.tsx`, `AdminValidatePage.tsx`, and wired `/admin/*` routes in `App.tsx`.

### Phase 5 Summary
- Acceptance checks (`make test`, `make lint`, `make build`) passed: 41 pytest tests + 13 vitest tests green.
- Full `/admin` authoring tool ready: in-memory token auth, level/plan upload & calibration, raw scan, polyline/anchor/process QA editor, links/twins manager, places/buildings editors, validation report, publish toggle, and seed export.

## In progress
- None (Phase 5 complete; awaiting user "go phase 6").

## Next
- Phase 6: Aerial home, buildings, tiling.

## Known issues
- None.
