import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type RefObject } from 'react'
import { useTypewriter } from './typewriter'
import type { Language, MessageKey } from '../i18n/catalog'
import { OWN_CARD_TRIAL_SENDS, SINGLE_POSTCARD_PRICE, type PostcardBilling, type PostcardEntitlements } from '../billing/postcardBilling'
import { Sheet } from '../ui/Sheet'
import { Icon } from '../ui/Primitives'
import { haptics } from '../ui/haptics'
import { fill, plural } from './copy'
import { COVER_ART_STYLES, isOwnCollage, type CoverArtStyle, type CoverVariant } from './coverArt'
import { coverSvg } from './coverSvg'
import { StyleArt } from './StyleArt'
import { addressComplete, postmarkLine, type OrderedPostcardState, type OrderedSnapshot, type PostalAddress } from './orderedState'
import { PrintedCounterSheet } from './PrintedCounterSheet'
import { ReplyStampCard } from './ReplyStamp'
import { LogoStamp } from './stampArt'
import type { PostcardBackStamp } from '../collage/postcardBackStamp'
import './orderedFlow.css'

type T = (key: MessageKey) => string

const STEP_DELAY_MS = 650
const DRAFT_DELAY_MS = 450

const STYLE_LABEL: Record<CoverArtStyle, MessageKey> = {
  watercolor: 'orderedStyleWatercolor', risograph: 'orderedStyleRisograph', film: 'orderedStyleFilm', linocut: 'orderedStyleLinocut', pastel: 'orderedStylePastel',
}

const STYLE_MOOD: Record<CoverArtStyle, MessageKey> = {
  watercolor: 'orderedMoodWatercolor', risograph: 'orderedMoodRisograph', film: 'orderedMoodFilm', linocut: 'orderedMoodLinocut', pastel: 'orderedMoodPastel',
}

/** The tapped style shows its mark this long before the list gives way to the sheet. */
const STYLE_PICK_MS = 220

const LAB_FALLBACK: PostcardEntitlements = { ownCardTrialRemaining: OWN_CARD_TRIAL_SENDS, fullVersion: false, printedBalance: 0 }
const noop = () => () => {}

function useEntitlements(billing: PostcardBilling | null): PostcardEntitlements | null {
  const value = useSyncExternalStore(billing?.subscribe ?? noop, billing?.getSnapshot ?? (() => LAB_FALLBACK), billing?.getSnapshot ?? (() => LAB_FALLBACK))
  return billing ? value : null
}

/**
 * A cover's front. The own collage is portrait, so it is fitted whole on the
 * landscape card (its note and band are never cut); generated art fills it.
 */
export function CoverImage({ v, className }: { v: CoverVariant; className?: string }) {
  const svg = useMemo(() => (v.imageUrl ? null : coverSvg(v)), [v])
  return <span className={`cover-image${v.imageUrl ? ' is-own' : ''}${className ? ` ${className}` : ''}`} data-testid={`ordered_cover_image_${v.id}`}>
    {v.imageUrl ? <img src={v.imageUrl} alt="" /> : <span className="cover-art" dangerouslySetInnerHTML={{ __html: svg ?? '' }} />}
  </span>
}

/** Tab 2 body: a calm explanation and a status line. The empty cover and "choose a cover" open the cover sheet. */
export function OrderIntro({ printedBalance, cover, onPickCover, t, language }: {
  printedBalance: number; cover: CoverVariant | null; onPickCover: () => void; t: T; language: Language
}) {
  return <div className="order-intro" data-testid="order_intro">
    <button type="button" className={`order-cover-frame${cover ? ' has-cover' : ''}`} data-testid="order_cover_frame" aria-haspopup="dialog" onClick={onPickCover}>
      {cover ? <CoverImage v={cover} /> : <span>{t('orderedCoverPlaceholder')}</span>}
    </button>
    <p className="order-explain" data-testid="order_intro_explain">{t('orderedOrderExplain')}</p>
    <p className={`order-status${printedBalance >= 1 ? ' has-balance' : ''}`} data-testid="order_intro_status">
      {printedBalance >= 1 ? <LogoStamp /> : <Icon name="postcard" />}<span>{printedBalance >= 1 ? plural(t, language, 'orderedOrderStatusBalance', printedBalance) : t('orderedOrderStatusNone')}</span>
    </p>
    <ul className="order-facts">
      {(['orderedFactSize', 'orderedFactTransit', 'orderedFactAddress'] as const).map((key) => <li key={key}>{t(key)}</li>)}
    </ul>
    <button type="button" className="primary order-pick" data-testid="order_pick_cover" onClick={onPickCover}>{t('orderedPickCover')}</button>
  </div>
}

