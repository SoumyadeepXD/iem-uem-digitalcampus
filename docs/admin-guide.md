# CampusTwin Admin Guide

Open `/admin` and sign in with `ADMIN_TOKEN` (stored in memory only).

1. **Levels (`/admin/levels`):**
   - Create each level (`outdoor_na`, `blockA_g`, `blockA_f1`, etc.).
   - Upload the floor plan or outdoor orthomosaic image (plans > 4096 px are tiled automatically).
   - Click 2 points of known distance and enter meters to calibrate `m_per_px`.
2. **Scan & Paths (`/admin/scan`):**
   - Click **Scan `/raw` folder** to register clips and sidecars as drafts.
   - Open **Edit** on each path (`/admin/paths/:id`).
3. **Path, Anchor & Processing (`/admin/paths/:id`):**
   - Click on the plan to draw the path polyline (hold `Shift` for orthogonal snap; vertices snap within 10 px).
   - Scrub the raw video and mark vertex anchors if walking speed varied.
   - Click **Process clip** to analyze, select, export WebP frames, and inspect the QA strip.
   - Adjust `spacing_m`, `blur_abs_min`, or `motion_min` and reprocess if needed.
4. **Links (`/admin/links`):**
   - Click **Propose junctions on level** to auto-detect intersections and endpoint snaps.
   - Confirm valid junctions, delete false positives, and manually create `entrance`, `stairs`, or `lift` links.
5. **Places & Buildings (`/admin/places`, `/admin/buildings`):**
   - Click the plan to drop place pins (snaps to nearest node).
   - Draw building polygons on the outdoor plan and attach entrance links, floors, and gallery URLs.
6. **Validate & Publish (`/admin/validate`):**
   - Fix any reported issues (orphan paths, uncalibrated levels, broken links, unreachable places).
   - Publish paths from **Scan & Paths** or the path editor, then click **Export Seed** to save `data/seed/campus_seed.json`.
