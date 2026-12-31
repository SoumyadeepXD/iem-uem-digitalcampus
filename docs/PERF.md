# CampusTwin Performance (Phase 10)

Test scenario: `block23_f4_path11:0000?perf=1`, holding forward for 10 s on desktop Chromium with CDP 4x CPU throttling and ~9 Mbps / 40 ms latency network emulation. *(No real phone was attached in this environment.)*

## Before (Baseline — 0.6 m spacing, 1920 px per step, React timer walker)

- **Node count (38 HD paths):** ~4,800+ nodes (0.6 m indoor spacing)
- **Drawn FPS:** `4`
- **Frame gap p95:** `270.4 ms`
- **Stalls > 300 ms:** `1`
- **Long tasks > 100 ms:** `1`
- **Decode p95:** `26 ms`
- **JS heap:** `9.5 MB`
- **Notes:** Every step (250 ms interval) fetches a 1920 px full-res WebP, triggers React re-renders, calls `history.replaceState`, and re-centers the Leaflet minimap.

## After (Phase 10 Engine)

*(To be recorded after Phase 10 engine & pipeline reprocess.)*