function CoverGrid({ items, picked, onPick, t }: { items: readonly CoverVariant[]; picked: CoverVariant | null; onPick: (v: CoverVariant) => void; t: T }) {
  return <div className="cover-grid" role="radiogroup">
    {items.map((v) => {
      const on = picked?.id === v.id
      const own = isOwnCollage(v)
      return <button key={v.id} type="button" role="radio" aria-checked={on} className={`cover-option${on ? ' is-picked' : ''}`}
        aria-label={own ? t('orderedOwnCollage') : undefined}
        data-testid={own ? 'ordered_own_collage' : `ordered_option_${v.id}`} onClick={() => { if (!on) haptics.tick(); onPick(v) }}>
        <CoverImage v={v} />
        {own ? <span className="cover-own-label">{t('orderedOwnCollage')}</span> : null}
        {on ? <span className="cover-check" aria-hidden="true"><Icon name="check" /></span> : null}
      </button>
    })}
  </div>
}

const IDEA_KEYS: readonly MessageKey[] = ['orderedPromptIdea1', 'orderedPromptIdea2', 'orderedPromptIdea3', 'orderedPromptIdea4', 'orderedPromptIdea5']

/** The prompt, with example ideas typed out while it is empty and untouched. */
function PromptInput({ value, onChange, t }: { value: string; onChange: (value: string) => void; t: T }) {
  const [focused, setFocused] = useState(false)
  const hint = useTypewriter(IDEA_KEYS.map((key) => t(key)), value === '' && !focused)
  return <textarea data-testid="ordered_prompt" rows={3} maxLength={200} value={value} placeholder={hint}
    onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} onChange={(event) => onChange(event.target.value)} />
}

/** The chosen style as one row; it opens the list of styles in the same sheet. */
function StyleRow({ style, refocus, onOpen, t }: { style: CoverArtStyle; refocus: RefObject<boolean>; onOpen: () => void; t: T }) {
  const row = useRef<HTMLButtonElement>(null)
  // Coming back from the list, the reader is where they left.
  useEffect(() => {
    if (refocus.current) row.current?.focus()
    refocus.current = false
  }, [refocus])
  return <div className="cover-style">
    <span className="cover-style-label" id="cover-style-label">{t('orderedStyleLabel')}</span>
    <button ref={row} type="button" className="style-row" data-testid="ordered_style_row" data-style={style}
      aria-describedby="cover-style-label" onClick={onOpen}>
      <StyleArt style={style} />
      <span className="style-words"><span data-testid="ordered_style_name">{t(STYLE_LABEL[style])}</span><small>{t(STYLE_MOOD[style])}</small></span>
      <Icon name="next" />
    </button>
  </div>
}

/** Every art style with its picture and mood; a tap chooses it and returns to the sheet. */
function StylePicker({ selected, onSelect, onDone, t }: { selected: CoverArtStyle; onSelect: (s: CoverArtStyle) => void; onDone: () => void; t: T }) {
  const list = useRef<HTMLDivElement>(null)
  const leaving = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => {
    list.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus()
    return () => clearTimeout(leaving.current)
  }, [])
  return <div ref={list} className="style-list" role="radiogroup" aria-label={t('orderedStylesTitle')} data-testid="ordered_styles">
    {COVER_ART_STYLES.map((s) => <button key={s} type="button" role="radio" aria-checked={selected === s} className="style-option" data-testid={`ordered_style_${s}`}
      onClick={() => { if (selected !== s) haptics.tick(); onSelect(s); clearTimeout(leaving.current); leaving.current = setTimeout(onDone, STYLE_PICK_MS) }}>
      <span className="style-option-art"><StyleArt style={s} />{selected === s ? <span className="cover-check" aria-hidden="true"><Icon name="check" /></span> : null}</span>
      <span className="style-words"><span>{t(STYLE_LABEL[s])}</span><small>{t(STYLE_MOOD[s])}</small></span>
    </button>)}
  </div>
}

