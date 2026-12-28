import type { MessageKey } from '../i18n/catalog'
import { href, type RouteName } from '../router/route'
import type { OpenedEvent } from '../history/api'
import { openedText } from '../history/openedUnread'
import type { ReactNode } from 'react'
import { Icon } from './Primitives'

type T = (key: MessageKey) => string

/** Android `HoldFlowHeader`: the way back on the left and, inside a flow, the way out on the right. */
export function FlowBar({ t, back, onBack, close = false, tools }: {
  t: T
  /** Where the arrow leads when the screen has no step of its own to go back to. */
  back: RouteName
  /** Goes one step back inside the screen; false when it is already at its first step. */
  onBack?: () => boolean
  close?: boolean
  tools?: ReactNode
}) {
  return <header className="flow-bar">
    <a className="flow-button" data-testid="flow-back" href={href(back)} aria-label={t('back')} title={t('back')}
      onClick={(event) => { if (onBack?.()) event.preventDefault() }}><Icon name="back" /></a>
    <span className="flow-bar-end">{tools}
      {close ? <a className="flow-button" data-testid="flow-close" href={href('home')} aria-label={t('closeSheet')} title={t('closeSheet')}><Icon name="close" /></a> : null}</span>
  </header>
}

/** Home's one header row: the name, then the stamps, History (with a dot for newly opened postcards) and Settings. */
export function HomeBar({ t, signedIn, unread, children }: { t: T; signedIn: boolean; unread: readonly OpenedEvent[]; children?: ReactNode }) {
  const history = unread.length > 0 ? `${t('navHistory')}: ${openedText(unread, t)}` : t('navHistory')
  return <header className="home-bar">
    <h1 className="mark">remanence</h1>
    <nav className="home-tools" aria-label={t('navMain')}>
      {children}
      {signedIn ? <a className="flow-button home-history" data-testid="home-history" data-unread={unread.length > 0 || undefined} href={href('history')} aria-label={history} title={history}>
        <Icon name="history" />{unread.length > 0 ? <span className="unread-dot" aria-hidden="true" /> : null}</a>
        : <a className="flow-button" data-testid="home-account" href={href('account')} aria-label={t('navAccount')} title={t('navAccount')}><Icon name="key" /></a>}
      <a className="flow-button" data-testid="home-settings" href={href('settings')} aria-label={t('settingsTitle')} title={t('settingsTitle')}><Icon name="settings" /></a>
    </nav>
  </header>
}
