import { describe, it, expect } from 'vitest'
import { runInNewContext } from 'node:vm'
import { webcrypto } from 'node:crypto'
import { shellArtifacts, shellBase, shellBundleFiles, shellLocaleFiles } from '../tools/static-shell.mjs'

const RU = 'assets/locale-ru-Ab_-1.js'
const locales = () => new Map([[RU, 'export default {}'], ['assets/locale-uk-b2.js', 'export default 2']])
const files = () => new Map([['index.html', '<p>public</p>'], ['assets/lazy.js', 'export default 1']])
function rig(base = '/', options = {}) {
  const { manifest, worker } = shellArtifacts(base, files(), options.lazy ? locales() : undefined)
  const events = {}
  const stores = new Map(options.stores)
  const requests = []
  const deletions = []
  let puts = 0
  const caches = {
    has: async (name) => stores.has(name),
    keys: async () => [...stores.keys()],
    delete: async (name) => { deletions.push(name); return stores.delete(name) },
    open: async (name) => {
      if (!stores.has(name)) stores.set(name, new Map())
      return {
        put: async (url, response) => {
          if (++puts === options.failPut) throw new Error('quota')
          stores.get(name).set(url, response)
        },
      }
    },
    match: async (url, { cacheName }) => {
      if (options.failRead) throw new Error('storage unavailable')
      return stores.get(cacheName)?.get(url)
    },
  }
  const fetch = async (url, init) => {
    if (typeof url !== 'string') url = url.url
    requests.push({ url, init })
    const path = new URL(url).pathname
    const name = path.slice(base.length)
    const response = new Response(options.badBody ? 'private data' : files().get(name) ?? locales().get(name), {
      status: options.status ?? 200,
      headers: { 'content-type': options.mime ?? (name.endsWith('.js') ? 'text/javascript' : 'text/html') },
    })
    Object.defineProperties(response, {
      url: { value: options.redirect ? 'https://other.invalid/' : url },
      type: { value: options.type ?? 'basic' },
    })
    return response
  }
  runInNewContext(worker, {
    self: { location: { origin: 'https://app.invalid' }, addEventListener: (name, fn) => { events[name] = fn } },
    caches, fetch, crypto: webcrypto, URL, Map, Uint8Array,
  })
  const lifecycle = (event) => new Promise((resolve, reject) => {
    events[event]({ waitUntil: (promise) => promise.then(resolve, reject) })
  })
  return { manifest, stores, requests, deletions, lifecycle, events }
}

