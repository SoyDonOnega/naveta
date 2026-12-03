# Setting up naveta (for Claude Code)

You are setting up naveta for the person you are working with. Do the steps in order and stop to ask when a step says so. Do not change any note in their vaults.

## 1. Check the machine

- `node -v` must be 20 or newer. If Node is missing or older, tell the person and stop; do not install it without their OK.
- `git --version` must work.

## 2. Find the vaults

- The folder Claude Code is open on is the likely place. List it: an Obsidian vault is a folder with `.obsidian/` inside. Plain folders of `.md` files work too, without Obsidian.
- If the open folder is itself a vault or a folder of notes, use it. If it holds several vaults, use it. Otherwise ask the person where their notes are (local, iCloud, OneDrive or Google Drive: see the table in the README).
- Show the person the vaults you found and ask in which order they want the desks (one desk per vault, swiped left to right).

## 3. Install

Clone next to their other projects, not inside a vault:

```bash
git clone https://github.com/SoyDonOnega/naveta ~/naveta
```

Run the setup without prompts, with the vault folder, the folder Claude Code is open on, and the order they chose:

```bash
cd ~/naveta && npm run setup -- --root "<vault folder>" --project "<folder Claude Code is open on>" --yes
```

If they chose an order other than alphabetical, edit `"vaults"` in `~/naveta/naveta.config.json` to that order.

The setup also installs the `/naveta` skill in `<folder Claude Code is open on>/.claude/skills/naveta/`. It shows up in the slash menu after a new session.

## 4. Check before the first edit

- Start it with the preview tool, `preview_start` with name `naveta`, which the setup added to `.claude/launch.json`. Restart the session first if the name is not found.
- In the page, run `await navetaCheck()` in the browser console (javascript tool). It reports how many notes save back byte for byte and lists the others, which will open read-only. Tell the person the numbers.

## 5. Show them how it works

In two or three lines, starting with `/naveta` (open it), `/naveta <note>` (open a note) and `/naveta <change>` (change the look):

- swipe sideways with two fingers to change vault; `Ctrl+1`…`Ctrl+9` pick a tab; `Ctrl+Z` undoes, `Ctrl+Shift+Z` redoes;
- move the pointer to the left edge for the sidebar;
- type on the page and it saves itself; `+ Note`, `+ Folder` and a right click create, rename and move to trash;
- `[[links]]` open the linked note; `Cmd+Option+K` finds any note, `Cmd+Option+N` and `Cmd+Option+F` create a note or folder;
- the bar at the top shows `VAULT / folder / note`; click it for the sidebar;

Then tell them there is no settings screen: they change the look by asking you, and you follow `~/naveta/CUSTOMIZE.md`. Mention two things to try: `/naveta style each desk from what is in it`, and the reference looks in `docs/looks/` (an official form, anime, minimal, from your notes).
