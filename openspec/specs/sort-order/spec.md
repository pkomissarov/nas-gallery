# sort-order Specification

## Purpose
Show libraries of date-named folders in a predictable order, let the viewer choose newest or oldest first, and show the contents of an album as a story — without assuming any particular folder naming convention.

## Requirements

### Requirement: Folders ordered by a leading date
Among siblings at every level of the folder tree, a folder whose name starts with a date SHALL be ordered by that date, in the direction selected by the order switch. A leading date is a year 1900–2099, optionally followed by a month (01–12) and then a day (01–31), each part either directly or after one of `-`, `_`, `.`, space, and not followed by another digit. A year-only folder SHALL sort as earlier than the months of the same year. Folders with the same date SHALL be ordered by name. Folders without a leading date SHALL come after all dated siblings, ordered by name ascending with numbers compared by value, regardless of the switch.

#### Scenario: Mixed folders, newest first
- **WHEN** the root contains `2008-08_Wedding`, `2026-11_Trip`, `2026-12_Trip`, `2026_Misc`, `Holidays`, `_Collection_B`, `_Collection_A` and the switch is "Newest first"
- **THEN** the tree shows `2026-12_Trip`, `2026-11_Trip`, `2026_Misc`, `2008-08_Wedding`, then the undated folders in name order

#### Scenario: Oldest first
- **WHEN** the same root is shown with "Oldest first"
- **THEN** the dated folders appear as `2008-08_Wedding`, `2026_Misc`, `2026-11_Trip`, `2026-12_Trip`, and the undated folders keep the same order as with "Newest first"

#### Scenario: Not a date
- **WHEN** sibling folders are named `1_Rehearsal`, `2_Exams`, `10_Party` and `20245_Archive`
- **THEN** none of them is treated as dated, and they are shown as `1_Rehearsal`, `2_Exams`, `10_Party`, `20245_Archive`

#### Scenario: Library without dated names
- **WHEN** no folder name starts with a date
- **THEN** the tree is ordered by name, as before this change

### Requirement: Order switch
The sidebar SHALL offer a two-state switch "Newest first" / "Oldest first" (localised), defaulting to "Newest first" and remembered across visits in the same browser. Changing it SHALL immediately reorder dated folders, the years and months of the date tree, and the photo grid when no album is selected, keeping the current filters.

#### Scenario: Remembered choice
- **WHEN** the viewer selects "Oldest first" and reloads the page
- **THEN** the switch is still "Oldest first" and the date tree starts with the earliest year

### Requirement: Album contents in shooting order
When an album is selected, its photos (including those of its subfolders) SHALL be shown oldest first by capture date, whatever the switch says. Without a selected album (all photos, a year or month, search results) the grid SHALL follow the switch.

#### Scenario: Album with the switch on newest first
- **WHEN** the switch is "Newest first" and the viewer opens an album
- **THEN** the first photo of the grid is the earliest one of the album, and the lightbox steps forward in time