describe('static shell safety', () => {
  it('precaches chunks and shell assets but leaves the postcard stamp art to an online fetch', () => {
    const files = shellBundleFiles({
      'assets/index-a.js': { type: 'chunk', fileName: 'assets/index-a.js', code: 'x' },
      'assets/CardBack-b.js': { type: 'chunk', fileName: 'assets/CardBack-b.js', code: 'y' },
      'assets/index-c.css': { type: 'asset', fileName: 'assets/index-c.css', source: 'z' },
      'assets/postcardStampArt-d.json': { type: 'asset', fileName: 'assets/postcardStampArt-d.json', source: '{}' },
    })
    expect([...files.keys()].sort()).toEqual(['assets/CardBack-b.js', 'assets/index-a.js', 'assets/index-c.css'])
  })
  it('versions bytes and the static base deterministically, regardless of map order', () => {
    expect(shellArtifacts('/', files())).toEqual(shellArtifacts('/', new Map([...files()].reverse())))
    const changed = files()
    changed.set('assets/lazy.js', 'export default 2')
    expect(shellArtifacts('/', changed).manifest.version).not.toBe(shellArtifacts('/', files()).manifest.version)
    expect(shellArtifacts('/prefix/', files()).manifest.namespace).not.toBe(shellArtifacts('/', files()).manifest.namespace)
  })
  it('rejects external, relative and noncanonical bases and sensitive output', () => {
    for (const base of ['./', 'https://cdn.invalid/', '//host/', '/a/../', '/a?b/']) expect(() => shellBase(base)).toThrow()
    for (const name of ['v1/private.js', 'v2/private.js', 'app-config.json', 'atomic-test-config.json', 'opencv/opencv.js', '../escape.js', 'assets/secret.json']) {
      expect(() => shellArtifacts('/', new Map([...files(), [name, 'x']]))).toThrow()
    }
  })
  it('installs only the complete verified graph with anonymous network requests', async () => {
    const r = rig('/prefix/')
    await r.lifecycle('install')
    expect([...r.stores.get(r.manifest.cacheName).keys()].sort()).toEqual(r.manifest.entries.map((e) => `https://app.invalid${e.path}`).sort())
    for (const request of r.requests) expect(request.init).toEqual({ credentials: 'omit', redirect: 'error', cache: 'no-store' })
  })
  it('declares only its own static policy and base without activating or claiming clients', () => {
    const r = rig('/prefix/'), replies = []
    r.events.message({ data: { type: 'REMANENCE_STATIC_POLICY_V1' }, ports: [{ postMessage: value => replies.push(value) }] })
    expect(replies).toEqual([{ type: 'REMANENCE_STATIC_POLICY_V1', base: '/prefix/', runtimeCache: false, configNetworkOnly: true }])
    r.events.message({ data: { type: 'skipWaiting' }, ports: [] })
    expect(replies).toHaveLength(1)
    expect(shellArtifacts('/', files()).worker).not.toMatch(/skipWaiting\(|clients\.claim\(/)
  })
  for (const [name, option] of Object.entries({
    'wrong bytes': { badBody: true }, 'wrong MIME': { mime: 'application/json' },
    '404': { status: 404 }, 'opaque': { type: 'opaque' }, 'redirect': { redirect: true },
  })) {
    it(`rejects ${name} before cache admission`, async () => {
      const r = rig('/', option)
      await expect(r.lifecycle('install')).rejects.toThrow()
      expect(r.stores.size).toBe(0)
    })
  }
  it('removes only its incomplete new cache after a write failure', async () => {
    const r = rig('/', { failPut: 2, stores: [['another-app', new Map()]] })
    await expect(r.lifecycle('install')).rejects.toThrow()
    expect([...r.stores.keys()]).toEqual(['another-app'])
    expect(r.deletions).toEqual([r.manifest.cacheName])
  })
  it('retires only exact same-base versions', async () => {
    const r = rig()
    const old = `${r.manifest.namespace}${'a'.repeat(64)}`
    const sibling = shellArtifacts('/prefix/', files()).manifest.cacheName
    const similar = `${r.manifest.namespace}not-a-version`
    for (const name of [old, sibling, similar, 'other']) r.stores.set(name, new Map())
    await r.lifecycle('install')
    await r.lifecycle('activate')
    expect(r.deletions).toEqual([old])
    expect(r.stores.has(sibling)).toBe(true)
    expect(r.stores.has(similar)).toBe(true)
  })
  it('falls back to network when cache reads are denied without admitting that response', async () => {
    const r = rig('/', { failRead: true })
    let result
    r.events.fetch({ request: new Request('https://app.invalid/assets/lazy.js'), respondWith: (promise) => { result = promise } })
    expect(await (await result).text()).toBe('export default 1')
    expect(r.stores.size).toBe(0)
    expect(r.requests).toHaveLength(1)
  })
  it('ignores negative requests entirely; root alias only reads the built document', async () => {
    const r = rig()
    await r.lifecycle('install')
    for (const [url, init] of [
      ['/v1/auth', {}], ['/recovery/x', {}], ['/music/v1/search', {}],
      ['/app-config.json', {}], ['/atomic-test-config.json', {}], ['/v2/registration/options', {}],
      ['/v1/capsules/outgoing', {}], ['/v1/recipients/recent', {}],
      ['/v1/me/send-access', {}],
      ['/v2/pending-deliveries/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee/cancel', { method: 'POST' }],
      ['/assets/lazy.js?token=x', {}], ['/unknown', {}], ['https://cross.invalid/assets/lazy.js', {}],
      ['/assets/lazy.js', { method: 'POST' }], ['/assets/lazy.js', { headers: { authorization: 'Bearer x' } }],
      ['/assets/lazy.js', { headers: { range: 'bytes=0-1' } }],
    ]) {
      let intercepted = false
      r.events.fetch({ request: new Request(new URL(url, 'https://app.invalid'), init), respondWith: () => { intercepted = true } })
      expect(intercepted, url).toBe(false)
    }
    let result
    r.events.fetch({ request: new Request('https://app.invalid/#/settings'), respondWith: (promise) => { result = promise } })
    expect(await (await result).text()).toBe('<p>public</p>')
    expect(r.requests).toHaveLength(2)
  })
  it('leaves the languages out of the install list, under their own', () => {
    const chunk = (fileName) => ({ type: 'chunk', fileName, code: 'x' })
    const bundle = Object.fromEntries(['assets/index-a.js', RU, 'assets/landing-locale-ru-c.js'].map((name) => [name, chunk(name)]))
    expect([...shellBundleFiles(bundle).keys()]).toEqual(['assets/index-a.js'])
    expect([...shellLocaleFiles(bundle).keys()]).toEqual([RU])
    const changed = locales()
    changed.set(RU, 'export default 3')
    expect(shellArtifacts('/', files(), changed).manifest.version).not.toBe(shellArtifacts('/', files(), locales()).manifest.version)
  })
  const ask = async (r, name) => {
    const waits = []
    let answer
    r.events.fetch({ request: new Request(`https://app.invalid/${name}`), respondWith: (promise) => { answer = promise }, waitUntil: (promise) => waits.push(promise) })
    const response = await answer
    await Promise.all(waits)
    return response
  }
  const tell = async (r, language) => {
    const waits = []
    r.events.message({ data: { type: 'REMANENCE_KEEP_LANGUAGE_V1', language }, ports: [], waitUntil: (promise) => waits.push(promise) })
    await Promise.all(waits)
  }
  const kept = (r) => [...r.stores.get(r.manifest.cacheName)?.keys() ?? []].filter((url) => url.includes('locale-'))
  it('caches a language when it is first used, and answers from the cache after', async () => {
    const r = rig('/', { lazy: true })
    await r.lifecycle('install')
    expect(kept(r)).toEqual([])
    expect(await (await ask(r, RU)).text()).toBe('export default {}')
    expect(kept(r)).toEqual([`https://app.invalid/${RU}`])
    const before = r.requests.length
    expect((await ask(r, RU)).status).toBe(200)
    expect(r.requests).toHaveLength(before)
  })
  it('keeps the language the page names, once, and only a listed one', async () => {
    const r = rig('/', { lazy: true })
    await r.lifecycle('install')
    const before = r.requests.length
    for (const language of ['ru', 'ru', 'en', '../x', undefined]) await tell(r, language)
    expect(kept(r)).toEqual([`https://app.invalid/${RU}`])
    expect(r.requests).toHaveLength(before + 1)
  })
  it('never keeps a wrong language body, and never starts a cache before install', async () => {
    const wrong = rig('/', { lazy: true, badBody: true })
    wrong.stores.set(wrong.manifest.cacheName, new Map())
    expect(await (await ask(wrong, RU)).text()).toBe('private data')
    await tell(wrong, 'ru')
    expect(kept(wrong)).toEqual([])
    const early = rig('/', { lazy: true })
    await tell(early, 'ru')
    expect(early.stores.size).toBe(0)
  })
})
