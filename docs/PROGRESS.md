## Done
- Phase 0–7: Complete.
- Phase 8 Steps 1–7:
  - Organized & validated 66 clips in `raw/block1/`, `raw/block23/`, `raw/block3/`.
  - Tuned `config.yaml` (`blur_abs_min: 60.0`, `blur_rel_min: 0.35`, `motion_min: 1.5`) and recorded in `docs/DECISIONS.md`.
  - Created `tools/onboard_real_campus.py`: created 13 levels with schematic placeholder plans (`outdoor_na`, `block1_g..f4`, `block23_g..f4`, `block3_f5..f6`), processed all 38 HD corridor clips (>= 1280px), proposed & confirmed junctions, linked consecutive floors via stairs/lift links, added places & buildings, and published all 38 paths into `data/campus.db`.
  - Validation (`backend.validate.validate_campus`): `0` issues; 2 connected components (`Block 2/3` and `Block 1`, awaiting `outdoor_na` footage to link them).
  - Tests: `44 passed` (pytest), `13 passed` (vitest), `make lint` passed.

## In progress
- None (Phase 8 complete with schematic placeholder plans; run `make dev` to walk the campus in the viewer).

## Next
- Optional: Replace schematic placeholder plans with real architectural floor plans / drone orthomosaic via `/admin`, and re-shoot/add missing clips below.

## Known issues (Re-shoot / Missing List)
- **Missing footage:** `outdoor_na` (campus grounds) and `block23_f4_path01` (Floor 4 left wing).
- **Low resolution (848×478 < 1280px, skipped):** 28 room clips in `raw/block23/` (`path21..path28` across `g, f1..f4`).
- **Suspected backtracks (2):** `block23_g_path11`, `block23_g_path12`.
- **High blur drop (>10%):** `block3_f6_path12` (28.3%), `block23_f2_path01` (20.2%), `block1_f4_path04` (13.14%), `block1_g_path01` (11.66%), `block23_g_path12` (11.6%), `block1_f1_path01` (10.85%), `block23_g_path01` (10.32%).
- **Short clips (<10s):** `block1_f4_path01` (5.84s), `block1_f2_path01` (8.98s).
