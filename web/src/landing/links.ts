/**
 * Every outbound link on the landing. Kept honest: the Google Play button is
 * shown only once the listing is public (today the app is on Play testing
 * tracks only and the store page answers 404). Flip PLAY_LISTED when the
 * production listing is live.
 */
export const PLAY_LISTED = false
export const PLAY_URL = 'https://play.google.com/store/apps/details?id=dev.hryshyn.remanence'
/** Served by the backend through the same origin (Caddy @legal route). */
export const PRIVACY_PATH = '/legal/privacy'
/** The support address the legal pages and the Android app already publish. */
export const CONTACT_MAIL = 'mailto:hello@remanence.to'
