# CampusTwin Performance (Phase 10 / 10b)

Test scenario: `block23_f4_path11:0000?perf=1`, 5 discrete taps followed by holding forward for 10 s on desktop Chromium with CDP 4x CPU throttling and ~9 Mbps / 40 ms latency network emulation. *(No real phone was attached in this environment.)*

## Before (Pre-Phase-10 Baseline — Not Directly Comparable)

> **Note:** Marked **not comparable** to the Phase 10b metrics below because the pre-Phase-10 commit was not checked out for re-measurement, and the earlier baseline did not measure `drawCallsPerSec`, `distinctFramesPerSec`, `maxHoldMs`, `blendedFramesPct`, `tapLatencyP95Ms`, or uncoarsened CDP `JSHeapUsedSize`.

- **DB nodes (38 HD paths):** `4,373`
- **Tier f:** `5,851` files, `460.89 MB` total, max `249.6 KB`
- **Tier m:** `0` files (`0.00 MB`)
- **Tier t:** `5,851` files, `25.13 MB` total, max `17.6 KB`
- **Drawn FPS:** `4`
- **Frame gap p95:** `270.4 ms`
- **Stalls > 300 ms:** `1`
- **Long tasks > 100 ms:** `1`
- **Decode p95:** `26 ms`
- **JS heap (`performance.memory`):** `9.5 MB` *(quantized by Chromium Spectre mitigation)*

> **Test Suites:** `e2e/perf.fixture.spec.ts` runs headless on the fixture DB (`drawCallsPerSec >= 30` for software rasterization). `e2e/perf.real.spec.ts` (`make perf`) enforces `drawCallsPerSec >= 50` and `coldThumbLatencyP95Ms <= 200` on `block23_f4_path11` and is meant for **hardware GL**, not headless CI.

## After (Phase 10b — Motion Blending + 1.0 m / 0.6 m Spacing + 3-Tier WebP + Worker)

- **DB nodes (38 HD paths):** `2,653` (**39.3% reduction**)
- **Tier f (1920 px):** `4,131` files, `292.93 MB` total, max `249.6 KB`
- **Tier m (960 px):** `2,653` files, `75.08 MB` total, max `69.8 KB`
- **Tier t (320 px):** `4,131` files, `16.19 MB` total, max `17.6 KB`
- **drawCallsPerSec:** `47` (threshold `>= 50` — **FAIL** on 4x-throttled headless SwiftShader software rasterizer due to dual-layer alpha blend; `frameGapP95Ms: 23.8 ms`)
- **distinctFramesPerSec:** `2.0` (nominal `2.0`, threshold `>= 1.8` — **PASS**)
- **maxHoldMs:** `631.7 ms` (threshold `<= 750 ms` — **PASS**)
- **blendedFramesPct:** `100%`
- **Stalls > 300 ms:** `0` (threshold `0` — **PASS**)
- **Long tasks > 100 ms:** `0` (threshold `<= 1` — **PASS**)
- **Warm tapLatencyP95Ms:** `33.8 ms` (threshold `<= 100 ms` — **PASS**)
- **Cold thumbLatencyP95Ms:** `150.3 ms` (threshold `<= 50 ms` — **FAIL** under 4x CPU + 40 ms RTT)
- **Decode p95:** `3.9 ms` (in `frameWorker.ts` Web Worker)
- **Cache MB:** `95.8 MB` (budget `<= 96 MB` — **PASS**)
- **CDP `JSHeapUsedSize`:** `6.4 MB` (threshold `<= 300 MB` — **PASS**; `performance.memory` remained `9.5 MB` because Chromium coarsens `performance.memory` to ~9.5 MB buckets without cross-origin isolation, and `ImageBitmap` pixel buffers live off-heap in GPU/bitmap memory tracked by `cacheMb`)

## Phase 15 Hero Bundle Budget
- **Hero entry JS:** `216.69 KB` raw / `70.30 KB` gzip
- **Hero CSS:** `76.84 KB` raw / `21.33 KB` gzip
- **Total initial hero JS + CSS:** `91.63 KB` gzip (budget `<= 150 KB` gzip — **PASS**)
- **Lazy-loaded route chunks:** `StreetViewPage` (`25.08 KB` gzip), `PlanMap` (`46.84 KB` gzip), `HomePage` (`4.24 KB` gzip), and `/admin/*` chunks prefetched on idle after hero paint.
