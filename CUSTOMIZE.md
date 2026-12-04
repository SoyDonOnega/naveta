# Customising Naveta (for any coding agent)

Naveta has no settings screen. People change it by asking you, in plain words: "make the Home desk feel like paper", "call the Work vault Office", "put Code first", "give me a focus mode". This file is how you do it well.

Read it before you change anything. Never change a note in the person's vaults to customise Naveta.

## Where things live

| Change | File | Takes effect |
|---|---|---|
| Name shown, colours, font, text size, line spacing, bar shape, order of the vaults, which folders are desks, tab title, trash folder | `naveta.config.json` (or that Naveta's file in `instances/`) | restart the server |
| Extra styles | `custom/custom.css` | reload the page |
| Extra behaviour (effects, companions, shortcuts) | `custom/custom.js` | reload the page |

Both `naveta.config.json` and `custom/` are the person's own: git does not track them, so updates to Naveta never overwrite them. Do not edit `src/`, `public/` or `server.js` for a personal taste; those are Naveta itself.

To restart: stop the server process and start `node server.js` again (in Claude Code: `preview_stop`, then `preview_start` with name `naveta`). To reload: open the same address again in the browser panel.

## naveta.config.json

```json
{
  "root": "/Users/you/Notes",
  "port": 4321,
  "trash": "/Users/you/Notes/Trash ({date})",
  "desks": "vaults",
  "vaults": [
    "Work",
    { "name": "Journal", "label": "Diary", "preset": "rounded", "shape": "pill", "visor": "#E0A75E" }
  ]
}
```

- **Order:** the order of `vaults` is the order of the desks, left to right as you swipe.
- **A vault as a plain name** takes the next preset in order: `serif`, `mono`, `rounded`, `sans`.
- **A vault not in the list** (added to the root after setup) shows as a desk on its own, with the `plain` preset: black and white, no texture. Add it to the list to place it and style it.
- **A vault as an object** can set:

| Key | What it changes |
|---|---|
| `label` | name shown in the top bar |
| `preset` | `serif`, `mono`, `rounded`, `sans` or `plain`: the starting look |
| `shape` | top bar: `square`, `rounded`, `pill` or `ticket` |
| `visor` | colour of the vault name in the top bar |
| `bg`, `side`, `ink`, `sub`, `line` | page background, sidebar, text, secondary text, thin lines |
| `tone` | accent: links, selected note, quotes, caret |
| `font` | a CSS `font-family` list; end it with a generic family (`serif`, `sans-serif`, `monospace`) |
| `size`, `leading` | text size (`"16px"`) and line height (`"1.7"`) |
| `radius`, `texture` | corner radius; a CSS background layered under the page |

- `desks` (optional): which subfolders of `root` are desks. `"vaults"` (default): only the Obsidian vaults when there are any, otherwise every subfolder. `"all"`: every subfolder, vault or not. Set it with `node scripts/root.js --desks all <root>` (or `--desks vaults`), then restart that Naveta. Big folders (Downloads, Desktop) make it start slower.
- `name` (optional): the tab title; by default the root folder's name.
- Each extra Naveta opened with `/naveta <folder>` has its own file in `instances/`, with the same keys.
- `trash` (optional): one folder for everything moved to trash; `{date}` becomes today's date. Without it each vault uses its own `.trash`.

## custom/custom.js

It runs once when the page loads and gets `window.naveta`:

```js
window.naveta.on('desk', ({ desk, index }) => {})   // a desk came into view
window.naveta.on('open', ({ desk, path }) => {})    // a note opened
window.naveta.on('save', ({ desk, path }) => {})    // a note was saved to disk
window.naveta.active        // the desk in view: .vault, .label, .theme (.tone, .bg ...), .path
window.naveta.toast('Saved') // a short message at the bottom
```

Pages are in `.desk[data-vault="<name>"]`; the editable text is `.ProseMirror`; the top bar is `#visor` (`.vw` vault, `.f` folder, `.n` note); the tab strip is `#tabs` (`.tab`, `.tab.on` for the one in view). A split desk has `.desk.split`, the right-hand note is in `.right` (header `.rp-head`). The page body carries the desk in view as `body[data-desk="<name>"]`, so the top bar can be styled per desk: `body[data-desk="Work"] #visor { ... }`.

## Reference looks

`docs/looks/` holds five finished looks, each a config entry plus the CSS for one desk: `magazine.css`, `retro.css` (an early desktop computer), `blueprint.css`, `no-limits.css` and `from-your-notes.css`. Read the closest one before writing a new look, and keep its scale: a config entry and around ten rules.

## A look from the notes

When the person asks for a look that fits their notes:

1. Read a sample of each vault without changing anything: the folder names, up to 15 note titles and their headings.
2. Name what the vault is about in a few words and propose one look per desk, one line each (colours, font, feel). Wait for a yes.
3. Apply it as config plus a few CSS rules, following the taste rules below.

## Taste: what good looks like here

These rules come from the [Vercel Web Interface Guidelines](https://github.com/vercel-labs/web-interface-guidelines) and [Emil Kowalski's animation skills](https://github.com/emilkowalski/skills). Follow them; if a request breaks one, say so in one line and offer the version that does not.

1. **Name the purpose first:** feedback, where something came from, a change of state, or delight. Delight only for rare moments the person causes. No purpose, no effect.
2. **Nothing moves on its own.** No idle loops, wandering creatures or ambient animation. Motion answers something the person did. (Anything that plays more than 5 seconds needs a way to stop it.)
3. **Things used many times a day do not animate.** Keyboard shortcuts, search, switching tabs with `Ctrl+number`: instant.
4. **Only `transform` and `opacity`** (and `clip-path`). Never `transition: all`. Never `scale(0)`: start from `0.95` and transparent.
5. **Short and eased out:** 150–300 ms, `ease-out` or `cubic-bezier(.2,.7,.2,1)`, never `ease-in` on something appearing.
6. **Respect reduced motion.** Every effect ships with `@media (prefers-reduced-motion: reduce)` or a `matchMedia` check that removes the movement.
7. **Text stays readable.** Never lower contrast below WCAG AA, never put moving things over the line being written, never change the layout while the person types.
8. **No generic AI look.** No purple-to-blue gradients, glows, glassy blobs, confetti by default, emoji decoration or neon. Use the desk's own colours (`window.naveta.active.theme`) and one accent.
9. **Small and local.** Plain CSS or the Web Animations API; no libraries for a fade. Keep each effect in a few dozen lines, commented with its purpose.

## Check your work

- Reload and look at it on at least two desks, with a long note and an empty one.
- Type in a note: the effect must never get in the way or slow typing.
- Turn on Reduce Motion (System Settings → Accessibility → Display) and look again.
- Tell the person in one or two lines what changed and how to undo it (delete the line, or the file in `custom/`).
