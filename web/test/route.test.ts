import { describe, expect, it } from 'vitest'
import { href, isAppPath, parseLocation, parseRoute } from '../src/router/route'

describe('routes', () => {
  it('reads the app paths', () => {
    expect(parseRoute('/')).toBe('home')
    expect(parseRoute('/scan')).toBe('scan')
    expect(parseRoute('/create/')).toBe('create')
    expect(parseRoute('/account')).toBe('account')
    expect(parseRoute('/settings')).toBe('settings')
    expect(parseRoute('/history')).toBe('history')
    expect(parseRoute('/c')).toBe('gift')
    expect(parseRoute('/gift')).toBe('gift')
    expect(parseRoute('/claim')).toBe('gift')
    expect(parseRoute('/claim/')).toBe('gift')
    expect(parseRoute('/scan/../account')).toBe('home')
    expect(parseRoute('/legal/privacy')).toBe('home')
  })

  it('still reads old #/ links', () => {
    expect(parseRoute('/', '#/scan')).toBe('scan')
    expect(parseRoute('/', '#/create?access=secret')).toBe('create')
    expect(JSON.stringify(parseLocation('/', '#/create?access=secret'))).not.toContain('secret')
    expect(parseRoute('/', '#/inbox')).toBe('home')
    // A nick never comes from an old hash.
    expect(parseLocation('/', '#/alice').recipient).toBeNull()
  })

  it('addresses /me and /<nick>', () => {
    expect(parseLocation('/me')).toEqual({ route: 'create', recipient: { kind: 'self' } })
    expect(parseLocation('/Sanne.42')).toEqual({ route: 'create', recipient: { kind: 'named', handle: 'sanne.42' } })
    expect(parseLocation('/@bob_x/')).toEqual({ route: 'create', recipient: { kind: 'named', handle: 'bob_x' } })
    expect(parseLocation('/ab').route).toBe('home')
    expect(parseLocation('/.hidden').route).toBe('home')
    expect(parseLocation('/a'.padEnd(32, 'x')).route).toBe('home')
  })

  it('reads the short /c address, and only fills in the code it carries', () => {
    expect(parseLocation('/c')).toEqual({ route: 'gift', recipient: null })
    expect(parseLocation('/c/')).toEqual({ route: 'gift', recipient: null })
    expect(parseLocation('/c/X4T-P9R-K12')).toEqual({ route: 'gift', recipient: null, giftCode: 'X4T-P9R-K12' })
    expect(parseLocation('/c/x4t%20p9r%20k12/').giftCode).toBe('x4t p9r k12')
    // Something unreadable is still the code page, never a nick and never the landing.
    for (const path of ['/c/%', `/c/${'x'.repeat(65)}`]) {
      expect(parseLocation(path), path).toEqual({ route: 'gift', recipient: null })
    }
    for (const path of ['/c', '/c/', '/c/X4T-P9R-K12']) {
      expect(parseLocation(path).recipient, path).toBeNull()
      expect(isAppPath(path), path).toBe(true)
    }
    // Old #/ links never carried a code.
    expect(parseLocation('/', '#/c/X4T-P9R-K12').giftCode).toBeUndefined()
    // The bare site and a nick that starts with c stay what they were.
    expect(parseLocation('/').route).toBe('home')
    expect(parseLocation('/cat').recipient).toEqual({ kind: 'named', handle: 'cat' })
  })

  it('round-trips known routes', () => {
    for (const route of ['home', 'scan', 'create', 'account', 'settings', 'history', 'gift'] as const) {
      expect(parseRoute(href(route))).toBe(route)
      expect(isAppPath(href(route))).toBe(true)
    }
    expect(isAppPath('/legal/privacy')).toBe(false)
    expect(isAppPath('/me')).toBe(true)
  })
})
