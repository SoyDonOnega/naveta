# Properties

A note that starts with a frontmatter block (`---` … `---`) shows its properties as fields above the text, in the desk's colours. Each kind gets its own field: text, number, checkbox (`true`/`false`), date, date and time, and lists as chips. `+ Property` adds a text property; the × beside a property removes it. Edits save on their own, like the text, and change only that property's lines: every other byte of the file stays as it was. A block the form cannot read (nested values, multi-line text, comments) shows as its YAML text in a box and is edited as text.

## Sub-features

- `props-edit` a text, number, checkbox, date or list value edited in place; only its lines change in the file.
- `props-add-remove` `+ Property` adds `name:`; × removes the property's lines.
- `props-raw` an unreadable block is a text box, saved verbatim.
- `props-none` a note without frontmatter, an image or a PDF shows no form.
- `props-keys` Cmd+Z in a field does not undo the note's text.

## How to get to it (user POV)

- Open a note that starts with `---`. The fields sit above the text; the right pane shows its own note's fields.

## Driving it with control.mjs

Preconditions: a fresh run. The journey writes `Work/Props.md` with `title: Draft`, `count: 3`, `done: false`, `due: 2026-12-04`, `tags:` as a block list (`- a`, `- b`) and a body line.

- **Fields show.** `.props` lists six rows; `Work/Projects/Launch Plan.md` shows `status` = `active`, `owner` = `you`.
- **Edit.** Set `title` to `Final: v2`, tick `done`, add tag `c`. The file reads `title: "Final: v2"`, `done: true`, a third `  - c`; the body line and the other lines are unchanged byte for byte.
- **Add and remove.** `+ Property` → `owner` → the file gains `owner:`; × on `count` removes `count: 3`.
- **Undo key.** Cmd+Z in a field leaves the body unchanged.
- **None.** Opening a PDF hides `.props`.
- **Proof.** `journeys/properties.mjs`: screenshots of the form before and after.

## Gotchas

- Saves come about a second after the last change; wait for the file before reading it.
- Type into fields key by key (`pressSequentially`), not with `fill`: a key handler that swallows keys only shows up that way.
- The form is disabled until the editor has loaded; wait for a field to be enabled before typing.
- Notes without properties show no form; adding the first property is not supported.
