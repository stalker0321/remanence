import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchTransport, type ApiRequest, type ApiResult, type ApiTransport } from '../src/auth/http'
import { LocalLabPostcardBilling, type LabStorage } from '../src/billing/localLabPostcardBilling'
import { postcardBillingForBuild } from '../src/billing/provider'
import { replyStampKey, ServerPostcardBilling, stampsStorageKey } from '../src/billing/serverPostcardBilling'
import { serverStampsApi } from '../src/billing/stampsApi'
import { catalog, languages, loadLanguage, type MessageKey } from '../src/i18n/catalog'
import { PrintedCounterContent } from '../src/ordered/PrintedCounterSheet'
import { ReplyStampCard } from '../src/ordered/ReplyStamp'
import { SessionStore } from '../src/session/session'

const id = (n: number) => `aaaaaaaa-bbbb-4ccc-8ddd-${String(n).padStart(12, '0')}`
const ANNA = id(900), BORIS = id(901), CARD = id(1), OTHER_CARD = id(2)
const time = '2026-12-28T10:00:00Z'

function memory(): LabStorage {
  const values = new Map<string, string>()
  return { getItem: (k) => values.get(k) ?? null, setItem: (k, v) => { values.set(k, v) }, removeItem: (k) => { values.delete(k) } }
}

type Entry = { user: string; delta: number; reason: string; refId: string; key: string; after: number }
interface Capsule { sender: string; recipient: string; opened: boolean; cancelled: boolean }

/** `/stamps/v1` as server/src/remanence/stamps does it, replays with the first answer's balance included. */
class FakeServer implements ApiTransport {
  mode: 'up' | 'offline' | 'no-route' = 'up'
  limited = false
  /** The next POST is carried out, but its answer is lost. */
  loseAnswer = false
  readonly calls: ApiRequest[] = []
  readonly entries: Entry[] = []
  readonly codes = new Map([['WINTER', 3]])
  readonly capsules = new Map<string, Capsule>([
    [CARD, { sender: ANNA, recipient: BORIS, opened: false, cancelled: false }],
    [OTHER_CARD, { sender: ANNA, recipient: ANNA, opened: false, cancelled: false }],
  ])
  readonly vouchers = new Map<string, { capsule: string; status: string }>()

  balance(user: string): number { return this.entries.filter((e) => e.user === user).reduce((sum, e) => sum + e.delta, 0) }
  give(user: string, delta: number): void { this.post(user, delta, 'grant', 'g', `g${this.entries.length}`) }
  private post(user: string, delta: number, reason: string, refId: string, key: string): Entry | null {
    const old = this.entries.find((e) => e.key === key)
    if (old) return old
    const after = this.balance(user) + delta
    if (after < 0) return null
    const entry = { user, delta, reason, refId, key, after }
    this.entries.push(entry)
    return entry
  }

  async request(input: ApiRequest): Promise<ApiResult> {
    this.calls.push(input)
    if (this.mode === 'offline') throw new Error('no network')
    if (this.mode === 'no-route') return { status: 404, body: { code: 'ROUTE_NOT_FOUND' } }
    const answer = this.answer(input, input.token!)
    if (this.loseAnswer && input.method === 'POST') { this.loseAnswer = false; throw new Error('lost') }
    return answer
  }

