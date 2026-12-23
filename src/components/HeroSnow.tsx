import { useEffect, useRef } from 'react'
import { sfx, wantLoop } from '../data/fxSound'
import { SNOW_SEASON } from '../data/festivals'
import { drawArms, drawBall, drawButtons, drawCarrot, drawGift, drawHat, drawHead, drawSnowman, drawTree, makeSnowArt, type Look, type Tree } from './snowArt'

/**
 * Falling snow for the hero. Flakes have depth (z): far ones are small, slow and
 * pass behind everything; near ones land on the hero's cards and the ground,
 * pile up as a per-column heightmap, slide down the rounded corners and spill off.
 * Moving the cursor through a pile knocks the snow loose.
 * On phones and tablets, tilting the device pulls the snow (falling and piled) that way.
 *
 * Snow can also be played with: press on it to scoop a snowball, drag it along the
 * ground to roll it bigger (it takes the snow it rolls over), and drop one ball on
 * another to make a snowman; a third makes him taller, a fourth brings him down.
 * Snowmen watch the cursor, there can be several, and a
 * thrown snowball knocks them down. Hit from above, or dropped from high up, they
 * are crushed and merge back into the snow they land on.
 */

// Boxes in the hero that catch snow on their top edge (rounded corners included).
const BOX_TARGETS = '.hero-intro, .np-hero'

const COL = 3 // px per heightmap column
const MAX_SLOPE = 1.7 // max height difference between neighbours before snow slides (about 30 degrees)
const SURFACE_CAP = 18 // tallest pile on a card
const GROUND_CAP = 46
const BLANKET = 12 // snow already on the ground at the start; rolled-over tracks refill to this

const CARD_BLANKET = 7 // the same for the tops of the cards

const NEW_BALL = 9 // radius of a freshly scooped snowball
const MAX_BALLS = 24
const MAX_STORIES = 3
const CRUSH = 520 // a ball falling on a snowman's head faster than this crushes him instead of stacking
const HIT_AIR = 240 // speed at which a flying snowball knocks a snowman down, px/s
const HIT_ROLL = 360 // the same for one rolling along the ground
const SPLAT_SNOWMAN = 620 // landing speed that squashes a dropped snowman (about 130 px up)
const SPLAT_BALL = 1000 // the same for a plain snowball
const SINK_TIME = 0.6 // seconds a squashed ball takes to merge into the snow
const LOOSE = 0.6 // a broken ball's snow, as a share of its size (the rest is spray)
const PACK = 1.1 // ball area gained per area of snow rolled over
const GRAVITY = 1500
const STICK = 24 // a dragged ball stays on the ground until lifted this far
const SEAT = 0.84 // stacked balls sink into each other a little

// base[i] is how far the box's edge dips below y at column i (the rounded corners);
// h[i] is the snow on top of it.
type Surface = { key: string; x: number; y: number; base: Float32Array; h: Float32Array; cap: number; spill: number; ground: boolean }

type Flake = {
  x: number; y: number; vx: number; vy: number; r: number; z: number
  spin: number; turn: number; fall: number
  look: number // -1 soft dot, 0+ crystal sprite
  loose?: boolean
}

type Ball = {
  x: number; y: number; vx: number; vy: number; r: number; angle: number; skin: number
  under: Ball | null // the ball this one is stacked on
  grounded: boolean
  squash: number // 0 normally; runs up to 1 while being flattened into the ground
  // The rest is for the bottom ball of a snowman.
  dressed: number // 0 to 1 as it gets its hat, face and arms
  look: Look
  outfit: number
  joy: number // seconds of waving left
}

// Snow on its way into a pile: `area` px² poured over `dur` seconds, spread `w` px either side.
type Heap = { key: string; x: number; area: number; w: number; t: number; dur: number }

// What a knocked-down snowman leaves behind for a moment.
type Debris = { kind: 'hat' | 'carrot' | 'stick'; x: number; y: number; vx: number; vy: number; angle: number; turn: number; r: number; outfit: number; life: number }

