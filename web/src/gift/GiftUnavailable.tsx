import type { MessageKey } from '../i18n/catalog'

/**
 * /c when the app config never loaded (offline, service-worker error): the
 * page keeps its calm heading and an inline retry instead of going blank.
 */
export function GiftUnavailable({ t, onRetry }: { t: (key: MessageKey) => string; onRetry: () => void }) {
  return <section className="card gift-page recipient-picker" data-gift-unavailable>
    <header className="page-heading"><h1>{t('giftPageTitle')}</h1></header>
    <div className="actions">
      <button type="button" className="primary" onClick={onRetry}>{t('giftOfflineRetry')}</button>
    </div>
  </section>
}
