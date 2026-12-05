# Desks

Each vault is a desk. A sideways two-finger swipe moves to the next desk; past the last comes the first. Each desk keeps its own open note.

## Sub-features

- `desk-swipe` a sideways swipe moves one desk.
- `desk-circle` after the last desk comes the first.
- `desk-load` on load the desk is in place at once and the sidebar stays shut: only a real pointer move over the left edge opens it (browsers can report a pointer over the edge on load with no movement).
- `desk-lazy` on load only the desk in view opens its note. Every other desk opens the note it had (and its right side) the first time it comes into view, or when a link or a search sends you there. Until then its tabs and its note stay remembered across reloads, and nothing is read from disk for it.
- `side-overshoot` the pointer leaves the window past the left edge (into Claude beside it) and comes back within 0.8 s: the sidebar stays open; out for longer, it closes.

## How to get to it (user POV)

- Two-finger sideways swipe on a Mac trackpad, over a note or a PDF at 100% zoom.
- Opening or reloading the page with the pointer resting over it.

## Driving it with control.mjs

Preconditions: a fresh run on `Work/Welcome.md`.

- **Load.** Before the first swipe, reload with the mouse at the middle of the page. The desk's `x` is 0 on every early frame and the body has no `side-shown`.
- **Lazy.** Open `Ideas/Coffee Robot.md`, then `Work/Welcome.md`, and reload. No request to `/api/note` names `Ideas/`, and the Ideas desk has no editor. After the swipe below, the Ideas desk shows `Coffee Robot`. Reload again on Work: the remembered note for Ideas is still `Ideas/Coffee Robot.md` (`localStorage.desks`).
- **Swipe.** Four `mouse.wheel(60, 0)` at the middle of the page. `window.naveta.active.vault` becomes `Ideas`.
- **Circle.** Three more swipes, about 700 ms apart. The desks pass in order and end on `Work`.
- **Proof.** `journeys/desks.mjs`: screenshot of the Ideas desk, the order in `report.json`.

## Gotchas

- Swipes closer together than the slide merge into one; wait between them.
- A PDF zoomed wider than its card pans first and moves desks only at its edge.
- A mouse move over the left edge opens the sidebar; `settle()` moves it away.
- A move to a negative x (`-20`) leaves the window; that starts the 0.8 s wait before the sidebar closes.
