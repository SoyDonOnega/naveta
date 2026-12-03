// Example extension: focus mode, as in writing apps. Cmd+Option+D dims every
// block of the page except the one you are writing in, so your eyes stay on
// the sentence. Press it again to turn it off.
// Purpose: state indication. No motion beyond a short fade, none at all when
// the system asks for reduced motion.
// Use it: copy this file to custom/custom.js and reload.
//
// The editor redraws its own DOM, so this never adds classes to the note: it
// rewrites one small style rule that lights the block holding the caret.

const base = document.createElement('style')
base.textContent = `
  body.focus-mode .desk.current .ProseMirror > * { opacity: .28; transition: opacity 160ms ease-out; }
  @media (prefers-reduced-motion: reduce) { body.focus-mode .desk.current .ProseMirror > * { transition: none; } }
`
const lit = document.createElement('style')
document.head.append(base, lit)

function mark() {
  lit.textContent = ''
  if (!document.body.classList.contains('focus-mode')) return
  const node = document.getSelection()?.anchorNode
  const el = node?.nodeType === 1 ? node : node?.parentElement
  const block = el?.closest('.desk.current .ProseMirror > *')
  if (!block) return
  const n = [...block.parentElement.children].indexOf(block) + 1
  lit.textContent = `body.focus-mode .desk.current .ProseMirror > :nth-child(${n}) { opacity: 1; }`
}

document.addEventListener('selectionchange', mark)
window.addEventListener('keydown', ev => {
  if (ev.metaKey && ev.altKey && ev.code === 'KeyD') {
    ev.preventDefault()
    const on = document.body.classList.toggle('focus-mode')
    mark()
    window.naveta.toast(on ? 'Focus on' : 'Focus off')
  }
})
