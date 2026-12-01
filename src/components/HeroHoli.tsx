import { useEffect, useRef } from 'react'
import { sfx } from '../data/fxSound'
import { HOLI_SEASON } from '../data/festivals'

/**
 * Holi in the hero: clouds of gulal are thrown in from the edges, slow down in the
 * air and drift; grains that land on the cards pile up in coloured mounds that
 * follow the rounded corners and slowly fade. Clicking empty hero space fires a
 * pichkari arc at the cursor, water balloons now and then burst on the cards,
 * and the cursor sprinkles a gulal trail.
 */

const BOX_TARGETS = '.hero-intro, .np-hero'
const PALETTE: [number, number, number][] = [
  [255, 61, 139], [46, 230, 107], [255, 214, 10], [47, 168, 255], [255, 138, 0], [166, 91, 255],
]
const COL = 3
const MAX_SLOPE = 1.2
const PILE_CAP = 14
const WATER_GRAVITY = 620

type RGB = [number, number, number]
type Surface = { x: number; y: number; base: Float32Array; h: Float32Array; rgb: Float32Array }
// kind: grain (lands and piles), haze (soft cloud, never lands), drop (water, splats).
type Particle = { x: number; y: number; px: number; py: number; vx: number; vy: number; life: number; max: number; size: number; c: RGB; kind: 'grain' | 'haze' | 'drop' }
type Drip = { x: number; y: number; len: number; max: number; c: RGB; life: number }
type Jet = { x: number; y: number; vx: number; vy: number; c: RGB; left: number }
type Balloon = { x: number; y: number; vx: number; vy: number; c: RGB; spin: number }

