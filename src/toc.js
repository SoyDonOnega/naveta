// A table of contents: a plain list of [[#Heading]] links, so Obsidian reads
// it too. A list is kept in step with the headings only while it matches them
// exactly; a list someone edited by hand is left alone.

// The link target Obsidian matches for a heading: its text without the
// characters a wiki link cannot hold.
export const target = text => text.replace(/[[\]|#^]/g, ' ').replace(/\s+/g, ' ').trim()

export function headings(doc) {
  const out = []
  doc.descendants(n => {
    if (n.type.name === 'heading') {
      const t = target(n.textContent)
      if (t) out.push({ level: n.attrs.level, text: t })
      return false
    }
    return n.type.name !== 'list_item' && n.type.name !== 'blockquote' // top-level headings only
  })
  return out
}

// [[depth, target], ...]: depth from the shallowest level, at most one deeper than the item before.
export function entries(hs) {
  const min = Math.min(...hs.map(h => h.level))
  const out = []
  for (const h of hs) out.push([Math.min(h.level - min, (out.at(-1)?.[0] ?? -1) + 1), h.text])
  return out
}
export const markdown = list => list.map(([d, t]) => `${'  '.repeat(d)}- [[#${t}]]`).join('\n')

// The same [[depth, target]] read back from a bullet list in the editor, or
// null when the list holds anything but heading links.
export function listEntries(node, depth = 0, out = []) {
  if (node.type.name !== 'bullet_list') return null
  for (const item of node.content.content) {
    const [para, sub, ...rest] = item.content.content
    if (rest.length || para?.type.name !== 'paragraph' || !para.childCount) return null
    // One link, though a heading like `a *b*` may split its text into pieces.
    const hrefs = new Set(para.content.content.map(t => t.marks.find(m => m.type.name === 'link')?.attrs.href ?? ''))
    if (hrefs.size !== 1) return null
    const [href] = hrefs
    const m = href.match(/^\/__wiki\/(%23.*)$/)
    if (!m) return null
    out.push([depth, decodeURIComponent(m[1]).slice(1)])
    if (sub && !listEntries(sub, depth + 1, out)) return null
  }
  return out
}
export const same = (a, b) => a.length === b.length && a.every(([d, t], i) => d === b[i][0] && t === b[i][1])
