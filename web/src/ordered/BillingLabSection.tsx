import { useSyncExternalStore } from 'react'
import type { MessageKey } from '../i18n/catalog'
import { OWN_CARD_TRIAL_SENDS, type PostcardBilling, type PostcardBillingLabControls } from '../billing/postcardBilling'
import { fill } from './copy'

/** Quiet beta QA rows (Android `PostcardBillingLabSection`): jump straight to any trial or balance state. */
export function BillingLabSection({ billing, t }: { billing: PostcardBilling & PostcardBillingLabControls; t: (key: MessageKey) => string }) {
  const ent = useSyncExternalStore(billing.subscribe, billing.getSnapshot, billing.getSnapshot)
  const status = ent.fullVersion
    ? fill(t('orderedLabStatusFull'), { balance: ent.printedBalance })
    : fill(t('orderedLabStatus'), { n: ent.ownCardTrialRemaining, total: OWN_CARD_TRIAL_SENDS, balance: ent.printedBalance })
  const rows: [MessageKey, string, () => void][] = [
    ['orderedLabTrialReset', 'settings_lab_trial_reset', () => billing.setOwnCardTrial(OWN_CARD_TRIAL_SENDS)],
    ['orderedLabTrialZero', 'settings_lab_trial_zero', () => billing.setOwnCardTrial(0)],
    [ent.fullVersion ? 'orderedLabLock' : 'orderedLabUnlock', 'settings_lab_full_toggle', () => billing.setFullVersion(!ent.fullVersion)],
    ['orderedLabBalanceZero', 'settings_lab_balance_zero', () => billing.setPrintedBalance(0)],
    ['orderedLabPromosReset', 'settings_lab_promos_reset', () => billing.resetPromoCodes()],
  ]
  return <section className="settings-block billing-lab" data-testid="settings_billing_lab" aria-labelledby="billing-lab-title">
    <h2 id="billing-lab-title">{t('orderedLabTitle')}</h2>
    <div className="settings-group settings-text">
    <p className="billing-lab-status" data-testid="settings_lab_status" aria-live="polite">{status}</p>
    <div className="billing-lab-rows">
      {rows.map(([label, tag, act]) => <button key={tag} type="button" className="quiet" data-testid={tag} onClick={act}>{t(label)}</button>)}
    </div>
    </div>
  </section>
}
