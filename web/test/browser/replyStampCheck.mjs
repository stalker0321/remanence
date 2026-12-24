// The reply-stamp story in the real App: node replyStampCheck.mjs <webDir> <outDir>
import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fixtureHost } from './fixtureHost.mjs'

const [web, proof] = process.argv.slice(2)
const host = await fixtureHost(web, proof, 'replyStamp.page.tsx')
const errors = []
const checks = []
// One capsule id per place of the stamp (FNV-1a mod 5, as in replyStamp.ts).
const spotOf = (id) => { let h = 0x811c9dc5; for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0; return h % 5 }
const ids = [0, 1, 2, 3, 4].map((spot) => { for (let i = 0; ; i++) if (spotOf(`capsule-${i}`) === spot) return `capsule-${i}` })
const PHONE = { width: 390, height: 780 }

async function open(viewport, path = 'scan', query = '') {
  const context = await host.browser.newContext({ viewport })
  const page = await context.newPage()
  page.on('pageerror', (error) => errors.push(String(error)))
  await page.goto(`${host.url}${path}${query}`)
  await page.waitForFunction(() => Boolean(window.replyStamp))
  return { page, shot: (name) => page.screenshot({ path: join(proof, `${name}.png`) }), close: () => context.close() }
}
const call = (page, name, ...args) => page.evaluate(([n, a]) => window.replyStamp[n](...a), [name, args])
async function admit(page, id) {
  await call(page, 'admit', id)
  await page.waitForFunction(() => document.querySelector('.stage canvas')?.dataset.painted === 'ready' && document.querySelector('.stage [data-reveal]') === null)
}
async function scenario(name, viewport, run, path, query) {
  const opened = await open(viewport, path, query)
  try { await run(opened.page, opened.shot); checks.push({ name, ok: true }) }
  catch (error) { checks.push({ name, ok: false, error: String(error) }); await opened.shot(`failed-${name}`) }
  await opened.close()
}
const atHome = async (page, balance) => {
  await page.getByTestId('stamp_reveal').waitFor({ state: 'detached', timeout: 8_000 })
  assert.equal(new URL(page.url()).pathname, '/')
  assert.equal(await call(page, 'balance'), balance)
  assert.equal(await page.locator('.printed-pill-count').textContent(), String(balance))
  assert.equal(await page.locator('.shell').getAttribute('inert'), null)
}