  private answer({ path, body }: ApiRequest, user: string): ApiResult {
    const no = (status: number, code: string): ApiResult => ({ status, body: { code } })
    const data = body as Record<string, string>
    if (path === '/stamps/v1/balance') return { status: 200, body: { balance: this.balance(user), recentEntries: this.entries.filter((e) => e.user === user).reverse().slice(0, 20)
      .map((e) => ({ delta: e.delta, reason: e.reason, refId: e.refId, createdAt: time })) } }
    if (path === '/stamps/v1/promo/redeem') {
      if (this.limited) return no(429, 'RATE_LIMITED')
      const stamps = this.codes.get(data.code!)
      if (stamps === undefined) return no(404, 'PROMO_CODE_INVALID')
      const entry = this.post(user, stamps, 'promo_redeem', data.code!, `promo:${data.code}:${user}`)!
      return { status: 200, body: { stampsAdded: entry.delta, balance: entry.after } }
    }
    if (path === '/stamps/v1/reply-vouchers') {
      const capsule = this.capsules.get(data.capsuleId!)
      if (capsule?.sender !== user) return no(404, 'CAPSULE_NOT_FOUND')
      const key = `reserve:${user}:${data.idempotencyKey}`
      const old = this.entries.find((e) => e.key === key)
      if (old) return { status: 200, body: { voucherId: old.refId, capsuleId: data.capsuleId, status: 'pending', balance: old.after } }
      if (capsule.recipient === user) return no(409, 'REPLY_VOUCHER_SELF_SEND')
      if ([...this.vouchers.values()].some((v) => v.capsule === data.capsuleId)) return no(409, 'REPLY_VOUCHER_EXISTS')
      if (capsule.opened || capsule.cancelled) return no(409, 'CAPSULE_STATE_INVALID')
      const voucherId = id(500 + this.vouchers.size)
      const entry = this.post(user, -1, 'reply_voucher_reserve', voucherId, key)
      if (!entry) return no(402, 'INSUFFICIENT_STAMPS')
      this.vouchers.set(voucherId, { capsule: data.capsuleId!, status: 'pending' })
      return { status: 200, body: { voucherId, capsuleId: data.capsuleId, status: 'pending', balance: entry.after } }
    }
    const parts = path.split('/')
    if (parts[4] === 'for-capsule') {
      const capsule = this.capsules.get(parts[5]!)
      if (capsule?.recipient !== user) return no(404, 'CAPSULE_NOT_FOUND')
      const found = [...this.vouchers].find(([, v]) => v.capsule === parts[5])
      return !capsule.opened || !found ? { status: 204, body: null } : { status: 200, body: { voucherId: found[0], status: found[1].status } }
    }
    const voucher = this.vouchers.get(parts[4]!)
    const claim = parts[5] === 'claim'
    const capsule = voucher && this.capsules.get(voucher.capsule)
    if (!voucher || (claim ? capsule!.recipient : capsule!.sender) !== user) return no(404, 'REPLY_VOUCHER_NOT_FOUND')
    const goal = claim ? 'claimed' : 'cancelled'
    if (voucher.status !== 'pending' && voucher.status !== goal) return no(409, 'REPLY_VOUCHER_NOT_PENDING')
    if (claim && !capsule!.opened) return no(409, 'CAPSULE_STATE_INVALID')
    voucher.status = goal
    const entry = this.post(user, 1, claim ? 'reply_voucher_claim' : 'reply_voucher_refund', parts[4]!, `${goal}:${parts[4]}`)!
    return { status: 200, body: { voucherId: parts[4], status: goal, [claim ? 'stampsAdded' : 'stampsRefunded']: 1, balance: entry.after } }
  }
}

/** One signed-in browser. The fake server knows an account by its token. */
function device(server: FakeServer, account: string, storage = memory()) {
  const store = new SessionStore()
  const signIn = (who: string) => { store.signIn({ accountId: who, bundleId: null, handle: 'qa', accessToken: who, refreshToken: 'r', accessExpiresAt: time, refreshExpiresAt: time }) }
  signIn(account)
  const lab = new LocalLabPostcardBilling(storage)
  const billing = new ServerPostcardBilling(lab, serverStampsApi(store, server), storage)
  return { store, signIn, lab, billing, storage, balance: () => billing.getSnapshot().printedBalance }
}
/** Lets answers nobody waits for arrive. */
const settle = () => new Promise((done) => { setTimeout(done, 0) })
const posts = (server: FakeServer) => server.calls.filter((c) => c.method === 'POST')

afterEach(() => vi.unstubAllGlobals())

