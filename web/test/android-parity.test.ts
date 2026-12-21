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
  flatShadow,
  javaHash,
  poseShadow,
  poseTransform,
  revealPose,
  revealStyleForIndex,
  revealStyleForSeed,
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
  it('has the five styles with Android durations, the twirl at 1560 ms', () => {
    expect(REVEAL_STYLES).toEqual(['WARM_DEVELOP', 'MAGNETIC_TURN', 'HAND_HELD_LIFT', 'PITCH_LIFT_X', 'DIAGONAL_TWIRL'])
    expect(REVEAL_DURATION_MS).toEqual({ WARM_DEVELOP: 1250, MAGNETIC_TURN: 1200, HAND_HELD_LIFT: 1300, PITCH_LIFT_X: 1320, DIAGONAL_TWIRL: 1560 })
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
      expect(Math.abs(end.rotationY), style).toBeLessThan(1)
      expect(Math.abs(end.rotationZ), style).toBeLessThan(1)
      expect(end.backAlpha, style).toBeGreaterThan(0.99)
      expect(end.showingPaperBack, style).toBe(false)
    }
  })

  it('really moves in the middle of each turn', () => {
    const tilt = (style: (typeof REVEAL_STYLES)[number]) => Math.max(...[0.2, 0.35, 0.5, 0.65].map((u) => {
      const p = revealPose(style, u)
      return Math.max(Math.abs(p.rotationX), Math.abs(p.rotationY), Math.abs(p.rotationZ))
    }))
    expect(tilt('WARM_DEVELOP')).toBeGreaterThan(2)
    expect(tilt('MAGNETIC_TURN')).toBeGreaterThan(45)
    expect(tilt('HAND_HELD_LIFT')).toBeGreaterThan(4)
    expect(tilt('PITCH_LIFT_X')).toBeGreaterThan(45)
    expect(tilt('DIAGONAL_TWIRL')).toBeGreaterThan(90)
    expect(revealPose('PITCH_LIFT_X', 0.3).pivotY).toBe(1)
    expect(revealPose('WARM_DEVELOP', 0.5).sheen).toBeGreaterThan(0)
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
    expect(revealStyleForSeed('hello')).toBe(REVEAL_STYLES[99162322 % 5])
    expect(revealStyleForIndex(-1)).toBe('DIAGONAL_TWIRL')
    expect(revealStyleForIndex(7)).toBe('HAND_HELD_LIFT')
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
    expect(poseTransform(revealPose('HAND_HELD_LIFT', 0.5), 360, 640)).toMatch(/translate3d\(.*rotateX\(.*scale\(1\.03/)
  })
})

describe('card shadow fades while the card turns (Android CardSides |cos|^24)', () => {
  it('is whole when flat, gone past ~25 degrees and back when the card lands', () => {
    expect(flatShadow(0)).toBe(1)
    expect(flatShadow(180)).toBeCloseTo(1, 10)
    expect(flatShadow(90)).toBeLessThan(1e-12)
    expect(flatShadow(10)).toBeGreaterThan(0.6)
    expect(flatShadow(25)).toBeLessThan(0.1)
    expect(flatShadow(45)).toBeLessThan(0.001)
  })

  it('a turning reveal pose casts no skewed wedge', () => {
    expect(poseShadow(revealPose('MAGNETIC_TURN', 0.45))).toBeLessThan(0.01)
    expect(poseShadow(REST_POSE)).toBe(1)
  })

  it('both card views follow the turn with the shadow hook', () => {
    expect(source('../src/collage/stage.tsx')).toMatch(/useTurnShadow\(sheetRef, turned\)/)
    expect(source('../src/collage/CreatorComposer.tsx')).toMatch(/useTurnShadow\(sidesRef, showBack\)/)
    expect(source('../src/design/tokens.css')).toMatch(/var\(--card-shadow, 1\)/)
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

describe('style step: flip and place as equals', () => {
  it('puts the flip and the place chip side by side with icons', () => {
    const composer = source('../src/collage/CreatorComposer.tsx')
    expect(composer).toMatch(/data-testid="creator-flip"[\s\S]{0,120}<Icon name="flip" \/>/)
    expect(composer).toMatch(/data-testid="creator-back-place"[\s\S]{0,120}<Icon name="place" \/>/)
    // Equal halves (flex: 1 1 0), one line each; a label that cannot fit stacks the pair instead of wrapping.
    const css = source('../src/collage/creatorComposer.css')
    expect(css).toMatch(/\.creator-back-row \{ display: flex; flex-wrap: wrap;/)
    expect(css).toMatch(/\.creator-back-row button \{ flex: 1 1 0; min-width: min\(max-content, 100%\); white-space: nowrap;/)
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
