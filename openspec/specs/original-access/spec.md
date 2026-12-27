# original-access Specification

## Purpose
Let viewers reach the original file in a way that works in their browser: open it when the browser can display it, download it when it cannot (HEIC outside recent Safari, RAW everywhere).

## Requirements

### Requirement: Lightbox shows a renderable image
For every photo, including HEIC/HEIF and RAW, the lightbox SHALL display the generated WebP derivatives (not the original file).

#### Scenario: HEIC photo in Chrome
- **WHEN** a user opens a HEIC photo in the lightbox in a browser without HEIC support
- **THEN** the photo is displayed from the WebP derivatives

### Requirement: Original button by format
The lightbox original button SHALL open the original in a new tab for browser-renderable formats (`.jpg`, `.jpeg`, `.png`, `.webp`, `.gif`, and videos) and SHALL instead download it (`download` attribute with the original filename, a download icon and a "Download original" label) for `.heic`, `.heif` and RAW formats (`.dng`, `.cr2`, `.cr3`, `.crw`, `.nef`, `.arw`, `.raf`, `.orf`, `.rw2`). Extension matching MUST be case-insensitive.

#### Scenario: HEIC original
- **WHEN** the current slide is `IMG_1.HEIC`
- **THEN** the button is labelled "Download original" and activating it downloads `IMG_1.HEIC` instead of navigating to it

#### Scenario: JPEG original
- **WHEN** the current slide is `DSC_0001.JPG`
- **THEN** the button is labelled "Open original" and opens the file in a new tab

#### Scenario: Switching slides
- **WHEN** the user moves from a JPEG slide to a HEIC slide
- **THEN** the button label, icon and behaviour update to match the new slide
