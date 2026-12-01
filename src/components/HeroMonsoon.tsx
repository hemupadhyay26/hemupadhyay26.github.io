import { useEffect, useRef } from 'react'
import { sfx, wantLoop } from '../data/fxSound'
import { MONSOON_SEASON } from '../data/festivals'

/**
 * Monsoon in the hero: slanted rain with depth (far drops pass behind, near ones
 * hit). Rain fills shallow puddles on the cards' tops; the water levels out,
 * drains off the rounded corners and runs off the edges in drips. Drops splash
 * and ring ripples on the water, the cursor works like an umbrella, moving it
 * through a puddle sloshes the water, and lightning flashes now and then.
 */

const BOX_TARGETS = '.hero-intro, .np-hero'
const COL = 3
const WATER_CAP = 7
const FLOW = 0.5 // how fast water levels out between columns
const GRAVITY = 900
const UMBRELLA = 46 // cursor radius that keeps the rain off

type Surface = { x: number; y: number; base: Float32Array; w: Float32Array; spill: number }
type Drop = { x: number; y: number; vx: number; vy: number; z: number }
type Bit = { x: number; y: number; vx: number; vy: number; life: number; size: number }
type Ripple = { x: number; y: number; r: number; max: number; life: number }

export function HeroMonsoon({ ready }: { ready: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const hero = canvas?.parentElement
    if (!MONSOON_SEASON || !canvas || !hero || !ready) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let W = 0
    let H = 0
    let surfaces: Surface[] = []
    const drops: Drop[] = []
    const bits: Bit[] = [] // splash droplets and runoff drips
    const ripples: Ripple[] = []
    const mouse = { x: -1e4, y: -1e4, vx: 0 }
    let raf = 0
    let running = false
    let last = performance.now()
    let t = 0
    let strikeAge = 1e3 // seconds since the last lightning strike
    let nextFlash = 3 + Math.random() * 2
    let bolts: { pts: { x: number; y: number }[]; width: number }[] = []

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
        next.push({ x: r.left - box.left, y: r.top - box.top, base, w: new Float32Array(n), spill: 0 })
      })
      // Keep the water already pooled when a card keeps its width.
      next.forEach((s, i) => {
        const old = surfaces[i]
        if (old && old.w.length === s.w.length) s.w = old.w
      })
      surfaces = next
      const target = Math.round(Math.min(380, (W * H) / 2600))
      while (drops.length < target) drops.push(spawn(true))
      drops.length = Math.min(drops.length, target)
    }

    const wind = () => 240 + Math.sin(t * 0.3) * 80
    const spawn = (anywhere = false): Drop => {
      const z = 0.3 + Math.random() * 0.7
      const vy = 650 + z * 450
      return { x: Math.random() * (W + 200) - 100, y: anywhere ? Math.random() * H : -30 - Math.random() * 60, vx: wind() * z, vy, z }
    }

    const ripple = (x: number, y: number, max = 12) => {
      if (ripples.length < 120) ripples.push({ x, y, r: 1, max, life: 0.6 })
    }
    const splash = (x: number, y: number, n: number) => {
      for (let k = 0; k < n && bits.length < 500; k++) {
        bits.push({ x, y: y - 1, vx: (Math.random() - 0.5) * 120, vy: -60 - Math.random() * 120, life: 0.5, size: 1 + Math.random() * 0.8 })
      }
    }

    // Top of the water (or the bare card) at x; null if x is off every card.
    const hit = (x: number) => {
      for (const s of surfaces) {
        const i = Math.floor((x - s.x) / COL)
        if (i >= 0 && i < s.w.length) return { s, i, top: s.y + s.base[i] - s.w[i] }
      }
      return null
    }

    // Water flows toward lower neighbours (the corners dip, so it drains there)
    // and runs off the ends as drips.
    const flow = (s: Surface, dt: number) => {
      const { w, base } = s
      const n = w.length
      for (let i = 0; i < n - 1; i++) {
        const diff = (w[i] - base[i]) - (w[i + 1] - base[i + 1])
        let move = diff * FLOW
        move = move > 0 ? Math.min(move, w[i]) : Math.max(move, -w[i + 1])
        w[i] -= move
        w[i + 1] += move
      }
      for (const end of [0, n - 1]) {
        const out = Math.min(w[end], w[end] * 0.7 * dt)
        w[end] -= out
        s.spill += out
        if (s.spill > 0.6 && bits.length < 500) {
          s.spill = 0
          const x = s.x + (end === 0 ? 0 : n * COL)
          bits.push({ x, y: s.y + base[end], vx: (end === 0 ? -1 : 1) * 12, vy: 20, life: 2, size: 1.6 })
        }
      }
      // A little evaporation so puddles stay shallow in light rain.
      for (let i = 0; i < n; i++) if (w[i] > 0) w[i] = Math.max(0, Math.min(WATER_CAP, w[i] - dt * 0.05))
    }

    // A jagged main channel from the top of the hero down toward the cards,
    // with thinner forks splitting off it (and forks off the forks).
    const makeBolts = () => {
      const out: { pts: { x: number; y: number }[]; width: number }[] = []
      const grow = (x: number, y: number, dir: number, steps: number, width: number, depth: number) => {
        const pts = [{ x, y }]
        for (let i = 0; i < steps; i++) {
          const p = pts[pts.length - 1]
          const next = { x: p.x + dir * (6 + Math.random() * 14) + (Math.random() - 0.5) * 34, y: p.y + 16 + Math.random() * 22 }
          pts.push(next)
          if (depth < 2 && i > 1 && Math.random() < 0.2) {
            grow(next.x, next.y, Math.random() < 0.5 ? -1 : 1, 3 + Math.floor(Math.random() * 5), width * 0.5, depth + 1)
          }
        }
        out.push({ pts, width })
      }
      const steps = Math.round((H * (0.55 + Math.random() * 0.3)) / 27)
      grow(W * (0.15 + Math.random() * 0.7), -10, (Math.random() - 0.5) * 0.6, steps, 2.6, 0)
      return out
    }

    // Brightness over time: three quick flickers, then a fading afterglow.
    const flashAt = (age: number) => {
      let f = 0.25 * Math.exp(-age * 2.5)
      for (const [at, peak] of [[0, 1], [0.11, 0.6], [0.24, 0.9], [0.42, 0.35]]) {
        if (age >= at) f += peak * Math.exp(-(age - at) * 14)
      }
      return Math.min(1, f)
    }

    const step = (dt: number) => {
      t += dt
      nextFlash -= dt
      if (nextFlash <= 0) {
        strikeAge = 0
        bolts = makeBolts()
        sfx('thunder', 2)
        nextFlash = 10 + Math.random() * 8
      }
      strikeAge += dt
      if (strikeAge > 0.65) bolts = []

      const wv = wind()
      for (const d of drops) {
        d.vx += (wv * d.z - d.vx) * dt * 2
        const py = d.y
        d.x += d.vx * dt
        d.y += d.vy * dt
        // Umbrella: drops reaching the cursor from above splash off it.
        const dx = d.x - mouse.x
        const dy = d.y - mouse.y
        if (d.z > 0.55 && dy < 0 && dx * dx + dy * dy < UMBRELLA * UMBRELLA) {
          if (Math.random() < 0.3) splash(d.x, d.y, 2)
          Object.assign(d, spawn())
          continue
        }
        if (d.z > 0.6) {
          const h = hit(d.x)
          if (h && py <= h.top && d.y >= h.top) {
            if (h.s.w[h.i] < WATER_CAP) h.s.w[h.i] += 0.8 * d.z
            if (Math.random() < 0.35) splash(d.x, h.top, 2)
            if (h.s.w[h.i] > 0.8 && Math.random() < 0.3) ripple(d.x, h.top)
            Object.assign(d, spawn())
            continue
          }
        }
        if (d.y > H) {
          if (d.z > 0.6 && Math.random() < 0.25) {
            splash(d.x, H, 2)
            ripple(d.x, H - 2, 16)
          }
          Object.assign(d, spawn())
        }
      }

      for (let i = bits.length - 1; i >= 0; i--) {
        const b = bits[i]
        b.life -= dt
        b.vy += GRAVITY * dt
        b.x += b.vx * dt
        b.y += b.vy * dt
        if (b.life <= 0 || b.y > H + 10) bits.splice(i, 1)
      }
      for (let i = ripples.length - 1; i >= 0; i--) {
        const r = ripples[i]
        r.life -= dt
        r.r += (r.max / 0.6) * dt
        if (r.life <= 0) ripples.splice(i, 1)
      }

      for (const s of surfaces) for (let k = 0; k < 4; k++) flow(s, dt / 4)
      mouse.vx *= 0.85
    }

    const draw = () => {
      ctx.clearRect(0, 0, W, H)
      const flash = strikeAge < 3 ? flashAt(strikeAge) : 0
      // A cool wet tint over the hero; lightning washes the whole hero in light.
      ctx.fillStyle = `rgba(30,45,70,${0.16 + flash * 0.1})`
      ctx.fillRect(0, 0, W, H)
      if (flash > 0.01) {
        ctx.fillStyle = `rgba(215,230,255,${flash * 0.5})`
        ctx.fillRect(0, 0, W, H)
      }
      if (bolts.length) {
        // The bolt races down in the first 60 ms, then flickers with the flash.
        const reveal = Math.min(1, strikeAge / 0.06)
        const a = Math.min(1, flash * 1.4)
        ctx.lineCap = 'round'
        ctx.lineJoin = 'round'
        for (const pass of [0, 1]) {
          for (const b of bolts) {
            const n = Math.max(2, Math.ceil(b.pts.length * reveal))
            ctx.beginPath()
            ctx.moveTo(b.pts[0].x, b.pts[0].y)
            for (let i = 1; i < n; i++) ctx.lineTo(b.pts[i].x, b.pts[i].y)
            if (pass === 0) {
              ctx.strokeStyle = `rgba(160,195,255,${0.35 * a})`
              ctx.lineWidth = b.width * 6
              ctx.shadowColor = 'rgba(170,205,255,0.9)'
              ctx.shadowBlur = 30
            } else {
              ctx.strokeStyle = `rgba(250,252,255,${a})`
              ctx.lineWidth = b.width * 1.4
              ctx.shadowBlur = 0
            }
            ctx.stroke()
          }
        }
        ctx.shadowBlur = 0
      }

      ctx.lineCap = 'round'
      for (const d of drops) {
        ctx.strokeStyle = `rgba(190,215,245,${0.12 + d.z * 0.4})`
        ctx.lineWidth = 0.6 + d.z * 0.9
        ctx.beginPath()
        ctx.moveTo(d.x, d.y)
        ctx.lineTo(d.x - d.vx * 0.018, d.y - d.vy * 0.018)
        ctx.stroke()
      }

      // Puddles: water body, then a bright surface line with a slight shimmer.
      for (const s of surfaces) {
        let any = false
        for (let i = 0; i < s.w.length; i++) if (s.w[i] > 0.3) { any = true; break }
        if (!any) continue
        const top = (i: number) => s.y + s.base[i] - s.w[i] - (s.w[i] > 0.5 ? Math.sin(t * 4 + i * 0.5) * 0.35 : 0)
        ctx.beginPath()
        for (let i = 0; i < s.w.length; i++) ctx.lineTo(s.x + i * COL + COL / 2, top(i))
        for (let i = s.w.length - 1; i >= 0; i--) ctx.lineTo(s.x + i * COL + COL / 2, s.y + s.base[i] + 0.5)
        ctx.closePath()
        ctx.fillStyle = 'rgba(110,165,230,0.42)'
        ctx.fill()
        ctx.strokeStyle = 'rgba(210,235,255,0.75)'
        ctx.lineWidth = 1
        ctx.beginPath()
        let pen = false
        for (let i = 0; i < s.w.length; i++) {
          if (s.w[i] < 0.3) { pen = false; continue }
          const x = s.x + i * COL + COL / 2
          if (pen) ctx.lineTo(x, top(i))
          else ctx.moveTo(x, top(i))
          pen = true
        }
        ctx.stroke()
      }

      ctx.lineWidth = 1
      for (const r of ripples) {
        ctx.strokeStyle = `rgba(210,235,255,${(r.life / 0.6) * 0.7})`
        ctx.beginPath()
        ctx.ellipse(r.x, r.y, r.r, r.r * 0.22, 0, 0, Math.PI * 2)
        ctx.stroke()
      }

      ctx.fillStyle = 'rgba(200,225,250,0.85)'
      for (const b of bits) ctx.fillRect(b.x - b.size / 2, b.y - b.size / 2, b.size, b.size * 1.4)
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
      wantLoop('rain', true)
      last = performance.now()
      raf = requestAnimationFrame(loop)
    }
    const stop = () => {
      running = false
      wantLoop('rain', false)
      cancelAnimationFrame(raf)
    }

    // Moving through a puddle sloshes the water and rings ripples.
    const onMove = (e: PointerEvent) => {
      const box = hero.getBoundingClientRect()
      const x = e.clientX - box.left
      const y = e.clientY - box.top
      if (mouse.x > -1e3) mouse.vx = (x - mouse.x) * 60
      mouse.x = x
      mouse.y = y
      const h = hit(x)
      if (!h || Math.abs(y - h.top) > 14 || h.s.w[h.i] < 0.4) return
      const push = Math.max(-3, Math.min(3, mouse.vx / 400))
      const j = h.i + Math.sign(push) * 3
      if (j >= 0 && j < h.s.w.length) {
        const move = Math.min(h.s.w[h.i], Math.abs(push))
        h.s.w[h.i] -= move
        h.s.w[j] += move
      }
      if (Math.random() < 0.5) ripple(x, h.top, 18)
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
    hero.addEventListener('pointermove', onMove)
    hero.addEventListener('pointerleave', onLeave)

    return () => {
      stop()
      clearInterval(measureTimer)
      resize.disconnect()
      visible.disconnect()
      document.removeEventListener('visibilitychange', onVis)
      hero.removeEventListener('pointermove', onMove)
      hero.removeEventListener('pointerleave', onLeave)
    }
  }, [ready])

  return MONSOON_SEASON ? <canvas ref={canvasRef} className="hero-fx" aria-hidden="true" /> : null
}
