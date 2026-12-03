// Example extension: Cmd+Option+X "breaks" the screen where the pointer is:
// cracks spread from that point, the page shakes, and everything heals after
// two seconds. Nothing in your notes changes.
// Purpose: pure delight, so it only happens when you ask for it; with reduced
// motion there is no shake.
// Use it: copy this file to custom/custom.js and reload the page.

let px = innerWidth / 2
let py = innerHeight / 2
window.addEventListener('pointermove', ev => ((px = ev.clientX), (py = ev.clientY)))

function crack() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  Object.assign(svg.style, { position: 'fixed', inset: 0, width: '100vw', height: '100vh', zIndex: 80, pointerEvents: 'none', transition: 'opacity .6s' })
  let d = ''
  for (let i = 0; i < 14; i++) {
    let x = px
    let y = py
    let a = (i / 14) * Math.PI * 2 + Math.random() * 0.4
    d += `M${x} ${y}`
    for (let s = 0; s < 6; s++) {
      a += (Math.random() - 0.5) * 0.7
      const len = 30 + Math.random() * 70
      x += Math.cos(a) * len
      y += Math.sin(a) * len
      d += ` L${x.toFixed(1)} ${y.toFixed(1)}`
    }
  }
  svg.innerHTML = `<path d="${d}" stroke="rgba(255,255,255,.85)" stroke-width="1.2" fill="none"/>
    <circle cx="${px}" cy="${py}" r="9" fill="rgba(255,255,255,.25)"/>`
  document.body.append(svg)
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) document.body.animate(
    [{ transform: 'translate(0,0)' }, { transform: 'translate(-6px,3px)' }, { transform: 'translate(5px,-4px)' }, { transform: 'translate(0,0)' }],
    { duration: 260 },
  )
  setTimeout(() => (svg.style.opacity = 0), 1600)
  setTimeout(() => svg.remove(), 2300)
}

window.addEventListener('keydown', ev => {
  if (ev.metaKey && ev.altKey && ev.code === 'KeyX') {
    ev.preventDefault()
    crack()
  }
})
