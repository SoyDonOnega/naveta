# Search

`Cmd+Option+K` finds a note by name in every vault. `Cmd+Option+S` finds words inside notes: case and accents do not matter, every word must be in the note, and each note shows up to three lines with the words marked. Choosing a line opens the note on its desk, scrolls to that line and marks the words for a few seconds.

## Sub-features

- `search-name` find a note by name.
- `search-text` words inside notes, case and accents ignored.
- `search-open-line` the chosen line is in view with its words marked.
- `search-empty` "Not found in any note".

## How to get to it (user POV)

- `Cmd+Option+K`, or `Cmd+Option+S`, with focus anywhere in the page.

## Driving it with control.mjs

Preconditions: a fresh run on `Work/Welcome.md`.

- **By name.** `ControlOrMeta+Alt+k`, fill `.switcher input` with `coffee`. The first `.switcher .hit` contains `Coffee Robot`.
- **Inside notes.** `ControlOrMeta+Alt+s`, fill `.finder input` with `ESPRESSO tuesdays`. `.finder .found .n` is exactly `Coffee Robot`; the marks read `Espresso`, `Tuesdays`.
- **Open at the line.** Enter. The active note is `Ideas/Coffee Robot.md`, the list item `Espresso or filter…` is in the viewport and `CSS.highlights.get('naveta-found')` holds 2 ranges.
- **Nothing found.** Search `zzqqxx`. `.finder .none` reads `Not found in any note`.
- **Proof.** `journeys/search.mjs`: screenshots of the results and of the note opened at the line.

## Gotchas

- Results come after a short pause while typing: wait for the list, not a fixed time.
- PDFs are not searched.
- The marks fade after 4 s: check them right after opening.
