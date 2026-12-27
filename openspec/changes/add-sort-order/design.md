## Context

Frontend-only change in a dependency-free vanilla JS app that must stay fast on old iPads/iPhones (iOS 14+). The manifest is already sorted newest first by the indexer; the tree is built from album paths on every render.

## Decisions

- **Date detection by name, not by contents.** Folder names are what the viewer sees and navigates by; a name-based rule is predictable and costs nothing. Sorting undated folders by their photos' dates was considered and left out: a long-running collection (e.g. a phone dump) would jump to the top whenever a new photo lands in it.
- **Key = digits of the leading date** (`2024`, `202411`, `20241117`) compared as strings: a longer key with the same prefix is greater, so a year-only folder lands before that year's months in ascending order and after them in descending order — symmetric and stable.
- **Undated names**: `localeCompare` with `numeric: true` (supported by Safari 10+), independent of the switch, so collections stay in a fixed place at the bottom.
- **Grid order**: the filtered list keeps the manifest order (newest first) and is reversed for "Oldest first" or when an album is selected — O(n), no re-sorting by date strings.
- **Switch placement**: top of the sidebar (also inside the mobile drawer), styled like the existing segmented controls; the topbar is already full on phones. Stored under `gallery.order` in localStorage like language and tile size.

## Risks / Trade-offs

- A folder whose name starts with a number that looks like a year (`2000_Points`) is treated as dated. Acceptable: rare, and still placed deterministically.
- Users who preferred the alphabetical (oldest-first for dated names) tree get newest first by default; the switch restores it.
