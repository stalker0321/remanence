import { useEffect, useState } from 'react'

const TYPE_MS = 55
const HOLD_MS = 2000
const ERASE_MS = 25
const GAP_MS = 300

export interface TypewriterFrame { readonly phrase: number; readonly length: number; readonly erasing: boolean }

/** The frame after `frame`, and how long to wait before showing it. */
export function nextFrame(frame: TypewriterFrame, lengths: readonly number[]): [TypewriterFrame, number] {
  const full = lengths[frame.phrase] ?? 0
  if (!frame.erasing) {
    if (frame.length < full) return [{ ...frame, length: frame.length + 1 }, TYPE_MS]
    return [{ ...frame, erasing: true }, HOLD_MS]
  }
  if (frame.length > 0) return [{ ...frame, length: frame.length - 1 }, ERASE_MS]
  return [{ phrase: (frame.phrase + 1) % lengths.length, length: 0, erasing: false }, GAP_MS]
}

const reducedMotion = (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

/** Types, holds and erases each phrase in turn; with reduced motion the first one simply stays. */
export function useTypewriter(phrases: readonly string[], active: boolean): string {
  const [still] = useState(reducedMotion)
  const [shown, setShown] = useState('')
  const joined = phrases.join('\n')
  useEffect(() => {
    setShown('')
    if (!active || still) return
    const list = joined.split('\n').map((phrase) => [...phrase])
    const lengths = list.map((letters) => letters.length)
    let frame: TypewriterFrame = { phrase: 0, length: 0, erasing: false }
    let timer: ReturnType<typeof setTimeout>
    const tick = () => {
      const [next, wait] = nextFrame(frame, lengths)
      timer = setTimeout(() => {
        frame = next
        setShown(list[frame.phrase]!.slice(0, frame.length).join(''))
        tick()
      }, wait)
    }
    tick()
    return () => clearTimeout(timer)
  }, [joined, active, still])
  if (!active) return ''
  return still ? phrases[0] ?? '' : shown
}
