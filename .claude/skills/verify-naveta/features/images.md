# Images in notes

An image pasted into a note, or dropped on it, is saved in the vault's attachments folder (Obsidian's setting in `.obsidian/app.json`, else the top of the vault) and an `![[embed]]` of it goes into the note between blocks, never inside a sentence. A clipboard image is named `Pasted image <yyyymmddhhmmss>.<ext>`; a dropped file keeps its name, with ` 1`, ` 2`… when the name is taken anywhere in the vaults.

## Sub-features

- `image-paste` a pasted image is kept and embedded.
- `image-drop` a dropped file keeps its name, made unique.
- `image-between-blocks` dropped on a paragraph, it goes before or after it; the paragraph stays whole.
- `image-folder` the attachments folder follows Obsidian's setting (not driven yet).

## How to get to it (user POV)

- Copy an image and paste it in a note (`Cmd+V`).
- Drag an image file from Finder onto a note.

## Driving it with control.mjs

Preconditions: a fresh run; `Work/Welcome.md` as in `demo/`.

- **Paste.** Caret at the end of the first paragraph, dispatch a `paste` event whose clipboard holds a PNG named `image.png`. The note gains `![[Pasted image <14 digits>.png]]` and the file exists in `Work/`.
- **Drop twice.** Dispatch two `drop` events with `chart.png` on the first letters of the first paragraph. The note gains `![[chart.png]]` and `![[chart 1.png]]`; both files exist.
- **Shown.** Two `img[src*="chart"]` load in the editor at their natural width.
- **Untouched.** Every line of the original note is still in the file: no paragraph was split.
- **Proof.** `journeys/images.mjs`: screenshot of the note with the images, file list in `report.json`.

## Gotchas

- Real paste and drop come from the OS; the journey builds the same events with a `DataTransfer` holding a real PNG drawn on a canvas.
- Images in the demo's Work vault go to the top of Work: the demo has no `.obsidian/app.json`.
