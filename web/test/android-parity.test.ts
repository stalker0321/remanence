import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  FINISHED_POSE,
  REST_POSE,
  REVEAL_DURATION_MS,
  REVEAL_STYLES,
  cubicBezier,
  developFilter,
  fastOutSlowIn,
  javaHash,
  poseShadow,
  poseTransform,
  revealPose,
  revealStyleForIndex,
  revealStyleForSeed,
  turnLight,
} from '../src/collage/reveal'
import { squarePlayback } from '../src/collage/VideoSquare'
import { LISTEN_SERVICES, isAllowedListenUrl, listenUrl } from '../src/collage/listen'
import { soundAfterTab, soundSummary, textKind, textPreview, traySlots } from '../src/create/contentBuilder'
import en from '../src/i18n/locales/en.json'
import ru from '../src/i18n/locales/ru.json'
import uk from '../src/i18n/locales/uk.json'
import context from '../src/i18n/locales/context.json'

const source = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

describe('postcard reveal choreographies (Android PostcardRevealChoreography)', () => {
  it('has the four turning styles with Android durations', () => {
    expect(REVEAL_STYLES).toEqual(['MAGNETIC_TURN', 'PITCH_LIFT_X', 'DIAGONAL_TWIRL', 'CORNER_HANG'])
    expect(REVEAL_DURATION_MS).toEqual({ MAGNETIC_TURN: 1500, PITCH_LIFT_X: 1650, DIAGONAL_TWIRL: 1950, CORNER_HANG: 2125 })
  })

  it('starts at rest and lands exactly flat at 0 degrees for every style', () => {
    for (const style of REVEAL_STYLES) {
      expect(revealPose(style, 0)).toEqual(REST_POSE)
      expect(revealPose(style, 1)).toEqual(FINISHED_POSE)
      expect(revealPose(style, Number.NaN)).toEqual(REST_POSE)
      expect(revealPose(style, 2)).toEqual(FINISHED_POSE)
      // Just before the end the card is all but flat and shows the opened print.
      const end = revealPose(style, 0.999)
      expect(Math.abs(end.rotationX - 360 * Math.round(end.rotationX / 360)), style).toBeLessThan(1)
      expect(Math.abs(end.rotationY - 360 * Math.round(end.rotationY / 360)), style).toBeLessThan(1)
      expect(Math.abs(end.rotationZ), style).toBeLessThan(1)
      expect(end.backAlpha, style).toBeGreaterThan(0.99)
      expect(end.showingPaperBack, style).toBe(false)
    }
  })

  it('turns every card right over: the side only ever changes on the edge, never by a crossfade', () => {
    for (const style of REVEAL_STYLES) {
      const frames = Array.from({ length: 2001 }, (_, i) => revealPose(style, i / 2000))
      const side = (p: (typeof frames)[number]) => (p.backAlpha === 1 ? 'card' : p.showingPaperBack ? 'paper' : 'face')
      let changes = 0
      for (let i = 1; i < frames.length; i++) {
        expect([0, 1], style).toContain(frames[i]!.backAlpha)
        if (side(frames[i]!) === side(frames[i - 1]!)) continue
        changes++
        expect(poseShadow(frames[i]!), `${style} at ${i}`).toBeLessThan(0.05)
      }
      expect(changes, style).toBeGreaterThan(0)
    }
  })

  it('goes over one axis and never leans back the way it came', () => {
    for (const [style, axis] of [['MAGNETIC_TURN', 'rotationY'], ['PITCH_LIFT_X', 'rotationX']] as const) {
      let last = 0
      for (let i = 0; i <= 800; i++) {
        const p = revealPose(style, i / 1000)
        const angle = p.backAlpha === 1 ? p[axis] + 180 : p[axis]
        expect(angle, style).toBeGreaterThanOrEqual(last - 1e-6)
        last = angle
      }
      expect(last, style).toBeGreaterThan(170)
    }
  })

  it('flashes clean white cardstock while the twirl faces backwards', () => {
    const angles = Array.from({ length: 200 }, (_, i) => revealPose('DIAGONAL_TWIRL', i / 200))
    const paper = angles.filter((p) => p.showingPaperBack)
    expect(paper.length).toBeGreaterThan(0)
    for (const p of paper) {
      expect(p.rotationX).toBeGreaterThanOrEqual(90)
      expect(p.rotationX).toBeLessThan(270)
      expect(p.backAlpha).toBe(0)
    }
    // Counter-turn on pick-up, then the full turn and back to rest.
    expect(revealPose('DIAGONAL_TWIRL', 200 / 1560).rotationX).toBeCloseTo(-5, 5)
    expect(revealPose('DIAGONAL_TWIRL', 0.9).backAlpha).toBe(1)
  })

  it('magnetic turn swaps sides edge-on, never showing a mirrored card', () => {
    for (let i = 1; i < 100; i++) {
      const p = revealPose('MAGNETIC_TURN', i / 100)
      expect(Math.abs(p.rotationY)).toBeLessThanOrEqual(90.0001)
      expect([0, 1]).toContain(p.backAlpha)
    }
  })

  it('reduced motion is a crossfade only: nothing turns, travels or scales', () => {
    for (const style of REVEAL_STYLES) {
      for (const u of [0.1, 0.3, 0.5, 0.7, 0.9]) {
        const p = revealPose(style, u, true)
        expect([p.rotationX, p.rotationY, p.rotationZ, p.translationX, p.translationY, p.lift, p.sheen]).toEqual([0, 0, 0, 0, 0, 0, 0])
        expect(p.scale).toBe(1)
        expect(p.showingPaperBack).toBe(false)
      }
      expect(revealPose(style, 0.5, true).backAlpha).toBeCloseTo(0.5, 5)
    }
  })

  it('picks the same style for a seed as Android (Java String.hashCode)', () => {
    expect(javaHash('')).toBe(0)
    expect(javaHash('hello')).toBe(99162322)
    expect(javaHash('Remanence postcard capsule id')).toBe(javaHash('Remanence postcard capsule id'))
    expect(javaHash('polygenelubricants')).toBe(-2147483648)
    expect(revealStyleForSeed(null)).toBe('MAGNETIC_TURN')
    expect(revealStyleForSeed('hello')).toBe(REVEAL_STYLES[99162322 % 4])
    expect(revealStyleForIndex(-1)).toBe('CORNER_HANG')
    expect(revealStyleForIndex(4)).toBe('MAGNETIC_TURN')
    const reached = new Set(Array.from({ length: 200 }, (_, i) => revealStyleForSeed(`capsule-${i}`)))
    expect(reached.size).toBe(4)
  })

  it('eases like Compose (FastOutSlowIn) and develops into full colour', () => {
    expect(fastOutSlowIn(0)).toBe(0)
    expect(fastOutSlowIn(1)).toBe(1)
    expect(fastOutSlowIn(0.5)).toBeGreaterThan(0.75)
    expect(fastOutSlowIn(0.25)).toBeLessThan(fastOutSlowIn(0.5))
    expect(cubicBezier(0, 0, 1, 1)(0.3)).toBeCloseTo(0.3, 4)
    expect(developFilter(0)).toMatch(/saturate\(0\.150\).*blur/)
    expect(developFilter(1)).toBeNull()
  })

  it('renders a pose as one CSS transform that is identity at rest', () => {
    expect(poseTransform(REST_POSE, 360, 640)).toBe('translate3d(0.00px, 0.00px, 0) rotateX(0.000deg) rotateY(0.000deg) rotateZ(0.000deg) scale(1.0000)')
    expect(poseTransform(revealPose('PITCH_LIFT_X', 0.5), 360, 640)).toMatch(/translate3d\(.*rotateX\(.*scale\(0\.92/)
  })
})

describe('corner hang (Android CORNER_HANG)', () => {
  const at = (ms: number, room?: Parameters<typeof revealPose>[3]) => revealPose('CORNER_HANG', ms / 1700, false, room)

  it('swings on the top right corner until the diagonal is plumb', () => {
    expect([at(100).pivotX, at(100).pivotY]).toEqual([1, 0])
    expect(at(100).rotationZ).toBe(0)
    // Underdamped: past the 29.4 degree rest angle, then back onto it.
    expect(Math.min(...Array.from({ length: 100 }, (_, i) => at(200 + i * 5).rotationZ))).toBeLessThan(-35)
    // Still swinging a little around it at 1000 ms.
    expect(Math.abs(at(1000).rotationZ + 29.36)).toBeLessThan(1)
    expect(at(1000).translationX).toBeCloseTo(-0.5, 5)
    expect(at(1000).translationY).toBeCloseTo(-0.085, 5)
    expect(at(1000).scale).toBeCloseTo(0.865, 5)
  })

  it('takes its rest angle from the card aspect', () => {
    const square = at(1000, { aspect: 1, side: 9, above: 9, below: 9 })
    expect(square.rotationZ / at(1000).rotationZ).toBeCloseTo(45 / 29.36, 2)
  })

  it('turns once, paper while facing away, with no shadow edge-on', () => {
    const frames = Array.from({ length: 1699 }, (_, i) => at(i + 1))
    for (const p of frames) {
      expect(p.showingPaperBack).toBe(p.rotationY >= 90 && p.rotationY < 270)
      expect(p.backAlpha).toBe(p.rotationY >= 270 ? 1 : 0)
      if (Math.abs(p.rotationY - 90) < 2 || Math.abs(p.rotationY - 270) < 2) expect(poseShadow(p)).toBeLessThan(0.05)
    }
    expect(frames.some((p) => p.showingPaperBack)).toBe(true)
    expect(at(720).showingPaperBack).toBe(true)
  })

  it('settles flat and continuously at 0 degrees', () => {
    const end = at(1699.9)
    for (const value of [end.rotationY - 360, end.rotationZ, end.translationX, end.translationY, end.scale - 1]) {
      expect(Math.abs(value)).toBeLessThan(0.001)
    }
    expect(at(1700)).toEqual(FINISHED_POSE)
  })

  it('stays inside a tight viewport through the whole turn', () => {
    for (const aspect of [9 / 16, 2 / 3, 1, 1.5]) {
      for (const side of [0.52, 0.625, 0.8]) {
        const room = { aspect, side, above: 0, below: 0.16 }
        for (let ms = 1; ms < 1700; ms += 4) {
          const p = at(ms, room)
          const rz = (p.rotationZ * Math.PI) / 180
          const ry = (p.rotationY * Math.PI) / 180
          for (const [cx, cy] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]] as const) {
            // Corner relative to the pivot, in card heights; camera 4.3 card widths.
            const a = (cx - 0.5) * aspect * p.scale
            const b = (cy + 0.5) * p.scale
            const x = a * Math.cos(rz) - b * Math.sin(rz)
            const y = a * Math.sin(rz) + b * Math.cos(rz)
            const f = (4.3 * aspect) / (4.3 * aspect + x * Math.sin(ry))
            const screenX = (x * Math.cos(ry) * f) / aspect + 0.5 + p.translationX
            const screenY = y * f - 0.5 + p.translationY
            expect(Math.abs(screenX)).toBeLessThanOrEqual(side + 0.005)
            // The landing click about the corner lifts the far corner a few percent.
            expect(screenY).toBeGreaterThanOrEqual(-0.53)
            expect(screenY).toBeLessThanOrEqual(0.5 + 0.16 + 0.005)
          }
        }
      }
    }
  })

  it('reduced motion only crossfades', () => {
    const p = revealPose('CORNER_HANG', 0.5, true)
    expect([p.rotationY, p.rotationZ, p.translationX, p.translationY, p.scale]).toEqual([0, 0, 0, 0, 1])
  })
})

describe('the turning card and its light share one angle (Android CardSides)', () => {
  it('the shadow is as wide as the card stands to the viewer, smoothly down to the edge and back', () => {
    expect(turnLight(0)).toEqual({ width: 1, lift: 0 })
    expect(turnLight(180).width).toBeCloseTo(1, 10)
    expect(turnLight(60).width).toBeCloseTo(0.5, 10)
    expect(turnLight(90)).toEqual({ width: expect.closeTo(0, 10), lift: 1 })
    // No threshold: a degree never changes it by more than a degree's worth.
    for (let d = 1; d <= 180; d++) expect(Math.abs(turnLight(d).width - turnLight(d - 1).width)).toBeLessThan(0.018)
    expect(poseShadow(REST_POSE)).toBe(1)
  })

  it('both card views turn with the hook, and nothing else animates the turn', () => {
    expect(source('../src/collage/stage.tsx')).toMatch(/useCardTurn\(sheetRef, turned\)/)
    expect(source('../src/collage/CreatorComposer.tsx')).toMatch(/useCardTurn\(sidesRef, showBack\)/)
    const css = source('../src/design/tokens.css')
    expect(css).toMatch(/\.sheet-front \{ transform: rotateY\(calc\(-1 \* var\(--turn, 0deg\)\)\); \}/)
    expect(css).toMatch(/\.sheet-back \{ transform: rotateY\(calc\(180deg - var\(--turn, 0deg\)\)\); \}/)
    expect(css).toMatch(/var\(--turn-width, 1\)/)
    expect(css).not.toMatch(/transition: transform 0\.6s/)
  })
})

describe('video square pauses while the card is turned over', () => {
  it('loops only when the front shows and motion is welcome', () => {
    expect(squarePlayback(false, false)).toBe('loop')
    expect(squarePlayback(true, false)).toBe('paused')
    expect(squarePlayback(false, true)).toBe('paused')
    expect(squarePlayback(true, true)).toBe('paused')
  })

  it('the opened card hides its square with the turn', () => {
    expect(source('../src/collage/stage.tsx')).toMatch(/<VideoSquare [^>]*hidden=\{turned\}/)
  })
})

describe('compact content builder (Android Build 63)', () => {
  it('lays four frame slots, empty ones open the picker', () => {
    expect(traySlots([], null, 4)).toEqual([0, 1, 2, 3].map((index) => ({ kind: 'empty', index })))
    expect(traySlots(['a', 'v'], 'v', 4)).toEqual([
      { kind: 'photo', id: 'a' }, { kind: 'video', id: 'v' }, { kind: 'empty', index: 2 }, { kind: 'empty', index: 3 },
    ])
    expect(traySlots(['a', 'b', 'c', 'd', 'e'], null, 4)).toHaveLength(4)
  })

  it('names the text card note or letter and shows one line of it', () => {
    expect(textKind('  ', null)).toBe('empty')
    expect(textKind('hi', null)).toBe('note')
    expect(textKind('long', 'the rest')).toBe('letter')
    expect(textPreview('a\n\n b')).toBe('a b')
    const long = textPreview('x'.repeat(600))
    expect([...long]).toHaveLength(90)
    expect(long.endsWith('…')).toBe(true)
  })

  it('switches song and voice without losing either draft', () => {
    expect(soundAfterTab('voice', true, true, 'song')).toBe('voice')
    expect(soundAfterTab('voice', true, false, 'song')).toBe('song')
    expect(soundAfterTab('song', true, true, 'voice')).toBe('song')
    expect(soundAfterTab('song', false, true, 'voice')).toBe('voice')
    expect(soundSummary('voice', 'a — b', 12_000)).toEqual({ kind: 'voice', durationMs: 12_000 })
    expect(soundSummary('song', 'a — b', null)).toEqual({ kind: 'song', line: 'a — b' })
    expect(soundSummary(null, null, null)).toEqual({ kind: 'none' })
  })

  it('opens text, sound and video in sheets and keeps the camera flip in the video sheet', () => {
    const app = source('../src/ui/App.tsx')
    expect(app).toMatch(/testId="content-text-sheet"/)
    expect(app).toMatch(/testId="content-sound-sheet" steady/)
    expect(app).toMatch(/testId="content-video-sheet"[\s\S]*<VideoDraft[\s\S]*autoStart/)
    expect(app).not.toMatch(/<details className="music-draft"/)
    const draft = source('../src/ui/VideoDraft.tsx')
    expect(draft).toMatch(/className="video-flip"/)
    expect(draft).toMatch(/videoFlipToBack/)
  })

  it('the text sheet holds a whole 600-character letter', () => {
    expect(source('../src/ui/App.tsx')).toMatch(/rows=\{WEB_SENDS_LETTER \? 9 : 4\}/)
  })
})

describe('style step: the place takes the row, the flip is an arrow', () => {
  it('puts the place pill first and an icon-only flip after it', () => {
    const composer = source('../src/collage/CreatorComposer.tsx')
    const row = composer.slice(composer.indexOf('className="creator-back-row"'), composer.indexOf('{editing ?'))
    expect(row.indexOf('<PlacePill')).toBeGreaterThan(0)
    expect(row.indexOf('data-testid="creator-flip"')).toBeGreaterThan(row.indexOf('<PlacePill'))
    // The arrow alone, named for a screen reader; no words and no drawn card beside it.
    expect(row).toMatch(/aria-pressed=\{showBack\} data-testid="creator-flip" aria-label=\{t\.flip\}[^>]*\n[^\n]*><Icon name="flip" \/><\/button>/)
    // The words may wrap, they are never cut with an ellipsis.
    const css = source('../src/collage/creatorComposer.css')
    const chrome = css.slice(css.indexOf('.creator-back-row {'), css.indexOf('.place-date {'))
    expect(chrome).toMatch(/\.place-pill-line \{ display: flex; flex-wrap: wrap;/)
    expect(chrome).not.toMatch(/ellipsis|nowrap/)
  })
})

describe('listen in (Android TrackServicePicker)', () => {
  it('names the three services without their marks', () => {
    expect(LISTEN_SERVICES.map((item) => item.name)).toEqual(['Spotify', 'Apple Music', 'YouTube Music'])
    expect(source('../src/collage/stage.tsx')).toMatch(/icon="music" label=\{service\.name\}/)
  })

  it('builds encoded search links on the fixed hosts only', () => {
    expect(listenUrl('spotify', 'Sun & Moon', 'A/B')).toBe('https://open.spotify.com/search/Sun%20%26%20Moon%20A%2FB')
    expect(listenUrl('apple', 'x', 'y')).toBe('https://music.apple.com/us/search?term=x%20y')
    expect(listenUrl('youtube', 'x#y', 'z')).toBe('https://music.youtube.com/search?q=x%23y%20z')
    expect(listenUrl('spotify', ' ', 'z')).toBeNull()
    expect(listenUrl('spotify', 'x'.repeat(200), 'y'.repeat(200))).toBeNull()
    expect(isAllowedListenUrl('https://evil.example/search')).toBe(false)
    expect(isAllowedListenUrl('http://open.spotify.com/search/x')).toBe(false)
    expect(isAllowedListenUrl('https://u@open.spotify.com/search/x')).toBe(false)
    expect(isAllowedListenUrl('https://open.spotify.com:8443/search/x')).toBe(false)
    expect(isAllowedListenUrl('https://open.spotify.com/search/x#frag')).toBe(false)
  })
})

describe('parity copy', () => {
  const added = ['contentTrayTitle', 'contentAddPhoto', 'contentRecordVideo', 'contentMediaVideo', 'contentVideoRemove', 'contentTrayFull',
    'contentTextNote', 'contentTextLetter', 'contentTextAdd', 'contentTextPlaceholder', 'contentSideNote', 'contentSideLetter',
    'contentSoundCaption', 'contentSoundVoice', 'contentDone', 'shareTitle', 'shareApps', 'shareWarning', 'listenTitle', 'listenSearch']

  it('is in every language and described for translators', () => {
    for (const locale of [en, ru, uk, context] as Record<string, string>[]) {
      for (const key of added) expect(locale[key]?.trim(), key).toBeTruthy()
    }
  })

  it('speaks in the app’s lowercase voice', () => {
    for (const locale of [en, ru, uk] as Record<string, string>[]) {
      for (const key of added) expect(locale[key], key).toBe(locale[key]!.toLowerCase())
    }
  })

  it('keeps {time} in the voice line', () => {
    for (const locale of [en, ru, uk]) expect(locale.contentSoundVoice).toContain('{time}')
  })
})
