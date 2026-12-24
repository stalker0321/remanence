import { useState } from 'react'
import type { Language, MessageKey } from '../i18n/catalog'
import { OWN_CARD_TRIAL_SENDS, type PostcardEntitlements } from '../billing/postcardBilling'
import { Icon } from '../ui/Primitives'
import { Sheet } from '../ui/Sheet'
import { fill, plural } from './copy'
import type { AttachMode } from './orderedState'
import { LogoStamp } from './stampArt'
import './ordered.css'

type T = (key: MessageKey) => string

/** Quiet Home pill: always one logo stamp, the count, "+". Pale at 0 and shown at 0 too; it is the only Home surface of this feature. */
export function PrintedPostcardPill({ balance, onClick, t }: { balance: number; onClick: () => void; t: T }) {
  const label = fill(t('orderedPillLabel'), { n: balance })
  return <button type="button" className={`printed-pill${balance > 0 ? ' has-balance' : ''}`} data-testid="home_printed_pill"
    aria-label={label} title={label} aria-haspopup="dialog" onClick={onClick}>
    <LogoStamp muted={balance === 0} /><span className="printed-pill-count" aria-hidden="true">{balance}</span><span className="printed-pill-plus" aria-hidden="true">+</span>
  </button>
}

/** Native segmented switch: "your own card" | "order delivery" (with a neutral "stamps: N" when N ≥ 1). */
export function AttachModeSwitch({ mode, printedBalance, onMode, disabled, t }: {
  mode: AttachMode; printedBalance: number; onMode: (mode: AttachMode) => void; disabled?: boolean; t: T
}) {
  return <div className="attach-switch" role="tablist" aria-label={t('orderedModeSwitch')} data-testid="attach_mode_switch">
    {(['own', 'order'] as const).map((m) => <button key={m} type="button" role="tab" id={`attach-tab-${m}`} aria-controls={`attach-panel-${m}`}
      aria-selected={mode === m} disabled={disabled} data-testid={m === 'own' ? 'attach_mode_own' : 'attach_mode_order'}
      onClick={() => { if (mode !== m) onMode(m) }}>
      <span>{t(m === 'own' ? 'orderedModeOwn' : 'orderedModeOrder')}</span>
      {m === 'order' && printedBalance >= 1 ? <small data-testid="attach_mode_balance">{fill(t('orderedModeBalance'), { n: printedBalance })}</small> : null}
    </button>)}
  </div>
}

/** Three tiny dots: filled = sends left. */
export function TrialPips({ remaining }: { remaining: number }) {
  return <span className="trial-pips" aria-hidden="true">
    {Array.from({ length: OWN_CARD_TRIAL_SENDS }, (_, i) => <span key={i} className={i < remaining ? 'is-on' : undefined} />)}
  </span>
}

/** Tab 1's one quiet line under the camera: nothing once the full version is open; warm sand on the last send. */
export function OwnTrialLine({ entitlements, lab = false, t }: { entitlements: PostcardEntitlements; lab?: boolean; t: T }) {
  if (entitlements.fullVersion || entitlements.ownCardTrialRemaining <= 0) return null
  const left = entitlements.ownCardTrialRemaining
  const last = left === 1
  return <p className={`own-trial-line${last ? ' is-last' : ''}`} data-testid={last ? 'own_trial_last' : 'own_trial_line'}>
    <TrialPips remaining={left} />
    <span>{last ? t('orderedTrialLast') : fill(t('orderedTrialLeft'), { n: left, total: OWN_CARD_TRIAL_SENDS })}</span>
    <TrialInfo lab={lab} t={t} />
  </p>
}

/** Tab 1 with the trial spent: a calm card and a way to the ordered path. No camera is offered or opened here. */
export function OwnExhaustedCard({ lab, onUnlock, onToOrder, busy, t }: { lab: boolean; onUnlock: () => void; onToOrder: () => void; busy?: boolean; t: T }) {
  return <div className="own-exhausted" data-testid="own_exhausted">
    <section className="own-exhausted-card">
      <TrialPips remaining={0} />
      <h2>{t('orderedExhaustedTitle')}</h2>
      <p>{t('orderedExhaustedBody')}</p>
      <button type="button" className="primary" data-testid="own_unlock" disabled={busy} onClick={onUnlock}>{t('orderedUnlock')}</button>
      {lab ? <p className="own-exhausted-lab">{t('orderedUnlockLab')}</p> : null}
    </section>
    <button type="button" className="own-to-order" data-testid="own_to_order" onClick={onToOrder}>
      <span>{t('orderedExhaustedToOrder')}</span><span className="own-to-order-mark"><Icon name="arrow" /></span>
    </button>
  </div>
}

/** The quiet footer on the own-card "sent" screen after a trial send. */
export function SentTrialFooter({ remaining, lab = false, t, language }: { remaining: number; lab?: boolean; t: T; language: Language }) {
  return <p className="sent-trial-footer" data-testid="sent_trial_footer">
    <TrialPips remaining={remaining} />
    <span>{remaining > 0 ? plural(t, language, 'orderedSentTrialLeft', remaining) : t('orderedSentTrialNone')}</span>
    <TrialInfo lab={lab} t={t} />
  </p>
}

/** A small circled "i" beside the free-sends line; its sheet explains the trial. */
function TrialInfo({ lab, t }: { lab: boolean; t: T }) {
  const [open, setOpen] = useState(false)
  const keys: MessageKey[] = ['orderedTrialInfoFree', 'orderedTrialInfoFull', ...(lab ? ['orderedTrialInfoBeta' as const] : []), 'orderedTrialInfoOrdered']
  return <>
    <button type="button" className="trial-info" data-testid="trial_info" aria-haspopup="dialog" aria-label={t('orderedTrialInfoLabel')}
      title={t('orderedTrialInfoLabel')} onClick={() => setOpen(true)}><span aria-hidden="true">i</span></button>
    {open ? <Sheet title={t('orderedTrialInfoTitle')} closeLabel={t('orderedSheetClose')} testId="trial_info_sheet" onClose={() => setOpen(false)}>
      {keys.map((key) => <span key={key} className="trial-info-text">{t(key)}</span>)}
    </Sheet> : null}
  </>
}
