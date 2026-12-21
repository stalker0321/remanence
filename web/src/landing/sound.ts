/**
 * The landing's demo sounds, synthesised locally (no audio files): a soft
 * decaying chord over filtered water for the voice band, the quiet river layer
 * for the film squares. One plays at a time. A tiny external store so each
 * button re-renders on its own while the clock runs.
 */
export type MediaKind = 'voice' | 'film'
export interface MediaView { on: boolean; elapsed: number }

export const SAMPLE_SECONDS = 6
const IDLE: MediaView = Object.freeze({ on: false, elapsed: 0 })

type Ctx = AudioContext
interface Active { id: string; kind: MediaKind; source: AudioBufferSourceNode; gain: GainNode; start: number; frame: number }

export class LandingSound {
  #context: Ctx | null = null
  #buffers = new Map<MediaKind, AudioBuffer>()
  #active: Active | null = null
  #offsets = new Map<string, number>()
  #views = new Map<string, MediaView>()
  #listeners = new Set<() => void>()

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener)
    return () => { this.#listeners.delete(listener) }
  }

  view(id: string): MediaView { return this.#views.get(id) ?? IDLE }
  activeId(): string | null { return this.#active?.id ?? null }

  #set(id: string, view: MediaView) {
    const old = this.view(id)
    if (old.on === view.on && old.elapsed === view.elapsed) return
    this.#views.set(id, view)
    for (const listener of this.#listeners) listener()
  }

  #soundscape(context: Ctx, kind: MediaKind): AudioBuffer {
    const cached = this.#buffers.get(kind)
    if (cached) return cached
    const voice = kind === 'voice'
    const rate = 24000
    const sound = context.createBuffer(2, SAMPLE_SECONDS * rate, rate)
    const notes: [number, number, number][] = [[0, 196, .11], [.16, 293.66, .08], [.48, 369.99, .081], [1.22, 440, .056],
      [2.05, 329.63, .085], [2.65, 246.94, .07], [3.08, 146.83, .078], [3.56, 293.66, .07], [4.12, 392, .06]]
    for (let ch = 0; ch < 2; ch++) {
      const out = sound.getChannelData(ch)
      let wash = 0
      let foam = 0
      for (let i = 0; i < out.length; i++) {
        const t = i / rate
        const noise = Math.random() * 2 - 1
        wash += (noise - wash) * .042
        foam += (noise - foam) * .30
        out[i] = (wash + .13 * foam) * (.59 + .24 * Math.sin(t * 2.52 + ch) + .16 * Math.sin(5.2 * t)) * (voice ? .19 : .45)
      }
      if (voice) {
        for (const [start, hz, volume] of notes) {
          const phase = 2 * Math.PI * hz * (ch ? 1.001 : .999)
          for (let i = Math.floor(rate * start); i < out.length; i++) {
            const t = i / rate - start
            const p = t * phase
            const envelope = (1 - Math.exp(-22 * t)) * Math.exp(-1.28 * t)
            out[i]! += volume * envelope * (Math.sin(p) + .21 * Math.sin(p * 2.002) + .08 * Math.sin(p * 3))
          }
        }
      }
      for (let i = 0; i < out.length; i++) out[i]! *= Math.min(1, i / (rate * .2), (out.length - i) / (rate * .84))
    }
    this.#buffers.set(kind, sound)
    return sound
  }

  #tick = () => {
    const active = this.#active
    if (!active || !this.#context) return
    this.#set(active.id, { on: true, elapsed: this.#context.currentTime - active.start })
    active.frame = requestAnimationFrame(this.#tick)
  }

  silence(done = false): void {
    const active = this.#active
    const context = this.#context
    if (!active || !context) return
    const elapsed = Math.min(SAMPLE_SECONDS, context.currentTime - active.start)
    this.#active = null
    active.source.onended = null
    cancelAnimationFrame(active.frame)
    if (!done) {
      active.gain.gain.setTargetAtTime(0, context.currentTime, .009)
      active.source.stop(context.currentTime + .055)
    }
    if (active.kind === 'voice') {
      this.#offsets.set(active.id, done || elapsed >= SAMPLE_SECONDS ? 0 : elapsed)
      this.#set(active.id, { on: false, elapsed: done ? SAMPLE_SECONDS : elapsed })
    } else {
      this.#set(active.id, IDLE)
    }
  }

  toggle(id: string, kind: MediaKind): void {
    const wasPlaying = this.#active?.id === id
    this.silence()
    if (wasPlaying) return
    const Context = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Context) return
    const context = this.#context ??= new Context()
    if (context.state !== 'running') void context.resume().catch(() => undefined)
    const offset = this.#offsets.get(id) ?? 0
    const source = context.createBufferSource()
    const gain = context.createGain()
    source.buffer = this.#soundscape(context, kind)
    source.connect(gain).connect(context.destination)
    gain.gain.setValueAtTime(0, context.currentTime)
    gain.gain.linearRampToValueAtTime(1, context.currentTime + .02)
    const active: Active = { id, kind, source, gain, start: context.currentTime - offset, frame: 0 }
    this.#active = active
    source.onended = () => { if (this.#active?.source === source) this.silence(true) }
    source.start(0, offset)
    this.#set(id, { on: true, elapsed: offset })
    this.#tick()
  }

  dispose(): void {
    this.silence()
    void this.#context?.close().catch(() => undefined)
    this.#context = null
  }
}

/** "0:06" counting down over the six-second sample. */
export function remaining(elapsed: number): string {
  return `0:0${Math.max(0, Math.ceil(SAMPLE_SECONDS - elapsed))}`
}
