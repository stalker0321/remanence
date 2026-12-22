import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { catalog, type MessageKey } from '../src/i18n/catalog'
import { RecipientSuggestions, matchingRecipients, type Recents } from '../src/history/RecentRecipients'

const rows = ['olena', 'marko', 'karolina', 'mark_k', 'anmar'].map((handle, index) => ({ user_id: `u${index}`, handle, last_sent_at: '2026-12-01T00:00:00Z' }))
const names = (typed: string) => matchingRecipients(rows, typed).map((row) => row.handle)

describe('recipient suggestions', () => {
  it('offers everyone, freshest first, before anything is typed', () => {
    expect(names('')).toEqual(rows.map((row) => row.handle))
    expect(names(' @')).toEqual(rows.map((row) => row.handle))
  })
  it('puts names that start with it before names that contain it, whatever the case or "@"', () => {
    for (const typed of ['mar', '@mar', ' @MAR ']) expect(names(typed)).toEqual(['marko', 'mark_k', 'anmar'])
    expect(names('zzz')).toEqual([])
  })
  it('renders nothing without a match, else one button per person', () => {
    const recents: Recents = { rows, loading: false, failed: false, load: () => {}, alive: () => true }
    const out = (typed: string) => renderToStaticMarkup(createElement(RecipientSuggestions, { recents, typed, disabled: false, onSelect: () => {}, t: (key: MessageKey) => catalog.en[key] }))
    expect(out('zzz')).toBe('')
    expect(out('ol').match(/<button/g)).toHaveLength(2)
    expect(out('ol')).toContain('aria-label="@olena"')
  })
})
