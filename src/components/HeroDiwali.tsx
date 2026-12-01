import { useEffect, useRef } from 'react'
import { sfx } from '../data/fxSound'
import { DIWALI_SEASON } from '../data/festivals'

/**
 * Diwali in the hero: rockets rise and burst into sparks that fall under gravity,
 * bounce off the hero's cards and settle as fading embers. Diyas light up one by
 * one and flare when sparks land on them, sky lanterns drift up, and the cursor
 * trails sparkler sparks. Clicking empty hero space launches a rocket.
 */

const BOX_TARGETS = '.hero-intro, .np-hero'
const COLORS = ['#ffd36b', '#ff9f1c', '#ff5d8f', '#c77dff', '#5ee6a8', '#6fd3ff', '#fff3c4']
const GRAVITY = 90
const ROCKET_GRAVITY = 320

type Box = { l: number; r: number; t: number; radius: number }
type Spark = { x: number; y: number; px: number; py: number; vx: number; vy: number; life: number; max: number; color: string; size: number; resting: boolean }
type Rocket = { x: number; y: number; vx: number; vy: number; color: string; burstAt: number }
type Lantern = { x: number; y: number; vy: number; phase: number; s: number }
type Diya = { x: number; y: number; s: number; phase: number; litAt: number; lit: boolean; flare: number }