describe('balance', () => {
  it('is the server’s as soon as it answers, and lab stamps stay out of it', async () => {
    const server = new FakeServer()
    server.give(ANNA, 4)
    const { billing, lab, balance } = device(server, ANNA)
    lab.setPrintedBalance(9)
    expect(billing.getSnapshot()).toMatchObject({ printedBalance: 9 })
    const heard = vi.fn()
    billing.subscribe(heard)
    await billing.refresh()
    expect(billing.getSnapshot()).toEqual({ ownCardTrialRemaining: 3, fullVersion: false, printedBalance: 4, serverStamps: true })
    expect(heard).toHaveBeenCalled()
    expect((await billing.buyPrintedPack({ count: 3, priceLabel: '' })).kind).toBe('failed')
    expect(balance()).toBe(4)
    expect(lab.getSnapshot().printedBalance).toBe(9)
    // Printing has no debit on the server: a real stamp is neither spent nor said to be.
    expect(await billing.placePrintOrder({ orderId: 'o', coverId: 'c', recipientName: '', street: '', city: '', postalCode: '', country: '' }))
      .toMatchObject({ kind: 'placed', paidFromBalance: false })
    expect(balance()).toBe(4)
  })

  it('without the route, or offline from the start, everything is the lab', async () => {
    for (const mode of ['no-route', 'offline'] as const) {
      const server = new FakeServer()
      server.mode = mode
      const { billing, balance } = device(server, ANNA)
      await billing.refresh()
      expect((await billing.buyPrintedPack({ count: 3, priceLabel: '' })).kind).toBe('granted')
      expect(await billing.redeemPromo('beta')).toMatchObject({ kind: 'applied' })
      expect((await billing.redeemPromo('WINTER')).kind).toBe(mode === 'offline' ? 'offline' : 'unknown')
      expect(await billing.attachReplyStamp(CARD, '@me')).toBe('attached')
      expect(balance()).toBe(3)
      expect(billing.getSnapshot().serverStamps).toBeUndefined()
      expect(await billing.findReplyStamp(CARD)).toBe(true)
      expect(await billing.receiveReplyStamp(CARD)).toEqual({ from: '@me', balanceBefore: 3 })
      expect(balance()).toBe(4)
    }
  })

  it('stays the last known one through an outage and a reload, and belongs to one account', async () => {
    const server = new FakeServer()
    server.give(ANNA, 2)
    const first = device(server, ANNA)
    await first.billing.refresh()
    server.mode = 'offline'
    await first.billing.refresh()
    expect(first.balance()).toBe(2)
    const again = device(server, ANNA, first.storage)
    expect(again.billing.getSnapshot()).toMatchObject({ printedBalance: 2, serverStamps: true })
    server.mode = 'up'
    again.store.signOut()
    await again.billing.refresh()
    expect(again.balance()).toBe(0)
    again.signIn(BORIS)
    await again.billing.refresh()
    expect(again.billing.getSnapshot()).toMatchObject({ printedBalance: 0, serverStamps: true })
    server.mode = 'no-route'
    await again.billing.refresh()
    expect(again.billing.getSnapshot().serverStamps).toBeUndefined()
  })

  it('an answer asked for before a movement never overwrites the one after it', async () => {
    const server = new FakeServer()
    server.give(ANNA, 2)
    const { billing, balance } = device(server, ANNA)
    await billing.refresh()
    await Promise.all([billing.refresh(), billing.attachReplyStamp(CARD, null), billing.refresh()])
    await settle()
    expect(balance()).toBe(1)
  })

  it('survives refused and damaged storage', async () => {
    const server = new FakeServer()
    server.give(ANNA, 1)
    const broken: LabStorage = { getItem: () => { throw new Error('denied') }, setItem: () => { throw new Error('quota') }, removeItem: () => {} }
    const refused = device(server, ANNA, broken)
    expect(await refused.billing.attachReplyStamp(CARD, null)).toBe('attached')
    expect(refused.billing.replyStamp(CARD)?.state).toBe('waiting')
    expect(await refused.billing.detachReplyStamp(CARD)).toBe(true)
    const storage = memory()
    storage.setItem(stampsStorageKey(ANNA), '{"balance":-4,"vouchers":[null,{"id":1},{"id":"x","voucherId":null,"state":"future"}]}')
    const damaged = device(server, ANNA, storage)
    await damaged.billing.refresh()
    expect(damaged.balance()).toBe(1)
  })
})

