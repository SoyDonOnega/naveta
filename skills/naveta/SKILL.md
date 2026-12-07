---
name: naveta
description: >-
  Opens Naveta, the user's vaults (folders of Markdown notes) as editable pages, in the agent's browser panel; opens another folder of vaults, or a single vault, in its own tab; opens a given note; or changes how a desk looks when the user asks in plain words. Sets Naveta up first if it is not installed. Use when the user runs /naveta [folder | open <note> | change to make | setup].
license: MIT
compatibility: Node 20+, a local Naveta checkout; any coding agent that runs shell commands. A browser panel next to the chat is best; any browser works.
argument-hint: "[folder | open <note> | change to make | setup]"
disable-model-invocation: true
---

# Naveta

Opens Naveta beside the conversation and works with it: start it, open a folder of vaults (or one vault) in its own tab, show a note, or make it look the way the user asks. It never edits the user's notes to do any of this, and it never deletes a file.
Paths in this file are relative to the skill root (the folder that contains this SKILL.md).

## When invoked

1. **Find the install.** Read `install.json` next to this file: `folder` is the Naveta folder, `port` gives the address `http://127.0.0.1:<port>`. This works the same whether the skill sits in a project or in the home folder (installed for every session), and whether or not the session is open on a folder. No `install.json`: look for an entry whose name starts with `naveta` in the project's `.claude/launch.json` (its `server.js` path gives the folder).
   - Nothing found, or the argument is `setup`: follow `SETUP_AGENT.md` in the Naveta folder (clone `https://github.com/SoyDonOnega/naveta` first if there is no folder), then come back to step 2.
2. **Start it.** If the address already answers, check it is this Naveta: `/api/config` must give the same `folder` as `install.json`. Then reuse it. If something else answers there, say so in one line, do not open it, and leave it running. Otherwise start `node <folder>/server.js` in the background (see *Harness notes*) and wait until the address answers. Open the address in the agent's browser panel.
3. **Read the argument** and do one of these:
   - **Nothing:** stop here. Say in one line that Naveta is open, with the address.
   - **A folder** (a name or a path, e.g. `/naveta Notes`, `/naveta ~/Drive/Notes`): the highest folder to open. A folder of vaults gives one desk per vault; a vault on its own gives one desk, and the folders next to it never show. Each folder is its own Naveta, in its own tab titled with the folder's name, so vaults in different places sit side by side.
     - A path: use it. A name: run `node <folder>/scripts/root.js "<name>" --from "<project folder>"`. It lists folders with that name (project folder, home, cloud folders such as Google Drive, OneDrive, Dropbox and iCloud) and the desks each would show. Pick the one with desks; several: list them (path and desks) and ask which one; none: say so and change nothing.
     - Run `node <folder>/scripts/root.js --open "<path>" --project "<project folder>"`; with no project folder (a session open on no folder, or on a temporary one), leave out `--project`. It reuses the Naveta that already opens that folder, or makes a new one with the next free port. It answers with `name`, `port`, `entry` (its name in `.claude/launch.json`), `start` (the command that runs it) and `desks`.
     - Start that Naveta (see *Harness notes*; `start` is the command that runs it), unless its address already answers with the same `config` in `/api/config`; then open `http://127.0.0.1:<port>` in a new tab of the browser panel. Leave the other Navetas open. Say which desks it shows.
     - Its vaults start with the plain look; a look applies to any vault with the same name.
   - **A note** (`/naveta open launch plan`): fetch `/api/tree` from the server, pick the best match by file name (exact, then starts with, then contains), and open `/?p=<URL-encoded path>`. Several equally good matches: list up to five and ask which one. None: say so and leave Naveta open.
   - **A change to make** (a request in words, e.g. `/naveta make the Home desk warmer`, `/naveta call Work "Office" and put it first`, `/naveta style each desk from what is in it`): read `CUSTOMIZE.md` in the Naveta folder and follow it exactly, including its reference looks, its taste rules and its checks. A look from the notes reads them without changing them and asks before applying. Then restart or reload as it says, and show the result in the panel.
   - Unsure whether one word is a folder or a note: try it as a folder first; if no folder has that name, try it as a note.
4. **Report** in one or two lines: what is open or what changed, and how to undo a change.

## Rules

- Never change a note in the user's vaults to open or customise Naveta.
- Customisation goes only in `naveta.config.json` and `custom/`; never in Naveta's own code (`src/`, `public/`, `server.js`).
- A change that breaks a taste rule in `CUSTOMIZE.md` is not made: say which rule in one line and offer the version that keeps it.
- The server listens on 127.0.0.1 only; do not expose it.
- New vaults added to the folder show up as desks on their own; no restart is needed.
- Answer in the user's language.

## Resources

- `install.json` (written by the setup or `npm run skill`): Naveta folder and port.
- `SETUP_AGENT.md` (Naveta folder): first-time setup.
- `CUSTOMIZE.md` (Naveta folder): what can change, where it lives, taste rules, checks.
- `scripts/root.js` (Naveta folder): finds a folder by name; opens or makes the Naveta for a folder.

## Harness notes

- Start and stop: any agent can run `node <folder>/server.js` as a background process and stop that process to restart. Where the harness has a dev-server tool, use it.
- Claude Code (desktop app), session open on the project: the setup adds a `naveta: <Folder>` entry to `.claude/launch.json`, named after the folder it opens, and `root.js --open` one entry per extra folder (`naveta: <Name>`); start one with `preview_start` and its entry name (it opens a tab in the browser pane), restart with `preview_stop` and `preview_start`, and `navigate` a tab to a note's address.
- Claude Code with no such entry (the skill installed for every session, the session on another folder or on none): run `start` (or `node <folder>/server.js`) as a background command, wait until the address answers, then `preview_start` with its `url`.
- VS Code (GitHub Copilot and other agents in it): open the address in the Simple Browser (command `simpleBrowser.show`), beside the chat.
- Cursor: open the address in its built-in browser.
- No browser panel (a terminal agent such as Codex CLI): open the address in the default browser (`open` on macOS, `xdg-open` on Linux, `start` on Windows).
- The setup installs this skill in the project's `.agents/skills/naveta/` (read by agents that follow the Agent Skills format) and `.claude/skills/naveta/` (Claude Code). `npm run skill -- --user` (or `npm run setup -- --user`) also installs it in `~/.agents/skills/naveta/` and `~/.claude/skills/naveta/`, so `/naveta` shows up in every session.
