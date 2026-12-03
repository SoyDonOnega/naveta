// Example extension: a quiet "saved" mark. Each time a note is written to
// disk, a thin line in the desk's colour draws under the note's name in the
// top bar, then fades. You know it saved without reading a word.
// Purpose: feedback. 600 ms in all, transform and opacity only; with reduced
// motion the line just appears and fades.
// Use it: copy this file to custom/custom.js and reload.

const css = document.createElement('style')
css.textContent = `
  #visor .n { position: relative; }
  #visor .n::after { content: ''; position: absolute; left: 0; right: 0; bottom: -3px; height: 1px;
    background: var(--t); transform: scaleX(0); transform-origin: left; opacity: 0; }
  #visor .n.saved::after { animation: naveta-saved 600ms cubic-bezier(.2,.7,.2,1); }
  @keyframes naveta-saved {
    0% { transform: scaleX(0); opacity: 1; }
    55% { transform: scaleX(1); opacity: 1; }
    100% { transform: scaleX(1); opacity: 0; }
  }
  @media (prefers-reduced-motion: reduce) {
    #visor .n.saved::after { animation: naveta-saved-still 600ms linear; }
    @keyframes naveta-saved-still { 0%, 60% { transform: scaleX(1); opacity: 1; } 100% { transform: scaleX(1); opacity: 0; } }
  }
`
document.head.append(css)

window.naveta.on('save', ({ desk }) => {
  if (desk !== window.naveta.active) return
  const n = document.querySelector('#visor .n')
  if (!n) return
  n.classList.remove('saved')
  void n.offsetWidth // restart the animation on every save
  n.classList.add('saved')
})
