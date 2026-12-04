// A sideways two-finger swipe moves to the next desk; past the last comes the first.
export default async ({ page, expect, shot, step, openNote }) => {
  await openNote('Work/Welcome.md')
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
}
