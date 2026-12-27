## 1. Ordering logic

- [x] 1.1 Leading-date key and folder comparator (dated by key in the selected direction, ties by name, undated after them by name with numeric collation); verify: node tests in tests/frontend-helpers.test.js for every scenario of the spec (mixed folders both directions, not-a-date names, year-only vs months)
- [x] 1.2 Tree rendering uses the comparator for folders and the switch direction for the date tree; verify: node test on the real manifest — top level starts with the newest dated folder, undated folders last

## 2. Switch and grid

- [ ] 2.1 Order switch in the sidebar (markup, styles, i18n ru/en, localStorage `gallery.order`, default newest first, re-render on change); verify: in the browser the switch reorders both trees and the grid and survives a reload
- [ ] 2.2 Grid order: reversed for "Oldest first" and always oldest first inside a selected album; verify: node test of the order function; in the browser an album opens with its earliest photo first

## 3. Docs and rollout

- [x] 3.1 README: folder order rule and the switch; verify: README matches the behaviour
- [ ] 3.2 Deploy the frontend to the reference NAS (frontend files only); verify: gallery loads, the switch works on desktop and phone
