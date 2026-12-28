## Done
- Phase 0–7: Complete.
- Phase 8 Steps 1–3:
  - 66 real clips organized in `raw/block1/`, `raw/block23/`, `raw/block3/` and validated (`66 OK`, `0 FAIL` via `pipeline.validate_clip`, with warnings on 28 `848x478` room clips and short `<10s` clips).
  - Calibration sweep completed across all 66 clips; tuned `config.yaml` (`blur_abs_min: 60.0`, `blur_rel_min: 0.35`, `motion_min: 1.5`) and recorded in `docs/DECISIONS.md`.
  - Updated `tools/make_synthetic_clip.py` (`accel_sec=0.25`) so synthetic pipeline test passes with `motion_min=1.5`.

## In progress
- Phase 8 Step 4: Waiting on real floor plans / orthomosaic (and scale references) for `block1` (`g, f1..f4`), `block23` (`g, f1..f4`), `block3` (`f5, f6`), and `outdoor_na`.

## Next
- Upload/calibrate real plans, scan `/raw`, draw polylines, mark anchors, process all clips, link junctions/stairs/entrances, add places/buildings, validate, and publish.

## Known issues
- Missing `outdoor_na` clips and `block23_f4_path01`.
- 28 room clips in `raw/block23/` are `848x478` (below 1280px target) and several clips are `<10s`.
- Suspected backtracks on `block23_g_path11` and `block23_g_path12`; high blur drop (`>10%`) on 8 clips (`block3_f6_path12`, `block23_f4_path28`, `block23_f2_path01`, `block1_f4_path04`, `block1_g_path01`, `block23_g_path12`, `block1_f1_path01`, `block23_g_path01`).
