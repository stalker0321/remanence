import type { CoverVariant } from './coverArt'

/* Drawing lives apart from `coverArt` so only the lazy order flow carries it. */

/** mulberry32: a tiny seeded generator, identical in every browser. */
function random(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const W = 300
const H = 200

/** One cover as a standalone SVG string (300×200 viewBox, 3:2). */
export function coverSvg(v: CoverVariant): string {
  const r = random(v.seed)
  const hue = r() * 360
  const hsl = (dh: number, s: number, l: number, a = 1) => `hsla(${((hue + dh) % 360 + 360) % 360},${Math.round(s * 100)}%,${Math.round(l * 100)}%,${a})`
  const sunX = W * (0.2 + r() * 0.6)
  const sunY = H * (0.2 + r() * 0.2)
  const sunR = 3 * (7 + r() * 6)
  const hills = (layers: number, fillOf: (i: number) => string, opacity: number): string => {
    let out = ''
    for (let i = 0; i < layers; i += 1) {
      const base = H * (0.52 + i * 0.13)
      const amp = H * (0.05 + r() * 0.07)
      const f = 1 + r() * 2
      const ph = r() * 6.28
      let d = `M0 ${H}`
      for (let x = 0; x <= W; x += 6) d += ` L${x} ${(base + amp * Math.sin((x / W) * f * 2 * Math.PI + ph)).toFixed(1)}`
      out += `<path d="${d} L${W} ${H} Z" fill="${fillOf(i)}" fill-opacity="${opacity}"/>`
    }
    return out
  }
  let body = ''
  switch (v.style) {
    case 'watercolor': {
      body += `<rect width="${W}" height="${H}" fill="#faf6ec"/>`
      for (let i = 0; i < 18; i += 1) body += `<circle cx="${(r() * W).toFixed(1)}" cy="${(r() * H * 0.7).toFixed(1)}" r="${(30 + r() * 60).toFixed(1)}" fill="${hsl(r() * 70 - 35, 0.4, 0.78, 0.16)}"/>`
      body += `<circle cx="${sunX}" cy="${sunY}" r="${sunR}" fill="${hsl(40, 0.8, 0.7, 0.8)}"/>`
      body += hills(3, (i) => hsl(i * 25, 0.45, 0.62 - i * 0.08), 0.5)
      break
    }
    case 'risograph': {
      body += `<rect width="${W}" height="${H}" fill="#f7f3e9"/><g style="mix-blend-mode:multiply">`
      body += `<circle cx="${sunX}" cy="${sunY}" r="${sunR * 1.4}" fill="#ff4890"/>`
      body += hills(2, (i) => (i % 2 === 0 ? '#0096a0' : '#ff4890'), 0.82)
      body += '</g>'
      for (let y = 20; y < H; y += 8) for (let x = (y / 8) % 2 === 0 ? 0 : 4; x < W; x += 8) body += `<circle cx="${x}" cy="${y}" r="1.1" fill="#0096a0" fill-opacity=".35"/>`
      break
    }
    case 'film': {
      body += `<defs><linearGradient id="g${v.seed}" x2="0" y2="1"><stop offset="0" stop-color="${hsl(20, 0.35, 0.8)}"/><stop offset="1" stop-color="${hsl(-20, 0.45, 0.4)}"/></linearGradient>`
      body += `<radialGradient id="v${v.seed}"><stop offset=".55" stop-color="#140a00" stop-opacity="0"/><stop offset="1" stop-color="#140a00" stop-opacity=".55"/></radialGradient></defs>`
      body += `<rect width="${W}" height="${H}" fill="url(#g${v.seed})"/>`
      body += `<circle cx="${sunX}" cy="${sunY}" r="${sunR}" fill="#ffecbe"/>`
      body += hills(3, (i) => hsl(-10 * i, 0.5, 0.36 - i * 0.07), 0.92)
      body += `<rect width="${W}" height="${H}" fill="url(#v${v.seed})"/>`
      body += `<rect x="4.5" y="4.5" width="${W - 9}" height="${H - 9}" fill="none" stroke="#f6f2e8" stroke-width="9"/>`
      break
    }
    case 'linocut': {
      const paper = '#f0e8d6'
      const ink = '#1c2030'
      body += `<rect width="${W}" height="${H}" fill="${paper}"/><circle cx="${sunX}" cy="${sunY}" r="${sunR}" fill="${ink}"/>`
      body += hills(3, (i) => (i % 2 === 0 ? ink : paper), 1)
      for (let i = 0; i < 120; i += 1) {
        const x = r() * W
        const y = r() * H
        const l = 3 * (2 + r() * 6)
        body += `<line x1="${x.toFixed(1)}" y1="${y.toFixed(1)}" x2="${(x + l).toFixed(1)}" y2="${(y - l * 0.4).toFixed(1)}" stroke="${r() < 0.5 ? paper : ink}" stroke-width="1" stroke-linecap="round"/>`
      }
      break
    }
    case 'pastel': {
      body += `<rect width="${W}" height="${H}" fill="#222434"/>`
      for (let i = 0; i < 700; i += 1) {
        const x = r() * W
        const y = r() * H
        const wave = H * (0.55 + 0.08 * Math.sin((x / W) * 5 + hue))
        const color = Math.hypot(x - sunX, y - sunY) < sunR * 1.5 ? hsl(40, 0.7, 0.68)
          : y < wave ? hsl(r() * 50 - 25, 0.5, 0.4 + r() * 0.3) : hsl(150 + r() * 40, 0.45, 0.3 + r() * 0.3)
        const l = 3 * (1.5 + r() * 3)
        const a = r() * 0.6 - 0.3
        body += `<line x1="${x.toFixed(1)}" y1="${y.toFixed(1)}" x2="${(x + l * Math.cos(a)).toFixed(1)}" y2="${(y + l * Math.sin(a)).toFixed(1)}" stroke="${color}" stroke-width="4" stroke-linecap="round"/>`
      }
      break
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">${body}</svg>`
}