/** Cover sheet: "describe" (4 drafts per round) and "ready-made" (your collage + curated). */
export function CoverPickerSheet({ state, snap, t }: { state: OrderedPostcardState; snap: OrderedSnapshot; t: T }) {
  const picked = snap.picked
  const generate = () => { void state.generate(DRAFT_DELAY_MS) }
  // True once the list of styles was shown: the main view then arrives as a return, not as a new sheet.
  const [returning, setReturning] = useState(false)
  const refocus = useRef(false)
  const openStyles = () => { setReturning(true); refocus.current = true; state.openStyles() }
  const closeStyles = () => state.closeStyles()
  if (snap.stylesOpen) return <Sheet key="sheet" title={t('orderedStylesTitle')} closeLabel={t('orderedSheetClose')} testId="ordered_sheet" steady onClose={() => state.closeSheet()}
    back={{ label: t('orderedStylesBack'), onBack: closeStyles, testId: 'ordered_styles_back' }}>
    <div key="styles" className="cover-sheet cover-view is-forward">
      <StylePicker selected={snap.style} onSelect={(s) => state.setStyle(s)} onDone={closeStyles} t={t} />
    </div>
  </Sheet>
  return <Sheet key="sheet" title={t('orderedSheetTitle')} closeLabel={t('orderedSheetClose')} testId="ordered_sheet" steady onClose={() => state.closeSheet()}>
    <div key="main" className={`cover-sheet${returning ? ' cover-view is-back' : ''}`}>
      <div className="sound-tabs cover-tabs" role="tablist" aria-label={t('orderedSheetTitle')}>
        {([false, true] as const).map((ready) => <button key={String(ready)} type="button" role="tab" aria-selected={snap.readyTab === ready}
          data-testid={ready ? 'ordered_tab_ready' : 'ordered_tab_prompt'} onClick={() => state.selectTab(ready)}>{t(ready ? 'orderedTabReady' : 'orderedTabPrompt')}</button>)}
      </div>
      {!snap.readyTab ? <div className="cover-describe">
        {snap.generating ? <div className="cover-generating" role="status"><span className="cover-spinner" /></div>
          : snap.variants.length > 0 ? <CoverGrid items={snap.variants} picked={picked} onPick={(v) => state.pick(v)} t={t} /> : null}
        <label className="cover-prompt">
          <span>{t('orderedPromptLabel')}</span>
          <PromptInput value={snap.prompt} onChange={(value) => state.setPrompt(value)} t={t} />
        </label>
        <StyleRow style={snap.style} refocus={refocus} onOpen={openStyles} t={t} />
      </div> : <div className="cover-ready">
        <p className="field-hint">{t('orderedReadyHint')}</p>
        <CoverGrid items={state.catalog} picked={picked} onPick={(v) => state.pick(v)} t={t} />
      </div>}
    </div>
    <div className="sheet-actions cover-actions">
      {!snap.readyTab && snap.variants.length === 0 && picked === null
        ? <button type="button" className="primary" data-testid="ordered_generate" disabled={snap.prompt.trim() === '' || snap.generating} onClick={generate}>{t('orderedGenerate')}</button>
        : <>
          <button type="button" className="primary" data-testid="ordered_choose" disabled={picked === null} onClick={() => state.choose()}>{t(picked !== null ? 'orderedChoose' : 'orderedPickVariant')}</button>
          {!snap.readyTab ? <button type="button" className="quiet" data-testid="ordered_regenerate" disabled={snap.prompt.trim() === '' || snap.generating} onClick={generate}>{t('orderedRegenerate')}</button> : null}
        </>}
    </div>
  </Sheet>
}

