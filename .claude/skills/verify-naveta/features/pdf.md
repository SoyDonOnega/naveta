# PDFs

A PDF opens in Naveta's own viewer as one card under the path bar: page number on the left with the drawing tools (shape, signature, colour), zoom, download and print on the right. Shapes and signatures float until Save, which writes them into the file after backing up the original. Every signature drawn is kept to pick again. The fields of a fillable PDF (text, checkbox, radio, choice) can be typed into; the same Save writes their values into the file, and the fields stay fields. Print sends only the pages, one per sheet.

## Sub-features

- `pdf-view` pages, page number, selectable text.
- `pdf-zoom` zoom in and out.
- `pdf-shape` a shape in the chosen colour; the shape tool ends after one shape.
- `pdf-signature` place a saved signature; draw a new one in the pad.
- `pdf-save` Save writes the marks into the file and backs up the original.
- `pdf-form` type in a fillable PDF's fields; Save writes the values; nothing counts as changed until the user changes a field.
- `pdf-print` print renders every page and leaves nothing behind.

## How to get to it (user POV)

- Click a PDF in the sidebar, or open `/?p=<path>.pdf`.
- The buttons in the card's header bar.

## Driving it with control.mjs

Preconditions: a fresh run; the journey writes a two-page `Work/Contract.pdf` and one saved signature in `localStorage` (`naveta-signatures`).

- **View.** `.pdf-at` reads `1 / 2`; the first `.textLayer` contains `Contract`.
- **Zoom.** `Zoom in` gives `120%`, `Zoom out` back to `100%`.
- **Shape.** `Colour` → `red`, `Shape: drag on the page`, drag on the page. `.pdf-hint` is empty after the drag.
- **Signature.** `Signature` → the first `.pdf-sig`, click on the page. `.pdf-save` reads `Save (2)`.
- **Save.** Click `.pdf-save`. It hides, the file's bytes differ from before, and `$TMPDIR/naveta-backups` holds `*-Contract.pdf`.
- **Print.** Replace `window.print` to count `.pdf-printout img` (2) and click `Print`. No `.pdf-printout` remains.
- **Proof.** `journeys/pdf.mjs`: screenshots before and after Save.

### Fill in a form (`journeys/pdf-form.mjs`)

Preconditions: the journey writes `Work/Form.pdf` with pdf-lib: text field `name`, checkbox `agree`, radio group `plan` (`a` preselected, `b`) and dropdown `city` (`x`, `y`).

- **Fields show.** `.annotationLayer input`, `select` are on page 1; `.pdf-save` is hidden (a preselected radio is not a change).
- **Type.** Fill `name` with `Ónega ñ €`, tick `agree`, click radio `b`, choose `y`. `.pdf-save` reads `Save (4)`.
- **Zoom while typing.** `Zoom in` then `Zoom out`: `name` still holds `Ónega ñ €`, still `Save (4)`.
- **Save.** Click `.pdf-save`. It hides; the reopened PDF shows the values; pdf-lib reads `name` = `Ónega ñ €`, `agree` checked, `plan` = `b`, `city` = `y`.

## Gotchas

- Wait for the desk to stop sliding (`settle()`) before clicking on the page, or marks land in the wrong place.
- The real print dialog cannot be driven headless; the journey stops at what would be printed.
- Typed field values that are not saved are lost when the PDF is left, as marks are.
- Leaving a PDF frees it; a page error there fails the journey.
- Marks and typed fields not yet saved count as unsaved work: when the PDF changes on disk, a banner asks instead of reloading it. Before this, the 1.5 s check reloaded the PDF and dropped them; it showed up as a timeout on slow CI runners.
- A PDF Save marks the desk as saving (`desk.saving`), as a note save does: the open-file check then ignores the new mtime of our own write. `a slow Save is not taken for a change on disk` holds the answer back to prove it.
