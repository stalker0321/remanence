import { AuthError } from './errors'
import type { GoogleIdentityPort } from './google'

const GIS_SCRIPT = 'https://accounts.google.com/gsi/client'

interface GoogleMoment {
  isNotDisplayed(): boolean
  isSkippedMoment(): boolean
  getNotDisplayedReason(): string
  getSkippedReason(): string
}

interface GoogleIdentityServices {
  initialize(config: {
    client_id: string
    nonce: string
    auto_select: boolean
    use_fedcm_for_prompt: boolean
    itp_support: boolean
    callback: (response: { credential?: string }) => void
  }): void
  prompt(listener: (notification: GoogleMoment) => void): void
  renderButton(parent: HTMLElement, options: {
    type: 'standard'
    theme: 'outline'
    size: 'large'
    text: 'continue_with'
    shape: 'rectangular'
    logo_alignment: 'center'
    width: number
    locale?: string
  }): void
  cancel(): void
  disableAutoSelect(): void
}

/** Where a sign-in screen lets Google draw its own button (`GoogleButton`). */
export const GOOGLE_SLOT = 'data-google-slot'
const BUTTON_MIN_PX = 200
const BUTTON_MAX_PX = 400

/**
 * Official Google Identity Services script, loaded only after the person asks
 * to continue. The ID token is sent to our verify endpoint. This module does
 * not decide the account.
 *
 * One Tap is only a shortcut: once dismissed, Google hides it for hours to
 * weeks, and Safari may never show it. When the screen has a slot, Google's own
 * button is drawn there and the request stays open until it is used or left.
 */
export function browserGoogleIdentity(doc: Document): GoogleIdentityPort {
  return {
    async requestIdToken(clientId, nonce, signal) {
      if (signal?.aborted) throw new AuthError('CANCELLED')
      await loadScript(doc, signal)
      // Loading (including an already cached script) yields. Leaving during
      // that handoff must not initialize or open a new provider prompt.
      if (signal?.aborted) throw new AuthError('CANCELLED')
      const google = gis()
      if (!google) throw new AuthError('GOOGLE_CLIENT_UNAVAILABLE')
      return new Promise((resolve, reject) => {
        let settled = false
        let removeButton: (() => void) | null = null
        const finish = (error: AuthError | null, token?: string) => {
          if (settled) return
          settled = true
          signal?.removeEventListener('abort', onAbort)
          if (removeButton) {
            removeButton()
            // One Tap may still be open when the button was the one used.
            if (!error) google.cancel()
          }
          if (error) reject(error)
          else resolve(token ?? '')
        }
        const onAbort = () => {
          google.cancel()
          finish(new AuthError('CANCELLED'))
        }
        signal?.addEventListener('abort', onAbort, { once: true })
        google.disableAutoSelect()
        google.initialize({
          client_id: clientId,
          nonce,
          auto_select: false,
          use_fedcm_for_prompt: true,
          itp_support: true,
          callback: (response) => {
            if (typeof response.credential === 'string' && response.credential.length > 0) {
              finish(null, response.credential)
            } else {
              finish(new AuthError('GOOGLE_CLIENT_UNAVAILABLE'))
            }
          },
        })
        removeButton = drawButton(doc, google)
        const prompt = () => google.prompt((notification) => {
          // The button is on screen: a closed or suppressed One Tap ends nothing.
          if (removeButton) return
          if (!notification.isNotDisplayed() && !notification.isSkippedMoment()) return
          const reason = notification.isSkippedMoment()
            ? notification.getSkippedReason()
            : notification.getNotDisplayedReason()
          const dismissed = reason === 'user_cancel' || reason === 'tap_outside'
          finish(new AuthError(dismissed ? 'GOOGLE_CANCELLED' : 'GOOGLE_CLIENT_UNAVAILABLE'))
        })
        if (!removeButton) { prompt(); return }
        try { prompt() } catch { /* One Tap is optional next to the button. */ }
      })
    },
  }
}

/** Draws Google's button in the visible slot; returns its removal, or null when there is no button. */
function drawButton(doc: Document, google: GoogleIdentityServices): (() => void) | null {
  const slot = doc.querySelector?.<HTMLElement>(`[${GOOGLE_SLOT}]`)
  if (!slot) return null
  const restoreReferrer = allowOriginReferrer(doc)
  const remove = () => {
    slot.replaceChildren()
    restoreReferrer()
  }
  try {
    const room = slot.parentElement?.clientWidth || BUTTON_MAX_PX
    google.renderButton(slot, {
      type: 'standard', theme: 'outline', size: 'large', text: 'continue_with', shape: 'rectangular', logo_alignment: 'center',
      width: Math.round(Math.min(BUTTON_MAX_PX, Math.max(BUTTON_MIN_PX, room))),
      locale: doc.documentElement?.lang || undefined,
    })
    // Our own button has just given way to Google's: keep keyboard focus here.
    slot.focus({ preventScroll: true })
    return remove
  } catch {
    remove()
    return null
  }
}

/**
 * The page sends no referrer, but Google checks the button frame's origin by
 * it. While the button is up, other sites get the origin and never the path.
 */
function allowOriginReferrer(doc: Document): () => void {
  const meta = doc.querySelector<HTMLMetaElement>('meta[name="referrer"]')
  if (!meta) return () => undefined
  const before = meta.content
  meta.content = 'strict-origin-when-cross-origin'
  return () => { meta.content = before }
}

function gis(): GoogleIdentityServices | null {
  const candidate = (globalThis as { google?: { accounts?: { id?: GoogleIdentityServices } } }).google
  return candidate?.accounts?.id ?? null
}

function loadScript(doc: Document, signal: AbortSignal | undefined): Promise<void> {
  if (gis()) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const script = doc.createElement('script')
    script.src = GIS_SCRIPT
    script.async = true
    script.referrerPolicy = 'no-referrer'
    script.dataset.remanenceGis = '1'
    const fail = (error: AuthError) => {
      script.remove()
      reject(error)
    }
    const onAbort = () => fail(new AuthError('CANCELLED'))
    signal?.addEventListener('abort', onAbort, { once: true })
    script.onload = () => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }
    script.onerror = () => {
      signal?.removeEventListener('abort', onAbort)
      fail(new AuthError('GOOGLE_CLIENT_UNAVAILABLE'))
    }
    doc.head.appendChild(script)
  })
}
