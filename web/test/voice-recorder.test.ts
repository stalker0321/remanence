import { afterEach, describe, expect, it, vi } from 'vitest'
import { VoiceRecorder } from '../src/create/voice'

/** A browser whose microphone opens; `refuse` says where its recorder then throws. */
function browser(refuse: 'constructor' | 'start' | null): { stops: () => number } {
  let stops = 0
  class Recorder {
    static isTypeSupported(): boolean { return true }
    state = 'inactive'
    ondataavailable: unknown = null
    onstop: unknown = null
    onerror: unknown = null
    constructor() { if (refuse === 'constructor') throw new DOMException('no', 'NotSupportedError') }
    start(): void {
      if (refuse === 'start') throw new DOMException('no', 'InvalidStateError')
      this.state = 'recording'
    }
    stop(): void { this.state = 'inactive' }
  }
  vi.stubGlobal('MediaRecorder', Recorder)
  vi.stubGlobal('navigator', {
    mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop: () => { stops += 1 } }] }) },
  })
  return { stops: () => stops }
}

describe('voice recorder', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  it.each(['constructor', 'start'] as const)('frees the microphone when the recorder throws in its %s', async (where) => {
    const { stops } = browser(where)
    await expect(new VoiceRecorder().start(() => {})).rejects.toMatchObject({ code: 'failed' })
    expect(stops()).toBe(1)
  })

  it('holds the microphone while recording and frees it on cancel', async () => {
    const { stops } = browser(null)
    const recorder = new VoiceRecorder()
    await recorder.start(() => {})
    expect(stops()).toBe(0)
    recorder.cancel()
    expect(stops()).toBe(1)
  })
})
