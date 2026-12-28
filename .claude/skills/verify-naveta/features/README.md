# Naveta verification map

One file per user-facing feature. Each says what the user sees, how they reach it, how its journey drives it and what proves it. Update the file before changing the feature.

## Baseline

- A run from `control.mjs launch`: demo vaults Work, Ideas, Code and Home, in that desk order, on a free port.
- `control.mjs doctor <run>` passes.
- Each journey starts from a fresh page load; journeys may leave changes in the run's vault copy, so run them in one launch only when they touch different files.

## Features

- [Install folder](./install.md): Naveta runs from a folder with spaces or accents in its path.
- [Edit and save](./edit-save.md): typing in a note saves only what changed; undo restores the file.
- [Properties](./properties.md): the frontmatter as fields; edits change only their own lines.
- [Table of contents](./toc.md): `/` inserts a list of heading links that follows the headings.
- [Bases](./bases.md): a `.base` file as a read-only table of notes, one tab per view.
- [CSV](./csv.md): a `.csv` file as an editable table; untouched cells keep their bytes.
- [Large notes](./large-notes.md): over 500 000 characters, drawn in parts and edited as one page.
- [Desks](./desks.md): one desk per vault, swiped sideways in a circle.
- [Move by dragging](./tree-move.md): drag a note or folder onto a folder in the sidebar.
- [Search](./search.md): find a note by name, and words inside notes.
- [Images in notes](./images.md): paste or drop an image; it is kept in the vault and embedded.
- [Download as HTML](./html-export.md): a note as one self-contained HTML file, images inside.
- [PDFs](./pdf.md): view, zoom, shapes, signatures and form fields saved into the file, print.