export function HeroSnow({ ready }: { ready: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const hero = canvas?.parentElement
    if (!SNOW_SEASON || !canvas || !hero || !ready) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const art = makeSnowArt()
    const grain = ctx.createPattern(art.grain, 'repeat')
    const mono = getComputedStyle(hero).getPropertyValue('--mono') || 'monospace'

    let W = 0
    let H = 0
    let surfaces: Surface[] = []
    const flakes: Flake[] = []
    let trees: Tree[] = []
    let snowman: { x: number; y: number; s: number } | null = null
    let gifts: { x: number; y: number } | null = null // presents under a tree
    let balls: Ball[] = []
    let held: { ball: Ball; dx: number; dy: number; fresh: boolean; startX: number; startY: number } | null = null
    const debris: Debris[] = []
    const heaps: Heap[] = []
    let made = 0 // snowmen built so far
    // One line of help at a time: how to build a snowman, then how to knock it down.
    let lesson: 'build' | 'throw' | 'done' = 'build'
    let hintAlpha = 0
    let hintText = ''
    let hintX = 0
    let overLink = false // the pointer is on a link or button, which keeps its own cursor
    let nearSnow = false
    const smallLook: Look = { x: 0.6, y: 0 } // the ready-made snowman on the player
    let raf = 0
    let running = false
    let last = performance.now()
    let t = 0
    const mouse = { x: -1e4, y: -1e4, vx: 0, vy: 0 }
    // Sideways gravity from device tilt, -1 (left) to 1 (right); x eases toward target.
    const tilt = { x: 0, target: 0 }

    const makeSurface = (key: string, x: number, y: number, w: number, cap: number, radius = 0): Surface | null => {
      const n = Math.floor(w / COL)
      if (n < 3) return null
      const r = Math.min(radius, w / 2)
      const base = new Float32Array(n)
      for (let i = 0; i < n; i++) {
        const d = Math.min(i * COL + COL / 2, w - i * COL - COL / 2) // distance to nearest side
        if (d < r) base[i] = r - Math.sqrt(r * r - (r - d) * (r - d))
      }
      return { key, x, y, base, h: new Float32Array(n), cap, spill: 0, ground: key === 'ground' }
    }

    const makeBall = (x: number, y: number, r: number): Ball =>
      ({ x, y, vx: 0, vy: 0, r, angle: Math.random() * 6, skin: Math.floor(Math.random() * 3), under: null, grounded: false, squash: 0, dressed: 0, look: { x: 0, y: 0 }, outfit: -1, joy: 0 })

    const measure = () => {
      const box = hero.getBoundingClientRect()
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      if (box.width !== W || box.height !== H) {
        const first = W === 0
        W = box.width
        H = box.height
        canvas.width = Math.round(W * dpr)
        canvas.height = Math.round(H * dpr)
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
        ctx.imageSmoothingQuality = 'high'
        // One snowball is already waiting, as a hint that they can be picked up.
        if (first) balls.push(makeBall(W * 0.42, H - 30, 15))
      }

      const next: Surface[] = []
      hero.querySelectorAll<HTMLElement>(BOX_TARGETS).forEach((el, i) => {
        const r = el.getBoundingClientRect()
        const cs = getComputedStyle(el)
        if (r.width < 8 || cs.display === 'none') return
        // On phones the intro is plain text (no background or border), so there is no card to land on.
        if (cs.backgroundColor === 'rgba(0, 0, 0, 0)' && !parseFloat(cs.borderTopWidth)) return
        const radius = Math.min(parseFloat(cs.borderTopLeftRadius) || 0, r.height / 2)
        const s = makeSurface(`box${i}`, r.left - box.left, r.top - box.top, r.width, SURFACE_CAP, radius)
        if (!s) return
        // Thins out over the rounded corners, where it would slide off.
        for (let c = 0; c < s.h.length; c++) s.h[c] = Math.max(0, CARD_BLANKET + 1 + Math.sin(c * 0.09 + i * 2) * 1.5 - s.base[c])
        next.push(s)
      })
      const ground = makeSurface('ground', 0, H, W, GROUND_CAP)
      if (ground) {
        // Low drifts instead of a flat line.
        for (let i = 0; i < ground.h.length; i++) {
          const x = i * COL
          ground.h[i] = BLANKET + 3 + Math.sin(x * 0.011 + 1) * 3 + Math.sin(x * 0.031) * 1.5 + Math.sin(x * 0.083) * 0.6
        }
        next.push(ground)
      }
      // Re-measuring keeps the snow already piled when a surface keeps its width.
      for (const s of next) {
        const old = surfaces.find(o => o.key === s.key)
        if (old && old.h.length === s.h.length) { s.h = old.h; s.spill = old.spill }
      }
      surfaces = next

      // Scenery on the music player: a few small trees and a snowman.
      const player = hero.querySelector<HTMLElement>('.np-hero')?.getBoundingClientRect()
      const nextTrees: Tree[] = []
      snowman = null
      gifts = null
      if (player && player.width > 8) {
        const l = player.left - box.left
        const w = player.width
        const top = player.top - box.top + 1
        for (const [f, h] of [[0.1, 26], [0.16, 34], [0.22, 22], [0.9, 46]] as const) nextTrees.push({ x: l + w * f, y: top, h })
        snowman = { x: l + w * 0.78, y: top, s: 46 }
        gifts = { x: l + w * 0.9, y: top } // at the foot of the tree right of the snowman
      }
      trees = nextTrees
      const content = hero.querySelector<HTMLElement>('.hero-actions')?.getBoundingClientRect()
      hintX = content ? content.left - box.left : 24

      const target = Math.round(Math.min(260, (W * H) / 4500))
      while (flakes.length < target) flakes.push(spawn(true))
      flakes.length = Math.min(flakes.length, target + 80)
    }

    const spawn = (anywhere = false): Flake => {
      const close = Math.random() < 0.03 // a few big out-of-focus flakes right by the lens
      const z = close ? 1.6 : Math.random() ** 1.7 * 0.85 + 0.15
      const crystal = !close && z > 0.7
      return {
        x: Math.random() * W,
        y: anywhere ? Math.random() * H : -10,
        vx: 0,
        vy: 0,
        r: close ? 6 + Math.random() * 4 : crystal ? 3.2 + Math.random() * 2.4 : 0.9 + z * 2.4,
        z,
        spin: Math.random() * Math.PI * 2,
        turn: (Math.random() - 0.5) * 1.6,
        // Big fluffy flakes catch more air, so size alone doesn't decide the speed.
        fall: (18 + z * 46) * (0.75 + Math.random() * 0.5),
        look: crystal ? Math.floor(Math.random() * art.crystals.length) : -1,
      }
    }

    const dropLoose = (x: number, y: number, vx = (Math.random() - 0.5) * 20, vy = 10) => {
      if (flakes.length > 600) return
      flakes.push({ x, y, vx, vy, r: 1.4 + Math.random() * 1.8, z: 1, spin: 0, turn: 0, fall: 0, look: -1, loose: true })
    }

    const puff = (x: number, y: number, n: number, force: number) => {
      for (let i = 0; i < n; i++) {
        const a = -Math.PI * Math.random()
        dropLoose(x + (Math.random() - 0.5) * 12, y, Math.cos(a) * force * Math.random(), Math.sin(a) * force * Math.random())
      }
    }

    // Snow slides wherever its surface (box edge + snow) is steeper than MAX_SLOPE,
    // so it slumps down the rounded corners and drops off the ends in clumps.
    const settle = (s: Surface) => {
      const { h, base } = s
      const n = h.length
      // Loose snow rounds off: sharp peaks and edges soften.
      for (let i = 1; i < n - 1; i++) if (s.ground || (base[i - 1] === 0 && base[i + 1] === 0)) h[i] += (h[i - 1] + h[i + 1] - 2 * h[i]) * 0.12
      // Anything heaped above the normal depth keeps creeping outward until it lies even.
      const full = s.ground ? BLANKET + 4 : CARD_BLANKET + 2
      for (let i = 0; i < n; i++) {
        if (h[i] <= full) continue
        for (const j of [i - 4, i + 4]) {
          if (j < 0 || j >= n || h[j] >= h[i] || base[j] > 0) continue
          const move = Math.min(h[i] - full, (h[i] - h[j]) * 0.05)
          h[i] -= move
          h[j] += move
        }
      }
      // The ground carries on past the screen edges; cards end in mid-air.
      const level = (i: number, from: number) => (i >= 0 && i < n ? h[i] - base[i] : s.ground ? from : -1e3)
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < n; i++) {
          if (h[i] <= 0) continue
          const e = h[i] - base[i]
          const dl = e - level(i - 1, e) - tilt.x * 1.5
          const dr = e - level(i + 1, e) + tilt.x * 1.5
          if (dl <= MAX_SLOPE && dr <= MAX_SLOPE) continue
          const j = dl > dr ? i - 1 : i + 1
          const move = Math.min(h[i], (Math.max(dl, dr) - MAX_SLOPE) / 2)
          if (s.ground && (j < 0 || j >= n)) continue
          h[i] -= move
          if (j >= 0 && j < n) { h[j] += move; continue }
          s.spill += move
          if (s.spill > 3) {
            s.spill = 0
            dropLoose(s.x + (j < 0 ? 0 : n * COL), s.y + base[i] - h[i])
          }
        }
      }
    }

    const land = (f: Flake) => {
      for (const s of surfaces) {
        const i = Math.floor((f.x - s.x) / COL)
        if (i < 0 || i >= s.h.length) continue
        const top = s.y + s.base[i] - s.h[i]
        if (f.y < top - 1 || f.y > top + f.vy * 0.05 + 4) continue
        if (s.h[i] < s.cap) {
          // Each flake spreads over a few columns so piles grow as soft mounds.
          for (let k = -4; k <= 4; k++) {
            const j = i + k
            if (j >= 0 && j < s.h.length) s.h[j] += f.r * 0.3 * (1 + Math.cos((k / 5) * Math.PI))
          }
        }
        return true
      }
      return false
    }

    // A fast swipe scatters the snow it passes through. Slower moves leave it alone,
    // so reaching for the snow doesn't knock it away.
    const brush = () => {
      const speed = Math.hypot(mouse.vx, mouse.vy)
      if (held || speed < 1200) return
      for (const s of surfaces) {
        if (mouse.y < s.y - s.cap - 12 || mouse.y > s.y + 12) continue
        const i0 = Math.floor((mouse.x - 18 - s.x) / COL)
        const i1 = Math.floor((mouse.x + 18 - s.x) / COL)
        for (let i = Math.max(0, i0); i <= Math.min(s.h.length - 1, i1); i++) {
          const take = Math.min(s.h[i], s.ground ? 1 : 3)
          if (take < 0.5) continue
          s.h[i] -= take
          sfx('brush', 0.09)
          if (Math.random() < 0.5) dropLoose(s.x + i * COL, s.y + s.base[i] - s.h[i] - 2, mouse.vx * 0.25 + (Math.random() - 0.5) * 40, -30 - Math.random() * 60)
        }
      }
    }

    // ---- Snowballs ----

    const above = (b: Ball) => balls.find(o => o.under === b)
    const stackFrom = (b: Ball) => { // b and everything resting on it
      const list = [b]
      for (let o = above(b); o; o = above(o)) list.push(o)
      return list
    }
    const rootOf = (b: Ball) => { let o = b; while (o.under) o = o.under; return o }
    const seatY = (b: Ball, u: Ball) => u.y - (u.r + b.r) * SEAT
    const maxRadius = () => Math.max(22, Math.min(40, W * 0.055))

    // The ball that b would sit on if let go at x, y. `reach` is how forgiving to be, in px.
    const findSeat = (b: Ball, reach: number, x = b.x, y = b.y) => {
      const own = stackFrom(b)
      let best: Ball | null = null
      for (const u of balls) {
        if (own.includes(u) || above(u)) continue
        const root = rootOf(u)
        if (!root.grounded || root.squash > 0 || stackFrom(root).length + own.length > MAX_STORIES) continue
        if (Math.abs(x - u.x) > u.r * 0.85 + reach * 0.3) continue
        if (y > u.y - u.r * 0.35 || y < seatY(b, u) - reach) continue
        if (!best || Math.abs(x - u.x) < Math.abs(x - best.x)) best = u
      }
      return best
    }

    const stack = (b: Ball, u: Ball) => {
      b.under = u
      // Whatever order they were dropped in, the biggest ball ends up at the bottom.
      const root = rootOf(b)
      const all = stackFrom(root)
      const sizes = all.map(o => o.r).sort((p, q) => q - p)
      all.forEach((o, i) => { o.r = sizes[i] })
      root.dressed = 0 // hat and face go to the new top ball
      b.vx = b.vy = 0
      b.grounded = false
      puff(u.x, u.y - u.r * 0.8, 8, 90)
      sfx('pack')
    }

    // Height of the snow under a ball, averaged over the part that touches.
    const topUnder = (s: Surface, x: number, r: number) => {
      const mid = Math.floor((x - s.x) / COL)
      if (mid < 0 || mid >= s.h.length) return null
      const reach = Math.max(1, Math.round((r * 0.35) / COL))
      let sum = 0
      let n = 0
      for (let i = Math.max(0, mid - reach); i <= Math.min(s.h.length - 1, mid + reach); i++) { sum += s.base[i] - s.h[i]; n++ }
      return s.y + sum / n + Math.min(4, r * 0.14)
    }

    // Rolling lifts the snow in the ball's path and winds it on.
    const collect = (b: Ball, s: Surface, dist: number) => {
      const share = Math.min(1, dist / (b.r * 0.7)) * 0.8
      const half = b.r * 0.55
      let area = 0
      for (let i = Math.max(0, Math.floor((b.x - half - s.x) / COL)); i <= Math.min(s.h.length - 1, Math.floor((b.x + half - s.x) / COL)); i++) {
        const take = Math.max(0, s.h[i] - 1.5) * share
        s.h[i] -= take
        area += take * COL
      }
      if (area > 0.5) sfx('brush', 0.12)
      b.r = Math.min(maxRadius(), Math.sqrt(b.r * b.r + (area * PACK) / Math.PI))
    }

    const stepBall = (b: Ball, dt: number) => {
      if (b.squash > 0) return
      if (b.under) {
        const u = b.under
        const k = Math.min(1, dt * 14)
        const { dressed, look } = rootOf(b)
        const lean = above(b) ? 0.05 : 0.14
        const hold = Math.min(1, dt * (dressed > 0 ? 45 : 16)) // a finished snowman's head stays on when he is moved
        b.x += (u.x + look.x * u.r * lean - b.x) * hold // leans toward what he is looking at
        b.r += (Math.max(u.r * 0.62, Math.min(b.r, u.r * 0.76)) - b.r) * k // eases to snowman proportions
        b.y += (seatY(b, u) - b.y) * hold
        return
      }
      const isHeld = held?.ball === b
      const bottom = b.y + b.r
      let goalY = 0
      if (held && isHeld) {
        const pull = Math.min(18, 0.6 / dt)
        goalY = mouse.y + held.dy
        b.vx = (mouse.x + held.dx - b.x) * pull
        b.vy = (goalY - b.y) * pull
      } else {
        b.vy += GRAVITY * dt
        b.vx = (b.vx + tilt.x * 400 * dt) * Math.exp(-dt * (b.grounded ? 3.6 : 0.2))
      }
      const x0 = b.x
      b.x += b.vx * dt
      b.y += b.vy * dt
      if (b.x < b.r || b.x > W - b.r) {
        b.x = Math.max(b.r, Math.min(W - b.r, b.x))
        b.vx *= -0.3
      }

      b.grounded = false
      for (const s of surfaces) {
        const top = topUnder(s, b.x, b.r)
        if (top === null) continue
        // Cards only hold a ball that comes from above; dragging well below one lets go of it.
        if (!s.ground && (bottom > top + 10 || (isHeld && mouse.y > top + 30))) continue
        if (b.y + b.r < top && !(isHeld && goalY + b.r > top - STICK && bottom > top - STICK - 4)) continue
        const impact = b.vy
        b.y = top - b.r
        b.vy = 0
        b.grounded = true
        if (!isHeld && impact > (above(b) ? SPLAT_SNOWMAN : SPLAT_BALL)) {
          flatten(b, impact)
          return
        }
        if (!isHeld && impact > 260) {
          // Snow deadens the landing: a dent and some spray, hardly any bounce.
          b.vy = -impact * 0.06
          dent(s, b.x, b.r, Math.min(0.6, impact / 1400))
          spray(b.x, top, b.r, impact * 0.7)
          sfx('pack')
        }
        const dx = b.x - x0
        b.angle += dx / b.r
        if (Math.abs(dx) > 0.15 && !above(b)) collect(b, s, Math.abs(dx))
        break
      }
      if (!b.grounded) b.angle += (b.vx * dt * 0.3) / b.r

      // Falling onto another ball: settle on top of it.
      if (!isHeld && !b.grounded && b.vy > 0) {
        const u = findSeat(b, 3)
        if (u && (b.vy < CRUSH || rootOf(u).dressed === 0)) stack(b, u)
      }
    }

    // Balls that meet side by side push each other along.
    const collide = () => {
      const roots = balls.filter(b => !b.under && b.squash === 0)
      for (let i = 0; i < roots.length; i++) {
        for (let j = i + 1; j < roots.length; j++) {
          const a = roots[i]
          const b = roots[j]
          // A ball carried through the air passes in front of the others.
          if (held && (held.ball === a || held.ball === b) && !held.ball.grounded) continue
          const dx = b.x - a.x
          const dy = b.y - a.y
          const d = Math.hypot(dx, dy) || 0.01
          const gap = (a.r + b.r) * 0.97 - d
          if (gap <= 0) continue
          const weight = (o: Ball) => (held?.ball === o ? 0 : 1 / (o.r * o.r * stackFrom(o).length))
          const wa = weight(a)
          const wb = weight(b)
          const nx = Math.abs(dx) < 0.5 ? 1 : dx / d
          a.x -= (nx * gap * wa) / (wa + wb)
          b.x += (nx * gap * wb) / (wa + wb)
          const closing = (a.vx - b.vx) * nx
          if (closing > 0) {
            a.vx -= (closing * 1.1 * wa * nx) / (wa + wb)
            b.vx += (closing * 1.1 * wb * nx) / (wa + wb)
          }
        }
      }
    }

    // What something at x, y would come down on: a card if there is one under it, or the ground.
    const below = (x: number, y: number) => {
      let best: Surface | undefined
      for (const s of surfaces) {
        if (x < s.x || x > s.x + s.h.length * COL || (!s.ground && y > s.y + 4)) continue
        if (!best || s.y < best.y) best = s
      }
      return best ?? surfaces.find(s => s.ground)
    }

    // Add `area` px² of snow around x as a soft mound about `w` px either side.
    const pour = (s: Surface, x: number, w: number, area: number) => {
      const mid = (x - s.x) / COL
      const sigma = Math.max(1.5, w / COL / 1.6)
      const k = area / COL / (sigma * 2.5066)
      const reach = Math.ceil(sigma * 3)
      for (let i = Math.max(0, Math.floor(mid) - reach); i <= Math.min(s.h.length - 1, Math.floor(mid) + reach); i++) {
        s.h[i] += k * Math.exp(-((i + 0.5 - mid) ** 2) / (2 * sigma * sigma))
      }
    }

    // Something landing presses the snow down and shoves it up into a rim on both sides.
    const dent = (s: Surface, x: number, r: number, share: number) => {
      const mid = Math.floor((x - s.x) / COL)
      const half = Math.max(2, Math.round((r * 0.8) / COL))
      let area = 0
      for (let i = Math.max(0, mid - half); i <= Math.min(s.h.length - 1, mid + half); i++) {
        const take = s.h[i] * share * (1 - ((i - mid) / (half + 1)) ** 2)
        s.h[i] -= take
        area += take * COL
      }
      pour(s, x - r * 1.25, r * 0.5, area / 2)
      pour(s, x + r * 1.25, r * 0.5, area / 2)
    }

    // Spray thrown out low to both sides, faster the harder the landing.
    const spray = (x: number, y: number, r: number, impact: number) => {
      const n = Math.min(46, Math.round(r * 0.6 + impact / 45))
      for (let i = 0; i < n; i++) {
        const side = Math.random() < 0.5 ? -1 : 1
        const a = 0.25 + Math.random() * 0.85
        const v = impact * (0.1 + Math.random() * 0.28)
        dropLoose(x + side * r * (0.5 + Math.random() * 0.6), y - 2, side * Math.cos(a) * v, -Math.sin(a) * v)
      }
    }

    // Snow from a ball that burst in the air: it rains down and builds up where it lands.
    const crumble = (b: Ball, vx = 0) => {
      puff(b.x, b.y, Math.round(b.r), 260)
      const x = Math.max(0, Math.min(W, b.x + vx * 0.06))
      const s = below(x, b.y)
      if (s) heaps.push({ key: s.key, x, area: Math.PI * b.r * b.r * LOOSE, w: b.r * 1.9, t: -0.12, dur: 0.55 })
    }

    const stepHeaps = (dt: number) => {
      for (let i = heaps.length - 1; i >= 0; i--) {
        const p = heaps[i]
        const from = Math.max(0, p.t)
        p.t += dt
        const s = surfaces.find(o => o.key === p.key)
        const now = Math.min(p.t, p.dur)
        if (s && now > from) pour(s, p.x, p.w, (p.area * (now - from)) / p.dur)
        if (p.t >= p.dur) heaps.splice(i, 1)
      }
    }

    // Hat, nose and arms come off.
    const undress = (root: Ball, vx: number, force: number) => {
      const parts = stackFrom(root)
      if (parts.length < 2 || root.dressed === 0) return
      const head = parts[parts.length - 1]
      const chest = parts[parts.length - 2]
      const bit = (kind: Debris['kind'], x: number, y: number, up: number, r: number) =>
        debris.push({ kind, x, y, vx: vx * 0.35 + (Math.random() - 0.5) * 160 * force, vy: -up * force, angle: 0, turn: (Math.random() - 0.5) * 9 * force, r, outfit: root.outfit, life: 4 })
      bit('hat', head.x, head.y - head.r * 0.74, 420, head.r)
      bit('carrot', head.x, head.y, 260, head.r)
      bit('stick', chest.x - chest.r, chest.y, 200, chest.r)
      bit('stick', chest.x + chest.r, chest.y, 240, chest.r)
      root.dressed = 0
    }

    // Crushed from above: it packs down and sinks in while its snow flows out around it.
    const flatten = (root: Ball, impact: number) => {
      undress(root, 0, 0.6)
      root.squash = 0.001
      root.vx = root.vy = 0
      const s = below(root.x, root.y)
      if (s) dent(s, root.x, root.r, 0.7)
      spray(root.x, root.y + root.r, root.r, impact)
      sfx('smash')
    }

    const sunk = (squash: number) => 1 - (1 - Math.min(1, squash)) ** 2.4 // quick at first, then slowing
    const stepSquash = (b: Ball, dt: number) => {
      const from = sunk(b.squash)
      b.squash += dt / SINK_TIME
      const to = sunk(b.squash)
      const s = below(b.x, b.y)
      const parts = stackFrom(b)
      const area = parts.reduce((sum, o) => sum + Math.PI * o.r * o.r, 0) * LOOSE
      if (s) pour(s, b.x, b.r * (0.9 + to * 1.5), area * (to - from))
      if (b.squash >= 1) balls = balls.filter(o => !parts.includes(o))
    }

    const smash = (root: Ball, vx: number) => {
      const parts = stackFrom(root)
      undress(root, vx, 1)
      parts.forEach(b => crumble(b, vx))
      balls = balls.filter(b => !parts.includes(b))
      sfx('smash')
    }

    // A fast snowball bursts on a snowman and takes him down; a slow one just bumps off.
    const throwHits = () => {
      for (const b of [...balls]) {
        if (b.under || above(b) || held?.ball === b || b.squash > 0) continue
        const speed = Math.hypot(b.vx, b.vy)
        for (const part of balls) {
          const root = rootOf(part)
          if (root === b || root.dressed === 0 || root.squash > 0) continue
          const dx = b.x - part.x
          const dy = b.y - part.y
          const d = Math.hypot(dx, dy) || 0.01
          if (d > (b.r + part.r) * 0.95) continue
          const { vx, vy } = b
          const onTop = !above(part) && !b.grounded && dy < 0 && Math.abs(dx) < part.r * 0.85 && vy > Math.abs(vx)
          const full = stackFrom(root).length >= MAX_STORIES
          if (onTop && !full && vy < CRUSH) break // about to be stacked
          if ((onTop && full) || speed > (b.grounded ? HIT_ROLL : HIT_AIR)) {
            crumble(b)
            balls = balls.filter(o => o !== b)
            if (onTop && vy >= CRUSH) flatten(root, vy)
            else smash(root, vx) // hit from the side, or one ball too many
            if (lesson === 'throw') lesson = 'done'
            return
          }
          if (part.under) { // body contact is handled by collide()
            b.vx += (dx < 0 ? -1 : 1) * 60
            b.x += (dx < 0 ? -1 : 1) * 2
          }
          break
        }
      }
    }

    // Turn toward the cursor; glance around when there isn't one.
    const watch = (look: Look, x: number, y: number, dt: number, phase: number) => {
      let gx = Math.sin(t * 0.6 + phase) * 0.7
      let gy = Math.sin(t * 0.37 + phase) * 0.2
      if (mouse.x > -1e3) {
        const dx = mouse.x - x
        const dy = mouse.y - y
        const d = Math.hypot(dx, dy) || 1
        const amount = Math.min(1, d / 140)
        gx = (dx / d) * amount
        gy = (dy / d) * amount
      }
      const k = Math.min(1, dt * 7)
      look.x += (gx - look.x) * k
      look.y += (gy - look.y) * k
    }

    const stepDebris = (dt: number) => {
      for (let i = debris.length - 1; i >= 0; i--) {
        const d = debris[i]
        d.life -= dt
        if (d.life <= 0) { debris.splice(i, 1); continue }
        d.vy += GRAVITY * 0.7 * dt
        const s = below(d.x, d.y)
        const floor = s ? s.y - (s.ground ? BLANKET : CARD_BLANKET) : H
        d.x += d.vx * dt
        d.y += d.vy * dt
        d.angle += d.turn * dt
        if (d.y > floor) {
          d.y = floor
          d.vy = d.vy > 120 ? -d.vy * 0.3 : 0
          d.vx *= 0.6
          d.turn *= 0.5
        }
      }
    }

    const stepBalls = (dt: number) => {
      // Lower balls first, so the ones above follow without lagging.
      for (const root of balls.filter(b => !b.under)) for (const b of stackFrom(root)) stepBall(b, dt)
      collide()
      throwHits()
      for (const b of balls) {
        if (b.squash > 0) {
          stepSquash(b, dt)
          continue
        }
        const parts = b.under ? [] : stackFrom(b)
        if (parts.length < 2) { b.dressed = 0; continue }
        const head = parts[parts.length - 1]
        watch(b.look, head.x, head.y, dt, b.skin * 2 + b.r)
        if (b.dressed === 0) {
          if (Math.abs(head.y - seatY(head, parts[parts.length - 2])) > 2) continue
          if (b.outfit < 0) b.outfit = made++
          b.joy = 2.4
          if (lesson === 'build') lesson = 'throw'
          puff(head.x, head.y, 40, 260)
          sfx('chime')
        }
        b.dressed = Math.min(1, b.dressed + dt * 2)
        b.joy = Math.max(0, b.joy - dt)
      }
      stepHeaps(dt)
      stepDebris(dt)
    }

    // What the pointer could pick up here: a ball, or a spot in the snow.
    const reachable = (x: number, y: number, slack: number): { ball: Ball } | { s: Surface; i: number } | null => {
      let ball: Ball | null = null
      let near = slack
      for (const b of balls) {
        if (rootOf(b).squash > 0) continue
        const d = Math.hypot(b.x - x, b.y - y) - b.r
        if (d < near) { near = d; ball = b }
      }
      if (ball) return { ball }
      for (const s of surfaces) {
        const i = Math.floor((x - s.x) / COL)
        if (i < 0 || i >= s.h.length || s.h[i] < 3) continue
        const edge = s.y + s.base[i]
        if (y >= edge - s.h[i] - slack && y <= edge + (s.ground ? 0 : 6)) return { s, i }
      }
      return null
    }

    // Take hold of the ball under the pointer, or scoop a new one out of the snow.
    const grab = (x: number, y: number, slack: number) => {
      const hit = reachable(x, y, slack)
      if (!hit) return false
      if ('ball' in hit) {
        const { ball } = hit
        ball.under = null
        held = { ball, dx: ball.x - x, dy: ball.y - y, fresh: false, startX: x, startY: y }
        return true
      }
      if (balls.length >= MAX_BALLS) {
        // Make room: the oldest loose ball falls apart, or failing that the oldest snowman.
        const old = balls.find(b => !b.under && !above(b)) ?? balls.find(b => !b.under)
        if (old) smash(old, 0)
      }
      const { s, i } = hit
      const top = s.y + s.base[i] - s.h[i]
      for (let k = -4; k <= 4; k++) if (i + k >= 0 && i + k < s.h.length) s.h[i + k] *= 0.35
      const ball = makeBall(x, top - NEW_BALL, NEW_BALL)
      balls.push(ball)
      held = { ball, dx: 0, dy: -NEW_BALL, fresh: true, startX: x, startY: y }
      puff(x, top, 6, 80)
      sfx('brush')
      return true
    }

    const release = () => {
      if (!held) return
      const b = held.ball
      // Go by where the hand is: the ball trails a little behind a quick move.
      const u = findSeat(b, 24, mouse.x + held.dx, mouse.y + held.dy)
      held = null
      hero.classList.remove('snow-holding')
      // Let go in the air, it's a throw; on the ground, a push.
      const most = b.grounded ? 500 : 1000
      b.vx = Math.max(-most, Math.min(most, b.vx))
      b.vy = Math.max(-900, Math.min(600, b.vy))
      if (u) stack(b, u)
    }

    const step = (dt: number) => {
      t += dt
      const gust = Math.max(0, Math.sin(t * 0.13)) ** 6 * 46
      const wind = Math.sin(t * 0.23) * 14 + Math.sin(t * 0.71) * 6 + gust
      brush()
      mouse.vx *= 0.8
      mouse.vy *= 0.8
      tilt.x += (tilt.target - tilt.x) * Math.min(1, dt * 4)
      const pull = tilt.x * 160
      const near = !held && !overLink && reachable(mouse.x, mouse.y, 10) !== null
      if (near !== nearSnow) {
        nearSnow = near
        hero.classList.toggle('snow-near', near)
      }
      // Fade out the old line before the next one comes in.
      const text = lesson === 'build' ? 'Roll the snow. Stack two or three balls to build a snowman.' : lesson === 'throw' ? 'Now throw a snowball at him.' : ''
      if (text !== hintText) {
        hintAlpha = Math.max(0, hintAlpha - dt * 2)
        if (hintAlpha === 0) hintText = text
      } else hintAlpha = Math.min(1, hintAlpha + dt)
      if (snowman) watch(smallLook, snowman.x, snowman.y - snowman.s, dt, 1)

      for (let k = flakes.length - 1; k >= 0; k--) {
        const f = flakes[k]
        f.spin += dt * f.turn
        if (f.loose) {
          f.vy += 420 * dt
          f.vx = f.vx * 0.98 + pull * 1.6 * dt
        } else {
          // Eddies: neighbouring flakes drift together, as air does, rather than each on its own.
          const eddy = Math.sin(f.y * 0.013 + t * 0.8) * 13 + Math.sin(f.x * 0.008 - t * 0.5 + f.y * 0.004) * 9
          const flutter = Math.sin(t * 2.1 + f.fall) // rocks side to side, slowing at each end
          f.vx += ((wind + eddy + pull) * f.z + flutter * 7 - f.vx) * dt * 1.5
          f.vy += (f.fall * (1 - 0.16 * flutter * flutter) - f.vy) * dt * 3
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
        if (((f.z > 0.55 && f.z <= 1) || f.loose) && f.vy > 0 && land(f)) {
          if (f.loose) flakes.splice(k, 1)
          else Object.assign(f, spawn())
          continue
        }
        if (f.y > H + 10 || f.x < -30 || f.x > W + 30) {
          if (f.loose) flakes.splice(k, 1)
          else Object.assign(f, spawn(), { x: f.x < -30 ? W + 20 : f.x > W + 30 ? -20 : Math.random() * W })
        }
      }
      stepBalls(dt)
      for (const s of surfaces) {
        // Snowfall slowly fills rolled-over tracks, so there is always more to roll.
        const full = s.ground ? BLANKET : CARD_BLANKET
        for (let i = 0; i < s.h.length; i++) if (s.base[i] === 0 && s.h[i] < full) s.h[i] += dt
        settle(s)
      }
    }

    const drawPile = (s: Surface) => {
      const n = s.h.length
      let tallest = 0
      for (let i = 0; i < n; i++) tallest = Math.max(tallest, s.h[i])
      if (tallest <= 0.4) return
      const px = (i: number) => s.x + i * COL + COL / 2
      const py = (i: number) => s.y + s.base[i] - s.h[i]
      const crest = () => {
        ctx.moveTo(s.ground ? 0 : px(0), py(0))
        for (let i = 1; i < n; i++) ctx.quadraticCurveTo(px(i - 1), py(i - 1), (px(i - 1) + px(i)) / 2, (py(i - 1) + py(i)) / 2)
        if (s.ground) ctx.lineTo(W, py(n - 1))
      }
      ctx.save()
      // Outline: along the top of the snow, then back along the box edge.
      ctx.beginPath()
      crest()
      if (s.ground) { ctx.lineTo(W, H); ctx.lineTo(0, H) }
      else for (let i = n - 1; i >= 0; i--) ctx.lineTo(px(i), s.y + s.base[i] + 0.5)
      ctx.closePath()
      const grad = ctx.createLinearGradient(0, s.y - tallest, 0, s.y + 2)
      grad.addColorStop(0, '#fbfdff')
      grad.addColorStop(0.45, '#e3ebf8')
      grad.addColorStop(1, '#a9bbd9')
      ctx.fillStyle = grad
      ctx.fill()
      ctx.clip()
      if (grain) { ctx.fillStyle = grain; ctx.fillRect(s.x, s.y - tallest - 2, n * COL + COL, tallest + 30) }
      // Light comes from the upper left: slopes facing right fall into blue shade.
      for (let i = 5; i < n - 5; i++) {
        const slope = (py(i + 5) - py(i - 5)) / (COL * 10)
        if (slope < 0.02 || s.h[i] < 1) continue
        ctx.fillStyle = `rgba(74,104,164,${Math.min(0.4, (slope - 0.02) * 0.7)})`
        ctx.fillRect(px(i) - COL / 2, py(i), COL, s.h[i])
      }
      ctx.restore()
      // Lit crest.
      ctx.beginPath()
      crest()
      ctx.strokeStyle = 'rgba(255,255,255,0.85)'
      ctx.lineWidth = 1.2
      ctx.stroke()
      // Ice crystals glint now and then.
      for (let i = 5; i < n; i += 17) {
        const glint = Math.max(0, Math.sin(t * 1.3 + i * 7.3)) ** 14
        if (glint < 0.05 || s.h[i] < 3) continue
        const size = 3 + glint * 5
        ctx.globalAlpha = glint
        ctx.drawImage(art.crystals[0], px(i) - size / 2, py(i) + (i % 4) - size / 2, size, size)
        ctx.globalAlpha = 1
      }
    }

    // A finished snowman's hat, face and arms pop out from the balls they sit on.
    const popped = (b: Ball, amount: number, paint: () => void) => {
      const k = amount - 1
      const scale = 1 + 2.7 * k * k * k + 1.7 * k * k
      ctx.save()
      ctx.translate(b.x, b.y)
      ctx.scale(scale, scale)
      ctx.translate(-b.x, -b.y)
      paint()
      ctx.restore()
    }

    const drawBalls = () => {
      // The held ball goes last, in front of the others.
      const roots = balls.filter(b => !b.under).sort((a, b) => Number(held?.ball === a) - Number(held?.ball === b))
      for (const root of roots) {
        const parts = stackFrom(root)
        const head = parts.length > 1 ? parts[parts.length - 1] : undefined
        const chest = parts[Math.max(0, parts.length - 2)]
        // Merging: it packs down a little wider and sinks, and the rising snow, drawn in
        // front, closes over it.
        const flat = root.squash > 0 ? sunk(root.squash) : 0
        const foot = root.y + root.r
        ctx.save()
        ctx.translate(root.x, foot + flat * root.r * 0.5)
        ctx.scale(1 + flat * 0.4, 1 - flat * 0.86)
        ctx.translate(-root.x, -foot)
        // Arms grow from the shoulders, high on the ball below the head.
        const shoulders = { x: chest.x, y: chest.y - chest.r * 0.3, r: chest.r * 0.75 }
        if (root.dressed > 0) popped(chest, root.dressed, () => drawArms(ctx, shoulders, root.joy > 0 ? -0.35 + Math.sin(t * 11) * 0.35 : 0))
        for (const b of parts) {
          drawBall(ctx, art, b, b.angle, b.skin)
          if (b !== head && root.dressed > 0) popped(b, root.dressed, () => drawButtons(ctx, b))
        }
        if (head && root.dressed > 0) popped(head, root.dressed, () => drawHead(ctx, head, root.look, root.outfit))
        ctx.restore()
      }
    }

    const drawDebris = () => {
      for (const d of debris) {
        ctx.save()
        ctx.globalAlpha = Math.min(1, d.life)
        ctx.translate(d.x, d.y)
        ctx.rotate(d.angle)
        if (d.kind === 'hat') drawHat(ctx, d.r, d.outfit)
        else if (d.kind === 'carrot') drawCarrot(ctx, 0, 0, d.r * 0.95, 0, d.r * 0.13)
        else {
          ctx.strokeStyle = '#4a3020'
          ctx.lineWidth = Math.max(1.5, d.r * 0.11)
          ctx.lineCap = 'round'
          ctx.beginPath()
          ctx.moveTo(-d.r * 0.6, 0)
          ctx.lineTo(d.r * 0.6, 0)
          ctx.moveTo(d.r * 0.25, 0)
          ctx.lineTo(d.r * 0.5, -d.r * 0.35)
          ctx.stroke()
        }
        ctx.restore()
      }
    }

    const draw = () => {
      ctx.clearRect(0, 0, W, H)
      trees.forEach(tree => drawTree(ctx, tree))
      if (gifts) {
        drawGift(ctx, gifts.x - 17, gifts.y, 15, '#c62828', '#f2c14e')
        drawGift(ctx, gifts.x + 16, gifts.y, 11, '#2e7d32', '#e8e2d6')
      }
      if (snowman) drawSnowman(ctx, art, snowman.x, snowman.y, snowman.s, smallLook)

      if (hintAlpha > 0 && W > 640) {
        ctx.font = `12px ${mono}`
        ctx.fillStyle = `rgba(245,239,232,${hintAlpha * 0.8})`
        ctx.fillText(hintText, hintX, H - 34)
      }

      // Balls first: the snow in front hides where they sink in.
      drawBalls()
      drawDebris()
      surfaces.forEach(drawPile)

      for (const f of flakes) {
        ctx.globalAlpha = f.loose ? 0.95 : f.z > 1 ? 0.2 : 0.3 + f.z * 0.65
        const d = f.r * (f.look < 0 ? 3 : 2)
        if (f.look < 0) {
          ctx.drawImage(art.soft, f.x - d / 2, f.y - d / 2, d, d)
        } else {
          ctx.save()
          ctx.translate(f.x, f.y)
          ctx.rotate(f.spin)
          ctx.drawImage(art.crystals[f.look], -d / 2, -d / 2, d, d)
          ctx.restore()
        }
      }
      ctx.globalAlpha = 1
    }

    const loop = (now: number) => {
      // On a slow device, take several small steps per frame, so the snow and the balls
      // keep real speed instead of going into slow motion.
      const elapsed = Math.max(0.001, Math.min((now - last) / 1000, 0.2))
      const steps = Math.ceil(elapsed * 40)
      last = now
      for (let i = 0; i < steps; i++) step(elapsed / steps)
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
      release()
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
      overLink = (e.target as Element).closest('a, button, input') !== null
    }
    const onLeave = () => { if (!held) mouse.x = mouse.y = -1e4 }

    const onDown = (e: PointerEvent) => {
      if (held || e.button !== 0 || (e.target as Element).closest('a, button, input')) return
      const box = hero.getBoundingClientRect()
      const x = e.clientX - box.left
      const y = e.clientY - box.top
      if (!grab(x, y, e.pointerType === 'touch' ? 16 : 10)) return
      mouse.x = x
      mouse.y = y
      mouse.vx = mouse.vy = 0
      hero.classList.add('snow-holding')
      hero.setPointerCapture(e.pointerId) // keep the drag when it leaves the hero
    }
    const onUp = (e: PointerEvent) => {
      if (held && e.type === 'pointerup') onMove(e) // let go exactly where the hand is
      release()
      if (e.pointerType !== 'mouse') onLeave()
    }
    // Dragging a ball must not scroll the page. But a thumb that starts a vertical
    // swipe on the snow wants to scroll, so give that one back.
    const onTouchMove = (e: TouchEvent) => {
      if (!held) return
      const box = hero.getBoundingClientRect()
      const dx = Math.abs(e.touches[0].clientX - box.left - held.startX)
      const dy = Math.abs(e.touches[0].clientY - box.top - held.startY)
      if (held.fresh && dy > dx) {
        const { ball } = held
        release()
        balls = balls.filter(b => b !== ball)
        return
      }
      held.fresh = false
      if (e.cancelable) e.preventDefault()
    }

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
    hero.addEventListener('pointerdown', onDown)
    hero.addEventListener('pointerup', onUp)
    hero.addEventListener('pointercancel', onUp)
    hero.addEventListener('touchmove', onTouchMove, { passive: false })
    window.addEventListener('deviceorientation', onTilt)
    hero.addEventListener('touchend', askTilt)
    hero.addEventListener('click', askTilt)

    return () => {
      stop()
      hero.classList.remove('snow-near')
      clearInterval(settleTimer)
      resize.disconnect()
      visible.disconnect()
      document.removeEventListener('visibilitychange', onVis)
      hero.removeEventListener('pointermove', onMove)
      hero.removeEventListener('pointerleave', onLeave)
      hero.removeEventListener('pointerdown', onDown)
      hero.removeEventListener('pointerup', onUp)
      hero.removeEventListener('pointercancel', onUp)
      hero.removeEventListener('touchmove', onTouchMove)
      window.removeEventListener('deviceorientation', onTilt)
      stopAsking()
    }
  }, [ready])

  return SNOW_SEASON ? <canvas ref={canvasRef} className="hero-snow" aria-hidden="true" /> : null
}
