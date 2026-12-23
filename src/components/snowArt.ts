// Canvas artwork for the hero's snow scene (see HeroSnow.tsx). Textures are drawn
// once into small offscreen canvases, then stamped every frame.

type Ctx = CanvasRenderingContext2D
export type Disc = { x: number; y: number; r: number }

const TAU = Math.PI * 2

function sprite(size: number, paint: (ctx: Ctx) => void) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')
  if (ctx) paint(ctx)
  return c
}

const SKIN = 160 // snowball texture size
const SKIN_R = 72 // ball radius inside it

export function makeSnowArt() {
  // Soft-edged flake.
  const soft = sprite(32, c => {
    const g = c.createRadialGradient(16, 16, 0, 16, 16, 16)
    g.addColorStop(0, 'rgba(255,255,255,1)')
    g.addColorStop(0.35, 'rgba(248,251,255,0.9)')
    g.addColorStop(1, 'rgba(225,236,255,0)')
    c.fillStyle = g
    c.fillRect(0, 0, 32, 32)
  })

  // Six-armed crystals with side branches, for the flakes nearest the viewer.
  const crystals = [0.45, 0.62, 0.75].map(branch => sprite(32, c => {
    c.translate(16, 16)
    c.scale(0.5, 0.5)
    c.strokeStyle = 'rgba(255,255,255,0.95)'
    c.lineCap = 'round'
    c.lineWidth = 4.5
    for (let a = 0; a < 6; a++) {
      c.rotate(TAU / 6)
      c.beginPath()
      c.moveTo(0, 0)
      c.lineTo(0, -28)
      for (const at of [branch, branch * 0.55]) {
        c.moveTo(-9 * at - 2, -28 * at - 8)
        c.lineTo(0, -28 * at)
        c.lineTo(9 * at + 2, -28 * at - 8)
      }
      c.stroke()
    }
  }))

  // Granular snow surface: blue-grey pits and bright grains, tiled over the piles.
  const grain = sprite(128, c => {
    for (let i = 0; i < 1500; i++) {
      c.fillStyle = i % 3 ? `rgba(105,135,185,${0.05 + Math.random() * 0.16})` : `rgba(255,255,255,${0.3 + Math.random() * 0.6})`
      const s = 0.6 + Math.random() * 1.3
      c.fillRect(Math.random() * 128, Math.random() * 128, s, s)
    }
  })

  // Lumpy packed snow. This layer turns with the ball, so rolling is visible.
  const skins = [0.4, 2.1, 4.4].map(phase => sprite(SKIN, c => {
    c.translate(SKIN / 2, SKIN / 2)
    c.beginPath()
    for (let i = 0; i <= 72; i++) {
      const a = (i / 72) * TAU
      const r = SKIN_R * (1 + 0.022 * Math.sin(3 * a + phase) + 0.018 * Math.sin(5 * a + phase * 2) + 0.01 * Math.sin(11 * a))
      c.lineTo(Math.cos(a) * r, Math.sin(a) * r)
    }
    c.closePath()
    c.fillStyle = '#f4f8fe'
    c.fill()
    c.clip()
    // Seam left by the layer of snow winding round as it is rolled.
    c.strokeStyle = 'rgba(112,142,196,0.3)'
    c.lineWidth = 3
    c.beginPath()
    for (let a = 0; a < TAU * 2.3; a += 0.12) {
      const r = 8 + a * 4.3 + Math.sin(a * 4 + phase) * 2
      c.lineTo(Math.cos(a + phase) * r, Math.sin(a + phase) * r)
    }
    c.stroke()
    for (let i = 0; i < 750; i++) {
      const a = Math.random() * TAU
      const d = Math.sqrt(Math.random()) * SKIN_R
      c.fillStyle = i % 2 ? `rgba(120,150,200,${0.08 + Math.random() * 0.2})` : 'rgba(255,255,255,0.85)'
      c.beginPath()
      c.arc(Math.cos(a) * d, Math.sin(a) * d, 0.6 + Math.random() * 2.2, 0, TAU)
      c.fill()
    }
  }))

  // Light from the upper left. Drawn over the skin and never rotated.
  const shade = sprite(SKIN, c => {
    const g = c.createRadialGradient(56, 50, 6, 78, 76, SKIN_R * 1.1)
    g.addColorStop(0, 'rgba(255,255,255,0.6)')
    g.addColorStop(0.42, 'rgba(226,236,252,0.05)')
    g.addColorStop(0.78, 'rgba(98,128,184,0.36)')
    g.addColorStop(1, 'rgba(58,82,138,0.66)')
    c.fillStyle = g
    c.beginPath()
    c.arc(SKIN / 2, SKIN / 2, SKIN_R * 1.01, 0, TAU)
    c.fill()
  })

  return { soft, crystals, grain, skins, shade }
}
export type SnowArt = ReturnType<typeof makeSnowArt>

