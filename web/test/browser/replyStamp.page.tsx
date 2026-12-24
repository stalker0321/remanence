/** The whole reply-stamp story in the real App: done card, stamp behind the opened postcard, reveal, Home. Synthetic content. */
import { createRoot } from 'react-dom/client'
import { useState } from 'react'
import { App } from '../../src/ui/App'
import { SessionStore } from '../../src/session/session'
import { MemoryKeys } from '../../src/auth/memoryKeys'
import { PresentationMemory, showGrantedPostcard } from '../../src/collage/memory'
import { RecipientDraft } from '../../src/create/recipient'
import { NoteDraft } from '../../src/create/note'
import { PhotoDraft } from '../../src/create/photos'
import { MusicDraft } from '../../src/create/music'
import { creatorScene, plannerFromTextMeasurer, previewCandidates } from '../../src/collage/creatorPreview'
import { styleById } from '../../src/collage/styles'
import { LocalLabPostcardBilling } from '../../src/billing/localLabPostcardBilling'
import { ReplyStampCard } from '../../src/ordered/ReplyStamp'
import { PrintedCounterSheet } from '../../src/ordered/PrintedCounterSheet'
import { catalog, type Language, type MessageKey } from '../../src/i18n/catalog'
import '../../src/design/tokens.css'

const language = (new URLSearchParams(location.search).get('lang') ?? 'ru') as Language
const store = new SessionStore()
const keys = new MemoryKeys()
keys.attach(store)
const memory = new PresentationMemory()
memory.attach(store)
const recipient = new RecipientDraft()
const note = new NoteDraft()
const photos = new PhotoDraft()
const music = new MusicDraft()
const billing = new LocalLabPostcardBilling(window.localStorage)
store.setLanguage(language)
store.signIn({ accountId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee', bundleId: '22222222-2222-4222-8222-222222222222',
  handle: 'fixture_qa', accessToken: 'synthetic-access', refreshToken: 'synthetic-refresh', accessExpiresAt: '2026-10-21T00:00:00Z', refreshExpiresAt: '2026-11-21T00:00:00Z' })
store.unlock()
const t = (key: MessageKey) => catalog[language][key]

function Done({ sendId }: { sendId: string }) {
  const [open, setOpen] = useState(false)
  return <section className="card" style={{ margin: '1rem' }}><ReplyStampCard billing={billing} sendId={sendId} opensHere from="@fixture_qa" recipient="@anya" onEmpty={() => setOpen(true)} t={t} />
    {open ? <PrintedCounterSheet billing={billing} t={t} language={language} onClose={() => setOpen(false)} /> : null}</section>
}

const element = document.createElement('div')
document.body.append(element)
let root = createRoot(element)
const showApp = () => root.render(<App store={store} keys={keys} memory={memory} recipient={recipient} note={note} photos={photos} music={music} billing={billing}
  preferences={{ get: () => language, set: () => undefined, remove: () => undefined }}
  transport={{ request: async () => { throw new Error('no API') }, requestBytes: async () => { throw new Error('no blobs') } }}
  camera={{ open: async () => { throw new Error('no camera') } }} />)
showApp()

async function admit(capsuleId: string) {
  const sizes = [[600, 400], [400, 600], [500, 500]]
  const bytes = await Promise.all(sizes.map(async ([width, height], index) => {
    const canvas = document.createElement('canvas')
    canvas.width = width!
    canvas.height = height!
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = ['#b76456', '#668c6c', '#697ca2'][index]!
    ctx.fillRect(0, 0, width!, height!)
    const blob = await new Promise<Blob>((done) => canvas.toBlob((value) => done(value!), 'image/jpeg'))
    return new Uint8Array(await blob.arrayBuffer())
  }))
  const images = sizes.map(([width, height], index) => ({ contentId: `qa${index}`, width: width!, height: height!, contentHash: `${index + 1}`.repeat(64) }))
  const text = 'Synthetic reply stamp fixture.'
  const view = previewCandidates({ id: 'creator', sender: 'fixture_qa', photos: images, note: text }, undefined,
    plannerFromTextMeasurer({ measure: (request) => ({ width: request.text.length * 8, height: request.line, hasVisualOverflow: false }) }, 640, 640, styleById('press')!.note))[0]!
  const scene = creatorScene({ view, styleId: 'press', senderHandle: 'fixture_qa', noteText: text,
    photos: new Map(images.map((image) => [image.contentId, { width: image.width, height: image.height }])) })
  store.matchPostcard()
  showGrantedPostcard(store, memory, { capsuleId, scene, photos: new Map(images.map((image, index) => [image.contentId, bytes[index]!])), artwork: null, letter: null, voice: null, sound: null, video: null, film: null })
}

Object.assign(window, { replyStamp: {
  admit,
  setBalance: (n: number) => billing.setPrintedBalance(n),
  attach: (id: string) => billing.attachReplyStamp(id, '@fixture_qa'),
  balance: () => billing.getSnapshot().printedBalance,
  stamp: (id: string) => billing.replyStamp(id),
  signOut: () => store.signOut(),
  done: (id: string) => { root.unmount(); root = createRoot(element); root.render(<Done sendId={id} />) },
} })
