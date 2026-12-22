import { useId, useMemo } from 'react'
import artJson from './coverStyleArt.json'
import type { CoverArtStyle } from './coverArt'

/** A linear (`l`) or radial (`r`) gradient; stops are [offset, colour, alpha]. */
export interface StyleGradient { l?: number[]; r?: number[]; s: Array<[number, string, number]> }

/** One vector layer; the fields are described in `tools/cover-style-art.mjs`, which draws them. */
export interface StyleLayer {
  d: string
  f?: string | StyleGradient
  k?: string
  w?: number
  o?: number
  m?: number
  c?: string
}

/** The previews of the art styles, shipped byte-for-byte to Android as `assets/ordered/cover_style_art.json`. */
export const STYLE_ART = artJson as unknown as { width: number; height: number; styles: Record<CoverArtStyle, StyleLayer[]> }

/** The style's preview as SVG markup; `id` keeps its gradients apart from another copy on the page. */
export function styleArtSvg(style: CoverArtStyle, id: string): string {
  let defs = ''
  let body = ''
  STYLE_ART.styles[style].forEach((layer, index) => {
    let fill = 'none'
    if (typeof layer.f === 'string') fill = layer.f
    else if (layer.f) {
      const { l, r, s } = layer.f
      const stops = s.map(([offset, color, alpha]) => `<stop offset="${offset}" stop-color="${color}" stop-opacity="${alpha}"/>`).join('')
      const name = `${id}-f${index}`
      defs += l
        ? `<linearGradient id="${name}" gradientUnits="userSpaceOnUse" x1="${l[0]}" y1="${l[1]}" x2="${l[2]}" y2="${l[3]}">${stops}</linearGradient>`
        : `<radialGradient id="${name}" gradientUnits="userSpaceOnUse" cx="${r![0]}" cy="${r![1]}" r="${r![2]}">${stops}</radialGradient>`
      fill = `url(#${name})`
    }
    let clip = ''
    if (layer.c) {
      defs += `<clipPath id="${id}-c${index}"><path d="${layer.c}"/></clipPath>`
      clip = ` clip-path="url(#${id}-c${index})"`
    }
    body += `<path d="${layer.d}" fill="${fill}"${layer.k ? ` stroke="${layer.k}" stroke-width="${layer.w ?? 1}"` : ''}`
      + `${layer.o === undefined ? '' : ` opacity="${layer.o}"`}${layer.m ? ' style="mix-blend-mode:multiply"' : ''}${clip}/>`
  })
  return `<svg viewBox="0 0 ${STYLE_ART.width} ${STYLE_ART.height}" preserveAspectRatio="xMidYMid slice" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><defs>${defs}</defs>${body}</svg>`
}

/** What a cover looks like in this style: the same coast, drawn in its technique. */
export function StyleArt({ style, className }: { style: CoverArtStyle; className?: string }) {
  const id = `sa${useId().replace(/[^\w-]/g, '')}`
  const svg = useMemo(() => styleArtSvg(style, id), [style, id])
  return <span className={`style-art${className ? ` ${className}` : ''}`} data-style-art={style} aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg }} />
}
