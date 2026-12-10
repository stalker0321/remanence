import { describe, expect, it, vi } from 'vitest'
import { createLocalizer } from '../src/scan/s3/frozenMatcher'
import { clearHeldGiftCode } from '../src/gift/GiftPage'
import { PresentationMemory, showGrantedPostcard } from '../src/collage/memory'
import { SessionStore } from '../src/session/session'
import type { OpenedPostcard } from '../src/collage/open'
import type { Scene } from '../src/collage/prepare'

describe('Block 2 audit regressions', () => {
  it('H-Web-2: createLocalizer unlinks the 13 MB ONNX file from MEMFS immediately after readNetFromONNX (and on throw)', () => {
    const created: string[] = []
    const unlinked: string[] = []
    const fakeNet = { delete: vi.fn() }
    const cvOk = {
      FS_createDataFile: (_dir: string, name: string) => { created.push(name) },
      readNetFromONNX: (path: string) => { expect(created).toContain(path); return fakeNet },
      FS_unlink: (path: string) => { unlinked.push(path) },
    }
    const loc = createLocalizer(cvOk, new Uint8Array([1, 2, 3]))
    expect(unlinked).toEqual([`/${created[0]}`])
    loc.delete?.()
    expect(fakeNet.delete).toHaveBeenCalledTimes(1)

    const unlinkedErr: string[] = []
    const cvFail = {
      FS_createDataFile: () => undefined,
      readNetFromONNX: () => { throw new Error('onnx parse error') },
      FS_unlink: (path: string) => { unlinkedErr.push(path) },
    }
    expect(() => createLocalizer(cvFail, new Uint8Array([9]))).toThrow('onnx parse error')
    expect(unlinkedErr).toHaveLength(1)
  })

  it('H-Web-1: showGrantedPostcard wipes opened.film bytes in finally', () => {
    const store = new SessionStore()
    store.signIn({
      accountId: '11111111-2222-4333-8444-555555555555',
      bundleId: '66666666-7777-4888-8999-aaaaaaaaaaaa',
      handle: 'alice',
      accessToken: 'at',
      refreshToken: 'rt',
      accessExpiresAt: new Date(Date.now() + 600_000).toISOString(),
      refreshExpiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    })
    store.unlock()
    store.matchPostcard()
    const memory = new PresentationMemory({
      create: () => 'blob:fake',
      revoke: () => undefined,
    })
    memory.attach(store)
    const film = new Uint8Array([1, 2, 3, 4, 5])
    const sound = new Uint8Array([6, 7, 8])
    const opened: OpenedPostcard = {
      scene: {} as Scene,
      photos: new Map([['p0', new Uint8Array([9, 10])]]),
      artwork: null,
      letter: null,
      voice: null,
      sound,
      video: null,
      film,
    }
    showGrantedPostcard(store, memory, opened)
    expect([...film]).toEqual([0, 0, 0, 0, 0])
    expect([...sound]).toEqual([0, 0, 0])
    // closePresentation clears memory while keeping keys unlocked
    store.closePresentation()
    expect(store.getSnapshot().phase).toBe('keys-unlocked')
    expect(memory.getSnapshot()).toBeNull()
    clearHeldGiftCode()
  })
})
