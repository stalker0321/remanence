import type { CSSProperties } from 'react'
import type { Scene, ScenePhoto } from './prepare'

/** The shapes of the buttons laid over a pack-5 card: turned and cut as the canvas paints under them. */

export function bandTurn(scene: Scene): CSSProperties {
  if (!scene.art) return {}
  const { turns, bandRadius } = scene.art
  const region = scene.music?.region
  return {
    ...(turns.music !== 0 ? { rotate: `${turns.music}deg` } : {}),
    ...(bandRadius > 0 && region ? { borderRadius: `${(bandRadius / region.width) * 100}% / ${(bandRadius / region.height) * 100}%` } : {}),
  }
}

export function photoTurn(photo: ScenePhoto): CSSProperties {
  const clip = photo.clip
  return {
    ...(photo.rotationDeg ? { rotate: `${photo.rotationDeg}deg` } : {}),
    ...(clip ? { clipPath: `polygon(${clip.flatMap((v, i) => i % 2 === 0 ? [`${v * 100}% ${clip[i + 1]! * 100}%`] : []).join(', ')})` } : {}),
  }
}
