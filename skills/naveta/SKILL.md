---
name: naveta
description: >-
  Opens Naveta, the user's Obsidian vaults (or Markdown folders) as editable pages, in the agent's browser panel; opens a given note on its own desk; or changes how a desk looks when the user asks in plain words. Sets Naveta up first if it is not installed. Use when the user runs /naveta [note name | change to make | setup].
license: MIT
compatibility: Node 20+, a browser panel the agent can drive, a local Naveta checkout
argument-hint: "[note name | change to make | setup]"
disable-model-invocation: true
---

# Naveta

Opens Naveta beside the conversation and works with it: start it, show a note, or make it look the way the user asks. It never edits the user's notes to do any of this, and it never deletes a file.
Paths in this file are relative to the skill root (the folder that contains this SKILL.md).

## When invoked

1. **Find the install.** Read the project's launch configuration for an entry named `naveta`. Its server path (`.../server.js`) gives the Naveta folder; its `port` gives the address `http://127.0.0.1:<port>`.
   - No entry, or the argument is `setup`: follow `SETUP_AGENT.md` in the Naveta folder (clone `https://github.com/SoyDonOnega/naveta` first if there is no folder), then come back to step 2.
2. **Start it** (reuse it if it is already running) and open the address in the agent's browser panel.
3. **Read the argument** and do one of these:
   - **Nothing:** stop here. Say in one line that Naveta is open, with the address.
   - **A note** (a name or part of one, e.g. `/naveta launch plan`): fetch `/api/tree` from the server, pick the best match by file name (exact, then starts with, then contains), and open `/?p=<URL-encoded path>`. Several equally good matches: list up to five and ask which one. None: say so and leave Naveta open.
   - **A change to make** (e.g. `/naveta make the Home desk warmer`, `/naveta call Work "Office" and put it first`, `/naveta style each desk from what is in it`): read `CUSTOMIZE.md` in the Naveta folder and follow it exactly, including its reference looks, its taste rules and its checks. A look from the notes reads them without changing them and asks before applying. Then restart or reload as it says, and show the result in the panel.
4. **Report** in one or two lines: what is open or what changed, and how to undo a change.

## Rules

- Never change a note in the user's vaults to open or customise Naveta.
- Customisation goes only in `naveta.config.json` and `custom/`; never in Naveta's own code (`src/`, `public/`, `server.js`).
- A change that breaks a taste rule in `CUSTOMIZE.md` is not made: say which rule in one line and offer the version that keeps it.
- The server listens on 127.0.0.1 only; do not expose it.
- Answer in the user's language.

## Resources

- `SETUP_AGENT.md` (Naveta folder): first-time setup.
- `CUSTOMIZE.md` (Naveta folder): what can change, where it lives, taste rules, checks.

## Harness notes

- Claude Code (desktop app): the launch configuration is `.claude/launch.json` in the project folder; start and open it with `preview_start` using the name `naveta`, then `navigate` the browser pane to a note's address. Restart after a config change with `preview_stop` and `preview_start`.
- The skill is installed by `npm run setup` into the project's skills folder (`<project>/.claude/skills/naveta/`), next to the launch entry it reads.