const jobs = [
  ...ids.flatMap((id, spot) => [PHONE, { width: 1280, height: 720 }].map((viewport) => () => scenario(`peek-${spot}-${viewport.width}`, viewport, async (page, shot) => {
    await call(page, 'setBalance', 3); await call(page, 'attach', id)
    await admit(page, id)
    await page.waitForTimeout(1_500)
    await shot(`peek-${spot}-${viewport.width}`)
    const seen = await page.evaluate(() => {
      const card = document.querySelector('.sheet').getBoundingClientRect()
      const stamp = document.querySelector('.peek-stamp').getBoundingClientRect()
      const hits = []
      for (let y = stamp.top; y < stamp.bottom; y += 2) for (let x = stamp.left; x < stamp.right; x += 2)
        if (document.elementFromPoint(x, y)?.closest('.peek-stamp')) hits.push([x, y])
      const onCard = hits.filter(([x, y]) => x > card.left + 1 && x < card.right - 1 && y > card.top + 1 && y < card.bottom - 1).length
      const inside = stamp.left >= -8 && stamp.right <= innerWidth + 8 && stamp.top >= 0 && stamp.bottom <= innerHeight
      const middle = hits[Math.floor(hits.length / 2)]
      return { count: hits.length, onCard, inside, middle }
    })
    assert.ok(seen.count > 60, `too little shows: ${seen.count}`)
    assert.equal(seen.onCard, 0, 'the card lies on the stamp')
    assert.ok(seen.inside, 'the stamp leaves the screen')
    await page.mouse.move(195, 300); await page.mouse.wheel(60, 0); await page.waitForTimeout(150)
    assert.equal(await page.evaluate(() => document.querySelector('.stage').scrollLeft), 0, 'the card slides sideways')
    await page.mouse.click(...seen.middle)
    await page.getByTestId('stamp_reveal').waitFor()
    assert.equal(await page.locator('.stage').count(), 0)
    assert.equal(await call(page, 'balance'), 3, 'credited before the scene plays')
    await atHome(page, 3)
  }))),
  () => scenario('unnoticed-close-then-by-itself', PHONE, async (page, shot) => {
    await call(page, 'setBalance', 5); await call(page, 'attach', ids[1])
    await admit(page, ids[1])
    await page.locator('.stage-chrome button').last().click()
    await page.getByTestId('stamp_reveal').waitFor()
    const from = Date.now()
    await page.waitForTimeout(1_050); await shot('reveal-before-tick')
    assert.equal(await page.locator('.stamp-reveal button').count(), 0)
    await page.waitForTimeout(1_250); await shot('reveal-ticked')
    await atHome(page, 5)
    const took = Date.now() - from
    assert.ok(took > 3_600 && took < 5_200, `took ${took}`)
    await shot('home-after')
    // Opened again: no stamp, no second credit, and the card closes to where it was.
    await page.goto(`${host.url}scan`)
    await page.waitForFunction(() => Boolean(window.replyStamp))
    await admit(page, ids[1])
    assert.equal(await page.locator('.peek-stamp').count(), 0)
    await page.locator('.stage-chrome button').last().click()
    await page.waitForTimeout(500)
    assert.equal(await page.getByTestId('stamp_reveal').count(), 0)
    assert.equal(await call(page, 'balance'), 5)
    assert.equal(new URL(page.url()).pathname, '/scan')
  }),
  () => scenario('browser-back-and-early-tap', PHONE, async (page) => {
    await call(page, 'setBalance', 1); await call(page, 'attach', ids[0])
    await admit(page, ids[0])
    await page.goBack()
    await page.getByTestId('stamp_reveal').waitFor()
    await page.mouse.click(200, 700)
    await page.mouse.click(200, 700)
    await atHome(page, 1)
    await page.waitForTimeout(300)
    assert.equal(new URL(page.url()).pathname, '/')
  }),
  () => scenario('escape-closes-and-credits', PHONE, async (page) => {
    await call(page, 'setBalance', 1); await call(page, 'attach', ids[2])
    await admit(page, ids[2])
    await page.keyboard.press('Escape')
    await page.getByTestId('stamp_reveal').waitFor()
    await page.keyboard.press('Escape')
    await atHome(page, 1)
  }),
  () => scenario('sign-out-and-reload-keep-the-stamp', PHONE, async (page) => {
    await call(page, 'setBalance', 1); await call(page, 'attach', ids[3])
    await admit(page, ids[3])
    await page.reload()
    await page.waitForFunction(() => Boolean(window.replyStamp))
    assert.equal((await call(page, 'stamp', ids[3])).state, 'waiting')
    await admit(page, ids[3])
    await call(page, 'signOut')
    await page.waitForTimeout(400)
    assert.equal(await page.getByTestId('stamp_reveal').count(), 0)
    assert.equal((await call(page, 'stamp', ids[3])).state, 'waiting')
    assert.equal(await call(page, 'balance'), 0)
  }),
  () => scenario('no-stamp-closes-at-once', PHONE, async (page) => {
    await admit(page, ids[4])
    assert.equal(await page.locator('.peek-stamp, .has-stamp').count(), 0)
    await page.locator('.stage-chrome button').last().click()
    await page.waitForTimeout(150)
    assert.equal(await page.locator('.stage').count(), 0)
    assert.equal(new URL(page.url()).pathname, '/scan')
  }),
  ...['ru', 'en', 'uk'].map((lang) => () => scenario(`home-booklet-done-${lang}`, lang === 'uk' ? { width: 320, height: 640 } : PHONE, async (page, shot) => {
    for (const n of [0, 1, 5, 12]) {
      await call(page, 'setBalance', n)
      assert.equal(await page.locator('.printed-pill svg').count(), 1)
      await page.locator('.printed-pill').screenshot({ path: join(proof, `pill-${lang}-${n}.png`) })
    }
    await shot(`home-${lang}`)
    await page.getByTestId('home_printed_pill').click()
    await page.getByTestId('counter_pack_3').waitFor()
    await page.waitForTimeout(500)
    await shot(`booklet-${lang}`)
    assert.equal(await page.evaluate(() => { const b = document.querySelector('.sheet-panel'); return b.scrollWidth <= b.clientWidth }), true, 'the booklet fits')
    await page.getByTestId('counter_pack_3').click()
    assert.equal(await call(page, 'balance'), 15)
    await call(page, 'setBalance', 0)
    await call(page, 'done', 'sent-1')
    await page.getByTestId('reply_stamp_card').click()
    await page.getByTestId('counter_pack_1').click()
    await shot(`done-empty-booklet-${lang}`)
    await page.keyboard.press('Escape')
    await shot(`done-offer-${lang}`)
    await page.getByTestId('reply_stamp_card').click()
    assert.equal(await call(page, 'balance'), 0)
    await shot(`done-attached-${lang}`)
    await page.getByTestId('reply_stamp_undo').click()
    assert.equal(await call(page, 'balance'), 1)
  }, '', `?lang=${lang}`)),
]
try {
  // Independent browser contexts: a few at a time.
  const lane = async () => { for (let job = jobs.shift(); job; job = jobs.shift()) await job() }
  await Promise.all([lane(), lane(), lane()])
} finally {
  await writeFile(join(proof, 'report.json'), JSON.stringify({ checks, errors }, null, 2))
  await host.close()
}
assert.deepEqual(errors, [])
assert.deepEqual(checks.filter((check) => !check.ok), [])
console.log(`reply-stamp PASS: ${checks.length} scenarios`)
