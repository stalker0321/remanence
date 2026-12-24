import type { PostcardBackStamp } from '../collage/postcardBackStamp'
import type { PostcardBilling, PrintOrderResult } from '../billing/postcardBilling'
import { generatePreviews, isOwnCollage, readyCatalog, type CoverArtStyle, type CoverVariant } from './coverArt'

/** The two ways to send once the capsule is attached. */
export type AttachMode = 'own' | 'order'

/** Screens after a cover is chosen. The cover picker itself is a sheet over the "order delivery" tab. */
export type OrderedStage = 'preview' | 'address' | 'review' | 'rendering' | 'done'

export interface PostalAddress {
  readonly name: string
  readonly street: string
  readonly city: string
  readonly postalCode: string
  readonly country: string
}

export const EMPTY_ADDRESS: PostalAddress = { name: '', street: '', city: '', postalCode: '', country: '' }

export const addressComplete = (a: PostalAddress): boolean =>
  [a.name, a.street, a.city, a.postalCode, a.country].every((field) => field.trim() !== '')

/** "Place · Date" for the physical back, from the Design step's stamp. */
export function postmarkLine(stamp: PostcardBackStamp | null): string | null {
  if (stamp === null) return null
  const place = stamp.place?.trim() || stamp.cityId?.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ') || null
  const parts = stamp.dateIso?.split('-')
  const date = parts?.length === 3 ? `${parts[2]}.${parts[1]}.${parts[0]}` : null
  return [place, date].filter(Boolean).join(' · ') || null
}

export interface OrderedSnapshot {
  readonly attachMode: AttachMode
  /** True while the ordered flow (preview onwards) replaces the attach step. */
  readonly active: boolean
  readonly stage: OrderedStage
  readonly sheetOpen: boolean
  readonly readyTab: boolean
  /** The sheet shows the list of art styles instead of its main view. */
  readonly stylesOpen: boolean
  readonly prompt: string
  readonly style: CoverArtStyle
  readonly round: number
  readonly variants: readonly CoverVariant[]
  readonly generating: boolean
  readonly picked: CoverVariant | null
  readonly chosen: CoverVariant | null
  readonly showBack: boolean
  readonly address: PostalAddress
  /** 0 = not started, 1..3 = print-prep steps done. */
  readonly renderStep: number
  readonly receipt: Extract<PrintOrderResult, { kind: 'placed' }> | null
  /** The placed order; a reply stamp is kept under it. */
  readonly orderId: string | null
  readonly orderFailed: boolean
  readonly ownCollage: CoverVariant | null
}

const initial: OrderedSnapshot = {
  attachMode: 'own', active: false, stage: 'preview', sheetOpen: false, readyTab: false, stylesOpen: false, prompt: '', style: 'watercolor',
  round: 0, variants: [], generating: false, picked: null, chosen: null, showBack: false, address: EMPTY_ADDRESS,
  renderStep: 0, receipt: null, orderId: null, orderFailed: false, ownCollage: null,
}

/** What the step shows as a whole; a change of it is a change of screen. */
const screenOf = (s: OrderedSnapshot): string => (s.attachMode === 'order' && s.active && s.chosen !== null ? s.stage : s.attachMode)

const wait = (ms: number) => new Promise<void>((resolve) => { setTimeout(resolve, ms) })

/**
 * Plain state holder (Android `OrderedPostcardState`) so the journey is
 * unit-testable without a DOM. One instance lives per Create draft; the React
 * side reads it with `useSyncExternalStore`.
 */
export class OrderedPostcardState {
  private state: OrderedSnapshot = initial
  private readonly listeners = new Set<() => void>()
  private readonly ready = readyCatalog()
  private submitting = 0

  /** `turn` shows a change of screen (tab, stage); everything else is told at once. */
  constructor(private readonly turn: (tell: () => void) => void = (tell) => tell()) {}

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  readonly getSnapshot = (): OrderedSnapshot => this.state

  private set(change: Partial<OrderedSnapshot>): void {
    const before = screenOf(this.state)
    this.state = { ...this.state, ...change }
    const tell = () => { for (const listener of [...this.listeners]) listener() }
    if (screenOf(this.state) === before) tell()
    else this.turn(tell)
  }

  /** "Your collage" first (when the design exists), then the curated covers. */
  get catalog(): readonly CoverVariant[] {
    return this.state.ownCollage ? [this.state.ownCollage, ...this.ready] : this.ready
  }