/** White cardstock back: message and wordmark left, postmark and address right. */
function PhysicalBack({ postmark, address, t }: { postmark: string | null; address: PostalAddress; t: T }) {
  return <div className="physical-back" data-testid="ordered_physical_back">
    <div className="physical-back-left"><span>{t('orderedBackMessage')}</span><span className="physical-back-mark">remanence</span></div>
    <div className="physical-back-right">
      <div className="physical-back-top"><span data-testid="ordered_back_postmark">{postmark ?? t('orderedPostmarkEmpty')}</span><span className="physical-back-stamp" /></div>
      <div className="physical-back-address">
        {addressComplete(address) ? <>
          <span>{address.name}</span><span>{address.street}</span><span>{`${address.postalCode} ${address.city}`}</span><span>{address.country}</span>
        </> : <><i /><i /><i /></>}
      </div>
    </div>
  </div>
}

function PreviewStep({ state, snap, postmark, t }: { state: OrderedPostcardState; snap: OrderedSnapshot; postmark: string | null; t: T }) {
  const cover = snap.chosen
  if (!cover) return null
  return <div className="ordered-step" data-testid="ordered_preview">
    <h2>{t('orderedPreviewTitle')}</h2>
    <button type="button" className={`ordered-flip${snap.showBack ? ' is-back' : ''}`} data-testid="ordered_flip_card"
      aria-label={t('orderedFlipHint')} onClick={() => { haptics.cardFlip(); state.setShowBack(!snap.showBack) }}>
      <span className="ordered-flip-inner">
        <span className="ordered-face ordered-face-front" aria-hidden={snap.showBack}><CoverImage v={cover} /></span>
        <span className="ordered-face ordered-face-back" aria-hidden={!snap.showBack}><PhysicalBack postmark={postmark} address={snap.address} t={t} /></span>
      </span>
    </button>
    <div className="sound-tabs ordered-faces" role="tablist" aria-label={t('orderedFlipHint')}>
      {([false, true] as const).map((back) => <button key={String(back)} type="button" role="tab" aria-selected={snap.showBack === back}
        data-testid={back ? 'ordered_face_back' : 'ordered_face_front'} onClick={() => { if (snap.showBack !== back) haptics.cardFlip(); state.setShowBack(back) }}>{t(back ? 'orderedPreviewBack' : 'orderedPreviewFront')}</button>)}
    </div>
    <p className="ordered-hint">{t('orderedFlipHint')}</p>
    <ul className="order-facts"><li>{t('orderedFactSize')}</li></ul>
    <p className="ordered-hint">{t('orderedPreviewInside')}</p>
    <div className="ordered-actions">
      <button type="button" className="primary" data-testid="ordered_next_address" onClick={() => state.toAddress()}>{t('orderedNextAddress')}<Icon name="arrow" /></button>
      <button type="button" className="quiet" data-testid="ordered_other_cover" onClick={() => state.openSheet()}>{t('orderedOtherCover')}</button>
    </div>
  </div>
}

function AddressStep({ state, snap, t }: { state: OrderedPostcardState; snap: OrderedSnapshot; t: T }) {
  const a = snap.address
  const field = (key: keyof PostalAddress, label: MessageKey, tag: string, autoComplete: string) => <label className="ordered-field">
    <span>{t(label)}</span>
    <input data-testid={tag} value={a[key]} maxLength={80} autoComplete={autoComplete} onChange={(event) => state.setAddress({ [key]: event.target.value })} />
  </label>
  return <form className="ordered-step" data-testid="ordered_address" onSubmit={(event) => { event.preventDefault(); state.toReview() }}>
    <h2>{t('orderedAddressTitle')}</h2>
    <p className="ordered-lede">{t('orderedAddressLede')}</p>
    {field('name', 'orderedAddressName', 'ordered_addr_name', 'name')}
    {field('street', 'orderedAddressStreet', 'ordered_addr_street', 'street-address')}
    <div className="ordered-field-row">
      {field('postalCode', 'orderedAddressPostal', 'ordered_addr_postal', 'postal-code')}
      {field('city', 'orderedAddressCity', 'ordered_addr_city', 'address-level2')}
    </div>
    {field('country', 'orderedAddressCountry', 'ordered_addr_country', 'country-name')}
    <div className="ordered-actions">
      <button type="submit" className="primary" data-testid="ordered_to_review" disabled={!addressComplete(a)}>{t('orderedReviewCta')}</button>
    </div>
  </form>
}

