import { useEffect, useState, type RefObject } from 'react'
import { HandlePicker } from '../auth/HandlePicker'
import type { ApiTransport } from '../auth/http'
import type { SessionStore } from '../session/session'
import type { Language, MessageKey } from '../i18n/catalog'
import { href } from '../router/route'
import { LanguageMenu } from './LanguageMenu'
import { Icon } from './Primitives'
import { ShellStatus } from '../pwa/ShellStatus'
import type { PostcardBilling, PostcardBillingLabControls } from '../billing/postcardBilling'
import { BillingLabSection } from '../ordered/BillingLabSection'
import './settings.css'

export interface SettingsProps {
  readonly t: (key: MessageKey) => string
  readonly language: Language
  readonly onSelectLanguage: (language: Language) => void
  readonly store: SessionStore
  readonly transport: ApiTransport
  /** The arrow in the header closes the handle step before it leaves Settings. */
  readonly goBack?: RefObject<(() => boolean) | null>
  /** The session's permanent handle, or null when signed out or not picked yet. */
  readonly handle: string | null
  readonly signedIn: boolean
  /** Already-translated session state; null when access simply works and there is nothing to report. */
  readonly sessionState: string | null
  /** Beta QA: the free local postcard billing lab, when this build runs it. */
  readonly billingLab?: (PostcardBilling & PostcardBillingLabControls) | null
}

/**
 * T332 — real user-visible Settings screen (replaces the placeholder body).
 *
 * Two grouped sections in the existing quiet card style: Account (readonly
 * permanent handle + current session state, linking to the existing Account
 * screen for the actual account/key controls) and Language (the reusable
 * popover). It invents no reset/backup/phone/telemetry/terms controls and makes
 * an honest signed-out state. Navigation uses the existing router links.
 */
export function Settings({ t, language, onSelectLanguage, handle, store, transport, goBack, signedIn, sessionState, billingLab = null }: SettingsProps) {
  const [picking, setPicking] = useState(false)
  const choosable = signedIn && handle === null
  const pickerOpen = picking && choosable
  // Saved, or signed out meanwhile: the step is over.
  useEffect(() => { if (!choosable) setPicking(false) }, [choosable])
  useEffect(() => {
    if (!goBack) return
    goBack.current = () => { if (!pickerOpen) return false; setPicking(false); return true }
    return () => { goBack.current = null }
  }, [goBack, pickerOpen])
  if (pickerOpen) return <HandlePicker t={t} store={store} transport={transport} />
  return (
    <>
      <header className="page-heading"><h1>{t('settingsTitle')}</h1></header>
      <div className="settings-layout">
      <section className="settings-block" aria-labelledby="settings-account">
        <h2 id="settings-account">{t('account')}</h2>
        <div className="settings-group">
          <a className="settings-row" href={href('account')}>
            <span><span className={signedIn && handle !== null ? 'settings-handle' : undefined}>{signedIn && handle !== null ? `@${handle}` : t(signedIn ? 'account' : 'signInToMake')}</span>
              {signedIn ? sessionState === null ? null : <small>{sessionState}</small> : <small>{t('settingsSignedOut')}</small>}</span>
            <Icon name="arrow" />
          </a>
          {choosable ? <button type="button" className="settings-row" data-testid="settings-choose-handle" onClick={() => setPicking(true)}>
            <span>{t('settingsChooseHandle')}</span><Icon name="arrow" />
          </button> : null}
        </div>
      </section>
      <section className="settings-block" aria-labelledby="settings-language">
        <h2 id="settings-language">{t('language')}</h2>
        <div className="settings-group"><LanguageMenu language={language} onSelect={onSelectLanguage} label={t('language')} /></div>
      </section>
      {billingLab ? <BillingLabSection billing={billingLab} t={t} /> : null}
      <ShellStatus t={t} details />
      </div>
    </>
  )
}
