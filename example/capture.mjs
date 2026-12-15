// Optional browser pass for the bundled, trusted example only.
import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { readFileSync, writeFileSync } from 'node:fs'
import { snapshot } from '../src/controller.mjs'
import { render } from '../src/report.mjs'
const dir = resolve(process.argv[2])
const run = JSON.parse(readFileSync(dir + '/run.json'))
if (!run.task.demo || run.stage !== 'human' || run.task.minimum !== 'full')
  throw Error('Expected active demo')
const browser = await chromium.launch()
try {
  const images = [],
    focusResults = []
  for (const [target, pin, count] of [
    ['base', run.base, 3],
    ['work', run.candidate, 2],
  ]) {
    const root = dir + '/' + target
    if (snapshot(root).id !== pin) throw Error('Stale input')
    const page = await browser.newPage({ viewport: { width: 430, height: 470 }, deviceScaleFactor: 2 })
    await page.route(/^https?:/, (route) => route.abort())
    await page.goto(pathToFileURL(root + '/index.html').href)
    await page.getByRole('button', { name: 'Active' }).click()
    if ((await page.getByRole('checkbox').count()) !== count) throw Error('Unexpected list length')
    images.push((await page.locator('main').screenshot()).toString('base64'))
    const first = page.getByRole('checkbox').first()
    await first.focus()
    await page.keyboard.press('Space')
    const focus = await page.evaluate(() => document.activeElement.tagName)
    if ((await page.getByRole('checkbox').count()) !== (target === 'work' ? 1 : 3))
      throw Error('Completion did not redraw correctly')
    await page.getByRole('button', { name: 'All' }).click()
    await first.uncheck()
    await page.getByRole('button', { name: 'Active' }).click()
    if ((await page.getByRole('checkbox').count()) !== count) throw Error('Reopened task missing')
    focusResults.push(focus)
    console.log(target, 'focus after Space', focus)
    if (snapshot(root).id !== pin) throw Error('Changed during capture')
    await page.close()
  }
  writeFileSync('reports/active.browser.html', render(run, images, focusResults))
} finally {
  await browser.close()
}
