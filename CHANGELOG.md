# Changelog

What changed in each version of Naveta, newest first. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and Naveta uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html): before 1.0, any version may change how things work.

## [0.4.0] - 2026-12-28

### Added

- `/naveta` in every session: `npm run skill -- --user` installs the skill in your home folder (`~/.agents/skills/`, `~/.claude/skills/`), so it shows up whatever folder the agent is open on, or none. The setup asks the same at the end (`--user`). With no `launch.json` entry, the skill starts Naveta in the background and opens its address. `npm run skill -- --project <folder>` refreshes the copy in one folder.
- Download as HTML: right-click a note in the sidebar to download it as one HTML file that opens anywhere, with no Naveta and no network. Images go inside the file; `[[links]]` and embedded notes keep only their text; callouts are boxes; the frontmatter is left out. The look is light, black and white, fit to read or print. A pending save lands first, so the file holds what you just typed. Not covered: several notes or a folder at once, rendered math.

### Fixed

- Two saves of one file at the same moment (two windows or panes) could leave a mix of both or a cut file. Saves of a file now go one at a time: the second is refused as changed on disk. Two Naveta servers on the same folder are not covered.
- Cloned into a folder with a space or an accent in its path, the page never loaded and `npm run setup` and `npm run skill` failed.
- Renaming or moving a note no longer rewrites `[[links]]` written inside code.
- A remembered note that was moved or deleted since the last visit no longer opens with a "Cannot open" banner. Naveta follows it to the one file of that name left in its vault, or forgets it. This covers tabs and the right pane too. A direct link (`?p=`) to a missing note still shows the banner.

## [0.3.0] - 2026-12-05

### Added

- Large notes: a note over 500 000 characters opens in parts, each drawn as you scroll near it, and you edit it as any note. A 7 MB note opens in about 0.2 s instead of about 11 s, and a keystroke takes under 50 ms instead of about 1.4 s. The parts read as one page: the caret moves across them with the arrows, Backspace and Delete; Cmd+Z undoes in the order you edited, across parts; properties edit as usual. A save writes only the parts you edited, keeping every other byte of the file. A part the editor cannot line up with the file stays read-only, and a note the parts cannot give back byte for byte opens read-only as a whole. Links to its headings and search results draw their part first. The limit comes from measurements: in one editor, 500 000 characters take about 0.7 s to open and 90 ms per keystroke; 1 MB takes 1.4 s and 180 ms. Not covered: selecting, cutting or deleting across two parts; the browser's own find (Cmd+F) in parts not drawn yet; footnotes and reference links defined in another part; the table of contents following headings.
- Move by dragging: drag a note or folder in the sidebar onto a folder (or onto a note, for its folder, or onto the empty list, for the top of the vault). A closed folder opens when you hold over it; links follow, as with **Move to…**. A folder dropped into itself, or onto a name already there, moves nothing. Not covered: reordering by hand, moving between vaults, several at once, undo.

### Changed

- Only the desk in view opens its note when Naveta loads; every other desk opens its own the first time you go there. With several desks, loading no longer reads and draws every desk's note at once.
- The save word in the corner sits on its own small card above the text. Typing shows nothing; **saved** shows for 1.5 s, then goes.
- Banners (read-only, changed on disk) sit below the path bar and the tabs instead of under them.
- The tour (`motions/naveta/`) shows the product's name with no version number, so it stays right for later versions.

### Fixed

- A note with no properties no longer has 72 px of empty space above its title.
- Saving a note over 64 KB could replace an accented letter or an emoji with � where the server read the note in two pieces. The server now reads each save as one text.
- A save that took longer than the pause before the next one sent that next one with the file's old date, and the note then showed a false "not saved" or "changed on disk" banner. Saves now go one at a time.
- A save that got no answer (the server stopped, or the note was too large for it) left the note stuck as saving: it now says the save failed and keeps the edits for the next save. The server takes notes up to 64 MB (was 8 MB).
- A drag near the window's edge could shift the desks sideways by a few pixels, and the sidebar then no longer opened from the left edge.

## [0.2.0] - 2026-12-04

### Added

