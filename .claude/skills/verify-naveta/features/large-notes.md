# Large notes

A note over 500 000 characters opens drawn in parts, so the page stays fast, and you edit it as any note. In one editor, 500 000 characters block the page about 0.7 s on open and a keystroke takes about 90 ms; 1 MB takes 1.4 s and 180 ms, and 7 MB about 11 s. In parts, a 7 MB note opens in well under a second and typing stays as quick as in a small note.

## Sub-features

- `big-open` the note opens with no banner. Each part is a full editor (same look, `/` menu, pasted images, properties above).
- `big-parts` the note is cut on whole blocks, before a heading when it can, into parts of about 50 000 characters; a part is drawn when it comes within about two screens, and the parts join as one page.
- `big-save` a save writes only the parts edited since the last save, through the same block-keeping merge as any note; every other byte of the file stays as it was. Edits during a save stay pending for the next one.
- `big-locked` a part the editor cannot line up block by block with the file stays read-only (thin line on its left, a tooltip); the other parts still edit and save. A note the parts cannot give back byte for byte (Windows line ends, for one) opens read-only as a whole, with a banner.
- `big-seams` the empty line the editor adds after a part's last list or table is hidden between parts, so the gap between parts is the gap between any two sections.
- `big-cross` the caret crosses parts as one page: ArrowDown in its last block (any column of a table's last row) or ArrowRight at its end goes to the start of the next, ArrowUp/Left at the start goes to the end of the previous; Backspace at the very start of a part moves to the end of the previous one, Delete at the very end to the next one, without joining them.
- `big-undo` Cmd/Ctrl+Z undoes in the order you edited, across parts; redo goes forward again. The part undone comes into view.
- `big-heading` a `[[#Heading]]` link jumps to the heading, drawing its part first.
- `big-search` Cmd+Option+S opens the note at the line found, drawing its part first.
- `big-sync` a change on disk while nothing is pending draws the note again; with edits pending, the usual "changed on disk while you were editing" banner.
- `big-small` a note under the limit opens in one editor, as always.

Not covered: selecting, cutting or deleting across two parts; the table of contents following headings in a large note.

## How to get to it (user POV)

- Open any note over 500 000 characters from the sidebar, a link, a tab or a search, and type.

## Driving it with control.mjs

Preconditions: a fresh run. The journey writes `Work/Big.md` (about 1.2 MB, 1000 `### Section` headings, a `[[#Section 0999]]` link on top, the word `zebracadabra` only in the last section).

- **Open.** `openNote('Work/Big.md')`: no banner, the first part is editable, fewer than 20 000 elements in the desk.
- **Edit far.** Click the `Section 0999` link, click at the start of that heading and type: after the save, the file is the original with only that text added.
- **Proof.** `journeys/large-notes.mjs`: screenshots; the file's bytes. `tests/large-note.spec.js` covers saving, crossing, undo order, disk change, leaving mid-draw and the seams.

## Gotchas

- Browser Cmd+F finds text only in parts already drawn; Naveta's own search finds it all. Drawing every part in the background was measured on a 7 MB note and dropped: 12 s of work in blocks of 85–120 ms and about 750 MB of memory.
- On a Mac, Home does not move the caret in Chromium: click at a heading's left edge to type at its start.
- Parts not drawn yet have an estimated height, so a scroll position kept for a tab lands near, not exactly.
- Footnotes and reference-style links defined in another part are not resolved.
