/**
 * The first-gift page's pure parts: how typed symbols become the three groups
 * of the postcard code, and which stage (and paper tilt) each step shows.
 * Nothing here talks to the server; the code never leaves this module except
 * through `parseCode` in GiftPage, which keeps it on the device (ADR-020).
 */

export const GROUPS = 3
export const GROUP_LENGTH = 3
export const CODE_LENGTH = GROUPS * GROUP_LENGTH

// Cyrillic capitals that look like Latin ones on a handwritten card.
const CYRILLIC: Record<string, string> = {
  'А': 'A', 'В': 'B', 'С': 'C', 'Е': 'E', 'Н': 'H', 'К': 'K', 'М': 'M', 'О': 'O', 'Р': 'P', 'Т': 'T', 'Х': 'X', 'У': 'Y', 'І': 'I',
}

/**
 * Typed or pasted text to at most nine plain symbols: NFKC (full-width forms),
 * capitals, Cyrillic look-alikes as Latin, and no spaces, dashes or other
 * separators. Handwriting look-alikes (O→0, I→1…) stay for `parseCode`.
 */
export function normalizeCodeInput(raw: string, limit = CODE_LENGTH): string {
  const upper = raw.normalize('NFKC').toUpperCase()
  return [...upper].map((ch) => CYRILLIC[ch] ?? ch).join('').replace(/[^A-Z0-9]/g, '').slice(0, limit)
}

/** Plain symbols split into the card's three groups (the last ones may be short). */
export function splitGroups(plain: string): string[] {
  const clean = normalizeCodeInput(plain)
  return Array.from({ length: GROUPS }, (_, index) => clean.slice(index * GROUP_LENGTH, (index + 1) * GROUP_LENGTH))
}

/** X4T-P9R-K12, as written on the card: capitals, a dash after every three. */
export function formatCode(raw: string): string {
  return normalizeCodeInput(raw).replace(/(.{3})(?=.)/g, '$1-')
}

export interface CodeEdit {
  groups: string[]
  /** The group that should hold the caret next. */
  focus: number
}

/**
 * One box changed to `value`. Up to three symbols stay in that box. Typing
 * past the end overwrites forward into the next boxes, keeping what follows,
 * and a whole code (nine symbols or more) in any box is the whole code.
 */
export function editGroup(groups: readonly string[], index: number, value: string): CodeEdit {
  const typed = normalizeCodeInput(value)
  if (typed.length >= CODE_LENGTH) return { groups: splitGroups(typed), focus: GROUPS - 1 }
  if (typed.length <= GROUP_LENGTH) {
    // Boxes keep what they hold, even with a gap before them: the person may be fixing one group.
    const next = Array.from({ length: GROUPS }, (_, at) => at === index ? typed : normalizeCodeInput(groups[at] ?? '', GROUP_LENGTH))
    const focus = typed.length === GROUP_LENGTH && index < GROUPS - 1 ? index + 1 : index
    return { groups: next, focus }
  }
  const before = groups.slice(0, index).join('')
  const after = groups.slice(index + 1).join('')
  const head = before + typed
  const plain = (head + after.slice(typed.length - GROUP_LENGTH)).slice(0, CODE_LENGTH)
  return { groups: splitGroups(plain), focus: Math.min(GROUPS - 1, Math.floor(Math.min(head.length, CODE_LENGTH - 1) / GROUP_LENGTH)) }
}

/** A paste lands in the box it was aimed at; a whole code fills every box. */
export function pasteIntoGroup(groups: readonly string[], index: number, text: string): CodeEdit {
  const pasted = normalizeCodeInput(text)
  if (pasted === '') return { groups: [...groups], focus: index }
  if (pasted.length >= CODE_LENGTH) return editGroup(groups, index, pasted)
  return editGroup(groups.map((group, at) => at === index ? '' : group), index, pasted)
}

/** Backspace in an empty box: step back and drop that box's last symbol. */
export function backspaceGroup(groups: readonly string[], index: number): CodeEdit {
  if ((groups[index] ?? '') !== '' || index === 0) return { groups: [...groups], focus: index }
  const previous = index - 1
  return { groups: groups.map((group, at) => at === previous ? group.slice(0, -1) : group), focus: previous }
}

export function joinedCode(groups: readonly string[]): string {
  return groups.join('')
}

export function isCodeComplete(groups: readonly string[]): boolean {
  return joinedCode(groups).length === CODE_LENGTH
}

export type ClaimStep = 'code' | 'phone' | 'sms' | 'opening' | 'wrong-code' | 'done' | 'failed' | 'unreached' | 'none'

/** What the paper and the progress line show. Signing in counts as the number step. */
export type ClaimStage = 'code' | 'phone' | 'sms' | 'open'

export function stageOf(step: ClaimStep): ClaimStage {
  if (step === 'code' || step === 'wrong-code') return 'code'
  if (step === 'phone' || step === 'none') return 'phone'
  if (step === 'sms') return 'sms'
  return 'open'
}

/** The paper settles as the person gets closer: −8°, −5°, −3°, then −2° while it opens. */
export const TILT: Record<ClaimStage, number> = { code: -8, phone: -5, sms: -3, open: -2 }

/** "step n of 3" for the three things the recipient does; none once it opens. */
export function stepNumber(step: ClaimStep): 1 | 2 | 3 | null {
  const stage = stageOf(step)
  if (stage === 'code') return 1
  if (stage === 'phone') return step === 'none' ? null : 2
  if (stage === 'sms') return 3
  return null
}

/**
 * The code's last two digits are the end of the number it was sent to. A
 * number that cannot match is refused here, before a text is paid for. The
 * message never names the digits.
 */
export function phoneMatchesCode(e164: string, hintDigits: string): boolean {
  return /^[0-9]{2}$/.test(hintDigits) && e164.endsWith(hintDigits)
}

/** Seconds before another text may be asked for, by the clock, not by ticks. */
export const RESEND_AFTER_S = 60

export function resendWait(sentAtMs: number | null, nowMs: number): number {
  if (sentAtMs === null) return 0
  return Math.max(0, Math.ceil((sentAtMs + RESEND_AFTER_S * 1000 - nowMs) / 1000))
}

/** "+44 7700 900012" style: the dial code, then the rest in groups for reading back. */
export function displayPhone(e164: string, dial: string | undefined): string {
  if (!dial || !e164.startsWith(`+${dial}`)) return e164
  const groups = e164.slice(dial.length + 1).match(/\d{1,3}/g) ?? []
  // A lone last digit joins the group before it: 770 090 0012, not 770 090 001 2.
  if (groups.length > 1 && groups[groups.length - 1]!.length === 1) groups.splice(-2, 2, groups[groups.length - 2]! + groups[groups.length - 1]!)
  return `+${dial} ${groups.join(' ')}`
}

/** Titles mark their accent word with underscores: "a _postcard_ for you". */
export function accentParts(text: string): { text: string; accent: boolean }[] {
  return text.split('_').map((part, index) => ({ text: part, accent: index % 2 === 1 })).filter((part) => part.text !== '')
}
