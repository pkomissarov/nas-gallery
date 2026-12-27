# album-display-names Specification

## Purpose
Show album folder names in a human-readable form when the library uses shell-friendly folder names with underscores (for example `2024-11_Trip_to_Sochi`).

## Requirements

### Requirement: Underscores rendered as spaces
The frontend SHALL render every album path segment with underscores replaced by spaces (runs of underscores collapse to one space; leading and trailing underscores are kept as-is so collection folders like `_iPhone` stay distinguishable) in the folder tree, the breadcrumb and the document title. Filtering, URL hashes and links MUST keep using the real folder names.

#### Scenario: Event album
- **WHEN** the library contains the folder `2024-11_Отпуск_Сочи`
- **THEN** the folder tree and breadcrumb show `2024-11 Отпуск Сочи`, and selecting it sets the hash to the real name `2024-11_Отпуск_Сочи`

#### Scenario: Collection folder
- **WHEN** the library contains the folder `_iPhone_Anna`
- **THEN** it is shown as `_iPhone Anna`

#### Scenario: Names without underscores
- **WHEN** a folder is named `Holidays 2019`
- **THEN** it is shown unchanged

### Requirement: Search matches the displayed form
Search SHALL treat `_` and space as equivalent in both the query and the searched names, so that what the user sees can be typed back.

#### Scenario: Search with spaces
- **WHEN** the user searches for `отпуск сочи`
- **THEN** items in `2024-11_Отпуск_Сочи` match