function ReviewStep({ state, snap, billing, recipientLabel, onTopUp, t }: {
  state: OrderedPostcardState; snap: OrderedSnapshot; billing: PostcardBilling | null; recipientLabel: string | null; onTopUp: () => void; t: T
}) {
  const ent = useEntitlements(billing) ?? LAB_FALLBACK
  // A real stamp cannot pay for a print until the server has a debit for it.
  const fromBalance = ent.printedBalance >= 1 && !ent.serverStamps
  const lab = billing?.isLab !== false
  const row = (label: string, value: React.ReactNode, tag?: string) => <div className="ledger-row" data-testid={tag}><dt>{label}</dt><dd>{value}</dd></div>
  return <div className="ordered-step" data-testid="ordered_review">
    <h2>{t('orderedReviewTitle')}</h2>
    <dl className="ledger">
      {row(t('orderedReviewCover'), snap.chosen ? <CoverImage v={snap.chosen} className="ledger-thumb" /> : null)}
      {row(t('orderedReviewAddress'), `${snap.address.name}, ${snap.address.city}`)}
      {row(t('orderedReviewTransit'), t('orderedReviewTransitValue'))}
    </dl>
    <dl className="ledger" data-testid="ordered_ledger">
      {row(recipientLabel ? `${t('orderedReviewCard')} · ${recipientLabel}` : t('orderedReviewCard'), fromBalance ? t('orderedReviewFromBalance') : SINGLE_POSTCARD_PRICE, 'ordered_ledger_card')}
      {fromBalance ? row(t('orderedReviewSpend'), fill(t('orderedReviewSpendValue'), { n: ent.printedBalance - 1 }), 'ordered_ledger_spend') : null}
      {row(t('orderedReviewPay'), fromBalance ? t('orderedReviewPayNone') : SINGLE_POSTCARD_PRICE, 'ordered_ledger_pay')}
    </dl>
    {!fromBalance ? <div className="ordered-review-note">
      {lab ? <span>{t('orderedReviewPayLab')}</span> : <span />}
      {billing ? <button type="button" className="quiet" data-testid="ordered_topup" onClick={onTopUp}>{t('orderedReviewTopup')}</button> : null}
    </div> : null}
    <div className="ordered-actions">
      <button type="button" className="primary" data-testid="ordered_submit" onClick={() => { void state.submit(billing, STEP_DELAY_MS).then(() => { if (state.getSnapshot().stage === 'done') haptics.stampPress() }) }}>
        {t('orderedSubmit')}{fromBalance ? '' : ` · ${SINGLE_POSTCARD_PRICE}`}
      </button>
    </div>
  </div>
}

function RenderingStep({ snap, t }: { snap: OrderedSnapshot; t: T }) {
  return <div className="ordered-step ordered-rendering" data-testid="ordered_rendering">
    <h2>{t('orderedRenderingTitle')}</h2>
    <p className="ordered-lede">{t('orderedRenderingLede')}</p>
    <ol className="render-steps" aria-live="polite">
      {(['orderedRenderingStepRedraw', 'orderedRenderingStepCheck', 'orderedRenderingStepPrint'] as const).map((key, i) => {
        const done = i < snap.renderStep
        const now = i === snap.renderStep
        return <li key={key} className={done ? 'is-done' : now ? 'is-now' : undefined} aria-current={now ? 'step' : undefined}>
          <span className="render-mark" aria-hidden="true">{done ? <Icon name="check" /> : now ? <span className="cover-spinner" /> : null}</span>{t(key)}
        </li>
      })}
    </ol>
  </div>
}

