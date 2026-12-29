import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { ShareChoices, shareFormat } from '../src/collage/ShareChoices'
import type { StoryState } from '../src/collage/storyVideo'
import { catalog } from '../src/i18n/catalog'
import { ActionRow } from '../src/ui/Sheet'

type Props = Parameters<typeof ShareChoices>[0]
const file = new File(['x'], 'remanence.mp4', { type: 'video/mp4' })
const ready: StoryState = { kind: 'ready', file }

function sheet(overrides: Partial<Props> = {}) {
  const on = { onFormat: vi.fn(), onShare: vi.fn(), onSaveVideo: vi.fn(), onSavePicture: vi.fn(), onSaveWhole: vi.fn() }
  const props: Props = { canFilm: true, format: 'video', story: ready, canShare: true, ready: true, busy: false, whole: true, t: (key) => catalog.en[key], ...on, ...overrides }
  const controls = new Map<string, { disabled?: boolean; onClick: () => void; label?: string; detail?: string | null; 'aria-selected'?: boolean }>()
  const walk = (node: ReactNode): void => {
    if (Array.isArray(node)) { node.forEach(walk); return }
    if (!isValidElement(node)) return
    const element = node as ReactElement<Record<string, unknown>>
    const id = element.type === ActionRow ? element.props.testId : element.type === 'button' ? element.props['data-testid'] : null
    if (typeof id === 'string') controls.set(id, element.props as never)
    walk(element.props.children as ReactNode)
  }
  walk(ShareChoices(props))
  return { on, controls, html: renderToStaticMarkup(createElement(ShareChoices, props)) }
}

describe('video or image in the share sheet', () => {
  it('starts on the video when there is one, and falls to the image when it was chosen or no film came out', () => {
    expect(shareFormat(true, 'video', { kind: 'idle' })).toBe('video')
    expect(shareFormat(true, 'video', { kind: 'making', share: 0.4 })).toBe('video')
    expect(shareFormat(true, 'video', ready)).toBe('video')
    expect(shareFormat(true, 'picture', ready)).toBe('picture')
    expect(shareFormat(true, 'video', { kind: 'picture' })).toBe('picture')
    expect(shareFormat(false, 'video', { kind: 'idle' })).toBe('picture')
  })

  it('saves and shares the video', () => {
    const { controls, on, html } = sheet()
    expect([...controls.keys()]).toEqual(['share-format-video', 'share-format-picture', 'share-apps', 'share-video', 'share-whole'])
    expect(controls.get('share-format-video')!['aria-selected']).toBe(true)
    expect(html).toContain('>video</button>')
    expect(html).toContain('>image</button>')
    controls.get('share-video')!.onClick()
    controls.get('share-apps')!.onClick()
    controls.get('share-format-picture')!.onClick()
    expect(on.onSaveVideo).toHaveBeenCalledTimes(1)
    expect(on.onShare).toHaveBeenCalledTimes(1)
    expect(on.onSavePicture).not.toHaveBeenCalled()
    expect(on.onFormat).toHaveBeenCalledWith('picture')
  })

  it('saves and shares the image at once, even while the film is still being made', () => {
    const { controls, on } = sheet({ format: 'picture', story: { kind: 'making', share: 0.3 } })
    expect(controls.has('share-video')).toBe(false)
    expect(controls.get('share-format-picture')!['aria-selected']).toBe(true)
    expect(controls.get('share-image')).toMatchObject({ disabled: false, label: catalog.en.exportComposition })
    expect(controls.get('share-apps')).toMatchObject({ disabled: false, detail: null })
    controls.get('share-image')!.onClick()
    expect(on.onSavePicture).toHaveBeenCalledTimes(1)
    expect(on.onSaveVideo).not.toHaveBeenCalled()
  })

  it('waits for the film and shows how far it is; the whole postcard does not wait', () => {
    const making: StoryState = { kind: 'making', share: 0.427 }
    const { controls } = sheet({ story: making })
    expect(controls.get('share-apps')).toMatchObject({ disabled: true, detail: `${catalog.en.sheetPreparing} 42%` })
    expect(controls.get('share-video')).toMatchObject({ disabled: true, detail: null })
    expect(controls.get('share-whole')!.disabled).toBe(false)
    expect(sheet({ story: making, canShare: false }).controls.get('share-video')!.detail).toContain('42%')
  })

  it('has no toggle on a card without a video square', () => {
    const { controls, html } = sheet({ canFilm: false, format: 'picture', story: { kind: 'idle' }, whole: false })
    expect([...controls.keys()]).toEqual(['share-apps', 'share-image'])
    expect(html).not.toContain('share-format')
  })
})
