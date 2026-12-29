import { useSyncExternalStore } from 'react'
import type { MessageKey } from '../i18n/catalog'
import type { PostcardBilling, PostcardBillingLabControls } from '../billing/postcardBilling'
import { fill } from './copy'

/** Quiet beta QA rows (Android `PostcardBillingLabSection`): start again from no stamps or unused codes. */
export function BillingLabSection({ billing, t }: { billing: PostcardBilling & PostcardBillingLabControls; t: (key: MessageKey) => string }) {
  const ent = useSyncExternalStore(billing.subscribe, billing.getSnapshot, billing.getSnapshot)
  const status = fill(t('orderedModeBalance'), { n: ent.printedBalance })
  const rows: [MessageKey, string, () => void][] = [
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