describe('promo codes', () => {
  it('credits a real code once; wrong, repeated, limited and offline each have their own answer', async () => {
    const server = new FakeServer()
    const { billing, balance } = device(server, ANNA)
    expect(await billing.redeemPromo(' winter ')).toMatchObject({ kind: 'applied', credited: 3, entitlements: { printedBalance: 3 } })
    expect(balance()).toBe(3)
    expect(posts(server)[0]!.body).toEqual({ code: 'WINTER' })
    expect(await billing.redeemPromo('WINTER')).toEqual({ kind: 'already-used' })
    expect(await billing.redeemPromo('NOPE')).toEqual({ kind: 'unknown' })
    // A lab code is no code here unless the server has it.
    expect(await billing.redeemPromo('BETA')).toEqual({ kind: 'unknown' })
    expect(await billing.redeemPromo('  ')).toEqual({ kind: 'empty' })
    server.limited = true
    expect(await billing.redeemPromo('WINTER')).toEqual({ kind: 'rate-limited' })
    server.mode = 'offline'
    expect(await billing.redeemPromo('WINTER')).toEqual({ kind: 'offline' })
    expect(balance()).toBe(3)
  })

  it('knows a repeated code after later movements, when the server repeats an old balance', async () => {
    const server = new FakeServer()
    const { billing, balance } = device(server, ANNA)
    await billing.redeemPromo('WINTER')
    for (let i = 0; i < 25; i++) server.give(ANNA, 1)
    expect(await billing.redeemPromo('WINTER')).toEqual({ kind: 'already-used' })
    expect(balance()).toBe(28)
  })

  it('has words for every answer in every language', async () => {
    for (const language of languages) {
      await loadLanguage(language)
      for (const key of ['giftRateLimited', 'recipientUnreached', 'orderedCounterAdded'] as const) expect(catalog[language][key], `${language} ${key}`).toBeTruthy()
    }
  })
})

