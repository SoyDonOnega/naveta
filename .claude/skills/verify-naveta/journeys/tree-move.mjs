// Drag a note onto a folder in the sidebar: the folder is marked and opens, the sidebar stays, the note moves.
// Playwright's own drag sends dragover only on release, so the held drag is played
// with the browser's drag events (dragstart, dragover every 100 ms, drop, dragend).
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
export default async ({ page, expect, shot, step, openNote, run }) => {
  const links = join(run.vaults, 'Work/Links.md')
  writeFileSync(links, 'See [[Formatting]].\n\n```\n[[Formatting]]\n```\n')
  await openNote('Work/Welcome.md')
  await page.mouse.move(6, 400, { steps: 4 })
  await page.mouse.move(100, 400, { steps: 4 })
  await expect(page.locator('body')).toHaveClass(/side-shown/)
  const tree = page.locator('.desk.current .tree')
  const to = tree.locator('summary', { hasText: /^Projects$/ })
  await page.evaluate(() => {
    const tree = document.querySelector('.desk.current .tree')
    const from = [...tree.querySelectorAll('a')].find(a => a.textContent === 'Formatting')
    const to = [...tree.querySelectorAll('summary')].find(s => s.textContent === 'Projects')
    const dt = new DataTransfer()
    const at = to.getBoundingClientRect()
    const fire = (el, type) => el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt, clientX: at.x + 30, clientY: at.y + 8 }))
    fire(from, 'dragstart')
    window.held = { dt, fire, from, to }
    window.held.timer = setInterval(() => fire(to, 'dragover'), 100)
  })
  await page.waitForTimeout(1200)
  await expect(to).toHaveClass(/drop-into/)
  expect(await to.evaluate(s => s.parentElement.open)).toBe(true)
  await expect(page.locator('body')).toHaveClass(/side-shown/)
  step('drag Formatting onto Projects and hold 1.2 s', 'Projects marked and opened, sidebar still open')
  await shot('held-over-folder')
  await page.evaluate(() => {
    const { fire, from, to, timer } = window.held
    clearInterval(timer)
    fire(to, 'drop')
    fire(from, 'dragend')
  })
  await expect.poll(() => existsSync(join(run.vaults, 'Work/Projects/Formatting.md'))).toBe(true)
  expect(existsSync(join(run.vaults, 'Work/Formatting.md'))).toBe(false)
  await expect(tree.locator('a[data-path="Work/Projects/Formatting.md"]')).toBeVisible()
  await expect(to).not.toHaveClass(/drop-into/)
  step('release', 'Work/Projects/Formatting.md on disk, shown in the tree, mark cleared')
  await expect.poll(() => readFileSync(links, 'utf8')).toBe('See [[Projects/Formatting]].\n\n```\n[[Formatting]]\n```\n')
  step('links in Work/Links.md', 'the link in the text follows; the one in the code block is as written')
  await shot('moved')
}