- Tests: `npm test` runs the real server and editor on a copy of the demo vaults (Playwright, Chromium). They check that typing in any note changes only the typed text, that undo restores the file and that desks, swipe, search and the file API work. They run on GitHub for every push.
- On a PDF: shapes (rectangle, oval, line, arrow) and signatures, in black, blue or red, picked from a drop-down. Every signature you draw is kept in the browser to pick again, and can be forgotten from the list. Marks float over the page until **Save**, which writes them into the PDF. The original is backed up first and the write is atomic. A signature is a drawing, not a digital certificate signature.
- Properties as a form: the frontmatter at the top of a note shows as fields above the text (text, number, checkbox, date, date and time, list). Edits save on their own and change only the lines of the property you touch; `+ Property` adds one and × removes one. A block the form cannot read (nested values, multi-line text, comments) is edited as text. Not covered: adding the first property to a note without one, renaming or reordering properties, Obsidian's property types file.
- Fill in PDF forms: the fields of a fillable PDF (text, checkbox, radio, choice) can be typed into, and the same **Save** writes their values into the file, with any shapes and signatures. The fields stay fields, so other viewers can still change them. Print shows the typed values. Not covered: flattening, a form's own JavaScript (calculations, checks), XFA forms and digital signature fields.
- CSV files as tables: a `.csv` opens with its first row as the header; type in any cell, `+ Row` and `+ Column` add, × removes. It saves itself like a note and changes only what you touch: the delimiter (comma, semicolon or tab), line endings, a byte order mark, quotes and a missing last line break are kept. A file that is not UTF-8, or has a quote never closed, opens read-only. Not covered: sorting, filtering, formulas, column types, undo across cells, `.tsv` files.
- Obsidian `.base` files: listed in the sidebar and opened as a read-only table of the vault's files, one tab per view, with the view's columns, sort and limit and the base's display names. Filters on folders, tags (in properties or in the text), properties and file fields are applied; a filter, formula or view Naveta cannot read is named above the table and never hides a file. Clicking a row opens it. Naveta never writes the `.base` file. Not covered: editing, cards, list and map views, grouping and summaries, date arithmetic, links and backlinks, `![[x.base]]` embeds.
- Table of contents: `/` → **Table of contents** writes a nested list of `[[#Heading]]` links to the note's headings, which Obsidian reads too. When a heading is added, renamed or removed, the list follows, in the same undo step; a list that no longer matches the headings exactly (edited by hand) is left alone. Clicking a `[[#Heading]]` link scrolls to it. Not covered: numbered lists, a depth limit, notes not open in Naveta.
- Search inside notes: `Cmd+Option+S` finds words in the text of every note of every vault, case and accents ignored, and shows up to three lines per note. Choosing a line opens the note there and marks the words for a moment.
- Paste or drop images into a note: each is saved in the vault's attachments folder (Obsidian's setting, else the top of the vault) under a name no other file has, and embedded as `![[name]]` between blocks, never inside a sentence.
- `verify-naveta`, a project skill that starts its own Naveta on a copy of the demo, drives notes, desks, search, images and PDFs as a user does and keeps the evidence.
- This changelog.

### Changed

- The sidebar no longer closes the moment the pointer leaves the window: overshooting the left edge into the app beside Naveta and coming back within 0.8 s keeps it open. Out for longer, it closes.
- A save writes to a hidden file next to the note, then puts it in the note's place in one step. A crash leaves the old note or the new one, never a piece. Checked on Google Drive: same file, one more version, no duplicate.
- `/api/config` says which Naveta answers (`folder`, `config`), and the `/naveta` skill reuses a running Naveta only when it is its own.
- Setup and `/naveta <folder>` pick a port that is free.
- PDFs open in Naveta's own viewer (pdf.js) as one card whose header is the path bar, with the page number and the drawing tools on the left and zoom, download and print on the right (print sends only the PDF's pages, one per sheet). A sideways two-finger swipe over a PDF moves to the next desk, a pinch zooms the PDF and its text can be selected and copied. Web pages also fill the window as one card.
- The entry Naveta adds to `.claude/launch.json` is named after the folder it opens (`naveta: Notes`), so several Navetas tell apart in the list of servers. Setup and `/naveta <folder>` replace an entry with the old name (`naveta`, `naveta Notes`).
- The tour (`motions/naveta-0.2.0/`) is 67 s and in English: dark after the opening, typed requests, its own sound for each beat (`sound.mjs`).
- README: Naveta beside Claude Code on top, *What it does* in short sections, plain screenshots, and the four looks of the tour (magazine, retro, blueprint, no limits) in `docs/looks/`. The anime look is gone.

### Fixed

- A PDF with shapes, signatures or typed fields not yet saved is no longer reloaded when it changes on disk (a sync, another app); a banner asks first, as for notes.
- A wiki link with brackets in its name or heading (`[[Tax (VAT)]]`) is written back unchanged; a save could change it before.
- Leaving a PDF frees it again; it raised an error before and kept the document in memory.
- With the sidebar open, the path bar shows the whole path and the PDF tools step aside until the sidebar closes. In a narrow window the path bar shortens the file name instead of covering the PDF tools.
- A second Naveta on a port in use stops with a clear message instead of crashing.
- Saving a PDF is no longer taken for a change on disk while the answer is on the way (a banner could ask, or the PDF reload mid-save).
- Leaving a note while its save is still on the way no longer spoils the next note: Naveta waits for that save, which could otherwise land after the next note opened and refuse its first save as "changed on disk".
- The sidebar no longer opens by itself when a page loads. It opens on a real pointer move over the left edge: a browser can report the pointer over the edge on load without any movement. A pointer that leaves before the sidebar has slid in closes it too. On load the desk is also in place at once instead of sliding in from the right.

## [0.1.1] - 2026-12-04

### Fixed

- The folder arrow in the sidebar stays in line with the folder name when it opens.
- The cursor where you write takes the colour of the desk.
- The browser tab shows the Naveta icon.

## [0.1.0] - 2026-12-04

### Added

- First version to try: your vaults as editable pages next to your coding agent, one desk per vault, notes that save byte for byte, `/naveta <folder>` to open another folder in its own tab and looks changed by asking in plain words.

[0.4.0]: https://github.com/SoyDonOnega/naveta/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/SoyDonOnega/naveta/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/SoyDonOnega/naveta/compare/v0.1.1...v0.2.0
[0.1.1]: https://github.com/SoyDonOnega/naveta/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/SoyDonOnega/naveta/releases/tag/v0.1.0
