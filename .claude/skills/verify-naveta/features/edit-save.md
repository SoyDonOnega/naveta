# Edit and save

A note opens formatted and editable. About a second after the user stops typing, Naveta writes the note back, changing only the blocks they edited; every other byte stays as it was. Undo goes back step by step and the file follows.

## Sub-features

- `edit-type` typed text reaches the file in that block only.
- `edit-undo` undo returns the file to its previous bytes.
- `edit-readonly` a note the editor cannot line up block by block opens read-only with a banner (not driven yet).
- `edit-twice` two saves of one file at once (two windows or panes): one lands whole, the other is refused as "changed on disk". Never a mix. Not driven: the timing cannot be set by hand; `tests/save.spec.js` sends both at once. Not covered: two Naveta servers on the same folder.

## How to get to it (user POV)

- Open a note from the sidebar, a link or `/?p=<path>`, click into the text and type.
- Undo with `Ctrl+Z` (the Claude app keeps `Cmd+Z`; in a plain browser both work).

## Driving it with control.mjs

Preconditions: a fresh run; `Work/Formatting.md` as in `demo/`.

- **Type.** `openNote('Work/Formatting.md')`, `caretAtEnd` on the first paragraph, type ` zq`. The file on disk changes in exactly one line, which ends in ` zq`.
- **Undo.** Press `ControlOrMeta+z`. The file is byte for byte as before.
- **Proof.** `journeys/edit-save.mjs`: screenshot after typing, the changed line in `report.json`.

## Gotchas

- The End key only reaches the end of the visual line; use `caretAtEnd`.
- Saving waits about a second: poll the file, do not sleep.
- Embedded notes are a second, read-only editor on the page: select the editable one.
- Leaving a note waits for a save already on the way (`flush` awaits it); before, a slow save landed after the next note opened and that note's first save came back 409. `tests/save-race.spec.js` slows one save down to prove it.