function DoneStep({ snap, billing, senderLabel, recipientLabel, onGetStamps, onHome, t }: {
  snap: OrderedSnapshot; billing: PostcardBilling | null; senderLabel: string | null; recipientLabel: string | null; onGetStamps: () => void; onHome: () => void; t: T
}) {
  const ent = useEntitlements(billing)
  const lines: [string, string][] = []
  if (snap.receipt?.paidFromBalance) lines.push([fill(t('orderedDoneSpent'), { n: snap.receipt.entitlements.printedBalance }), 'ordered_done_spent'])
  if (ent && !ent.fullVersion) lines.push([ent.ownCardTrialRemaining > 0
    ? fill(t('orderedDoneTrialUntouched'), { n: ent.ownCardTrialRemaining, total: OWN_CARD_TRIAL_SENDS })
    : t('orderedDoneTrialSeparate'), 'ordered_done_trial'])
  if (billing?.isLab !== false) lines.push([t('orderedDoneLab'), 'ordered_lab_badge'])
  return <div className="ordered-step ordered-done" data-testid="ordered_done">
    {snap.chosen ? <CoverImage v={snap.chosen} className="ordered-done-card" /> : null}
    <p className="ordered-kicker">{t('orderedDoneKicker')}</p>
    <h2>{t('orderedDoneTitle')}</h2>
    <p className="ordered-lede">{t('orderedDoneBody')}</p>
    <div className="ordered-done-lines">{lines.map(([text, tag]) => <p key={tag} data-testid={tag}>{text}</p>)}</div>
    {billing && snap.orderId ? <ReplyStampCard billing={billing} sendId={snap.orderId} from={senderLabel} recipient={recipientLabel} onEmpty={onGetStamps} t={t} /> : null}
    <div className="ordered-actions">
      <button type="button" className="primary" data-testid="ordered_home" onClick={onHome}>{t('orderedHome')}</button>
    </div>
  </div>
}

/**
 * The "order delivery" tab (lazy chunk): the intro until a cover is chosen,
 * then preview → address → review → print prep → done. The cover sheet opens
 * from the empty cover, "choose a cover" and "another cover".
 */
export function OrderedTab({ state, billing, backStamp, senderLabel = null, recipientLabel, onHome, t, language }: {
  state: OrderedPostcardState
  billing: PostcardBilling | null
  backStamp: PostcardBackStamp | null
  /** The signed-in sender's "@name", written on a reply stamp. */
  senderLabel?: string | null
  recipientLabel: string | null
  onHome: () => void
  t: T
  language: Language
}) {
  const snap = useSyncExternalStore(state.subscribe, state.getSnapshot, state.getSnapshot)
  const ent = useEntitlements(billing)
  const [counterOpen, setCounterOpen] = useState(false)
  const postmark = postmarkLine(backStamp)
  const inFlow = snap.active && snap.chosen !== null
  return <>
    {!inFlow ? <OrderIntro printedBalance={ent?.serverStamps ? 0 : ent?.printedBalance ?? 0} cover={null} onPickCover={() => state.openSheet()} t={t} language={language} />
      : <div className="ordered-flow" data-testid="ordered_flow">
        {snap.stage !== 'rendering' && snap.stage !== 'done' ? <div className="ordered-top">
          <button type="button" className="quiet ordered-back" data-testid="ordered_back" onClick={() => state.back()}><Icon name="back" />{t('orderedFlowBack')}</button>
          <p className="ordered-kicker">{recipientLabel ? fill(t('orderedPreviewKicker'), { name: recipientLabel }) : t('orderedPreviewKickerPlain')}</p>
        </div> : null}
        {snap.stage === 'preview' ? <PreviewStep state={state} snap={snap} postmark={postmark} t={t} /> : null}
        {snap.stage === 'address' ? <AddressStep state={state} snap={snap} t={t} /> : null}
        {snap.stage === 'review' ? <ReviewStep state={state} snap={snap} billing={billing} recipientLabel={recipientLabel} onTopUp={() => setCounterOpen(true)} t={t} /> : null}
        {snap.stage === 'rendering' ? <RenderingStep snap={snap} t={t} /> : null}
        {snap.stage === 'done' ? <DoneStep snap={snap} billing={billing} senderLabel={senderLabel} recipientLabel={recipientLabel} onGetStamps={() => setCounterOpen(true)} onHome={onHome} t={t} /> : null}
      </div>}
    {snap.sheetOpen ? <CoverPickerSheet state={state} snap={snap} t={t} /> : null}
    {counterOpen && billing ? <PrintedCounterSheet billing={billing} t={t} language={language} onClose={() => setCounterOpen(false)} /> : null}
  </>
}

export default OrderedTab
