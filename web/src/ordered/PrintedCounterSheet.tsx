import { useState, useSyncExternalStore } from 'react'
import type { Language, MessageKey } from '../i18n/catalog'
import { PRINTED_PACKS, type PostcardBilling, type PromoResult } from '../billing/postcardBilling'
import { Sheet } from '../ui/Sheet'
import { Icon } from '../ui/Primitives'
import { fill, plural } from './copy'
import './orderedFlow.css'

type T = (key: MessageKey) => string

const PROMO_MESSAGE: Record<PromoResult['kind'], MessageKey> = {
  applied: 'orderedPromoOk', 'already-used': 'orderedPromoUsed', unknown: 'orderedPromoUnknown', empty: 'orderedPromoEmpty',
}

/**
 * Counter sheet body (Android `PrintedCounterSheetContent`). Everything acts
 * through `billing`; in the lab a pack tap credits at once. The promo row is
 * always open (no accordion), and there is no gift-a-card row.
 */
export function PrintedCounterContent({ billing, t, language }: { billing: PostcardBilling; t: T; language: Language }) {
  const ent = useSyncExternalStore(billing.subscribe, billing.getSnapshot, billing.getSnapshot)
  const [promo, setPromo] = useState('')
  const [promoResult, setPromoResult] = useState<PromoResult['kind'] | null>(null)
  const [added, setAdded] = useState<number | null>(null)

  async function applyPromo() {
    const result = await billing.redeemPromo(promo)
    if (result.kind === 'applied') setPromo('')
    setPromoResult(result.kind)
  }

  const message = promoResult !== null ? t(PROMO_MESSAGE[promoResult]) : t(billing.isLab ? 'orderedPromoLabHint' : 'orderedPromoHint')
  return <div className="counter-sheet" data-testid="counter_sheet_content">
    <p className="counter-explain">{t('orderedCounterExplain')}</p>
    <p className="counter-balance" data-testid="counter_balance"><Icon name="postcard" /><span>{plural(t, language, 'orderedCounterBalance', ent.printedBalance)}</span></p>
    <p className="counter-separate" data-testid="counter_separate_note">{t('orderedCounterSeparate')}</p>
    {added !== null ? <p className="counter-flash" role="status" data-testid="counter_flash">{fill(t('orderedCounterAdded'), { n: added })}</p> : null}
    <div className="counter-packs">
      {PRINTED_PACKS.map((pack) => {
        const cards = plural(t, language, 'orderedPostcards', pack.count)
        const each = pack.count === 3 ? t('orderedPackEach3') : pack.count === 5 ? t('orderedPackEach5') : null
        return <button key={pack.count} type="button" className="counter-pack" data-testid={`counter_pack_${pack.count}`} aria-label={`${fill(t('orderedPackAdd'), { cards })} · ${pack.priceLabel}`}
          onClick={() => { void billing.buyPrintedPack(pack).then((r) => { if (r.kind === 'granted') setAdded(pack.count) }) }}>
          <span className="counter-pack-words"><span>{cards}</span>{each ? <small>{each}</small> : null}</span>
          <span className="counter-pack-price">{pack.priceLabel}</span>
          <span className="printed-pill-plus" aria-hidden="true">+</span>
        </button>
      })}
    </div>
    <form className="counter-promo" onSubmit={(event) => { event.preventDefault(); void applyPromo() }}>
      <label htmlFor="counter-promo-field">{t('orderedPromoLabel')}</label>
      <div className="counter-promo-row">
        <input id="counter-promo-field" data-testid="counter_promo_field" value={promo} maxLength={32} autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false}
          aria-describedby="counter-promo-message" onChange={(event) => { setPromo(event.target.value.slice(0, 32)); setPromoResult(null) }} />
        <button type="submit" data-testid="counter_promo_apply">{t('orderedPromoApply')}</button>
      </div>
      <p id="counter-promo-message" className={`counter-promo-message${promoResult === 'applied' ? ' is-ok' : promoResult !== null ? ' is-error' : ''}`}
        role={promoResult !== null ? 'status' : undefined} data-testid="counter_promo_message">{message}</p>
    </form>
    {billing.isLab ? <p className="counter-lab-note" data-testid="counter_lab_note">{t('orderedCounterLabNote')}</p> : null}
  </div>
}

export function PrintedCounterSheet({ billing, onClose, t, language }: { billing: PostcardBilling; onClose: () => void; t: T; language: Language }) {
  return <Sheet title={t('orderedCounterTitle')} closeLabel={t('orderedSheetClose')} testId="counter_sheet" onClose={onClose}>
    <PrintedCounterContent billing={billing} t={t} language={language} />
  </Sheet>
}

export default PrintedCounterSheet
