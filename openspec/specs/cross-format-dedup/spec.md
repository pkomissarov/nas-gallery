# cross-format-dedup Specification

## Purpose
Show one gallery item per shot when a camera or phone stores the same shot in several formats or the same photo is filed in several folders, without hiding different photos that merely share a file name.

## Requirements

### Requirement: One item per shot
Within an album scope (`--album-depth`), files whose names differ only by extension and folder SHALL be treated as one shot when their capture times differ by at most 3 seconds, or by a whole number of quarter hours (up to 14 hours) plus or minus 3 seconds. Of one shot the indexer SHALL show only the files of the highest-priority format (JPEG, then PNG, WebP, HEIC/HEIF, GIF, video); files of equal priority SHALL all be shown. Files with the same name taken at other times MUST be shown as separate items. Within one folder files sharing a basename SHALL always be treated as one shot.

#### Scenario: Live Photo pair
- **WHEN** a folder holds `IMG_1.JPG` and `IMG_1.MOV` taken one second apart
- **THEN** only `IMG_1.JPG` appears

#### Scenario: Same photo filed in two folders
- **WHEN** an album holds `x/IMG_2.HEIC` and `y/IMG_2.JPG` with the same capture time
- **THEN** only `y/IMG_2.JPG` appears

#### Scenario: Photo time without zone, video time in UTC
- **WHEN** `IMG_5.HEIC` (EXIF local time) and `IMG_5.MOV` (UTC) of one Live Photo differ by exactly 3 hours
- **THEN** only `IMG_5.HEIC` appears

#### Scenario: Same name in different months
- **WHEN** `_iPhone/2017-10/IMG_3857.HEIC` and `_iPhone/2019-04/IMG_3857.JPG` were taken on different days
- **THEN** both appear as separate items

### Requirement: RAW hidden by a developed copy
A RAW file SHALL be hidden when a non-RAW photo or video with the same basename exists anywhere in its album scope, regardless of capture times (developed exports often lack the capture time); otherwise it SHALL be shown from its embedded preview. The capture time and camera of a RAW SHALL be read from the RAW file itself, falling back to the embedded preview.

#### Scenario: Lightroom layout without capture time in the export
- **WHEN** an album holds `IMG_6329.jpg` (no EXIF capture time) and `2014-08-21/IMG_6329.DNG`
- **THEN** only `IMG_6329.jpg` appears

#### Scenario: RAW without a developed copy
- **WHEN** an album holds `dng/Event/IMG_7.DNG` and no other `IMG_7.*`
- **THEN** `IMG_7.DNG` appears (from its embedded preview)
