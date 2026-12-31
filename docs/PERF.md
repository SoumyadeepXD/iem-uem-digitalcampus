# CampusTwin Performance (Phase 10)

Test scenario: `block23_f4_path11:0000?perf=1`, holding forward for 10 s on desktop Chromium with CDP 4x CPU throttling and ~9 Mbps / 40 ms latency network emulation. *(No real phone was attached in this environment.)*

## Before (Baseline — 0.6 m spacing, 1920 px per step, React timer walker)

- **DB nodes (38 HD paths):** `4,373`
- **Tier f:** `5,851` files, `460.89 MB` total, max `249.6 KB`
- **Tier m:** `0` files (`0.00 MB`)
- **Tier t:** `5,851` files, `25.13 MB` total, max `17.6 KB`
- **Drawn FPS:** `4`
- **Frame gap p95:** `270.4 ms`
- **Stalls > 300 ms:** `1`
- **Long tasks > 100 ms:** `1`
- **Decode p95:** `26 ms`
- **JS heap:** `9.5 MB`
- **Notes:** Every step (250 ms interval) fetches a 1920 px full-res WebP, triggers React re-renders, calls `history.replaceState`, and re-centers the Leaflet minimap.

## After (Phase 10 Engine — 1.0 m / 0.6 m spacing, 3-tier WebP, Worker + Canvas + Walker)

- **DB nodes (38 HD paths):** `2,653` (**39.3% reduction**)
- **Tier f (1920 px):** `4,131` files, `292.93 MB` total, max `249.6 KB`
- **Tier m (960 px):** `2,653` files, `75.08 MB` total, max `69.8 KB`
- **Tier t (320 px):** `4,131` files, `16.19 MB` total, max `17.6 KB`
- **Drawn FPS:** `64` (target `>= 24`)
- **Frame gap p95:** `18.3 ms` (target `<= 120 ms`)
- **Stalls > 300 ms:** `0` (target `0`)
- **Long tasks > 100 ms:** `0` (target `<= 1`)
- **Decode p95:** `4.5 ms` (in `frameWorker.ts` Web Worker)
- **Frames ahead:** `7`
- **Cache MB:** `91.6 MB` (budget `96 MB`)
- **JS heap:** `9.5 MB` (target `<= 300 MB`)