export function drawBall(ctx: Ctx, art: SnowArt, { x, y, r }: Disc, angle = 0, skin = 0) {
  const size = (r * SKIN) / SKIN_R
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.drawImage(art.skins[skin % art.skins.length], -size / 2, -size / 2, size, size)
  ctx.restore()
  ctx.drawImage(art.shade, x - size / 2, y - size / 2, size, size)
}

// `wave` swings the right arm, in radians.
export function drawArms(ctx: Ctx, { x, y, r }: Disc, wave = 0) {
  ctx.strokeStyle = '#4a3020'
  ctx.lineWidth = Math.max(1.5, r * 0.15)
  ctx.lineCap = 'round'
  for (const side of [-1, 1]) {
    ctx.save()
    ctx.translate(x + side * r * 0.8, y)
    ctx.scale(side, 1)
    ctx.rotate(side > 0 ? wave : 0)
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(r * 1.5, -r * 0.7)
    ctx.moveTo(r * 1.05, -r * 0.5)
    ctx.lineTo(r * 1.35, -r * 1.15)
    ctx.stroke()
    ctx.restore()
  }
}

export function drawButtons(ctx: Ctx, { x, y, r }: Disc) {
  ctx.fillStyle = '#141010'
  for (const dy of [-0.3, 0.1, 0.5]) {
    ctx.beginPath()
    ctx.arc(x, y + dy * r, r * 0.09, 0, TAU)
    ctx.fill()
  }
}

// Scarf and hat colours; each snowman gets its own. The first is the site's accent red.
const OUTFITS = [
  { scarf: '#e0533d', hat: 'top' },
  { scarf: '#2e8b57', hat: 'santa' },
  { scarf: '#e2a52b', hat: 'top' },
  { scarf: '#3f7fd0', hat: 'santa' },
] as const

// Drawn with the middle of its brim at 0,0, for a head of radius r.
export function drawHat(ctx: Ctx, r: number, outfit: number) {
  const { hat, scarf } = OUTFITS[outfit % OUTFITS.length]
  if (hat === 'top') {
    // Charcoal felt with a lit left side: pure black vanishes against the dark hero.
    const felt = ctx.createLinearGradient(-r * 0.9, 0, r * 0.9, 0)
    felt.addColorStop(0, '#6a6472')
    felt.addColorStop(0.45, '#3d3844')
    felt.addColorStop(1, '#2a2630')
    ctx.fillStyle = felt
    ctx.fillRect(-r * 1.15, -r * 0.12, r * 2.3, r * 0.24)
    ctx.fillRect(-r * 0.7, -r * 1.2, r * 1.4, r * 1.15)
    ctx.fillStyle = scarf
    ctx.fillRect(-r * 0.7, -r * 0.36, r * 1.4, r * 0.24)
    return
  }
  ctx.fillStyle = '#c62828'
  ctx.beginPath()
  ctx.moveTo(-r * 0.85, 0)
  ctx.quadraticCurveTo(-r * 0.3, -r * 1.35, r * 0.95, -r * 0.95)
  ctx.quadraticCurveTo(r * 0.7, -r * 0.6, r * 0.85, 0)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = '#f7f9fd'
  ctx.beginPath()
  ctx.roundRect(-r, -r * 0.16, r * 2, r * 0.36, r * 0.18)
  ctx.arc(r * 1.02, -r * 0.88, r * 0.24, 0, TAU)
  ctx.fill()
}

export function drawCarrot(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, width: number) {
  const d = Math.hypot(x1 - x0, y1 - y0) || 1
  const nx = (-(y1 - y0) / d) * width
  const ny = ((x1 - x0) / d) * width
  ctx.fillStyle = '#f08a2c'
  ctx.beginPath()
  ctx.arc(x0, y0, width, 0, TAU)
  ctx.fill()
  ctx.beginPath()
  ctx.moveTo(x0 + nx, y0 + ny)
  ctx.lineTo(x1, y1)
  ctx.lineTo(x0 - nx, y0 - ny)
  ctx.closePath()
  ctx.fill()
}

// Where a snowman is looking: -1 to 1 on each axis, 0,0 is straight at the viewer.
export type Look = { x: number; y: number }

