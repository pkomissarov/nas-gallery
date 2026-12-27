## Why

The folder tree is sorted alphabetically, so in a library of date-named folders (`2008-08_Wedding`, …, `2026-12_Trip`) the newest events sit at the very bottom, mixed up with undated collections, while the photo grid and the date tree show newest first. There is no way to choose the order, and photos inside an album are shown newest first, which reads a trip or an event backwards.

## What Changes

- **Folders that start with a date** (`2024`, `2024-11`, `2024_11`, `2024.11`, `2024-11-17`, `20241117`, followed by anything) are ordered by that date; folders without a leading date follow them, alphabetically with natural number order (`2_…` before `10_…`). No naming convention is assumed: a library without dated folder names keeps a plain alphabetical tree.
- **Order switch "Newest first / Oldest first"** in the sidebar, remembered in the browser, default newest first. It applies to dated folders (every tree level), the date tree, and the photo grid when no album is selected (all photos, a year or month, search results).
- **Photos inside a selected album** are always shown in shooting order, oldest first, regardless of the switch.
- **Not included:** sorting undated folders by the dates of their photos, a separate order switch for album contents, per-album overrides.

## Capabilities

### New Capabilities
- `sort-order`: order of folders, dates and photos, the order switch.

### Modified Capabilities
<!-- none: no specs are archived yet -->

## Impact

- `frontend/js/app.js`: folder comparator, order state (localStorage), grid order, tree rendering; i18n strings.
- `frontend/index.html`, `frontend/css/style.css`: the switch in the sidebar.
- `README.md`: folder order and the switch.
- No indexer or manifest change; works with manifest v1 and v2.
