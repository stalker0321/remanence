import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { MemoryKeys } from '../src/auth/memoryKeys'
import { PresentationMemory } from '../src/collage/memory'
import { paintScene, shownMark } from '../src/collage/paint'
import { catalog, type MessageKey } from '../src/i18n/catalog'
import { cameraBox } from '../src/scan/cameraBox'
import { ScanStage } from '../src/scan/ScanStage'
import { SessionStore } from '../src/session/session'
import { Scan } from '../src/ui/App'
import { FlowBar } from '../src/ui/FlowBar'

const t = (key: MessageKey) => catalog.en[key]
const source = (path: string) => readFileSync(path, 'utf8')
const css = source('src/design/tokens.css')
const app = source('src/ui/App.tsx')

describe('one header, no tab bar', () => {
  it('has no persistent navigation left', () => {
    for (const text of [css, app]) expect(text).not.toMatch(/main-nav|nav-phone|account-link|OpenedToast/)
  })
  it('goes back on the left, and out on the right only inside a flow', () => {
    const flow = renderToStaticMarkup(createElement(FlowBar, { t, back: 'home', close: true }))
    expect(flow).toMatch(/data-testid="flow-back" href="\/" aria-label="back".*data-testid="flow-close"/)
    expect(renderToStaticMarkup(createElement(FlowBar, { t, back: 'settings' }))).not.toContain('flow-close')
  })
  it('underlines no button', () => {
    expect(css).not.toMatch(/button\.quiet[^}]*text-decoration:underline/)
    expect(css).toMatch(/button\.card-flip \{[^}]*text-decoration: none/)
  })
  it('sets no screen heading in a serif', () => {
    expect(css).not.toMatch(/h1[^{}]*\{[^}]*StudySerif/)
  })
})

describe('the full-screen scanner', () => {
  const phone = { width: 390, height: 844 }
  const free = { left: 20, top: 127, width: 350, height: 540 }
  it('keeps the brackets in the free area and lets the picture run past the sides', () => {
    for (const frame of [{ width: 1440, height: 1920 }, { width: 1080, height: 1920 }, { width: 1920, height: 1440 }]) {
      const box = cameraBox(phone, free, frame)!
      expect(box.guide.left).toBeGreaterThanOrEqual(free.left - .01)
      expect(box.guide.top).toBeGreaterThanOrEqual(free.top - .01)
      expect(box.guide.left + box.guide.width).toBeLessThanOrEqual(free.left + free.width + .01)
      expect(box.guide.top + box.guide.height).toBeLessThanOrEqual(free.top + free.height + .01)
      expect(box.guide.width / box.guide.height).toBeCloseTo(2 / 3)
      expect(box.picture.width / box.picture.height).toBeCloseTo(frame.width / frame.height)
      expect(box.picture.left).toBeLessThanOrEqual(0)
    }
    expect(cameraBox(phone, free, { width: 0, height: 0 })).toBeNull()
  })
  it('shows a back arrow and one round shutter over the camera, no stacked buttons', () => {
    const html = renderToStaticMarkup(createElement(ScanStage, { t, host: null, video: null, frozen: null, working: false, status: null, canShoot: true, onShoot: () => {}, onLeave: () => {} }))
    expect(html.match(/<button/g)).toHaveLength(1)
    expect(html).toMatch(/class="scan-shutter"[^>]*aria-label="take photo"/)
    expect(html).toContain('data-testid="scan-back"')
    expect(source('src/scan/scan.css')).toMatch(/height:100dvh/)
  })
  it('gives the shutter\'s place to the one thing that needs an answer', () => {
    const html = renderToStaticMarkup(createElement(ScanStage, { t, host: null, video: null, frozen: null, working: false, status: null, canShoot: false, onShoot: () => {}, onLeave: () => {}, sheet: 'x' }))
    expect(html).toContain('scan-sheet')
    expect(html).not.toContain('scan-shutter')
  })
  it('asks a signed-out reader to sign in, not for the camera', () => {
    const open = vi.fn()
    const html = renderToStaticMarkup(createElement(Scan, { t, camera: { open }, onNotice: () => {}, store: new SessionStore(), keys: new MemoryKeys(), memory: new PresentationMemory(), transport: {} as never }))
    expect(html).toContain('href="/account"')
    expect(html).not.toContain('scan-pick')
    expect(open).not.toHaveBeenCalled()
  })
  it('recognises a taken picture at once and offers one way to retake it', () => {
    const scan = app.slice(app.indexOf('export function Scan('), app.indexOf('const RETAKE'))
    expect(scan).toMatch(/function hold\([^]*?void match\(\)\n/)
    expect(scan).not.toMatch(/matchPicture|closeCamera/)
    expect(scan).toContain("onClick={retake}>{t('scanAgain')}")
  })
})

describe('the sender on the front', () => {
  it('reads "From" in the reader\'s language and leaves every other mark alone', () => {
    expect(shownMark({ kind: 'sender', text: 'From iren.77' }, 'от')).toBe('от iren.77')
    expect(shownMark({ kind: 'sender', text: 'From iren.77' }, null)).toBe('From iren.77')
    expect(shownMark({ kind: 'brand', text: 'From me' }, 'от')).toBe('From me')
  })
  it('narrows a longer word to its sealed box and never touches the scene', () => {
    const drawn: string[] = [], scales: number[] = []
    const context = new Proxy({ measureText: (text: string) => ({ width: [...text].length * 10 }), fillText: (text: string) => { drawn.push(text) }, scale: (x: number) => { scales.push(x) } } as Record<string, unknown>,
      { get: (target, key: string) => target[key] ?? (() => {}), set: () => true })
    const mark = { kind: 'sender', text: 'From al', region: { x: 0, y: 0, width: 70, height: 12 }, family: 'StudySans', size: 10, weight: 400, italic: false, line: 12, orientation: 'horizontal', align: 'left', color: 0, tracking: 0 }
    const photo = { contentId: 'p', source: { x: 0, y: 0, width: 1, height: 1 }, destination: { x: 0, y: 0, width: 1, height: 1 }, shape: 'rect' }
    const scene = { canvasWidth: 360, canvasHeight: 640, grammarId: 'g1', paper: 0, photos: [photo], note: null, music: null, artwork: null, decor: [], provenance: [mark] }
    expect(paintScene(context as never, scene as never, new Map([['p', { source: {} as never, width: 1, height: 1 }]]), null, 1, 'lähettäjä')).toBe(true)
    expect(drawn).toEqual(['lähettäjä al'])
    expect(scales).toEqual([70 / 120])
    expect(mark.text).toBe('From al')
  })
})

it('keeps the engraving above the first written line of the back', () => {
  const top = (name: string) => Number(new RegExp(`\\.${name} \\{[^}]*top: ([\\d.]+)cqw`).exec(css)![1])
  const firstWriting = top('card-back-form') + 14 - 1.6 - 6.8
  expect(top('card-back-mark') + 70 * 150 / 200).toBeLessThanOrEqual(firstWriting + .1)
  expect(top('card-back-raster') + 48.75).toBeLessThanOrEqual(firstWriting + .1)
})