const pick = () => PALETTE[Math.floor(Math.random() * PALETTE.length)]
const css = (c: RGB, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`

export function HeroHoli({ ready }: { ready: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const hero = canvas?.parentElement
    if (!HOLI_SEASON || !canvas || !hero || !ready) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let W = 0
    let H = 0
    let surfaces: Surface[] = []
    const parts: Particle[] = []
    const drips: Drip[] = []
    const balloons: Balloon[] = []
    const jets: Jet[] = []
    const mouse = { x: -1e4, y: -1e4 }
    let raf = 0
    let running = false
    let last = performance.now()
    let t = 0
    let nextPuff = 0.8
    let nextBalloon = 5

    const measure = () => {
      const box = hero.getBoundingClientRect()
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      if (box.width !== W || box.height !== H) {
        W = box.width
        H = box.height
        canvas.width = Math.round(W * dpr)
        canvas.height = Math.round(H * dpr)
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      }
      const next: Surface[] = []
      hero.querySelectorAll<HTMLElement>(BOX_TARGETS).forEach(el => {
        const r = el.getBoundingClientRect()
        const n = Math.floor(r.width / COL)
        if (n < 3) return
        // On phones the intro is plain text (no background or border), so there is no card to land on.
        const cs = getComputedStyle(el)
        if (cs.backgroundColor === 'rgba(0, 0, 0, 0)' && !parseFloat(cs.borderTopWidth)) return
        const radius = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, r.height / 2, r.width / 2)
        const base = new Float32Array(n)
        for (let i = 0; i < n; i++) {
          const d = Math.min(i * COL + COL / 2, r.width - i * COL - COL / 2)
          if (d < radius) base[i] = radius - Math.sqrt(radius * radius - (radius - d) * (radius - d))
        }
        next.push({ x: r.left - box.left, y: r.top - box.top, base, h: new Float32Array(n), rgb: new Float32Array(n * 3) })
      })
      // Keep the colour already piled when a card keeps its width.
      next.forEach((s, i) => {
        const old = surfaces[i]
        if (old && old.h.length === s.h.length) { s.h = old.h; s.rgb = old.rgb }
      })
      surfaces = next
    }

    // Top edge of a surface at x (rounded corners included); null if off the card.
    const hit = (x: number) => {
      for (const s of surfaces) {
        const i = Math.floor((x - s.x) / COL)
        if (i >= 0 && i < s.h.length) return { s, i, top: s.y + s.base[i] - s.h[i] }
      }
      return null
    }

    const deposit = (s: Surface, i: number, amount: number, c: RGB, spread = 2) => {
      for (let k = -spread; k <= spread; k++) {
        const j = i + k
        if (j < 0 || j >= s.h.length || s.h[j] >= PILE_CAP) continue
        const add = amount * (1 - Math.abs(k) / (spread + 1))
        const total = s.h[j] + add
        for (let ch = 0; ch < 3; ch++) s.rgb[j * 3 + ch] = (s.rgb[j * 3 + ch] * s.h[j] + c[ch] * add) / total
        s.h[j] = total
      }
    }

    const settle = (s: Surface) => {
      const { h, base } = s
      const n = h.length
      const level = (i: number) => (i < 0 || i >= n ? -1e3 : h[i] - base[i])
      for (let i = 0; i < n; i++) {
        if (h[i] <= 0) continue
        const e = h[i] - base[i]
        const dl = e - level(i - 1)
        const dr = e - level(i + 1)
        if (dl <= MAX_SLOPE && dr <= MAX_SLOPE) continue
        const j = dl > dr ? i - 1 : i + 1
        const move = Math.min(h[i], (Math.max(dl, dr) - MAX_SLOPE) / 2)
        h[i] -= move
        if (j >= 0 && j < n) {
          const total = h[j] + move
          for (let ch = 0; ch < 3; ch++) s.rgb[j * 3 + ch] = (s.rgb[j * 3 + ch] * h[j] + s.rgb[i * 3 + ch] * move) / total
          h[j] = total
        }
      }
    }

    // A handful of gulal thrown in from an edge: fine grains plus a soft haze.
    const puff = () => {
      sfx('whoosh', 0.3)
      const side = Math.random()
      const c = pick()
      const x = side < 0.35 ? -10 : side < 0.7 ? W + 10 : W * (0.2 + Math.random() * 0.6)
      const y = side < 0.7 ? H * (0.25 + Math.random() * 0.45) : H + 10
      // Half the throws drift over a card so powder lands on it.
      const card = surfaces.length && Math.random() < 0.5 ? surfaces[Math.floor(Math.random() * surfaces.length)] : null
      const tx = card ? card.x + card.h.length * COL * (0.2 + Math.random() * 0.6) : W * (0.25 + Math.random() * 0.5)
      const ty = card ? card.y - 60 - Math.random() * 60 : H * (0.1 + Math.random() * 0.4)
      const dx = tx - x
      const dy = ty - y
      const d = Math.hypot(dx, dy)
      const speed = 700 + Math.random() * 350
      for (let k = 0; k < 140 && parts.length < 1800; k++) {
        const haze = k < 18
        const spread = (Math.random() - 0.5) * (haze ? 0.9 : 0.7)
        const v = speed * (0.4 + Math.random() * 0.7)
        const ang = Math.atan2(dy / d, dx / d) + spread
        const max = haze ? 3.5 + Math.random() * 2 : 8 + Math.random() * 4
        parts.push({
          x, y, px: x, py: y, vx: Math.cos(ang) * v, vy: Math.sin(ang) * v, life: max, max,
          size: haze ? 18 + Math.random() * 26 : 1.4 + Math.random() * 2, c, kind: haze ? 'haze' : 'grain',
        })
      }
    }

    const splash = (x: number, y: number, c: RGB, count: number) => {
      for (let k = 0; k < count && parts.length < 1800; k++) {
        const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.4
        const v = 60 + Math.random() * 160
        parts.push({ x, y: y - 2, px: x, py: y - 2, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1.2, max: 1.2, size: 1.5 + Math.random() * 1.5, c, kind: 'drop' })
      }
    }

    // Colour splat on a card: a heap on top plus a few drips down its face.
    const splat = (s: Surface, i: number, x: number, c: RGB, big: boolean) => {
      deposit(s, i, big ? 9 : 2.2, c, big ? 8 : 3)
      const n = big ? 3 + Math.floor(Math.random() * 3) : Math.random() < 0.25 ? 1 : 0
      for (let k = 0; k < n && drips.length < 60; k++) {
        const max = 14 + Math.random() * (big ? 40 : 18)
        drips.push({ x: x + (Math.random() - 0.5) * (big ? 40 : 8), y: s.y + s.base[i] + 1, len: 0, max, c, life: 4 + Math.random() * 2 })
      }
    }

    // Pichkari: a water arc from the bottom edge that lands on (tx, ty).
    const pichkari = (tx: number, ty: number) => {
      const c = pick()
      const x0 = Math.min(W - 20, Math.max(20, tx + (tx > W / 2 ? -1 : 1) * W * 0.25))
      const y0 = H
      const T = 0.75
      const vx = (tx - x0) / T
      const vy = (ty - y0) / T - 0.5 * WATER_GRAVITY * T
      jets.push({ x: x0, y: y0, vx, vy, c, left: 0.35 })
      sfx('squirt', 0.15)
    }

    const throwBalloon = () => {
      if (!surfaces.length) return
      const s = surfaces[Math.floor(Math.random() * surfaces.length)]
      const tx = s.x + s.h.length * COL * (0.2 + Math.random() * 0.6)
      const ty = s.y
      const fromLeft = Math.random() < 0.5
      const x0 = fromLeft ? -20 : W + 20
      const y0 = H * (0.3 + Math.random() * 0.4)
      const T = 1.2
      balloons.push({ x: x0, y: y0, vx: (tx - x0) / T, vy: (ty - y0) / T - 0.5 * WATER_GRAVITY * T, c: pick(), spin: 0 })
    }

    const step = (dt: number) => {
      t += dt
      nextPuff -= dt
      if (nextPuff <= 0) {
        puff()
        nextPuff = 1.4 + Math.random() * 1.8
      }
      nextBalloon -= dt
      if (nextBalloon <= 0) {
        throwBalloon()
        nextBalloon = 7 + Math.random() * 6
      }

      // Each pichkari sprays a stream for a moment.
      for (let i = jets.length - 1; i >= 0; i--) {
        const j = jets[i]
        j.left -= dt
        for (let k = 0; k < 3 && parts.length < 1800; k++) {
          const jit = 1 + (Math.random() - 0.5) * 0.06
          parts.push({ x: j.x, y: j.y, px: j.x, py: j.y, vx: j.vx * jit, vy: j.vy * jit, life: 2.5, max: 2.5, size: 2.2 + Math.random() * 1.4, c: j.c, kind: 'drop' })
        }
        if (j.left <= 0) jets.splice(i, 1)
      }

      for (let i = balloons.length - 1; i >= 0; i--) {
        const b = balloons[i]
        const py = b.y
        b.vy += WATER_GRAVITY * dt
        b.x += b.vx * dt
        b.y += b.vy * dt
        b.spin += dt * 4
        const h = b.vy > 0 ? hit(b.x) : null
        if (h && py <= h.top && b.y >= h.top) {
          splat(h.s, h.i, b.x, b.c, true)
          sfx('pop')
          splash(b.x, h.top, b.c, 34)
          balloons.splice(i, 1)
        } else if (b.y > H + 40 || b.x < -60 || b.x > W + 60) balloons.splice(i, 1)
      }

      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i]
        p.life -= dt
        if (p.life <= 0 || p.y > H + 30) {
          parts.splice(i, 1)
          continue
        }
        p.px = p.x
        p.py = p.y
        if (p.kind === 'drop') {
          p.vy += WATER_GRAVITY * dt
        } else {
          // Powder: heavy air drag, a light pull down and a slow drift.
          const drag = p.kind === 'haze' ? 1.8 : 1.4
          p.vx -= p.vx * drag * dt
          p.vy -= p.vy * drag * dt
          p.vy += (p.kind === 'haze' ? 6 : 60) * dt
          p.vx += Math.sin(t * 0.6 + p.y * 0.01) * 8 * dt
          if (p.kind === 'haze') p.size += dt * 6
        }
        p.x += p.vx * dt
        p.y += p.vy * dt
        if (p.kind === 'haze' || p.vy <= 0) continue
        const h = hit(p.x)
        if (h && p.py <= h.top && p.y >= h.top) {
          if (p.kind === 'grain') deposit(h.s, h.i, p.size * 0.9, p.c, 1)
          else splat(h.s, h.i, p.x, p.c, false)
          parts.splice(i, 1)
        }
      }

      for (let i = drips.length - 1; i >= 0; i--) {
        const d = drips[i]
        d.life -= dt
        d.len = Math.min(d.max, d.len + dt * (18 + (d.max - d.len) * 0.6))
        if (d.life <= 0) drips.splice(i, 1)
      }

      for (const s of surfaces) {
        settle(s)
        // Colour slowly fades so the cards never fill up.
        for (let i = 0; i < s.h.length; i++) if (s.h[i] > 0) s.h[i] = Math.max(0, s.h[i] - dt * 0.12)
      }
    }

    const draw = () => {
      ctx.clearRect(0, 0, W, H)

      for (const p of parts) {
        if (p.kind !== 'haze') continue
        const a = (p.life / p.max) * 0.3
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size)
        g.addColorStop(0, css(p.c, a))
        g.addColorStop(1, css(p.c, 0))
        ctx.fillStyle = g
        ctx.beginPath()
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2)
        ctx.fill()
      }

      for (const d of drips) {
        const a = Math.min(1, d.life / 1.5) * 0.85
        ctx.strokeStyle = css(d.c, a)
        ctx.fillStyle = css(d.c, a)
        ctx.lineWidth = 2.6
        ctx.lineCap = 'round'
        ctx.beginPath()
        ctx.moveTo(d.x, d.y)
        ctx.lineTo(d.x, d.y + d.len)
        ctx.stroke()
        ctx.beginPath()
        ctx.arc(d.x, d.y + d.len, 2.4, 0, Math.PI * 2)
        ctx.fill()
      }

      // Coloured piles, one thin column at a time so colours can blend along the top.
      for (const s of surfaces) {
        for (let i = 0; i < s.h.length; i++) {
          const h = s.h[i]
          if (h < 0.35) continue
          ctx.fillStyle = `rgb(${s.rgb[i * 3] | 0},${s.rgb[i * 3 + 1] | 0},${s.rgb[i * 3 + 2] | 0})`
          const top = s.y + s.base[i] - h
          ctx.fillRect(s.x + i * COL, top + 1.5, COL + 0.6, h - 0.7)
          // Round cap so the heap reads as soft powder, not bars.
          ctx.beginPath()
          ctx.arc(s.x + i * COL + COL / 2, top + 1.8, COL * 0.85, 0, Math.PI * 2)
          ctx.fill()
        }
      }

      for (const p of parts) {
        if (p.kind === 'haze') continue
        const a = Math.min(1, (p.life / p.max) * 2)
        if (p.kind === 'drop') {
          ctx.strokeStyle = css(p.c, a)
          ctx.lineWidth = p.size
          ctx.lineCap = 'round'
          ctx.beginPath()
          ctx.moveTo(p.px, p.py)
          ctx.lineTo(p.x, p.y)
          ctx.stroke()
        } else {
          ctx.fillStyle = css(p.c, a * 0.9)
          ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size)
        }
      }

      for (const b of balloons) {
        const wob = 1 + Math.sin(b.spin) * 0.06
        const g = ctx.createRadialGradient(b.x - 4, b.y - 5, 1, b.x, b.y, 12)
        g.addColorStop(0, '#ffffff')
        g.addColorStop(0.25, css(b.c))
        g.addColorStop(1, css(b.c.map(v => v * 0.6) as RGB))
        ctx.fillStyle = g
        ctx.beginPath()
        ctx.ellipse(b.x, b.y, 9 * wob, 11 / wob, Math.atan2(b.vy, b.vx) + Math.PI / 2, 0, Math.PI * 2)
        ctx.fill()
      }
    }

    const loop = (now: number) => {
      const dt = Math.min((now - last) / 1000, 1 / 30)
      last = now
      step(dt)
      draw()
      raf = requestAnimationFrame(loop)
    }
    const start = () => {
      if (running) return
      running = true
      last = performance.now()
      raf = requestAnimationFrame(loop)
    }
    const stop = () => {
      running = false
      cancelAnimationFrame(raf)
    }

    // Click empty hero space to fire the pichkari at that spot.
    const onDown = (e: PointerEvent) => {
      if ((e.target as HTMLElement).closest('a, button, input, [role="button"]')) return
      const box = hero.getBoundingClientRect()
      pichkari(e.clientX - box.left, e.clientY - box.top)
    }

    // The cursor sprinkles gulal whose colour slowly cycles.
    const onMove = (e: PointerEvent) => {
      const box = hero.getBoundingClientRect()
      const x = e.clientX - box.left
      const y = e.clientY - box.top
      if (mouse.x > -1e3) {
        const n = Math.min(5, Math.ceil(Math.hypot(x - mouse.x, y - mouse.y) / 10))
        const c = PALETTE[Math.floor(t / 1.5) % PALETTE.length]
        for (let k = 0; k < n && parts.length < 1800; k++) {
          const max = 1.5 + Math.random()
          parts.push({ x, y, px: x, py: y, vx: (Math.random() - 0.5) * 70, vy: (Math.random() - 0.5) * 50, life: max, max, size: 1.2 + Math.random() * 1.4, c, kind: 'grain' })
        }
      }
      mouse.x = x
      mouse.y = y
    }
    const onLeave = () => { mouse.x = mouse.y = -1e4 }

    const measureTimer = window.setInterval(measure, 1000)
    measure()
    const resize = new ResizeObserver(() => measure())
    resize.observe(hero)
    const visible = new IntersectionObserver(([e]) => (e.isIntersecting && !document.hidden ? start() : stop()))
    visible.observe(hero)
    const onVis = () => (document.hidden ? stop() : start())
    document.addEventListener('visibilitychange', onVis)
    hero.addEventListener('pointerdown', onDown)
    hero.addEventListener('pointermove', onMove)
    hero.addEventListener('pointerleave', onLeave)

    return () => {
      stop()
      clearInterval(measureTimer)
      resize.disconnect()
      visible.disconnect()
      document.removeEventListener('visibilitychange', onVis)
      hero.removeEventListener('pointerdown', onDown)
      hero.removeEventListener('pointermove', onMove)
      hero.removeEventListener('pointerleave', onLeave)
    }
  }, [ready])

  return HOLI_SEASON ? <canvas ref={canvasRef} className="hero-fx" aria-hidden="true" /> : null
}
