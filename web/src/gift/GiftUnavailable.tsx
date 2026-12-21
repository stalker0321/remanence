import type { MessageKey } from '../i18n/catalog'
import { ClaimPaper } from './ClaimPaper'

/**
 * /c (and /claim, /gift) when the app config never loaded (offline,
 * service-worker error): the paper and a calm heading stay, with an inline
 * retry instead of a blank page.
 */
export function GiftUnavailable({ t, onRetry }: { t: (key: MessageKey) => string; onRetry: () => void }) {
  return <section className="gift-claim" data-stage="code" data-gift-unavailable>
    <div className="gift-claim-stage"><ClaimPaper stage="code" filled={0} /></div>
    <div className="gift-claim-panel">
      <header className="page-heading gift-heading"><h1>{t('giftPageTitle')}</h1></header>
      <div className="actions">
        <button type="button" className="primary" onClick={onRetry}>{t('giftOfflineRetry')}</button>
      </div>
    </div>
  </section>
}
