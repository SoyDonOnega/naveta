// "Download as HTML": a note as one file that opens anywhere, without Naveta or
// the network. Built from the Markdown the editor reads (wiki links already
// turned into /__wiki/ and /__embed/ links), then made self-contained: images
// inlined as data: URLs, links into the vault reduced to their text.
import { micromark } from 'micromark'
import { gfm, gfmHtml } from 'micromark-extension-gfm'

const STYLE = `
*{box-sizing:border-box}
body{margin:0;background:#FAFAF8;color:#0A0A0A;font:16px/1.65 Inter,-apple-system,"Helvetica Neue",Arial,sans-serif}
main{max-width:46rem;margin:0 auto;padding:4rem 1.5rem}
h1,h2,h3,h4,h5,h6{line-height:1.25;margin:2.2em 0 .6em;font-weight:600}
h1{font-size:2rem;margin-top:0}h2{font-size:1.5rem}h3{font-size:1.2rem}
p,ul,ol,table,pre,blockquote{margin:0 0 1.1em}
a{color:inherit}
img{max-width:100%;height:auto}
hr{border:0;border-top:1px solid #CCCCCC;margin:2.5em 0}
code,pre{font-family:"JetBrains Mono","IBM Plex Mono",ui-monospace,Menlo,monospace;font-size:.88em}
code{background:#F0F0EE;padding:.1em .3em}
pre{background:#F0F0EE;padding:1em;overflow-x:auto}pre code{background:none;padding:0}
blockquote{margin-left:0;padding:.2em 1.2em;border-left:1px solid #0A0A0A;color:#666666}
blockquote.callout{color:inherit;border:1px solid #CCCCCC;padding:.9em 1.2em}
blockquote>:last-child{margin-bottom:0}
.callout-label{display:block;font-size:.72rem;font-weight:600;letter-spacing:.14em;text-transform:uppercase;margin-bottom:.3em}
table{border-collapse:collapse;width:100%}
th,td{border-bottom:1px solid #CCCCCC;padding:.45em .7em;vertical-align:top}
th:not([align]),td:not([align]){text-align:left}
th{font-size:.72rem;letter-spacing:.12em;text-transform:uppercase;border-bottom-color:#0A0A0A}
li:has(>input[type=checkbox]){list-style:none}li>input[type=checkbox]{margin:0 .5em 0 -1.3em}
.embed{font-style:italic}
@media print{body{background:#FFFFFF}main{padding:0}}
`

const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

// The file's bytes as a data: URL, or null when it cannot be read.
async function inline(url) {
  const r = await fetch(url).catch(() => null)
  if (!r?.ok) return null
  const blob = await r.blob()
  return new Promise(done => {
    const fr = new FileReader()
    fr.onload = () => done(fr.result)
    fr.onerror = () => done(null)
    fr.readAsDataURL(blob)
  })
}

// md: the note as the editor reads it (no frontmatter). path: the note's path in
// the vaults, for images given relative to its folder. Returns the whole page.
export async function noteHtml(md, path, name) {
  const body = micromark(md, { allowDangerousHtml: true, extensions: [gfm()], htmlExtensions: [gfmHtml()] })
  const doc = new DOMParser().parseFromString(`<main>${body}</main>`, 'text/html')
  const main = doc.querySelector('main')
  // Raw HTML in the note is kept, but not what would run.
  main.querySelectorAll('script, iframe, object, embed').forEach(e => e.remove())
  for (const e of main.querySelectorAll('*')) {
    for (const a of [...e.attributes]) if (/^on/i.test(a.name)) e.removeAttribute(a.name)
  }
  // Links into the vault and embedded notes: only their text is left.
  for (const a of main.querySelectorAll('a[href^="/__wiki/"], a[href^="/__embed/"]')) {
    const span = doc.createElement('span')
    if (a.getAttribute('href').startsWith('/__embed/')) span.className = 'embed'
    span.append(...a.childNodes)
    a.replaceWith(span)
  }
  for (const a of main.querySelectorAll('a[href^="/"]')) a.removeAttribute('href')
  // Images: by name (/__embed/), or relative to the note's folder.
  const folder = path.split('/').slice(0, -1).join('/')
  await Promise.all([...main.querySelectorAll('img')].map(async img => {
    const src = img.getAttribute('src') ?? ''
    if (/^(https?:|data:)/i.test(src)) return
    let rel = src
    try { rel = decodeURI(src) } catch {}
    const url = src.startsWith('/__embed/') ? src
      : `/api/file?path=${encodeURIComponent([folder, rel].filter(Boolean).join('/'))}`
    const data = await inline(url)
    if (data) img.src = data
    else img.removeAttribute('src')
  }))
  // Callouts: the editor keeps the marker as inline code `[!type]`.
  for (const q of main.querySelectorAll('blockquote')) {
    const code = q.querySelector(':scope > p:first-child > code:first-child')
    const m = code?.previousSibling === null && code.textContent.match(/^\[!([\w-]+)\][+-]?$/)
    if (!m) continue
    q.className = 'callout'
    const label = doc.createElement('span')
    label.className = 'callout-label'
    label.textContent = m[1]
    // The rest of the first line is the callout's title, set apart from its body.
    code.replaceWith(label)
    const after = label.nextSibling
    if (after?.nodeType === Node.TEXT_NODE) {
      const text = after.textContent
      const cut = text.indexOf('\n')
      const head = (cut === -1 ? text : text.slice(0, cut)).trim()
      if (head) {
        const strong = doc.createElement('strong')
        strong.className = 'callout-title'
        strong.textContent = head
        after.textContent = cut === -1 ? '' : text.slice(cut + 1)
        after.before(strong, ...(cut === -1 ? [] : [doc.createElement('br')]))
      }
    }
  }
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(name)}</title>
<style>${STYLE}</style>
</head>
<body>
${main.outerHTML}
</body>
</html>
`
}
