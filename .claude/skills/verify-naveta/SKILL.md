---
name: verify-naveta
description: Prove a Naveta change works the way a user meets it. Starts its own Naveta on a copy of demo/, drives the browser page (notes, desks, search, images, PDFs) with Playwright and keeps screenshots and a report as evidence. Use before calling any Naveta change done, and update its feature map before each change.
---

# Verify Naveta

Naveta is a local Node server (`server.js`) and a browser page (`public/`, built from `src/` by `npm run build`). A user opens folders of Markdown vaults as desks, edits notes in place, swipes between desks, searches, and opens images and PDFs. This skill drives that page as a user does, on an instance it starts itself, and keeps the proof.

Paths below are from the repository root. The helper is `.claude/skills/verify-naveta/control.mjs` (written `C` below). Every command prints JSON.

## Launch

1. Build first: `npm run build`. The server serves `public/` as built.
2. `C launch` copies `demo/` to `$TMPDIR/naveta-verify/<run>/vaults`, picks a free port, starts `node server.js --config <run>/naveta.json` and waits until `/` serves the page. It prints `run`, `url`, `pid`, `vaults` and `evidence`. Keep `run`: every other command takes it.
3. A source change after launch needs `npm run build` and a new launch: the server keeps static files in memory.

Never drive a Naveta this skill did not start: port 4321 and the user's own vaults are off limits.

## Doctor

`C doctor <run>` is read-only. It checks that the server process is alive, that the port answers with this checkout's folder and this run's config (not another Naveta), and that `public/app.js` and `public/pdf.worker.mjs` exist and are newer than `src/`. Exit 1 lists the problems. Run it before the first drive and after any failed drive.

## Drive

`C drive <run> <journey>` runs `journeys/<journey>.mjs` in headless Chromium at 1280×811 against the run's URL. A journey is a default export that gets:

- `page` (Playwright), `browser`, `expect`, `run` (with `run.vaults`, the files on disk);
- `openNote(path)`: opens `/?p=<path>` and waits until the note is active and the desk has stopped sliding;
- `settle()`: parks the mouse off the left edge (which opens the sidebar) and waits for the desk to stop moving;
- `caretAtEnd(locator)`: puts the caret at the end of a block (the End key only reaches the end of the visual line);
- `step(what, result)` records an action and what it showed; `shot(label)` saves a screenshot.

Handles: the note editor is `.desk.current .ProseMirror[contenteditable="true"]` (an embedded note is a second, read-only `.ProseMirror`). The active note is `window.naveta.active.path`, its desk `window.naveta.active.vault`. Buttons in the PDF bar have titles (`Zoom in`, `Shape: drag on the page`, `Signature`, `Colour`, `Print`). Shortcuts: `ControlOrMeta+Alt+k` (find a note by name), `ControlOrMeta+Alt+s` (search inside notes).

The feature map in `features/` says what each journey proves. Run every journey whose feature a change touches; run them all before a release:

```bash
for j in images edit-save properties toc bases csv search desks pdf pdf-form html-export; do C drive <run> $j; done
```

## Evidence

Each drive writes `$TMPDIR/naveta-verify/<run>/evidence/<journey>/`: numbered screenshots, `report.json` (verdict, steps, page errors) and a line in `evidence/runs.tsv`. A journey fails on any failed check and on any page error or console error.

Proof standards:

- Drive the user's path (clicks, keys, paste and drop events, wheel swipes), not internal functions or test-only routes.
- Check the side effect on disk next to what the page shows: the note's bytes, the files in the vault, the PDF file and its backup in `$TMPDIR/naveta-backups`.
- A note edit proves the rest of the file is untouched, line for line.
- Never weaken a journey to make it pass. A failure is either a product bug (fix the product) or a journey bug (fix the journey and say so).

## Cleanup

`C stop <run>` kills only the process that launch started (by its pid), deletes the run's vault copy and config, and keeps `evidence/`. It prints what it kept. Run it after the last drive, and after every failed attempt.

## Feature map

`features/README.md` indexes one file per user-facing feature. **Before changing a feature, update its file** (or add one): the sub-feature, how a user reaches it and the end state that proves it. Then change the code, then add or extend its journey and drive it. Keep the map in step with `ROADMAP.md` and the README.