// Scarf, hat, eyes, smile and carrot nose. The whole face slides round the head toward `look`.
export function drawHead(ctx: Ctx, { x, y, r }: Disc, look: Look, outfit = 0) {
  ctx.fillStyle = OUTFITS[outfit % OUTFITS.length].scarf
  ctx.beginPath()
  ctx.roundRect(x - r * 1.02, y + r * 0.66, r * 2.04, r * 0.42, r * 0.2)
  ctx.roundRect(x + r * 0.3, y + r * 0.84, r * 0.42, r * 1.05, r * 0.1)
  ctx.fill()

  const fx = x + look.x * r * 0.34
  const fy = y + look.y * r * 0.24
  for (const side of [-1, 1]) {
    // The eye on the far side narrows as the head turns.
    const turn = 1 - Math.max(0, side * look.x) * 0.35
    const ex = fx + side * r * 0.34 * turn
    const ey = fy - r * 0.2
    ctx.fillStyle = '#141010'
    ctx.beginPath()
    ctx.ellipse(ex, ey, r * 0.13 * turn, r * 0.15, 0, 0, TAU)
    ctx.fill()
    ctx.fillStyle = '#fff'
    ctx.beginPath()
    ctx.arc(ex + look.x * r * 0.06, ey + look.y * r * 0.07 - r * 0.02, r * 0.045, 0, TAU)
    ctx.fill()
  }
  ctx.fillStyle = '#141010'
  for (const a of [0.7, 1.15, 1.6, 2.05, 2.5]) {
    ctx.beginPath()
    ctx.arc(fx + Math.cos(a) * r * 0.45, fy + r * 0.1 + Math.sin(a) * r * 0.4, r * 0.05, 0, TAU)
    ctx.fill()
  }
  // The nose points where he is looking, so it is short when he faces the viewer.
  drawCarrot(ctx, fx, fy + r * 0.08, fx + look.x * r * 0.95, fy + r * 0.16 + look.y * r * 0.7, r * 0.13)

  ctx.save()
  ctx.translate(x + look.x * r * 0.08, y - r * 0.74 + look.y * r * 0.06)
  ctx.rotate(look.x * 0.12)
  drawHat(ctx, r, outfit)
  ctx.restore()
}

// The small ready-made snowman on the music player. y is the ground, s its height.
export function drawSnowman(ctx: Ctx, art: SnowArt, x: number, y: number, s: number, look: Look) {
  const base = { x, y: y - s * 0.2, r: s * 0.2 }
  const mid = { x, y: base.y - s * 0.298, r: s * 0.14 }
  const head = { x, y: mid.y - s * 0.21, r: s * 0.1 }
  drawArms(ctx, mid)
  drawBall(ctx, art, base)
  drawBall(ctx, art, mid, 1, 1)
  drawBall(ctx, art, head, 2, 2)
  drawButtons(ctx, mid)
  drawHead(ctx, head, look)
}

export type Tree = { x: number; y: number; h: number }

export function drawTree(ctx: Ctx, { x, y, h }: Tree) {
  const w = h * 0.62
  ctx.fillStyle = '#3a2618'
  ctx.fillRect(x - h * 0.05, y - h * 0.16, h * 0.1, h * 0.16)
  // Three tiers, bottom to top, each with snow on its upper slopes.
  for (let k = 0; k < 3; k++) {
    const tw = w * (1 - k * 0.26)
    const base = y - h * 0.12 - k * h * 0.24
    const top = base - h * 0.42
    ctx.fillStyle = k === 0 ? '#12241a' : '#163022'
    ctx.beginPath()
    ctx.moveTo(x, top)
    ctx.lineTo(x + tw / 2, base)
    ctx.lineTo(x - tw / 2, base)
    ctx.closePath()
    ctx.fill()
    ctx.fillStyle = 'rgba(245,248,255,0.95)'
    ctx.beginPath()
    ctx.moveTo(x, top)
    ctx.lineTo(x + tw * 0.3, top + h * 0.25)
    ctx.quadraticCurveTo(x + tw * 0.12, top + h * 0.2, x, top + h * 0.26)
    ctx.quadraticCurveTo(x - tw * 0.12, top + h * 0.2, x - tw * 0.3, top + h * 0.25)
    ctx.closePath()
    ctx.fill()
  }
}

// A wrapped present standing on y, centred on x, `size` px square.
export function drawGift(ctx: Ctx, x: number, y: number, size: number, box: string, ribbon: string) {
  const l = x - size / 2
  const top = y - size
  ctx.fillStyle = box
  ctx.fillRect(l, top, size, size)
  ctx.fillStyle = 'rgba(0,0,0,0.18)' // shaded right side
  ctx.fillRect(x + size * 0.2, top, size * 0.3, size)
  ctx.fillStyle = box
  ctx.fillRect(l - size * 0.08, top - size * 0.22, size * 1.16, size * 0.26) // lid
  ctx.fillStyle = ribbon
  ctx.fillRect(x - size * 0.09, top - size * 0.22, size * 0.18, size * 1.22)
  ctx.fillRect(l, top + size * 0.35, size, size * 0.16)
  // Bow: two loops and a knot.
  ctx.beginPath()
  ctx.ellipse(x - size * 0.2, top - size * 0.34, size * 0.2, size * 0.12, -0.5, 0, TAU)
  ctx.ellipse(x + size * 0.2, top - size * 0.34, size * 0.2, size * 0.12, 0.5, 0, TAU)
  ctx.fill()
  ctx.beginPath()
  ctx.arc(x, top - size * 0.26, size * 0.08, 0, TAU)
  ctx.fill()
}
