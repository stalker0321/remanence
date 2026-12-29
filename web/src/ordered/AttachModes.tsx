import type { MessageKey } from '../i18n/catalog'
import { fill } from './copy'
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
