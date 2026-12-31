# Phase 11.0 Map Audit

Audited at `1440x900` (desktop) and `390x844` (mobile) across all four map surfaces on both real campus data (`data/campus.db`) and fixture campus data (`data/seed/campus_seed.json`).

Screenshots saved in `docs/audit_screenshots/`.

## Surfaces Audited
1. Home map (`/`)
2. Minimap (`/v/:nodeId`)
3. Expanded map (`/v/:nodeId` -> expand)
4. Admin path editor (`/admin/paths/block23_f4_path11`)

## Defects Found

1. **Gray / partial map areas on minimap and expanded map**
   - `fixture_minimap_desktop.png`: A solid gray band appears across the bottom ~20% of the minimap because `heading_up` rotates an inner `scale(1.42)` container and the Leaflet canvas/overlay is not resized/invalidated properly.
   - `fixture_expanded_desktop.png`: The left ~30% of the expanded map is solid gray because `invalidateSize` is not driven by `ResizeObserver` / `transitionend` after the overlay mounts and resizes, and `fitBounds` is not re-applied cleanly.
2. **Zoom control overlaps top-left UI**
   - `real_home_desktop.png` & `fixture_home_desktop.png`: Leaflet's default top-left `+`/`-` zoom control sits directly over the top-left `CampusTwin` header badge.
3. **`heading_up` rotation mode**
   - `real_minimap_desktop.png`, `real_minimap_mobile.png`, `fixture_minimap_desktop.png`, `real_expanded_desktop.png`, `fixture_expanded_desktop.png`: Minimap rotates the map container (`heading_up`) and expanded map exposes a `Heading Up` toggle, causing edge clipping and disorienting interactions. Should be north-up only with only the view cone rotating.
4. **Fragmented Leaflet setups (4+ separate implementations)**
   - Separate `L.map(...)` setups exist in `HomePage.tsx`, `MiniMap.tsx`, and the admin pages (`AdminLevelsPage.tsx`, `AdminPathEditorPage.tsx`, `AdminLinksPage.tsx`, `AdminPlacesPage.tsx`, `AdminBuildingsPage.tsx`).
5. **Default SVG vector rendering without `preferCanvas` / `smoothFactor`**
   - Polylines use Leaflet's default SVG renderer instead of a single shared `L.canvas({ padding: 0.5 })` with `preferCanvas: true` and `smoothFactor: 1.5`.
6. **Missing map affordances**
   - Scale bar (meters from `m_per_px`, hidden when null) and north indicator are absent across home, minimap, expanded map, and admin map.
   - Expanded map lacks the vertical right-edge level switcher (`G, 1, 2, 3, 4` + outdoor) with current-level highlight.
   - Place pins are not zoom-tiered (`circleMarker` at low zoom, labeled pins culled to viewport at `>= labelZoom`).
   - Building polygons do not consistently render at 18% fill opacity with a 2px outline in the building's color.
   - Tiled levels lack a 1x1 transparent PNG `errorTileUrl`.
7. **Leaflet default light-gray background (`#ddd`)**
   - Home, expanded, and admin maps show a bright `#ddd` Leaflet background outside the plan bounds instead of matching the dark UI surround.
