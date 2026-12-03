// Example extension: a small companion in the bottom-left corner. It does not
// wander about: it sits still, takes the colour of the desk you are on, hops
// once when you change desk and nods when a note is saved.
// Purpose: a little delight on events you cause, never motion on its own;
// with reduced motion it only changes colour.
// Use it: copy this file to custom/custom.js and reload.

const el = document.createElement('div')
el.innerHTML = `<svg width="30" height="30" viewBox="0 0 34 34" aria-hidden="true">
  <g class="body"><ellipse cx="17" cy="20" rx="13" ry="11" fill="currentColor"/>
  <circle cx="12" cy="18" r="2.2" fill="#0A0A0A"/><circle cx="22" cy="18" r="2.2" fill="#0A0A0A"/></g>
</svg>`
Object.assign(el.style, { position: 'fixed', left: '18px', bottom: '14px', zIndex: 25, pointerEvents: 'none', transition: 'color 300ms ease-out' })
document.body.append(el)

const still = matchMedia('(prefers-reduced-motion: reduce)')
const body = el.querySelector('.body')
body.style.transformBox = 'fill-box'
body.style.transformOrigin = 'center bottom'
const paint = () => (el.style.color = window.naveta.active?.theme.tone ?? '#EDEDED')

window.naveta.on('desk', () => {
  paint()
  if (still.matches) return
  body.animate(
    [{ transform: 'translateY(0)' }, { transform: 'translateY(-9px)', offset: 0.4 }, { transform: 'translateY(0)' }],
    { duration: 320, easing: 'cubic-bezier(.2,.7,.2,1)' },
  )
})
window.naveta.on('save', () => {
  if (still.matches) return
  body.animate([{ transform: 'scale(1)' }, { transform: 'scale(.94, 1.04)' }, { transform: 'scale(1)' }], { duration: 220, easing: 'ease-out' })
})
paint()
