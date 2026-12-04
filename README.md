<h1><img src="docs/logo.png" alt="" width="40" height="40" align="top"> Naveta</h1>

**Beta.** Your notes, right next to your coding agent (Claude Code, Codex, GitHub Copilot, Cursor and others). With the best look and the look you ask for.

▶ [Watch the 67-second tour](motions/naveta-0.2.0/naveta.mp4)

- **Your notes, next to your agent.** You and your agent work on the same `.md` file. It adds a line, you tick a box, it reads what is left: each sees the other's change at once.
- **With the best look.** The same file opens as a formatted page. You write straight onto it, with no separate edit mode. The file keeps its plain Markdown.
- **The look you ask for.** The same note, another look on each desk. Ask for a new colour, then a colour and a font, then a magazine, an old computer or a blueprint. Or no limits at all. You ask in words and the look lives in `naveta.config.json` and `custom/`. See [Make it yours](#make-it-yours-just-ask).
- **Your way.** Ask your agent to look at what is in a desk and give it a look. It reads the notes first, then styles the desk to match: a vault that holds a Sunday league becomes *Matchday*. The same files: nothing is copied, nothing is deleted. See [A look from your notes](#a-look-from-your-notes).
- **More than text.** Properties as a form, a table of contents that follows the headings, images you paste or drop, search across every note, CSV files as tables you can edit and PDFs you can fill in, mark up and sign. See [What it does](#what-it-does).

*Naveta* is Galician for the drawer of a desk. Each vault becomes a desk. Swipe sideways with two fingers to open the next drawer.

![A note open in Naveta. At the top, the path bar: vault, folder and note. Below, the note: its properties as fields, its title, a line of text, a table (Milestones), a to-do list with one item ticked (Risks), a quote and a link to another note](docs/desk.jpg)

*Above: a title, a table, a to-do list, a quote and a link, all in one note and all editable where they are.*

Naveta works on your folders themselves, not on a copy: the same `.md` files and the same structure, with the usual vault syntax (`[[links]]`, `![[embeds]]`, callouts, frontmatter). Obsidian, if you use it, can stay open on the same vault while you write here. Each sees the other's changes. Vaults can live on your Mac, iCloud, OneDrive or Google Drive. A plain folder of Markdown works too. Naveta never deletes anything.

## Try it in one minute

```bash
git clone https://github.com/SoyDonOnega/naveta ~/naveta
```

```bash
cd ~/naveta && npm run demo
```

Open `http://127.0.0.1:4399` and swipe. The demo has four small vaults (Work, Ideas, Code, Home) with a note that shows every kind of block under its own name, a launch plan, Monday's meeting notes with a chart, a PDF agenda and an HTML status page, a coffee robot and some opinionated plants. You can edit them: they are just files in `demo/`.

## What it does

- **One desk per vault, in a circle.** Swipe sideways with two fingers. Past the last desk comes the first. Each desk keeps its own open notes and sidebar.
- **A path bar on top.** `VAULT / folder / note`, centred and always above the page. The vault name slides in from the side you moved to.
- **Edit in place.** Notes open formatted. You type on the formatted text and use `/` for blocks (see *What a note can hold* below). Changes save themselves about a second after you stop typing. Pages scroll only down: tables and code wrap to the page width.
- **Tabs.** Each desk keeps several notes open in a strip under the top bar. `Cmd`-click a note or a link or choose *Open in new tab*. `Cmd+Option+←/→` moves between tabs and `Cmd+Option+W` closes one. Tabs are remembered per desk.
- **Two notes side by side.** *Open to the right* splits the desk: the second note has its own editor and saves and syncs like the first. Its links open on that side. The × in its corner closes it.
- **Properties as fields.** The block of data at the top of a note (`status:`, `date:`, `tags:` …) shows as fields above the text: text, numbers, checkboxes, dates and lists. `+ Property` adds one, the × beside it removes it. An edit changes only that property's lines in the file. A block with nested values, multi-line text or comments shows as its own text, edited as text.
- **CSV files as tables.** A `.csv` opens as a table with its first row as the header. Type in a cell, add or remove rows and columns. It saves itself and keeps the file's delimiter, quotes and line endings, so only what you typed changes.
- **Obsidian bases.** A `.base` file opens as a table of the notes it picks, one tab per view, sorted as the base says. Click a row to open the note. Read only: Obsidian edits bases. What Naveta cannot read (some filters and formulas, views that are not tables) is named above the table. No note is hidden.
- **Paste or drop images.** An image pasted into a note, or dragged onto it from Finder, is saved in the vault's attachments folder (Obsidian's own setting, else the top of the vault) and embedded between the blocks where it went, as `![[name]]`.
- **Images, PDFs and pages.** They sit in the sidebar next to your notes and open in place: images as images, PDFs in Naveta's viewer, where you can fill in a form's fields, add shapes and drawn signatures (kept to reuse) and save them into the file (fields stay fields, a signature is not a digital certificate signature and marks cannot be changed after Save) and HTML pages running in a sandbox that cannot reach your files.
- **Vault syntax.** `> [!tip]` callouts show as boxes, `![[embeds]]` show the image, the note (or the part under `#heading`), the PDF or the page right below the link. The file keeps its text exactly as it was written. Renaming or moving a note, file or folder updates the `[[links]]` to it in the other notes of the vault.
- **Create and organise.** Everything about notes, files and folders happens in the sidebar (see *The sidebar* below).
- **Navigate.** `[[wiki links]]` open the linked note, on its own desk if it lives in another vault. `Cmd+Option+K` finds any note in any vault by name. `Cmd+Option+S` searches inside the notes of every vault (case and accents do not matter) and opens the note at the line found.
- **Always live.** The server watches your folders and tells the page the moment something changes. The page also checks its open notes every 1.5 s: a note changed in Obsidian, on your phone or by your agent reloads on its own. New or moved notes show up in the sidebar and a new vault in the folder becomes a new desk, plain until you give it a look. If a note changes on disk while you type in it, nothing is overwritten: a banner asks which version to keep.
- **With or without Obsidian.** On an Obsidian vault both work on the same files at the same time. Obsidian keeps its links, graph and history. Without Obsidian everything still works on plain folders.
- **Careful with your files.** Saving rewrites only the blocks you edited. Every other block goes back byte for byte, frontmatter included. Before its first write to a note in a session, the original is copied to your temp folder (`naveta-backups`). A note the editor cannot line up block by block opens read-only.
- **Local only.** The server listens on 127.0.0.1, works only inside the folders you configure and accepts changes only from its own page, not from other websites.

![A desk split in two: on the left the launch plan (a table and a to-do list), on the right Monday's meeting notes (a numbered list and an embedded chart)](docs/split.jpg)

![A tip callout drawn as a coloured box with its title. Below it, the Risks section of another note embedded under its link](docs/obsidian.jpg)

![Cmd+Option+K opens a search box over the page. Typing lau finds the Launch Plan note in the Work vault](docs/search.jpg)

## What a note can hold

Everything a vault holds in Markdown, shown formatted and edited in place. Type `/` on an empty line to pick a block from a list or type the Markdown you know (`## ` makes a heading, `- [ ] ` a to-do, `> ` a quote).

| Block | What it is | Markdown |
|---|---|---|
| Heading | A section title, in three sizes | `#`, `##`, `###` |
| Text | Plain text with **bold**, *italic*, ~~struck through~~ and `inline code` | `**bold**`, `*italic*`, `~~struck~~`, `` `code` `` |
| Bullet list | Items in no particular order | `- item` |
| Numbered list | Steps in order | `1. step` |
| To-do list | Items with a box you tick | `- [ ] to do`, `- [x] done` |
| Table | Rows and columns. Columns fit their text and never make the page scroll sideways | `\| a \| b \|` |
| Quote | A passage set apart from the text | `> quote` |
| Callout | A coloured box with a type (note, tip, warning…) and a title | `> [!tip] Title` |
| Code block | Code with its colours, one line number per line | ```` ``` ```` |
| Link | Opens another note, on its own desk if it is in another vault | `[[Note]]` |
| Table of contents | `/` → *Table of contents*: links to the note's headings, nested by level. Click one to go there. It follows the headings while it matches them. Edit it by hand and it stays as you left it | `- [[#Heading]]` |
| Image | Shown in the note | `![[image.png]]` |
| Embedded note | Another note, or one of its sections, shown inside this one | `![[Note]]`, `![[Note#Section]]` |
| PDF or page | Shown in a frame inside the note | `![[file.pdf]]`, `![[page.html]]` |

The demo has a note that shows each one under its own name, **Work / Formatting**:

![The demo note Formatting, one block after another, each under a heading that names it: text with bold, italic, struck-through and inline code, a bullet list, a numbered list, a to-do list with one item ticked, a table of who brings what and when, a quote, a warning callout, a code block, an image of a chart and the Risks section of another note embedded](docs/formatting.jpg)

## The sidebar

It stays out of the way until you need it: move the pointer to the left edge of the page and it slides in. Move away and it hides. It stays open while one of its menus or dialogs is up.

- **Search**, at the top, filters the notes and files of this vault by name or folder as you type. `Cmd+Option+K` searches every vault instead.
- **+ Note** and **+ Folder** create one in the folder of the note you are on (`Cmd+Option+N`, `Cmd+Option+F`).
- **The tree** lists folders first, then notes, as Obsidian does. The note you are on is highlighted and its folders open on their own. A folder you open stays open. Images, PDFs and HTML pages appear in grey next to the notes.
- **Click** opens a note or file. **Cmd-click** opens it in a new tab.
- **Right-click a note or file**: *Open in new tab*, *Open to the right* (two notes side by side), *Duplicate* (notes), *Move to…* (pick a folder by typing its name), *Copy path* (path in the vault, full path on disk or a `[[link]]` to paste in another note), *Open in default app*, *Reveal in Finder*, *Rename…* and *Delete*.
- **Right-click a folder**: *New note*, *New folder*, *Move to…*, *Copy path*, *Reveal in Finder*, *Rename…* and *Delete*. Right-click the empty space below the tree to create at the top of the vault.
- **Renaming or moving** a note, file or folder updates the `[[links]]` to it in the other notes of the vault, as Obsidian does. **Delete** moves it to a trash folder (by default the vault's `.trash`, as in Obsidian). Nothing is erased.
- **Changes made elsewhere** (in Obsidian, on your phone, by your agent) show up in the tree on their own.

![The sidebar open on the Work vault: search box, + Note and + Folder, the folders Meetings and Projects, the notes Formatting, Launch Plan and Welcome and an image and an HTML page in grey. The right-click menu of Launch Plan is open with its Copy path submenu](docs/sidebar.jpg)

### Shortcuts

| Keys | Does |
|---|---|
| Two-finger swipe | next or previous desk |
| `Ctrl+1` … `Ctrl+9` | go to a tab, left to right (`Ctrl+9` is the last one. `Cmd+number` also works in a plain browser) |
| `Cmd+Option+K` | find a note in any vault |
| `Cmd+Option+N` | new note, in the folder you are in |
| `Cmd+Option+F` | new folder, in the folder you are in |
| `Cmd`-click a note or link | open it in a new tab |
| `Cmd+Option+←` / `→` | previous / next tab |
| `Cmd+Option+W` | close the tab |
| `Ctrl+Z` | undo, in the note you are writing in |
| `Ctrl+Shift+Z` or `Ctrl+Y` | redo |

They stay clear of the host app's own shortcuts (in the Claude app, for example, `Cmd+K` is its command palette, `Cmd+\` closes a pane and `Cmd+number` switches sessions). Click inside the Naveta pane first so the keys reach it.

## Set up with your own notes

You need Node 20+ and a coding agent that runs commands: Claude Code, Codex, GitHub Copilot, Cursor or another. A browser panel beside the chat is best (Claude Code's browser pane, VS Code's Simple Browser, Cursor's browser). Any browser works.

### Let your agent do it

Open your agent on the folder that holds your notes and say:

> Set up naveta from https://github.com/SoyDonOnega/naveta following its SETUP_AGENT.md

It finds your vaults and asks the order of the desks. Then it installs Naveta and the `/naveta` skill and checks your notes before the first edit.

### By hand

```bash
git clone https://github.com/SoyDonOnega/naveta ~/naveta
```

```bash
cd ~/naveta && npm run setup
```

The setup asks three things:

1. **Folder with your notes**, the highest one you want to see. A folder that holds several vaults gives one desk per vault. A vault added to it later shows up on its own. A single vault or a plain folder of `.md` files gives one desk. The folders next to it never show.
2. **Order of the desks.**
3. **Folder you open in your agent.** The `/naveta` skill goes into its `.agents/skills/` (Codex, Copilot, Cursor and other agents that read Agent Skills) and `.claude/skills/` (Claude Code), plus a `naveta: <folder>` entry in `.claude/launch.json` for Claude Code's browser pane, named after the folder with your notes so you can tell several apart.

Then, in your agent:

| You type | Naveta |
|---|---|
| `/naveta` | opens beside the chat |
| `/naveta Notes` | opens the folder called *Notes* (found in your project, home or cloud folders) in its own tab: one desk per vault in it or one desk if it is a vault itself |
| `/naveta open launch plan` | opens the note that matches *launch plan*, on its own desk |
| `/naveta make Home warmer and call it Casa` | changes how that desk looks (see below) |
| `/naveta setup` | runs the setup again |

Or run `npm start` and open `http://127.0.0.1:4321` in any browser.

Without questions: `npm run setup -- --root ~/Notes --project ~/Notes --yes`

### Vaults in different places

Each folder you open is its own Naveta, on its own port, in its own browser tab. The tab always carries the folder's name, so with a work vault on Google Drive and a diary on iCloud you see *Work* and *Diario* side by side and each stays where it is. Open another one with `/naveta <folder>`. The ones already open keep running. Vaults opened this way start with the plain look.

In a folder that holds vaults, only the vaults are desks. Other folders next to them do not show. To make every subfolder a desk, ask *"show all the folders in iCloud"* (or set `"desks": "all"` in that Naveta's config).

Where notes usually live on a Mac:

| Where | Folder |
|---|---|
| Local | `~/Documents/...` |
| iCloud Drive | *iCloud Drive* in Finder (`/naveta iCloud` finds it) |
| OneDrive | `~/Library/CloudStorage/OneDrive-<account>/...` |
| Google Drive | `~/Library/CloudStorage/GoogleDrive-<account>/My Drive/...` |

How fast other devices see a change depends on that sync service, not on Naveta.

## Make it yours: just ask

There is no settings screen. You change Naveta by asking your agent, in plain words: with `/naveta <what you want>` or in the chat of the session where Naveta runs:

> Call the Work vault "Office" and put it first.

> Make the Home desk feel like paper: warmer background, a serif font, a bit more space between lines.

> Give me a focus mode that dims everything but the paragraph I'm writing.

> When I save a note, show something small so I know it worked.

> Look at my notes and give each desk a look that fits what is in it.

Your agent follows [CUSTOMIZE.md](CUSTOMIZE.md): it knows what each desk can change (name, colours, font, size, spacing, the top bar, order of the vaults, trash folder), where your own additions go and the taste rules that keep effects useful instead of noisy. Your choices live in `naveta.config.json` and `custom/`, which git does not track, so updating Naveta never overwrites them.

## Four looks, made by asking

The same note on the Work desk, styled by one request each: the four looks of the video, from the magazine to no limits. What the agent wrote is in [`docs/looks/`](docs/looks/): an entry for `naveta.config.json` and a few lines of `custom/custom.css`, so you can copy a look as it is.

**"Make Work a magazine: an italic serif headline, a standfirst, ruled sections and a pull quote."** ([magazine.css](docs/looks/magazine.css))

![Work as a magazine: cream paper, italic serif title, red small-caps section labels between black rules, a ruled table and a centred pull quote](docs/look-magazine.jpg)

**"Make Work look like an early desktop computer: a dithered grey desk, the note as a window with a striped title bar, black and white only."** ([retro.css](docs/looks/retro.css))

![Work in retro style: dithered desk, striped title bar around the path, inverted headings and table header](docs/look-retro.jpg)

**"Make Work a blueprint: grid paper, condensed capitals, dashed lines, white ink only."** ([blueprint.css](docs/looks/blueprint.css))

![Work as a blueprint: blue grid paper, condensed capital title, dashed section rules and table lines in white](docs/look-blueprint.jpg)

**"Now no limits: surprise me."** ([no-limits.css](docs/looks/no-limits.css))

![Work with no limits: a synthwave sunset behind a neon card, a chrome headline, cyan section chips, the to-do items as sticky notes and the quote as a speech bubble](docs/look-no-limits.jpg)

### A look from your notes

**"Look at what is in Home and style it from that."** ([from-your-notes.css](docs/looks/from-your-notes.css))

The agent reads a sample of the notes (titles, headings, what they are about) without changing them, proposes a look in one line and applies it when you say yes. Home holds a Sunday league and some plants, so it became matchday: chalk on mown grass, a league table with aligned figures, a yellow card for the quote and a scoreboard on top, renamed *Matchday*.

![Home styled from its notes as matchday: mown-grass stripes, chalk headings, a league table and a scoreboard top bar](docs/look-notes.jpg)

Try it on your own vaults with `/naveta style each desk from what is in it`.

## Check your notes before editing

Open the browser console on the page and run `await navetaCheck()`. It opens every note in the editor without saving and lists the notes that would not save back byte for byte. Those open read-only.

## Tests

`npm test` runs Naveta on a copy of the demo vaults and checks, in a real browser, that typing in any note changes only what you typed, that undo restores the file and that saves are all or nothing. The first time, install the browser with `npx playwright install chromium`. They also run on GitHub for every push. What changed in each version: [CHANGELOG.md](CHANGELOG.md).

## Beta: known limits

- The swipe and the hidden sidebar are made for a Mac trackpad.

Found something odd? Open an issue.

## License

MIT
