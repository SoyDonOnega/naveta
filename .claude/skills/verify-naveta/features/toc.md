# Table of contents

Typing `/` in a note and choosing **Table of contents** puts a list of links to the note's headings where the slash was, nested by level. The file holds a plain Markdown list of `[[#Heading]]` links, so Obsidian shows working links without plugins. When a heading is added, renamed or removed, Naveta rewrites that list to match; a list of other links is never touched. A `[[#Heading]]` link shows as the heading's text and scrolls to it when clicked.

## Sub-features

- `toc-insert` `/` → Table of contents writes the list into the file.
- `toc-refresh` renaming or adding a heading rewrites the list; Cmd+Z takes back both.
- `toc-click` clicking a `[[#Heading]]` link scrolls to that heading.

## How to get to it (user POV)

- In a note, on an empty line, type `/`, pick **Table of contents**.

## Driving it with control.mjs

Preconditions: a fresh run. The journey writes `Work/Guide.md`: `# Guide` with the line `Intro.`, `## Setup`, `### Mac`, `## Use`, the last with 30 short lines so the note scrolls.

- **Insert.** Caret at the end of `Intro.`, Enter, type `/`, choose `Table of contents`. The file holds `- [[#Guide]]`, nested `- [[#Setup]]`, `- [[#Mac]]`, `- [[#Use]]`; nothing else changed.
- **Refresh.** Rename `Use` to `Daily use`. The file's list reads `[[#Daily use]]`.
- **Click.** Scroll to the bottom, then up to the list, click `Mac`; the `Mac` heading is near the top.
- **Proof.** `journeys/toc.mjs`: screenshots after insert and after the click.

## Gotchas

- The list is only refreshed while the note is open in Naveta.
- Only a list that matches the headings exactly (same links, same nesting) follows them. Drop or add one entry by hand and it is a plain list from then on.
- Typing in a heading is one undo step: one Cmd+Z takes back the heading and the list together; more undo steps go past the insert.
- A test of the click needs a note longer than the window, or nothing scrolls.
- A note whose only heading is emptied and retyped leaves the list as it was: with no heading in between, nothing ties the list to the new one.
- `/` inside a list item or a quote puts the list after that block and leaves the emptied item behind.
- An HTML tag inside a heading (`## a <x>`) is not part of its link text.
