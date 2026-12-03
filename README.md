# Naveta

**Beta.** Notion-like pages over your Markdown notes, right next to Claude Code.

*Naveta* is Galician for the drawer of a desk. Each of your vaults becomes a desk; swipe sideways with two fingers to open the next drawer, and write straight onto the page.

![A desk in Naveta: the path bar at the top and a formatted note](docs/desk.jpg)

Your notes stay plain `.md` files in your own folders: Obsidian vaults or ordinary folders, on your Mac, iCloud, OneDrive or Google Drive. Naveta never keeps a copy and never deletes anything.

## Try it in one minute

```bash
git clone https://github.com/SoyDonOnega/naveta ~/naveta
```

```bash
cd ~/naveta && npm run demo
```

Open `http://127.0.0.1:4399` and swipe. The demo has four small vaults (Work, Ideas, Code, Home) with a launch plan, Monday's meeting notes with a chart, a PDF agenda and an HTML status page, a coffee robot and some opinionated plants. You can edit them: they are just files in `demo/`.

## What it does

- **One desk per vault, in a circle.** Swipe sideways with two fingers; past the last desk comes the first. Each desk keeps its own open notes and sidebar.
- **A path bar on top.** `VAULT / folder / note`, centred and always above the page. The vault name slides in from the side you moved to; click it or the folder to open the sidebar.
- **Edit in place.** Notes open formatted; you type on the formatted text and use `/` for blocks. Changes save themselves about a second after you stop typing. Pages scroll only down: tables and code wrap to the page width.
- **Tabs.** Each desk keeps several notes open in a strip under the top bar. `Cmd`-click a note or a link, or choose *Open in new tab*; `Cmd+Option+←/→` moves between tabs, `Cmd+Option+W` closes one. Tabs are remembered per desk.
- **Two notes side by side.** *Open to the right* splits the desk: the second note has its own editor, saves and syncs like the first, and its links open on that side. The × in its corner closes it.
- **Images, PDFs and pages.** They sit in the sidebar next to your notes and open in place: images as images, PDFs in the browser's viewer, HTML pages running in a sandbox that cannot reach your files.
- **Obsidian's own syntax.** `> [!tip]` callouts show as boxes, `![[embeds]]` show the image, the note (or the part under `#heading`), the PDF or the page right below the link, and the file keeps its text exactly as Obsidian wrote it. Renaming or moving a note, file or folder updates the `[[links]]` to it in the other notes of the vault.
- **Create and organise.** New notes and folders from the sidebar or a shortcut. Right-click a note to open it in a new tab or to the right, duplicate it, move it to another folder, copy its path or `[[link]]`, open it in its default app, reveal it in Finder, rename it or delete it. Delete moves it to a trash folder (by default the vault's `.trash`, as in Obsidian); nothing is erased.
- **Navigate.** `[[wiki links]]` open the linked note, on its own desk if it lives in another vault. `Cmd+Option+K` finds any note in any vault.
- **Always live.** The server watches your folders and tells the page the moment something changes, and the page still checks its open notes every 1.5 s: a note changed in Obsidian, on your phone or by Claude reloads on its own, and new or moved notes show up in the sidebar. If a note changes on disk while you type in it, nothing is overwritten: a banner asks which version to keep.
- **With or without Obsidian.** On an Obsidian vault both work on the same files at the same time, and Obsidian keeps its links, graph and history. Without Obsidian everything still works on plain folders.
- **Careful with your files.** Saving rewrites only the blocks you edited; every other block goes back byte for byte, frontmatter included. Before its first write to a note in a session, the original is copied to your temp folder (`naveta-backups`). A note the editor cannot line up block by block opens read-only.
- **Local only.** The server listens on 127.0.0.1, works only inside the folders you configure and accepts changes only from its own page, not from other websites.

![The sidebar with notes, an image and an HTML page, and the right-click menu of a note with its Copy path submenu](docs/sidebar.jpg)

![A desk split in two: the launch plan on the left, Monday's meeting notes with an embedded chart on the right](docs/split.jpg)

![A tip callout drawn as a box, and the Risks section of another note embedded below its link](docs/obsidian.jpg)

![Cmd+Option+K finds a note in any vault](docs/search.jpg)

### Shortcuts

| Keys | Does |
|---|---|
| Two-finger swipe | next or previous desk |
| `Ctrl+1` … `Ctrl+9` | go to a tab, left to right (`Ctrl+9` the last; `Cmd+number` also works in a plain browser) |
| `Cmd+Option+K` | find a note in any vault |
| `Cmd+Option+N` | new note, in the folder you are in |
| `Cmd+Option+F` | new folder, in the folder you are in |
| `Cmd`-click a note or link | open it in a new tab |
| `Cmd+Option+←` / `→` | previous / next tab |
| `Cmd+Option+W` | close the tab |
| `Ctrl+Z` | undo, in the note you are writing in |
| `Ctrl+Shift+Z` or `Ctrl+Y` | redo |

They stay clear of the Claude app's own shortcuts (`Cmd+K` is its command palette, `Cmd+\` closes a pane, `Cmd+number` is its own). Click inside the Naveta pane first so the keys reach it.

## Set up with your own notes

You need Node 20+ and Claude Code (the desktop app, for its browser pane).

### Let Claude Code do it

Open Claude Code on the folder that holds your notes and say:

> Set up naveta from https://github.com/SoyDonOnega/naveta following its SETUP_AGENT.md

It finds your vaults, asks the order of the desks, installs Naveta and the `/naveta` skill, and checks your notes before the first edit.

### By hand

```bash
git clone https://github.com/SoyDonOnega/naveta ~/naveta
```

```bash
cd ~/naveta && npm run setup
```

The setup asks three things:

1. **Folder with your notes.** A folder that holds several Obsidian vaults, a single vault, or a plain folder of `.md` files. Without Obsidian, a folder with notes in it becomes one desk; a folder of folders becomes one desk per subfolder.
2. **Order of the desks.**
3. **Folder you open in Claude Code.** It writes a `naveta` entry into that folder's `.claude/launch.json`.

The setup also installs the `/naveta` skill in that folder. Then, in Claude Code:

| You type | Naveta |
|---|---|
| `/naveta` | opens in the browser pane, beside the chat |
| `/naveta launch plan` | opens the note that matches *launch plan*, on its own desk |
| `/naveta make Home warmer and call it Casa` | changes how that desk looks (see below) |
| `/naveta setup` | runs the setup again |

Or run `npm start` and open `http://127.0.0.1:4321` in any browser.

Without questions: `npm run setup -- --root ~/Notes --project ~/Notes --yes`

Where notes usually live on a Mac:

| Where | Folder |
|---|---|
| Local | `~/Documents/...` |
| iCloud (Obsidian) | `~/Library/Mobile Documents/iCloud~md~obsidian/Documents` |
| OneDrive | `~/Library/CloudStorage/OneDrive-<account>/...` |
| Google Drive | `~/Library/CloudStorage/GoogleDrive-<account>/My Drive/...` |

How fast other devices see a change depends on that sync service, not on Naveta.

## Make it yours: just ask

There is no settings screen. You change Naveta by asking Claude, in plain words: with `/naveta <what you want>` or just in the chat of the session where Naveta runs:

> Call the Work vault "Office" and put it first.

> Make the Home desk feel like paper: warmer background, a serif font, a bit more space between lines.

> Give me a focus mode that dims everything but the paragraph I'm writing.

> When I save a note, show something small so I know it worked.

> Look at my notes and give each desk a look that fits what is in it.

Claude follows [CUSTOMIZE.md](CUSTOMIZE.md): it knows what each desk can change (name, colours, font, size, spacing, the top bar, order of the vaults, trash folder), where your own additions go, and the taste rules that keep effects useful instead of noisy. Your choices live in `naveta.config.json` and `custom/`, which git does not track, so updating Naveta never overwrites them.

## Three looks, made by asking

Each desk of the demo below was styled by one request. What Claude wrote is in [`docs/looks/`](docs/looks/): an entry for `naveta.config.json` and a few lines of `custom/custom.css`, so you can copy a look as it is.

**"Make Work look like an early desktop computer: a dithered grey desk, the note as a window with a striped title bar, black and white only."** ([retro.css](docs/looks/retro.css))

![Work in retro style: dithered desk, striped title bar around the path, inverted headings and table header](docs/look-retro.jpg)

**"Give Ideas an anime feel, but tasteful: a night sky with screentone, a sakura accent, and the top bar as a speech bubble."** ([anime.css](docs/looks/anime.css))

![Ideas in anime style: dotted night background, pink highlighted title, speech-bubble top bar](docs/look-anime.jpg)

**"Look at what is in Work and style it from that."** ([from-your-notes.css](docs/looks/from-your-notes.css))

Claude reads a sample of the notes (titles, headings, what they are about) without changing them, proposes a look in one line and applies it when you say yes. Work holds a launch plan and Monday's meeting, so it became the meeting-room whiteboard: marker headings in blue, a table drawn in marker, a sticky note for the quote and the board's ledge on top, renamed *Whiteboard*.

![Work styled from its notes as a whiteboard: marker headings, a drawn table, a yellow sticky note, a grey ledge on top](docs/look-notes.jpg)

Try it on your own vaults with `/naveta style each desk from what is in it`.

## Check your notes before editing

Open the browser console on the page and run `await navetaCheck()`. It opens every note in the editor without saving and lists the notes that would not save back byte for byte. Those open read-only.

## Beta: known limits

- The swipe and the hidden sidebar are made for a Mac trackpad.

Found something odd? Open an issue.

## License

MIT