  /** Switching tabs never opens the cover sheet; it only changes what the step shows. */
  setMode(mode: AttachMode): void { this.set({ attachMode: mode, sheetOpen: false, stylesOpen: false, picked: null }) }

  /** Each arrival at the attach step starts on "your own card". */
  arrive(): void { this.set({ attachMode: 'own', active: false, sheetOpen: false, stylesOpen: false, picked: null }) }

  /** The real collage arrived (or changed, or was dropped); a pick or choice of it follows. */
  offerOwnCollage(variant: CoverVariant | null): void {
    const s = this.state
    const change: { -readonly [K in keyof OrderedSnapshot]?: OrderedSnapshot[K] } = { ownCollage: variant }
    if (isOwnCollage(s.picked)) change.picked = variant
    if (isOwnCollage(s.chosen) && s.stage !== 'rendering' && s.stage !== 'done') {
      change.chosen = variant
      if (variant === null) change.active = false
    }
    this.set(change)
  }

  openSheet(): void { this.set({ sheetOpen: true, stylesOpen: false, picked: null }) }
  closeSheet(): void { this.set({ sheetOpen: false, stylesOpen: false, picked: null }) }
  selectTab(ready: boolean): void { this.set({ readyTab: ready, stylesOpen: false, picked: null }) }
  setPrompt(prompt: string): void { this.set({ prompt: prompt.slice(0, 200) }) }
  setStyle(style: CoverArtStyle): void { this.set({ style }) }
  openStyles(): void { this.set({ stylesOpen: true }) }
  /** Back to the sheet's main view; the prompt, drafts and pick are as they were. */
  closeStyles(): void { this.set({ stylesOpen: false }) }
  pick(v: CoverVariant): void { this.set({ picked: v }) }
  setShowBack(showBack: boolean): void { this.set({ showBack }) }
  setAddress(change: Partial<PostalAddress>): void {
    const clipped = Object.fromEntries(Object.entries(change).map(([k, v]) => [k, (v ?? '').slice(0, 80)]))
    this.set({ address: { ...this.state.address, ...clipped } })
  }
  toAddress(): void { this.set({ stage: 'address' }) }
  toReview(): void { if (addressComplete(this.state.address)) this.set({ stage: 'review' }) }

  async generate(delayMs = 0): Promise<void> {
    const { prompt, style, round } = this.state
    if (prompt.trim() === '' || this.state.generating) return
    this.set({ generating: true, picked: null })
    try {
      await wait(delayMs)
      this.set({ variants: generatePreviews(prompt.trim(), style, round), round: round + 1 })
    } finally {
      this.set({ generating: false })
    }
  }

  /** Confirms the pick (or `v`) as the cover and enters the preview screen. */
  choose(v: CoverVariant | null = this.state.picked): void {
    if (v === null) return
    this.set({ chosen: v, sheetOpen: false, picked: null, showBack: false, active: true, stage: 'preview' })
  }

  /** One step back; false when the flow itself is left (back to the tab). */
  back(): boolean {
    switch (this.state.stage) {
      case 'preview': this.set({ active: false }); return false
      case 'address': this.set({ stage: 'preview' }); return true
      case 'review': this.set({ stage: 'address' }); return true
      default: return true
    }
  }

  async submit(billing: PostcardBilling | null, stepDelayMs = 0): Promise<void> {
    const v = this.state.chosen
    if (v === null || this.state.stage === 'rendering') return
    const run = ++this.submitting
    this.set({ orderFailed: false, renderStep: 0, stage: 'rendering' })
    await wait(stepDelayMs)
    if (run !== this.submitting) return
    this.set({ renderStep: 1 })
    await wait(stepDelayMs)
    if (run !== this.submitting) return
    this.set({ renderStep: 2 })
    await wait(stepDelayMs)
    const a = this.state.address
    const orderId = crypto.randomUUID()
    const placed = billing === null ? null : await billing.placePrintOrder({
      orderId, coverId: v.id, recipientName: a.name, street: a.street, city: a.city, postalCode: a.postalCode, country: a.country,
    })
    if (run !== this.submitting) return
    if (placed?.kind === 'failed') { this.set({ orderFailed: true, stage: 'review' }); return }
    this.set({ receipt: placed, orderId, renderStep: 3 })
    await wait(stepDelayMs)
    if (run !== this.submitting) return
    this.set({ stage: 'done' })
  }

  /** A new draft: everything back to the start (any running submit is abandoned). */
  reset(): void {
    this.submitting += 1
    this.set({ ...initial, ownCollage: this.state.ownCollage })
  }
}
