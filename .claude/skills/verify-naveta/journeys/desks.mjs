// A sideways two-finger swipe moves to the next desk; past the last comes the first.
export default async ({ page, expect, shot, step, openNote }) => {
  await openNote('Work/Welcome.md')
  // On load the desk is in place at once: no slide under a still pointer.
  await page.mouse.move(640, 400)
  await page.addInitScript(() => {
    window.deskXs = []
    const tick = () => {
      const x = document.querySelector('.desk.current')?.getBoundingClientRect().x
      if (x !== undefined) window.deskXs.push(x)
      if (window.deskXs.length < 30) requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
  await page.reload()
  await expect.poll(() => page.evaluate(() => window.deskXs?.length)).toBe(30)
  expect(new Set(await page.evaluate(() => window.deskXs))).toEqual(new Set([0]))
  await expect(page.locator('body')).not.toHaveClass(/side-shown/)
  step('reload with the pointer mid-page', 'desk in place from the first frame, sidebar closed')
  const vaults = await page.evaluate(() => [...document.querySelectorAll('.desk')].map(d => d.dataset.vault ?? ''))
  const swipe = async () => {
    await page.mouse.move(640, 500)
    for (let i = 0; i < 4; i++) await page.mouse.wheel(60, 0)
  }
  await swipe()
  await expect.poll(() => page.evaluate(() => window.naveta.active.vault)).toBe('Ideas')
  step('swipe left on Work', 'Ideas desk')
  await shot('ideas')
  const seen = ['Work', 'Ideas']
  for (let i = 0; i < 3; i++) {
    const was = await page.evaluate(() => window.naveta.active.vault)
    await page.waitForTimeout(700)
    await swipe()
    await expect.poll(() => page.evaluate(() => window.naveta.active.vault)).not.toBe(was)
    seen.push(await page.evaluate(() => window.naveta.active.vault))
  }
  expect(seen.at(-1)).toBe('Work')
  step('three more swipes', `desks in order: ${seen.join(' → ')} (${vaults.length} desks)`)
  const shown = () => page.evaluate(() => document.body.classList.contains('side-shown'))
  await page.waitForTimeout(700)
  await page.mouse.move(6, 400, { steps: 4 })
  await page.mouse.move(100, 400, { steps: 4 })
  await page.mouse.move(-20, 400, { steps: 4 })
  await page.waitForTimeout(400)
  await page.mouse.move(100, 400, { steps: 4 })
  await page.waitForTimeout(900)
  expect(await shown()).toBe(true)
  step('open the sidebar, overshoot past the left edge and come back within 0.4 s', 'sidebar still open')
  await shot('side-overshoot')
  await page.mouse.move(-20, 400, { steps: 4 })
  await expect.poll(shown, { timeout: 2000 }).toBe(false)
  step('leave the window for good', 'sidebar closes after the wait')
}
