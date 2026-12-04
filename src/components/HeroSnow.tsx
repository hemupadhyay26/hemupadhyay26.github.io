import { useEffect, useRef } from 'react'
import { sfx, wantLoop } from '../data/fxSound'
import { SNOW_SEASON } from '../data/festivals'

/**
 * Falling snow for the hero. Flakes have depth (z): far ones are small, slow and
 * pass behind everything; near ones land on the hero's cards and the ground,
 * pile up as a per-column heightmap, slide down the rounded corners and spill off.
 * Moving the cursor through a pile knocks the snow loose.
 * On phones and tablets, tilting the device pulls the snow (falling and piled) that way.
 */

// Boxes in the hero that catch snow on their top edge (rounded corners included).
const BOX_TARGETS = '.hero-intro, .np-hero'

const COL = 3 // px per heightmap column
const MAX_SLOPE = 1.1 // max height difference between neighbours before snow slides
const SURFACE_CAP = 18 // tallest pile on a card
const GROUND_CAP = 46

function drawTree(ctx: CanvasRenderingContext2D, { x, y, h }: Tree) {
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
function drawGift(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, box: string, ribbon: string) {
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
  ctx.ellipse(x - size * 0.2, top - size * 0.34, size * 0.2, size * 0.12, -0.5, 0, Math.PI * 2)
  ctx.ellipse(x + size * 0.2, top - size * 0.34, size * 0.2, size * 0.12, 0.5, 0, Math.PI * 2)
  ctx.fill()
  ctx.beginPath()
  ctx.arc(x, top - size * 0.26, size * 0.08, 0, Math.PI * 2)
  ctx.fill()
}

function drawSnowman(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  const ball = (cy: number, r: number) => {
    const g = ctx.createRadialGradient(x - r * 0.35, cy - r * 0.4, r * 0.1, x, cy, r)
    g.addColorStop(0, '#ffffff')
    g.addColorStop(1, '#c9d4e6')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(x, cy, r, 0, Math.PI * 2)
    ctx.fill()
  }
  const r1 = s * 0.2
  const r2 = s * 0.14
  const r3 = s * 0.1
  const c1 = y - r1
  const c2 = c1 - r1 - r2 * 0.7
  const c3 = c2 - r2 - r3 * 0.7
  // Stick arms behind the body.
  ctx.strokeStyle = '#4a3020'
  ctx.lineWidth = Math.max(1.5, s * 0.025)
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(x - r2 * 0.8, c2)
  ctx.lineTo(x - r2 * 2.3, c2 - r2 * 0.9)
  ctx.moveTo(x - r2 * 1.9, c2 - r2 * 0.6)
  ctx.lineTo(x - r2 * 2.2, c2 - r2 * 1.3)
  ctx.moveTo(x + r2 * 0.8, c2)
  ctx.lineTo(x + r2 * 2.3, c2 - r2 * 0.5)
  ctx.stroke()
  ball(c1, r1)
  ball(c2, r2)
  ball(c3, r3)
  // Scarf in the site's accent red.
  ctx.fillStyle = '#e0533d'
  ctx.fillRect(x - r3 * 1.05, c3 + r3 * 0.6, r3 * 2.1, r3 * 0.45)
  ctx.fillRect(x + r3 * 0.3, c3 + r3 * 0.8, r3 * 0.45, r3 * 1.3)
  // Hat.
  ctx.fillStyle = '#141010'
  ctx.fillRect(x - r3 * 1.15, c3 - r3 * 0.85, r3 * 2.3, r3 * 0.28)
  ctx.fillRect(x - r3 * 0.7, c3 - r3 * 1.9, r3 * 1.4, r3 * 1.1)
  // Eyes, buttons, carrot nose.
  ctx.fillStyle = '#141010'
  for (const [dx, dy, rr] of [[-0.38, -0.2, 0.12], [0.38, -0.2, 0.12]] as const) {
    ctx.beginPath(); ctx.arc(x + dx * r3, c3 + dy * r3, rr * r3, 0, Math.PI * 2); ctx.fill()
  }
  for (const dy of [-0.4, 0, 0.4]) {
    ctx.beginPath(); ctx.arc(x, c2 + dy * r2, r2 * 0.09, 0, Math.PI * 2); ctx.fill()
  }
  ctx.fillStyle = '#f08a2c'
  ctx.beginPath()
  ctx.moveTo(x, c3 + r3 * 0.05)
  ctx.lineTo(x + r3 * 0.95, c3 + r3 * 0.2)
  ctx.lineTo(x, c3 + r3 * 0.32)
  ctx.closePath()
  ctx.fill()
}

// base[i] is how far the box's edge dips below y at column i (the rounded corners);
// h[i] is the snow on top of it.
type Surface = { x: number; y: number; base: Float32Array; h: Float32Array; cap: number; spill: number }

type Tree = { x: number; y: number; h: number }
type Flake = { x: number; y: number; vx: number; vy: number; r: number; z: number; spin: number; loose?: boolean }

export function HeroSnow({ ready }: { ready: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const hero = canvas?.parentElement
    if (!SNOW_SEASON || !canvas || !hero || !ready) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let W = 0
    let H = 0
    let surfaces: Surface[] = []
    const flakes: Flake[] = []
    let trees: Tree[] = []
    let snowman: { x: number; y: number; s: number } | null = null
    let gifts: { x: number; y: number } | null = null // presents under a tree
    let raf = 0
    let running = false
    let last = performance.now()
    let t = 0
    const mouse = { x: -1e4, y: -1e4, vx: 0, vy: 0 }
    // Sideways gravity from device tilt, -1 (left) to 1 (right); x eases toward target.
    const tilt = { x: 0, target: 0 }

    const makeSurface = (x: number, y: number, w: number, cap: number, radius = 0): Surface | null => {
      const n = Math.floor(w / COL)
      if (n < 3) return null
      const r = Math.min(radius, w / 2)
      const base = new Float32Array(n)
      for (let i = 0; i < n; i++) {
        const d = Math.min(i * COL + COL / 2, w - i * COL - COL / 2) // distance to nearest side
        if (d < r) base[i] = r - Math.sqrt(r * r - (r - d) * (r - d))
      }
      return { x, y, base, h: new Float32Array(n), cap, spill: 0 }
    }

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
        const cs = getComputedStyle(el)
        if (r.width < 8 || cs.display === 'none') return
        // On phones the intro is plain text (no background or border), so there is no card to land on.
        if (cs.backgroundColor === 'rgba(0, 0, 0, 0)' && !parseFloat(cs.borderTopWidth)) return
        const radius = Math.min(parseFloat(cs.borderTopLeftRadius) || 0, r.height / 2)
        const s = makeSurface(r.left - box.left, r.top - box.top, r.width, SURFACE_CAP, radius)
        if (s) next.push(s)
      })
      const ground = makeSurface(0, H, W, GROUND_CAP)
      if (ground) next.push(ground)
      // Re-measuring keeps the snow already piled when a surface keeps its width.
      next.forEach((s, i) => {
        const old = surfaces[i]
        if (old && old.h.length === s.h.length) { s.h = old.h; s.spill = old.spill }
      })
      surfaces = next

      // Scenery on the music player: a few small trees and a snowman.
      const player = hero.querySelector<HTMLElement>('.np-hero')?.getBoundingClientRect()
      const nextTrees: Tree[] = []
      snowman = null
      gifts = null
      if (player && player.width > 8) {
        const l = player.left - box.left
        const w = player.width
        const t = player.top - box.top + 1
        for (const [f, h] of [[0.1, 26], [0.16, 34], [0.22, 22], [0.9, 46]] as const) nextTrees.push({ x: l + w * f, y: t, h })
        snowman = { x: l + w * 0.78, y: t, s: 46 }
        gifts = { x: l + w * 0.9, y: t } // at the foot of the tree right of the snowman
      }
      trees = nextTrees

      const target = Math.round(Math.min(240, (W * H) / 5000))
      while (flakes.length < target) flakes.push(spawn(true))
      flakes.length = Math.min(flakes.length, target + 80)
    }

    const spawn = (anywhere = false): Flake => {
      const z = Math.random() ** 1.4 * 0.85 + 0.15
      return {
        x: Math.random() * W,
        y: anywhere ? Math.random() * H : -10,
        vx: 0,
        vy: 16 + z * 40,
        r: 0.6 + z * 2.4,
        z,
        spin: Math.random() * Math.PI * 2,
      }
    }

    // Snow slides wherever its surface (box edge + snow) is steeper than MAX_SLOPE,
    // so it slumps down the rounded corners and drops off the ends in clumps.
    const settle = (s: Surface) => {
      const { h, base } = s
      const n = h.length
      const level = (i: number) => (i < 0 || i >= n ? -1e3 : h[i] - base[i])
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < n; i++) {
          if (h[i] <= 0) continue
          const e = h[i] - base[i]
          const dl = e - level(i - 1) - tilt.x * 1.5
          const dr = e - level(i + 1) + tilt.x * 1.5
          if (dl <= MAX_SLOPE && dr <= MAX_SLOPE) continue
          const j = dl > dr ? i - 1 : i + 1
          const move = Math.min(h[i], (Math.max(dl, dr) - MAX_SLOPE) / 2)
          h[i] -= move
          if (j >= 0 && j < n) { h[j] += move; continue }
          s.spill += move
          if (s.spill > 3 && s.y < H - 1) {
            s.spill = 0
            dropLoose(s.x + (j < 0 ? 0 : n * COL), s.y + base[i] - h[i])
          }
        }
      }
    }

    const dropLoose = (x: number, y: number) => {
      if (flakes.length > 600) return
      flakes.push({ x, y, vx: (Math.random() - 0.5) * 20, vy: 10, r: 1.2 + Math.random() * 1.2, z: 1, spin: 0, loose: true })
    }

    const land = (f: Flake) => {
      for (const s of surfaces) {
        const i = Math.floor((f.x - s.x) / COL)
        if (i < 0 || i >= s.h.length) continue
        const top = s.y + s.base[i] - s.h[i]
        if (f.y < top - 1 || f.y > top + f.vy * 0.05 + 4) continue
        if (s.h[i] < s.cap) {
          // Each flake spreads over a few columns so piles grow as soft mounds.
          for (let k = -2; k <= 2; k++) {
            const j = i + k
            if (j >= 0 && j < s.h.length) s.h[j] += f.r * (k === 0 ? 1.2 : Math.abs(k) === 1 ? 0.8 : 0.35)
          }
        }
        return true
      }
      return false
    }

    // The cursor scoops snow off piles it passes through.
    const brush = () => {
      const speed = Math.hypot(mouse.vx, mouse.vy)
      if (speed < 40) return
      for (const s of surfaces) {
        if (mouse.y < s.y - s.cap - 12 || mouse.y > s.y + 12) continue
        const i0 = Math.floor((mouse.x - 18 - s.x) / COL)
        const i1 = Math.floor((mouse.x + 18 - s.x) / COL)
        for (let i = Math.max(0, i0); i <= Math.min(s.h.length - 1, i1); i++) {
          const take = Math.min(s.h[i], 3)
          if (take < 0.5) continue
          s.h[i] -= take
          sfx('brush', 0.09)
          if (Math.random() < 0.5) {
            flakes.push({ x: s.x + i * COL, y: s.y + s.base[i] - s.h[i] - 2, vx: mouse.vx * 0.25 + (Math.random() - 0.5) * 40, vy: -30 - Math.random() * 60, r: 1 + Math.random() * 1.4, z: 1, spin: 0, loose: true })
          }
        }
      }
    }

    const step = (dt: number) => {
      t += dt
      const wind = Math.sin(t * 0.23) * 14 + Math.sin(t * 0.71) * 6
      brush()
      mouse.vx *= 0.8
      mouse.vy *= 0.8
      tilt.x += (tilt.target - tilt.x) * Math.min(1, dt * 4)
      const pull = tilt.x * 160

      for (let k = flakes.length - 1; k >= 0; k--) {
        const f = flakes[k]
        f.spin += dt * (0.8 + f.z)
        if (f.loose) {
          f.vy += 260 * dt
          f.vx = f.vx * 0.98 + pull * 1.6 * dt
        } else {
          f.vx += ((wind * f.z + pull * f.z + Math.sin(f.spin) * 10) - f.vx) * dt * 1.5
          const dx = f.x - mouse.x
          const dy = f.y - mouse.y
          const d2 = dx * dx + dy * dy
          if (d2 < 3600 && f.z > 0.5) {
            const push = (1 - d2 / 3600) * 400 * dt
            f.vx += (dx / Math.sqrt(d2 + 1)) * push * 3
            f.y += (dy / Math.sqrt(d2 + 1)) * push * 0.3
          }
        }
        f.x += f.vx * dt
        f.y += f.vy * dt

        // Only near flakes collide; the rest fall past (they read as behind the page).
        if ((f.z > 0.55 || f.loose) && f.vy > 0 && land(f)) {
          if (f.loose) flakes.splice(k, 1)
          else Object.assign(f, spawn())
          continue
        }
        if (f.y > H + 10 || f.x < -30 || f.x > W + 30) {
          if (f.loose) flakes.splice(k, 1)
          else Object.assign(f, spawn(), { x: f.x < -30 ? W + 20 : f.x > W + 30 ? -20 : Math.random() * W })
        }
      }
      surfaces.forEach(settle)
    }

    const draw = () => {
      ctx.clearRect(0, 0, W, H)
      trees.forEach(tree => drawTree(ctx, tree))
      if (gifts) {
        drawGift(ctx, gifts.x - 17, gifts.y, 15, '#c62828', '#f2c14e')
        drawGift(ctx, gifts.x + 16, gifts.y, 11, '#2e7d32', '#e8e2d6')
      }
      if (snowman) drawSnowman(ctx, snowman.x, snowman.y, snowman.s)

      // Piles: soft blue-white shadow layer, then the bright top.
      for (const s of surfaces) {
        let any = false
        for (let i = 0; i < s.h.length; i++) if (s.h[i] > 0.4) { any = true; break }
        if (!any) continue
        // Outline: along the top of the snow, then back along the box edge.
        ctx.beginPath()
        const px = (i: number) => s.x + i * COL + COL / 2
        const py = (i: number) => s.y + s.base[i] - s.h[i]
        ctx.moveTo(px(0), py(0))
        for (let i = 1; i < s.h.length; i++) ctx.quadraticCurveTo(px(i - 1), py(i - 1), (px(i - 1) + px(i)) / 2, (py(i - 1) + py(i)) / 2)
        for (let i = s.h.length - 1; i >= 0; i--) ctx.lineTo(s.x + i * COL + COL / 2, s.y + s.base[i] + 0.5)
        ctx.closePath()
        const grad = ctx.createLinearGradient(0, s.y - s.cap, 0, s.y + 1)
        grad.addColorStop(0, 'rgba(255,255,255,0.97)')
        grad.addColorStop(1, 'rgba(200,215,240,0.9)')
        ctx.fillStyle = grad
        ctx.shadowColor = 'rgba(190,215,255,0.55)'
        ctx.shadowBlur = 8
        ctx.fill()
        ctx.shadowBlur = 0
      }

      for (const f of flakes) {
        ctx.globalAlpha = f.loose ? 0.95 : 0.25 + f.z * 0.7
        ctx.fillStyle = '#fff'
        ctx.beginPath()
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.globalAlpha = 1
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
      wantLoop('wind', true)
      last = performance.now()
      raf = requestAnimationFrame(loop)
    }
    const stop = () => {
      running = false
      wantLoop('wind', false)
      cancelAnimationFrame(raf)
    }

    const onMove = (e: PointerEvent) => {
      const box = hero.getBoundingClientRect()
      const x = e.clientX - box.left
      const y = e.clientY - box.top
      if (mouse.x > -1e3) {
        mouse.vx = (x - mouse.x) * 60
        mouse.vy = (y - mouse.y) * 60
      }
      mouse.x = x
      mouse.y = y
    }
    const onLeave = () => { mouse.x = mouse.y = -1e4 }

    // gamma is left/right tilt in portrait; in landscape the axes swap.
    const onTilt = (e: DeviceOrientationEvent) => {
      if (e.gamma == null || e.beta == null) return
      const angle = screen.orientation?.angle ?? 0
      const deg = angle === 90 ? e.beta : angle === 270 ? -e.beta : angle === 180 ? -e.gamma : e.gamma
      tilt.target = Math.max(-1, Math.min(1, deg / 45))
    }
    // iOS only delivers orientation after the visitor allows it, from a tap.
    // touchend, not click: iOS skips click on taps over non-interactive areas.
    type IOSOrientation = { requestPermission?: () => Promise<string> }
    const stopAsking = () => {
      hero.removeEventListener('touchend', askTilt)
      hero.removeEventListener('click', askTilt)
    }
    const askTilt = () => {
      const DOE = DeviceOrientationEvent as unknown as IOSOrientation
      if (!DOE.requestPermission) return stopAsking()
      DOE.requestPermission().then(r => { if (r === 'granted') stopAsking() }).catch(() => {})
    }

    // Re-measure every second too: the hero text slides in after mount and fonts can swap.
    const settleTimer = window.setInterval(measure, 1000)
    measure()
    const resize = new ResizeObserver(() => measure())
    resize.observe(hero)
    const visible = new IntersectionObserver(([e]) => (e.isIntersecting && !document.hidden ? start() : stop()))
    visible.observe(hero)
    const onVis = () => (document.hidden ? stop() : start())
    document.addEventListener('visibilitychange', onVis)
    hero.addEventListener('pointermove', onMove)
    hero.addEventListener('pointerleave', onLeave)
    window.addEventListener('deviceorientation', onTilt)
    hero.addEventListener('touchend', askTilt)
    hero.addEventListener('click', askTilt)

    return () => {
      stop()
      clearInterval(settleTimer)
      resize.disconnect()
      visible.disconnect()
      document.removeEventListener('visibilitychange', onVis)
      hero.removeEventListener('pointermove', onMove)
      hero.removeEventListener('pointerleave', onLeave)
      window.removeEventListener('deviceorientation', onTilt)
      stopAsking()
    }
  }, [ready])

  return SNOW_SEASON ? <canvas ref={canvasRef} className="hero-snow" aria-hidden="true" /> : null
}
