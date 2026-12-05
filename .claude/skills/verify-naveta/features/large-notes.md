# Large notes

A note over 500 000 characters opens read-only and is drawn in parts, so the page stays fast. In the editor, 500 000 characters block the page about 0.7 s on open and a keystroke takes about 90 ms; 1 MB takes 1.4 s and 180 ms, and 7 MB about 11 s. Drawn in parts, a 7 MB note opens in about 0.2 s.

## Sub-features

- `big-open` the note opens with a banner (its size, "shown read-only and drawn in parts") and an **Open in default app** button. Nothing in it can be typed into; its properties show disabled. Naveta never writes the file.
- `big-parts` the note is cut on whole blocks (before a heading when it can) into parts of about 50 000 characters; a part is drawn when it comes within about two screens, and the parts join as one page.
- `big-heading` a `[[#Heading]]` link in the note jumps to the heading, drawing its part first.
- `big-search` Cmd+Option+S opens the note at the line found, drawing its part first.
- `big-sync` a change on disk draws the note again from the new file.
- `big-small` a note under the limit opens in the editor, as always.

## How to get to it (user POV)

- Open any note over 500 000 characters from the sidebar, a link, a tab or a search.

## Driving it with control.mjs

Preconditions: a fresh run. The journey writes `Work/Big.md` (about 1.2 MB, 1000 `### Section` headings, a `[[#Section 0999]]` link on top, the word `zebracadabra` only in the last section).

- **Open.** `openNote('Work/Big.md')`: the banner says "large", no `contenteditable="true"` in the note, fewer than 20 000 elements in the desk.
- **Heading.** Click the `Section 0999` link: that heading is in view.
- **Bottom.** Scroll to the end: `Section 1000` is drawn.
- **Proof.** `journeys/large-notes.mjs`: screenshots of the top with the banner and of the jump; the file's bytes unchanged. `tests/large-note.spec.js` covers search, disk change, leaving mid-draw and the seams.

## Gotchas

- Browser Cmd+F finds text only in parts already drawn; Naveta's own search finds it all.
- Parts not drawn yet have an estimated height, so a scroll position kept for a tab lands near, not exactly.
- Footnotes and reference-style links defined in another part are not resolved.
