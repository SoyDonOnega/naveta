# Download as HTML

Right-click a note in the sidebar and choose **Download as HTML**: the browser downloads `<note>.html`, one file that opens anywhere with no Naveta and no network. It is built from the note on disk (a pending save is sent first), so it works for notes that are not open and for large notes. Nothing is written to the vault.

What the file holds:

- The note as HTML: CommonMark plus GFM (tables, task lists, strikethrough, footnotes). Raw HTML in the note is kept, without scripts or `on…` attributes.
- Images (`![[img.png]]` and local `![](…)`) inside the file as `data:` URLs.
- `[[links]]` as their text (alias, or the target's name); no link out of the file.
- `![[Note]]` embeds of other notes as the note's name, not its content.
- Callouts (`> [!note] Title`) as a box with the type as its label.
- No frontmatter. `$math$` stays as text.
- One light black-and-white look (Inter, 1px grey lines), fit to read or print.

## Sub-features

- `html-menu` the item shows for notes only (not folders, PDFs or other files).
- `html-file` the download is named after the note and holds the rendered note.
- `html-self-contained` images inlined; no `/__wiki/`, `/__embed/` or `/api/` address left.
- `html-flush` an unsaved edit in the note is in the file.

## How to get to it (user POV)

- Open the sidebar, right-click a note, choose `Download as HTML`.

## Driving it with control.mjs

Preconditions: a fresh run; the journey writes `Work/Export.md` (frontmatter, a table, `![[dot.png]]`, `[[Welcome|the welcome note]]`, `![[Formatting]]`, a `> [!tip] Remember` callout, a task list) and `Work/dot.png` (a 16×16 PNG).

- **Menu.** Right-click `Export` in the tree: `Download as HTML` is listed. Right-click the folder `Projects`: it is not.
- **Flush.** Open `Work/Export.md`, type `Fresh line` at the end, and at once download from the menu.
- **File.** The download is `Export.html`. It holds `<table>`, an `<img src="data:image/png;base64,`, `the welcome note`, `class="callout"`, `Fresh line`, a checked checkbox; it does not hold `/__wiki/`, `/__embed/`, `/api/`, `title: Export test` (the frontmatter) or `<script`.
- **Opens alone.** The file opened as `file://` in a fresh page shows the table and the image at 16 px wide.
- **Vault untouched.** No new file in `Work/` besides what the journey wrote.
- **Proof.** `journeys/html-export.mjs`: screenshot of the downloaded file in the browser.

## Gotchas

- Headless Chromium hands the download to Playwright (`page.waitForEvent('download')`); in Claude's browser pane it goes to the Downloads folder.
- Images are found as the editor finds them: `![[name]]` by name anywhere in the vaults, a relative `![](path)` from the note's folder.
