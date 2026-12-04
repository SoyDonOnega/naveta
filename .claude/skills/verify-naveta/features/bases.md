# Bases

An Obsidian `.base` file shows in the sidebar next to the notes and opens as a read-only table of the vault's files (notes, images, PDFs, other bases, as in Obsidian; a base narrows them with `file.ext == "md"`): the rows its filters keep, the columns its view lists, in its sort order. Each view of the base is a tab above the table. Clicking a row opens that note. Naveta never writes the `.base` file.

What Naveta reads: `filters` (on the base and on the view) with `and`, `or`, `not`; expressions on the folder (`file.inFolder("x")`, `file.folder`), tags (`file.hasTag("x")`, `file.tags.contains("x")`; from the properties and the `#tags` in the text, outside code; `#a/b` counts as `a`), properties (`status == "done"`, `note.due < "2026-12-31"`, `.contains()`, `.isEmpty()`) and file fields (`file.name` with its extension, `file.basename`, `file.path`, `file.ext`, `file.mtime`, `file.ctime`, `file.size`); `formulas` with arithmetic on numbers and `if()`; `date("2026-12-04")`, `today()` and `now()` in local time, compared as text (`T` or a space between date and time); text compares as written, upper and lower case apart, tags in any case; `properties.<name>.displayName`; each view's `type`, `name`, `order`, `sort` and `limit`.

What it shows instead: a filter it cannot read (date arithmetic, a date with a time zone, a list compared with one value, links, functions not listed) counts as unknown, and a line above the table names it. Unknown never drops a row: in an `and`, the other filters still drop theirs; in an `or`, a known match still keeps a row. So the table may hold more rows than in Obsidian, never fewer. A formula it cannot work out leaves its cells blank, named in the same line. A view that is not a table (cards, list, map) shows only that line.

## Sub-features

- `base-list` a `.base` file is in the sidebar.
- `base-table` opening it shows the kept notes, the listed columns, sorted.
- `base-views` one tab per view; each tab has its own filters, columns and sort.
- `base-notice` filters, formulas and views it cannot read are named above the table.
- `base-open` clicking a row opens the note.

## How to get to it (user POV)

- Sidebar → a `.base` file. Or `Cmd+Option+K` and its name.

## Driving it with control.mjs

Preconditions: a fresh run. The journey writes three notes in `Work/Books/` (`status` and `year` properties, one tagged `#fav`) and `Work/Books.base` with two views: `All` (table: name, status, year, sorted by year) and `Fav` (table filtered on the tag), plus one filter Naveta cannot read.

- **Table.** Open `Work/Books.base`: three rows in year order, columns Name, Status, Year (the `displayName`s); the notice names the unread filter.
- **Views.** Click the `Fav` tab: one row.
- **Open.** Click the row: that note opens.
- **Untouched.** The `.base` file is byte for byte as written.
- **Proof.** `journeys/bases.mjs`: screenshots of both views.

## Gotchas

- A base lists the notes of its own vault only.
- Properties come from the files on disk when the base opens; reopen it to see later edits.
- The sidebar hides while the pointer travels to a link in it: a journey opens the base with `Cmd+Option+K` instead.
- An early version treated one unknown filter inside an `and` as unknown for the whole `and`, and listed every file of the vault. The journey's `file.hasLink` filter guards it.
