# CSV

A `.csv` file shows in the sidebar and opens as a table: the first row is the header, every other row a row of cells. Click a cell and type to change it; the file saves itself just under a second after you stop, like a note. `+ Row` under the table adds an empty row at the end, `+ Column` after the last header adds an empty column; the × that shows on a row or a column header removes it. Header cells are edited like any cell.

What the file keeps: its delimiter (comma, semicolon or tab, found from the first line), its line endings, a byte order mark, a last line break or its absence, and every row and cell you did not touch, byte for byte (quotes included). A cell you change is written plainly, or in double quotes when it was quoted before or holds the delimiter, a quote or a line break. A new row ends with the file's line ending.

## Sub-features

- `csv-open` a `.csv` file is in the sidebar and opens as a table, first row as header.
- `csv-edit` typing in a cell saves; only that cell's bytes change.
- `csv-rows` `+ Row` and the row × add and remove rows.
- `csv-cols` `+ Column` and the column × add and remove columns.
- `csv-conflict` a file changed on disk while you type: the note banner offers reload or overwrite.

## How to get to it (user POV)

- Sidebar → a `.csv` file. Or `Cmd+Option+K` and its name.

## Driving it with control.mjs

Preconditions: a fresh run. The journey writes `Work/People.csv` with `;` as delimiter, CRLF line endings, a quoted cell holding `;`, and no last line break.

- **Open.** `Cmd+Option+K`, `People.csv`: a header row and three rows.
- **Edit.** Click a cell, select its text, type a new value: the file differs only in that cell.
- **Rows and columns.** `+ Row`, type in its first cell; `+ Column`, type its header; remove the middle row: the file keeps `;`, CRLF, the quoted cell and no last line break.
- **Proof.** `journeys/csv.mjs`: screenshots before and after.

## Gotchas

- Undo is the browser's own, inside one cell; there is no undo across cells.
- A quote after a space (` "a,b"`) is not a quoted cell, as in RFC 4180: the table splits it at the comma; the bytes stay as they were.
- Files over 2 MB, not UTF-8, or with a quote never closed open read-only.
- Focus alone is not unsaved work: a change on disk reloads the table unless an edit is waiting to be saved.
- A ragged file (rows with fewer cells than the header) shows blanks; it stays ragged until you type in a missing cell.