function drawDiya(ctx: CanvasRenderingContext2D, { x, y, s, phase, litAt, flare }: Diya, t: number) {
  // Grows from nothing when lit, and flares when a spark lands on it.
  const on = Math.min(1, Math.max(0, (t - litAt) / 0.35))
  const flicker = (1 + Math.sin(t * 9 + phase) * 0.08 + Math.sin(t * 23 + phase * 2) * 0.05) * on * (1 + flare * 0.9)
  if (on > 0) {
    ctx.globalCompositeOperation = 'lighter'
    const glow = ctx.createRadialGradient(x, y - s * 0.75, 0, x, y - s * 0.75, s * 2.4 * flicker)
    glow.addColorStop(0, `rgba(255,190,90,${0.45 + flare * 0.3})`)
    glow.addColorStop(1, 'rgba(255,120,40,0)')
    ctx.fillStyle = glow
    ctx.beginPath()
    ctx.arc(x, y - s * 0.75, s * 2.4 * flicker, 0, Math.PI * 2)
    ctx.fill()
    ctx.globalCompositeOperation = 'source-over'
  }

  // Clay bowl with a rim and painted dots.
  ctx.fillStyle = '#b4532a'
  ctx.beginPath()
  ctx.moveTo(x - s, y - s * 0.38)
  ctx.quadraticCurveTo(x, y + s * 0.42, x + s, y - s * 0.38)
  ctx.lineTo(x + s * 0.7, y - s * 0.38)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = '#7a3014'
  ctx.beginPath()
  ctx.ellipse(x, y - s * 0.38, s, s * 0.14, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#ffcf6b'
  for (const dx of [-0.45, 0, 0.45]) {
    ctx.beginPath()
    ctx.arc(x + dx * s, y - s * 0.1, s * 0.07, 0, Math.PI * 2)
    ctx.fill()
  }

  if (on <= 0) return
  // Teardrop flame that sways and flickers.
  const fh = s * 0.85 * flicker
  const sway = Math.sin(t * 5 + phase) * s * 0.06
  const fy = y - s * 0.45
  const flame = ctx.createLinearGradient(0, fy - fh, 0, fy)
  flame.addColorStop(0, '#fff6c8')
  flame.addColorStop(0.5, '#ffc23d')
  flame.addColorStop(1, '#ff6a1a')
  ctx.fillStyle = flame
  ctx.beginPath()
  ctx.moveTo(x + sway, fy - fh)
  ctx.quadraticCurveTo(x + s * 0.28, fy - fh * 0.35, x, fy)
  ctx.quadraticCurveTo(x - s * 0.28, fy - fh * 0.35, x + sway, fy - fh)
  ctx.fill()
}

function drawLantern(ctx: CanvasRenderingContext2D, { x, y, s, phase }: Lantern, t: number) {
  const sway = Math.sin(t * 0.8 + phase) * 0.08
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(sway)
  ctx.globalCompositeOperation = 'lighter'
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, s * 2.2)
  glow.addColorStop(0, 'rgba(255,150,60,0.35)')
  glow.addColorStop(1, 'rgba(255,100,30,0)')
  ctx.fillStyle = glow
  ctx.beginPath()
  ctx.arc(0, 0, s * 2.2, 0, Math.PI * 2)
  ctx.fill()
  ctx.globalCompositeOperation = 'source-over'
  const body = ctx.createLinearGradient(0, -s, 0, s)
  body.addColorStop(0, '#ffcf7a')
  body.addColorStop(1, '#ff7b2e')
  ctx.fillStyle = body
  ctx.beginPath()
  ctx.moveTo(-s * 0.55, -s)
  ctx.lineTo(s * 0.55, -s)
  ctx.lineTo(s * 0.42, s * 0.8)
  ctx.lineTo(-s * 0.42, s * 0.8)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = '#fff1b8'
  ctx.beginPath()
  ctx.ellipse(0, s * 0.62, s * 0.16, s * 0.12, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

export function HeroDiwali({ ready }: { ready: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const hero = canvas?.parentElement
    if (!DIWALI_SEASON || !canvas || !hero || !ready) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let W = 0
    let H = 0
    let boxes: Box[] = []
    let diyas: Diya[] = []
    const mouse = { x: -1e4, y: -1e4 }
    const sparks: Spark[] = []
    const rockets: Rocket[] = []
    const lanterns: Lantern[] = []
    let raf = 0
    let running = false
    let last = performance.now()
    let t = 0
    let nextLaunch = 1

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
      boxes = []
      const oldDiyas = diyas
      diyas = []
      hero.querySelectorAll<HTMLElement>(BOX_TARGETS).forEach(el => {
        const r = el.getBoundingClientRect()
        if (r.width < 8) return
        // On phones the intro is plain text (no background or border), so there is no card to land on.
        const cs = getComputedStyle(el)
        if (cs.backgroundColor === 'rgba(0, 0, 0, 0)' && !parseFloat(cs.borderTopWidth)) return
        const b = {
          l: r.left - box.left, r: r.right - box.left, t: r.top - box.top,
          radius: Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, r.height / 2),
        }
        boxes.push(b)
        // A row of diyas along each card's flat top, clear of the rounded corners.
        const count = Math.max(2, Math.min(5, Math.floor((b.r - b.l) / 70)))
        for (let i = 0; i < count; i++) {
          const x = b.l + b.radius + 14 + ((b.r - b.l - 2 * b.radius - 28) * (i + 0.5)) / count
          const n = diyas.length
          const old = oldDiyas[n]
          diyas.push({ x, y: b.t + 1, s: 11, phase: i * 1.7 + b.l, litAt: old?.litAt ?? 0.6 + n * 0.35, lit: old?.lit ?? false, flare: old?.flare ?? 0 })
        }
      })
      const want = Math.max(3, Math.min(7, Math.round(W / 220)))
      while (lanterns.length < want) lanterns.push(newLantern(Math.random() * H))
      lanterns.length = want
    }

    const newLantern = (y = H + 40): Lantern => ({
      x: Math.random() * W, y, vy: 10 + Math.random() * 12, phase: Math.random() * 6, s: 7 + Math.random() * 6,
    })

    const launch = (x = W * (0.15 + Math.random() * 0.7), targetY = H * (0.12 + Math.random() * 0.3)) => {
      // Speed so the rocket slows to its apex right around targetY.
      const vy = -Math.sqrt(2 * ROCKET_GRAVITY * Math.max(60, H - targetY))
      sfx('launch', 0.25)
      rockets.push({ x, y: H, vx: (Math.random() - 0.5) * 30, vy, color: COLORS[Math.floor(Math.random() * COLORS.length)], burstAt: targetY })
    }

    const burst = (r: Rocket) => {
      sfx('bang', 0.12)
      if (sparks.length > 1100) return
      const kind = Math.random()
      const n = 90 + Math.floor(Math.random() * 50)
      const speed = 200 + Math.random() * 120
      const second = COLORS[Math.floor(Math.random() * COLORS.length)]
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + Math.random() * 0.1
        // Ring bursts keep an even speed; peony bursts fill in the middle too.
        const v = kind < 0.35 ? speed : speed * Math.sqrt(Math.random())
        const max = 1.8 + Math.random() * 1.2
        sparks.push({
          x: r.x, y: r.y, px: r.x, py: r.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
          life: max, max, color: i % 3 === 0 ? second : r.color, size: 1.6 + Math.random() * 1.2, resting: false,
        })
      }
    }

    // Top edge of a card at x, following its rounded corners; null if x is off the card.
    const edgeAt = (b: Box, x: number) => {
      if (x < b.l || x > b.r) return null
      const d = Math.min(x - b.l, b.r - x)
      return d < b.radius ? b.t + b.radius - Math.sqrt(b.radius ** 2 - (b.radius - d) ** 2) : b.t
    }

    const sparkle = (x: number, y: number, count: number) => {
      for (let i = 0; i < count && sparks.length < 1300; i++) {
        const a = Math.random() * Math.PI * 2
        const v = 40 + Math.random() * 110
        const max = 0.35 + Math.random() * 0.45
        sparks.push({ x, y, px: x, py: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 30, life: max, max, color: Math.random() < 0.6 ? '#ffd36b' : '#fff6d8', size: 1 + Math.random() * 0.7, resting: false })
      }
    }

    const step = (dt: number) => {
      t += dt
      for (const d of diyas) {
        d.flare = Math.max(0, d.flare - dt * 1.6)
        if (!d.lit && t >= d.litAt) {
          d.lit = true
          d.flare = 1
          sparkle(d.x, d.y - d.s, 6)
          sfx('ignite', 0.12)
        }
      }
      nextLaunch -= dt
      if (nextLaunch <= 0) {
        launch()
        nextLaunch = 1.4 + Math.random() * 2.2
      }

      for (let i = rockets.length - 1; i >= 0; i--) {
        const r = rockets[i]
        r.vy += ROCKET_GRAVITY * dt
        r.x += r.vx * dt
        r.y += r.vy * dt
        if (Math.random() < 0.6) {
          sparks.push({ x: r.x, y: r.y, px: r.x, py: r.y, vx: (Math.random() - 0.5) * 20, vy: 30, life: 0.5, max: 0.5, color: '#ffd9a0', size: 0.9, resting: false })
        }
        if (r.vy >= -20 || r.y <= r.burstAt) {
          burst(r)
          rockets.splice(i, 1)
        }
      }

      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i]
        s.life -= dt
        if (s.life <= 0 || s.y > H + 20) {
          sparks.splice(i, 1)
          continue
        }
        if (s.resting) continue
        s.px = s.x
        s.py = s.y
        s.vy += GRAVITY * dt
        s.vx *= 1 - 1.6 * dt
        s.vy *= 1 - 1.2 * dt
        s.x += s.vx * dt
        s.y += s.vy * dt
        // Falling sparks hit the cards: bounce, then settle as glowing embers.
        if (s.vy > 0) {
          for (const b of boxes) {
            const top = edgeAt(b, s.x)
            if (top === null || s.py > top || s.y < top) continue
            s.y = top
            for (const d of diyas) if (Math.abs(d.x - s.x) < d.s * 1.3 && Math.abs(d.y - top) < 4) d.flare = Math.min(1, d.flare + 0.4)
            if (s.vy < 40) {
              s.resting = true
              s.life = Math.min(s.life + 0.8, 2.2)
            } else {
              s.vy *= -0.35
              s.vx *= 0.6
            }
            break
          }
        }
      }

      for (const l of lanterns) {
        l.y -= l.vy * dt
        l.x += Math.sin(t * 0.4 + l.phase) * 6 * dt
        if (l.y < -40) Object.assign(l, newLantern())
      }
    }

    const draw = () => {
      ctx.clearRect(0, 0, W, H)
      for (const l of lanterns) drawLantern(ctx, l, t)

      ctx.globalCompositeOperation = 'lighter'
      ctx.lineCap = 'round'
      for (const s of sparks) {
        const a = Math.max(0, s.life / s.max)
        ctx.globalAlpha = s.resting ? a * (0.6 + Math.sin(t * 12 + s.x) * 0.3) : a
        ctx.strokeStyle = s.color
        ctx.fillStyle = s.color
        if (s.resting) {
          ctx.beginPath()
          ctx.arc(s.x, s.y - 1, s.size * 0.9, 0, Math.PI * 2)
          ctx.fill()
        } else {
          ctx.lineWidth = s.size
          ctx.beginPath()
          ctx.moveTo(s.px - s.vx * 0.05, s.py - s.vy * 0.05)
          ctx.lineTo(s.x, s.y)
          ctx.stroke()
        }
      }
      ctx.globalAlpha = 1
      for (const r of rockets) {
        ctx.fillStyle = '#fff1c8'
        ctx.beginPath()
        ctx.arc(r.x, r.y, 1.8, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.globalCompositeOperation = 'source-over'

      for (const d of diyas) drawDiya(ctx, d, t)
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

    // Click empty hero space to launch a rocket that bursts where you clicked.
    const onDown = (e: PointerEvent) => {
      if ((e.target as HTMLElement).closest('a, button, input, [role="button"]')) return
      const box = hero.getBoundingClientRect()
      launch(e.clientX - box.left, e.clientY - box.top)
    }

    // Sparkler: moving the cursor over the hero throws off gold sparks.
    const onMove = (e: PointerEvent) => {
      const box = hero.getBoundingClientRect()
      const x = e.clientX - box.left
      const y = e.clientY - box.top
      if (mouse.x > -1e3) {
        sparkle(x, y, Math.min(6, Math.ceil(Math.hypot(x - mouse.x, y - mouse.y) / 8)))
        sfx('spark', 0.06)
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

  return DIWALI_SEASON ? <canvas ref={canvasRef} className="hero-fx" aria-hidden="true" /> : null
}