describe('a reply stamp from one person to another', () => {
  it('is reserved, found, and credited to the finder for real, once', async () => {
    const server = new FakeServer()
    server.give(ANNA, 2)
    server.give(BORIS, 5)
    const anna = device(server, ANNA), boris = device(server, BORIS)
    await anna.billing.refresh()
    await boris.billing.refresh()
    expect(await anna.billing.attachReplyStamp(CARD.toUpperCase(), '@anna')).toBe('attached')
    expect(posts(server)[0]).toMatchObject({ path: '/stamps/v1/reply-vouchers', body: { capsuleId: CARD, idempotencyKey: replyStampKey(CARD) } })
    expect(replyStampKey(CARD.toUpperCase())).toBe(`reply-stamp-${CARD}`)
    expect(anna.balance()).toBe(1)
    expect(anna.billing.replyStamp(CARD)).toEqual({ from: null, state: 'waiting' })
    expect(await anna.billing.attachReplyStamp(CARD, '@anna')).toBe('attached')
    expect(posts(server)).toHaveLength(1)

    expect(await boris.billing.findReplyStamp(CARD), 'a surprise until it is opened').toBe(false)
    server.capsules.get(CARD)!.opened = true
    expect(await boris.billing.findReplyStamp(CARD)).toBe(true)
    expect(await boris.billing.receiveReplyStamp(CARD)).toEqual({ from: null, balanceBefore: 5 })
    expect(boris.balance()).toBe(6)
    expect(server.balance(BORIS)).toBe(6)
    expect(await boris.billing.findReplyStamp(CARD)).toBe(false)
    expect(await boris.billing.receiveReplyStamp(CARD)).toBeNull()
    expect(server.balance(BORIS)).toBe(6)

    // Taken: the sender can no longer have it back.
    expect(await anna.billing.detachReplyStamp(CARD)).toBe(false)
    expect(anna.billing.replyStamp(CARD)?.state).toBe('received')
    expect(server.balance(ANNA)).toBe(1)
  })

  it('counts when the postcard is closed before the answer came', async () => {
    const server = new FakeServer()
    server.give(ANNA, 1)
    await device(server, ANNA).billing.attachReplyStamp(CARD, null)
    server.capsules.get(CARD)!.opened = true
    const boris = device(server, BORIS)
    void boris.billing.findReplyStamp(CARD)
    expect(await boris.billing.receiveReplyStamp(CARD)).toEqual({ from: null, balanceBefore: 0 })
  })

  it('undo brings it back once, and the same postcard takes no second one', async () => {
    const server = new FakeServer()
    server.give(ANNA, 1)
    const { billing, balance } = device(server, ANNA)
    await billing.attachReplyStamp(CARD, null)
    expect(await billing.detachReplyStamp(CARD)).toBe(true)
    expect(balance()).toBe(1)
    expect(await billing.detachReplyStamp(CARD)).toBe(false)
    expect(await billing.attachReplyStamp(CARD, null)).toBe('not-allowed')
    // Elsewhere the server repeats "pending" for the old key; the ledger shows it was refunded.
    const elsewhere = device(server, ANNA)
    expect(await elsewhere.billing.attachReplyStamp(CARD, null)).toBe('not-allowed')
    expect(server.balance(ANNA)).toBe(1)
    expect(elsewhere.balance()).toBe(1)
  })

  it('a cancelled postcard returns it: from this device, from another one, and after a lost connection', async () => {
    for (const where of ['here', 'elsewhere', 'offline'] as const) {
      const server = new FakeServer()
      server.give(ANNA, 1)
      const sent = device(server, ANNA)
      await sent.billing.attachReplyStamp(CARD, null)
      server.capsules.get(CARD)!.cancelled = true
      const { billing, balance, storage } = where === 'elsewhere' ? device(server, ANNA) : sent
      await billing.refresh()
      if (where === 'offline') {
        server.mode = 'offline'
        expect(await billing.postcardCancelled(CARD)).toBe(false)
        server.mode = 'up'
        const reloaded = device(server, ANNA, storage)
        await reloaded.billing.refresh()
        await settle()
        expect(reloaded.balance()).toBe(1)
      } else {
        expect(await billing.postcardCancelled(CARD), where).toBe(true)
        expect(balance()).toBe(1)
        expect(await billing.postcardCancelled(CARD)).toBe(false)
      }
      expect(server.balance(ANNA)).toBe(1)
    }
  })

  it('cancelling a postcard without one makes none', async () => {
    const server = new FakeServer()
    server.give(ANNA, 1)
    server.capsules.get(CARD)!.cancelled = true
    const { billing } = device(server, ANNA)
    await billing.refresh()
    expect(await billing.postcardCancelled(CARD)).toBe(false)
    expect(server.vouchers.size).toBe(0)
    expect(server.balance(ANNA)).toBe(1)
  })

  it('a lost answer is asked again without a second debit or credit', async () => {
    const server = new FakeServer()
    server.give(ANNA, 2)
    const anna = device(server, ANNA), boris = device(server, BORIS)
    await anna.billing.refresh()
    server.loseAnswer = true
    expect(await anna.billing.attachReplyStamp(CARD, null)).toBe('failed')
    expect(anna.billing.replyStamp(CARD)).toBeNull()
    expect(await anna.billing.attachReplyStamp(CARD, null)).toBe('attached')
    expect(server.balance(ANNA)).toBe(1)
    server.capsules.get(CARD)!.opened = true
    await boris.billing.refresh()
    await boris.billing.findReplyStamp(CARD)
    server.loseAnswer = true
    expect(await boris.billing.receiveReplyStamp(CARD)).toBeNull()
    await boris.billing.refresh()
    await settle()
    expect(boris.balance()).toBe(1)
    expect(server.balance(BORIS)).toBe(1)
  })

  it('an empty booklet, a postcard to oneself and an opened one take nothing', async () => {
    const server = new FakeServer()
    const { billing } = device(server, ANNA)
    expect(await billing.attachReplyStamp(CARD, null)).toBe('no-stamps')
    server.give(ANNA, 1)
    expect(await billing.attachReplyStamp(OTHER_CARD, null)).toBe('not-allowed')
    server.capsules.get(CARD)!.opened = true
    expect(await billing.attachReplyStamp(CARD, null)).toBe('not-allowed')
    expect(server.balance(ANNA)).toBe(1)
  })
})

