# CampusTwin Capture Guide

## 1. Phone Camera Settings
- **Orientation:** Landscape only (horizontal). Portrait clips are rejected.
- **Resolution:** 1920×1080 (minimum 1280×720).
- **Frame rate:** 30 fps (minimum 24 fps).
- **Stabilization:** Standard electronic stabilization on; avoid 360° or ultra-wide fisheye distortion.
- **Exposure:** Avoid rapid walking from dark rooms directly into bright sun without pausing 1–2 s.

## 2. Walking Technique
- Hold the phone forward-facing at chest/eye height, steady.
- Walk slowly and steadily (~1.0–1.2 m/s).
- Stand still for 2 seconds at the start and end of each clip (auto-trim removes stationary ends).
- At junctions or doorways, pause briefly or note the timestamp for the sidecar YAML.
- Overlap 1–2 meters past junctions so links align cleanly.

## 3. Folder Layout & Naming Contract
Place clips and sidecars under `raw/<zone>/`:

```
raw/
  outdoor/
    outdoor_na_path01.mp4
    outdoor_na_path01.yaml
    outdoor_na_path01_rev.mp4
    outdoor_na_path01_rev.yaml
  blockA/
    blockA_g_path01.mp4
    blockA_g_path01.yaml
    blockA_f1_path01.mp4
    blockA_f1_path01.yaml
```

Filename format: `<zone>_<floor>_path<NN>[_rev][_v<N>].mp4`
- `zone`: case-sensitive (`outdoor`, `blockA`, `library`).
- `floor`: `na` for `outdoor`; `g`, `f1`..`f99`, or `b1`..`b9` for buildings.
- `_rev`: optional reverse twin of the base path.
- `_v<N>`: optional version; highest `N` is used.

## 4. Sidecar YAML Example
```yaml
start_label: Main entrance
end_label: Lab corridor end
length_m: 42
trim_start_sec: 1.5
trim_end_sec: 118.0
spacing_m: 0.6
reverse_of: blockA_f1_path01
junctions:
  - time_sec: 18
    links_to: blockA_f1_path02
notes: "Taken afternoon, good lighting"
```

## 5. Pre-Ingest Validation
Run before onboarding:
```bash
.venv/bin/python -m pipeline.validate_clip raw/
```
