# Move by dragging

In the sidebar, drag a note or a folder onto a folder to move it there. Links to it in the vault follow, as with **Move to…**.

## Sub-features

- `drag-folder` dropped on a folder: it moves into that folder. The folder under the pointer is marked; a closed folder opens after 0.6 s held over it.
- `drag-note-row` dropped on a note: it moves into that note's folder.
- `drag-root` dropped on the empty part of the list: it moves to the top of the vault.
- `drag-follow` links by path to it are rewritten (toast "Links updated in N notes"), except those written inside code (a fenced block or `inline code`); if it is open, it stays open at its new place.
- `drag-refuse` a folder dropped into itself or into one of its folders, or onto a folder that already has that name: nothing moves, a toast says why.
- `drag-side` the sidebar stays open while you drag, even held still.
- `drag-editor` a note dragged from the sidebar into a note changes nothing.

Not covered: reordering by hand (the list stays alphabetical), moving between vaults, several items at once, undo.

## How to get to it (user POV)

- Open the sidebar (pointer to the left edge), press on a note or folder name and drag.

## Driving it with control.mjs

Preconditions: a fresh run on `Work/Welcome.md`.

- **Slow drag.** Playwright's drag sends `dragover` only on release, so the journey plays the browser's drag events itself (dragstart, a dragover every 100 ms, drop, dragend). Show the sidebar; drag `Formatting` onto the `Projects` folder (closed) and hold 1.2 s: `Projects` has `drop-into`, it opened, and the body still has `side-shown`. Release: `Work/Projects/Formatting.md` exists and `Work/Formatting.md` does not.
- **Proof.** `journeys/tree-move.mjs`: a screenshot while held over the folder, the files on disk in `report.json`, and a link by path inside a code block left as written. `tests/move-drag.spec.js` covers the rest (links, open note, note row, root, refusals, editor).

## Gotchas

- The tree is drawn again after each move; wait for the moved row before the next drag.
- A refused move answers 400, which the browser logs in the console; that is the expected answer.