describe('what is shown', () => {
  const t = (key: MessageKey) => catalog.en[key]
  it('real stamps: no free packs, no test-mode words, and a card only for a postcard to someone else', async () => {
    const server = new FakeServer()
    server.give(ANNA, 2)
    const { billing } = device(server, ANNA)
    const booklet = () => renderToStaticMarkup(createElement(PrintedCounterContent, { billing, t, language: 'en' }))
    const card = (recipient: string | null, opensHere = true) => renderToStaticMarkup(createElement(ReplyStampCard, { billing, sendId: CARD, from: null, recipient, opensHere, onEmpty: () => {}, t }))
    expect(booklet()).toContain('counter_pack_3')
    expect(card(null)).toContain('reply_stamp_card')
    await billing.refresh()
    expect(booklet()).not.toContain('counter_pack_')
    expect(booklet()).not.toContain('test mode')
    expect(booklet()).toContain('counter_promo_field')
    expect(card('@boris')).toContain('@boris')
    expect(card(null)).toBe('')
    expect(card('@boris', false), 'a printed order is no postcard the server knows').toBe('')
    await billing.attachReplyStamp(CARD, null)
    expect(card('@boris')).toContain('reply_stamp_undo')
    expect(card('@boris')).not.toContain('reply_stamp_lab')
  })

  it('the build uses the server when it is given one', () => {
    const store = new SessionStore()
    expect(postcardBillingForBuild(true, memory(), serverStampsApi(store, new FakeServer()))).toBeInstanceOf(ServerPostcardBilling)
    expect(postcardBillingForBuild(false, memory(), serverStampsApi(store, new FakeServer()))).toBeNull()
  })
})

describe('the wire', () => {
  const answer = (status: number, body: string | null) => vi.stubGlobal('fetch', vi.fn(async () => new Response(body, { status })))
  it('reaches only the six stamp routes', async () => {
    answer(200, '{}')
    const transport = fetchTransport('')
    const voucher = `/stamps/v1/reply-vouchers/${id(5)}`
    for (const path of ['/stamps/v1/balance', '/stamps/v1/promo/redeem', '/stamps/v1/reply-vouchers', `/stamps/v1/reply-vouchers/for-capsule/${CARD}`, `${voucher}/claim`, `${voucher}/cancel`]) {
      await expect(transport.request({ path, method: 'GET' }), path).resolves.toMatchObject({ status: 200 })
    }
    for (const path of ['/stamps/v1/', '/stamps/v1/grant', '/stamps/v2/balance', voucher, `${voucher}/claim/x`, '/stamps/v1/reply-vouchers/for-capsule/x']) {
      await expect(transport.request({ path, method: 'GET' }), path).rejects.toMatchObject({ code: 'TRANSPORT_FAILED' })
    }
  })

  it('tells "no such route" from "no such code", whoever says it', async () => {
    const { store } = device(new FakeServer(), ANNA)
    const api = serverStampsApi(store, fetchTransport(''))
    answer(404, '<html>not found</html>')
    expect(await api.balance()).toEqual({ kind: 'missing' })
    answer(404, '')
    expect(await api.balance()).toEqual({ kind: 'missing' })
    answer(404, '{"code":"PROMO_CODE_INVALID"}')
    expect(await api.redeem('X')).toEqual({ kind: 'refused', code: 'PROMO_CODE_INVALID' })
    answer(429, '{"code":"RATE_LIMITED"}')
    expect(await api.redeem('X')).toEqual({ kind: 'rate-limited' })
    answer(200, '<html>the app itself</html>')
    expect(await api.balance()).toEqual({ kind: 'unreachable' })
    answer(200, '{"balance":-1,"recentEntries":[]}')
    expect(await api.balance()).toEqual({ kind: 'unreachable' })
    answer(401, '{"code":"AUTH_INVALID"}')
    expect(await api.balance()).toEqual({ kind: 'unreachable' })
    answer(204, null)
    expect(await api.forCapsule(CARD)).toEqual({ kind: 'ok', value: null })
  })
})
