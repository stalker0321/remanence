import { useEffect, useState, useSyncExternalStore } from 'react'
import type { Language, MessageKey } from '../i18n/catalog'
import { PRINTED_PACKS, priceText, type PostcardBilling, type PromoResult } from '../billing/postcardBilling'
import { Sheet } from '../ui/Sheet'
import { haptics } from '../ui/haptics'
import { fill, plural } from './copy'
import { BigStamp, LogoStamp, StampSlot } from './stampArt'
import './orderedFlow.css'

type T = (key: MessageKey) => string

const PROMO_MESSAGE: Record<PromoResult['kind'], MessageKey> = {
  applied: 'orderedPromoOk', 'already-used': 'orderedPromoUsed', unknown: 'orderedPromoUnknown', empty: 'orderedPromoEmpty',
  'rate-limited': 'giftRateLimited', offline: 'recipientUnreached',
}

/** The booklet draws at most this many stamps; the rest are a number. */
const DRAWN_STAMPS = 10

/** The rule in one picture: a stamp, and the printed card it becomes. */
function RulePicture({ word }: { word: string }) {
  return <span className="stamp-rule-art" aria-hidden="true">
    <BigStamp word={word} />
    <span>=</span>
    <svg viewBox="0 0 82 58">
      <g transform="rotate(-5 31 21)"><rect width="62" height="43" rx="2" fill="#fff" /><rect x="2.5" y="2.500" width="57" height="38" fill="#dcd9ee" /><path d="M2.500 33 20 18l12 11 8-7 19.500 15v3.500h-57z" fill="#535e94" /><circle cx="46" cy="13" r="5" fill="#f0bd74" /></g>
      <g transform="translate(20 15) rotate(3 31 21)"><rect width="62" height="43" rx="2" fill="#fdfbf4" stroke="#33395126" strokeWidth=".6" /><path d="M33 7v29" stroke="#33395140" strokeWidth=".8" /><path d="M6 12h20M6 17h22M6 22h17M38 24h18M38 29h18M38 34h11" stroke="#8d92ad" strokeWidth="1.100" /><rect x="47" y="5" width="10" height="13" fill="#535e94" /></g>
    </svg>
  </span>
}

/**
 * Stamp booklet body (Android `PrintedCounterSheetContent`). Everything acts
 * through `billing`; in the lab a pack tap adds its stamps at once. Real stamps
 * have no checkout yet, so their booklet offers no packs. The promo row is
 * always open (no accordion).
 */
export function PrintedCounterContent({ billing, t, language }: { billing: PostcardBilling; t: T; language: Language }) {
  const ent = useSyncExternalStore(billing.subscribe, billing.getSnapshot, billing.getSnapshot)
  const [promo, setPromo] = useState('')
  const [promoResult, setPromoResult] = useState<PromoResult | null>(null)
  const [applying, setApplying] = useState(false)
  const [added, setAdded] = useState<number | null>(null)

  useEffect(() => { void billing.refresh() }, [billing])

  async function applyPromo() {
    if (applying) return
    setApplying(true)
    const result = await billing.redeemPromo(promo)
    setApplying(false)
    if (result.kind === 'applied') { haptics.tick(); setPromo('') }
    setPromoResult(result)
  }

  const lab = billing.isLab && !ent.serverStamps
  const message = promoResult === null ? t(lab ? 'orderedPromoLabHint' : 'orderedPromoHint')
    : promoResult.kind === 'applied' && promoResult.credited !== 1 ? fill(t('orderedCounterAdded'), { n: promoResult.credited }) : t(PROMO_MESSAGE[promoResult.kind])
  const have = ent.printedBalance
  const drawn = Math.min(have, DRAWN_STAMPS)
  const cells = Math.max(5, Math.ceil(drawn / 5) * 5)
  return <div className="counter-sheet" data-testid="counter_sheet_content">
    <p className="counter-explain">{t('orderedCounterExplain')}</p>
    <div className="stamp-rule"><RulePicture word={t('orderedStampWord')} /><p data-testid="counter_rule">{t('orderedRule')}</p></div>
    <div className="booklet">
      <div className="booklet-head"><span>{t('orderedBookletTitle')}</span>
        <span data-testid="counter_balance">{have > 0 ? plural(t, language, 'orderedCounterBalance', have) : t('orderedBookletEmpty')}</span></div>
      <div className="booklet-page">
        {Array.from({ length: cells }, (_, i) => i < drawn ? <span key={`s${i}`} className="booklet-stamp"><BigStamp word={t('orderedStampWord')} /></span> : <span key={`e${i}`}><StampSlot /></span>)}
        {have > drawn ? <small>{fill(t('orderedBookletMore'), { n: have - drawn })}</small> : null}
      </div>
      {ent.serverStamps ? null : PRINTED_PACKS.map((pack) => {
        const stamps = plural(t, language, 'orderedPostcards', pack.count)
        const price = priceText(language, pack.cents)
        const each = pack.count > 1 ? fill(t('orderedPackEach'), { price: priceText(language, pack.cents / pack.count) }) : null
        return <button key={pack.count} type="button" className="booklet-pack" data-testid={`counter_pack_${pack.count}`} aria-label={`${fill(t('orderedPackAdd'), { cards: stamps })} · ${price}`}
          onClick={() => { void billing.buyPrintedPack(pack).then((r) => { if (r.kind === 'granted') { haptics.tick(); setAdded(pack.count) } }) }}>
          <span className={`booklet-pack-art${pack.count > 5 ? ' is-two-rows' : ''}`}>{Array.from({ length: pack.count }, (_, i) => <LogoStamp key={i} />)}</span>
          <span className="booklet-pack-words"><span>{stamps}</span><small>{plural(t, language, 'orderedPrintedCards', pack.count)}</small>{each ? <small>{each}</small> : null}</span>
          <span className="booklet-pack-price">{price}</span>
        </button>
      })}
    </div>
    {added !== null ? <p className="counter-flash" role="status" data-testid="counter_flash">{fill(t('orderedCounterAdded'), { n: added })}</p> : null}
    <form className="counter-promo" onSubmit={(event) => { event.preventDefault(); void applyPromo() }}>
      <label htmlFor="counter-promo-field">{t('orderedPromoLabel')}</label>
      <div className="counter-promo-row">
        <input id="counter-promo-field" data-testid="counter_promo_field" value={promo} maxLength={32} autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false}
          aria-describedby="counter-promo-message" onChange={(event) => { setPromo(event.target.value.slice(0, 32)); setPromoResult(null) }} />
        <button type="submit" data-testid="counter_promo_apply" disabled={applying}>{t('orderedPromoApply')}</button>
      </div>
      <p id="counter-promo-message" className={`counter-promo-message${promoResult?.kind === 'applied' ? ' is-ok' : promoResult !== null ? ' is-error' : ''}`}
        role={promoResult !== null ? 'status' : undefined} data-testid="counter_promo_message">{message}</p>
    </form>
    <p className="counter-separate" data-testid="counter_separate_note">{t('orderedCounterSeparate')}</p>
    {lab ? <p className="counter-lab-note" data-testid="counter_lab_note">{t('orderedCounterLabNote')}</p> : null}
  </div>
}

export function PrintedCounterSheet({ billing, onClose, t, language }: { billing: PostcardBilling; onClose: () => void; t: T; language: Language }) {
  return <Sheet title={t('orderedCounterTitle')} closeLabel={t('orderedSheetClose')} testId="counter_sheet" onClose={onClose}>
    <PrintedCounterContent billing={billing} t={t} language={language} />
  </Sheet>
}

export default PrintedCounterSheet
