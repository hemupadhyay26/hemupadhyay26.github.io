import rainUrl from '../assets/audio/monsoon-rain.mp3'
import thunderUrl from '../assets/audio/monsoon-thunder.mp3'
import snowUrl from '../assets/audio/snow-ambient.mp3'
import crackersUrl from '../assets/audio/diwali-crackers.mp3'

// Sound effects for the seasonal hero scenes, made with Web Audio. Everything is
// synthesised except the two ambient loops (snowy wind and monsoon rain, recorded
// seamless loops), the recorded thunderclap that lightning uses, and recorded
// cracker bangs for Diwali firework bursts.
// Off by default; the visitor's choice is saved in localStorage so it survives
// refreshes and later visits. Browsers only allow sound after a click, and the
// toggle button is that click.

const KEY = 'hero-fx-sound'
type Loop = 'wind' | 'rain'

let enabled = (() => {
  try { return localStorage.getItem(KEY) === 'on' } catch { return false }
})()
let ctx: AudioContext | null = null
let master: GainNode | null = null
let mute: GainNode | null = null // last stage before the speakers; the on/off switch
let noise: AudioBuffer | null = null
const wanted = new Set<Loop>() // loops a visible scene is asking for
// src is set later for the rain loop, which has to download first.
const playing = new Map<Loop, { src?: AudioBufferSourceNode; gain: GainNode }>()
const LOOP_FILES: Record<Loop, { url: string; level: number }> = {
  wind: { url: snowUrl, level: 0.8 },
  rain: { url: rainUrl, level: 0.7 },
}
const loopBuffers = new Map<Loop, Promise<AudioBuffer>>()
let thunderClip: AudioBuffer | null = null
// Four single bangs back to back, each CRACKER_LEN seconds long.
let crackerClip: AudioBuffer | null = null
let crackerLoading = false
const CRACKER_LEN = 0.9
const CRACKER_COUNT = 4
function loadCrackers(ac: AudioContext) {
  if (crackerClip || crackerLoading) return
  crackerLoading = true
  fetch(crackersUrl).then(r => r.arrayBuffer()).then(b => ac.decodeAudioData(b))
    .then(c => { crackerClip = c }).catch(() => { crackerLoading = false })
}
const listeners = new Set<(on: boolean) => void>()
const lastPlayed = new Map<string, number>()

function audio() {
  if (!ctx) {
    ctx = new AudioContext()
    mute = ctx.createGain()
    mute.gain.value = enabled ? 1 : 0
    mute.connect(ctx.destination)
    master = ctx.createGain()
    master.gain.value = 0.6
    master.connect(mute)
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
    const data = noise.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  }
  if (enabled && ctx.state === 'suspended') void ctx.resume()
  return { ac: ctx, out: master!, full: mute!, buf: noise! }
}

// After a refresh with sound saved as on, browsers keep audio paused until the
// visitor interacts; the first click or key press anywhere starts it.
const unlock = () => {
  if (enabled) { audio(); syncLoops() }
  window.removeEventListener('pointerdown', unlock)
  window.removeEventListener('keydown', unlock)
}
window.addEventListener('pointerdown', unlock)
window.addEventListener('keydown', unlock)

export const isSoundOn = () => enabled

export function onSoundChange(cb: (on: boolean) => void) {
  listeners.add(cb)
  return () => { listeners.delete(cb) }
}

export function setSound(on: boolean) {
  enabled = on
  try { localStorage.setItem(KEY, on ? 'on' : 'off') } catch { /* private mode: just don't remember */ }
  if (on) {
    const { ac, full } = audio()
    full.gain.setTargetAtTime(1, ac.currentTime, 0.05)
  } else if (ctx && mute) {
    // Off means silent right now: mute everything still ringing (thunder tails,
    // crackles), then pause the audio engine entirely.
    mute.gain.setTargetAtTime(0, ctx.currentTime, 0.02)
    const c = ctx
    setTimeout(() => { if (!enabled) void c.suspend() }, 200)
  }
  syncLoops()
  listeners.forEach(cb => cb(on))
}

// Scenes say which ambient loop they want while they're on screen.
export function wantLoop(loop: Loop, on: boolean) {
  if (on) wanted.add(loop)
  else wanted.delete(loop)
  syncLoops()
}

function syncLoops() {
  for (const loop of ['wind', 'rain'] as Loop[]) {
    const should = enabled && wanted.has(loop)
    const cur = playing.get(loop)
    if (should && !cur) startLoop(loop)
    if (!should && cur && ctx) {
      const ac = ctx
      cur.gain.gain.setTargetAtTime(0, ac.currentTime, 0.3)
      cur.src?.stop(ac.currentTime + 1.5)
      playing.delete(loop)
    }
  }
}

// Ambient loops are recordings: download once, then loop with a gentle fade-in.
function startLoop(loop: Loop) {
  const { ac, out } = audio()
  const gain = ac.createGain()
  gain.gain.value = 0
  gain.connect(out)
  const entry: { src?: AudioBufferSourceNode; gain: GainNode } = { gain }
  playing.set(loop, entry)
  const { url, level } = LOOP_FILES[loop]
  let recording = loopBuffers.get(loop)
  if (!recording) {
    recording = fetch(url).then(r => r.arrayBuffer()).then(b => ac.decodeAudioData(b))
    loopBuffers.set(loop, recording)
  }
  // Fetch the thunderclap alongside the rain, so it's ready for the first flash.
  if (loop === 'rain' && !thunderClip) fetch(thunderUrl).then(r => r.arrayBuffer()).then(b => ac.decodeAudioData(b)).then(c => { thunderClip = c }).catch(() => {})
  recording.then(buffer => {
    if (playing.get(loop) !== entry) return // turned off while it downloaded
    const src = ac.createBufferSource()
    src.buffer = buffer
    src.loop = true
    src.connect(gain)
    src.start()
    gain.gain.setTargetAtTime(level, ac.currentTime, 0.8)
    entry.src = src
  }).catch(() => { loopBuffers.delete(loop) })
}

// A short burst of filtered noise.
function burst(type: BiquadFilterType, freq: number, dur: number, level: number, delay = 0, attack = 0.005, sweepTo?: number) {
  const { ac, out, buf } = audio()
  const t = ac.currentTime + delay
  const src = ac.createBufferSource()
  src.buffer = buf
  const filter = ac.createBiquadFilter()
  filter.type = type
  filter.frequency.setValueAtTime(freq, t)
  if (sweepTo) filter.frequency.exponentialRampToValueAtTime(sweepTo, t + dur)
  const gain = ac.createGain()
  gain.gain.setValueAtTime(0, t)
  gain.gain.linearRampToValueAtTime(level, t + attack)
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  src.connect(filter).connect(gain).connect(out)
  src.start(t, Math.random() * 1.5)
  src.stop(t + dur + 0.05)
}

// A pitched tone that glides from one frequency to another.
function tone(from: number, to: number, dur: number, level: number, type: OscillatorType = 'sine', delay = 0) {
  const { ac, out } = audio()
  const t = ac.currentTime + delay
  const osc = ac.createOscillator()
  osc.type = type
  osc.frequency.setValueAtTime(from, t)
  osc.frequency.exponentialRampToValueAtTime(to, t + dur)
  const gain = ac.createGain()
  gain.gain.setValueAtTime(level, t)
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  osc.connect(gain).connect(out)
  osc.start(t)
  osc.stop(t + dur + 0.05)
}

const SOUNDS = {
  // Rocket going up: rising whistle. Also starts fetching the cracker bangs,
  // so they're ready by the time this rocket bursts.
  launch: () => {
    loadCrackers(audio().ac)
    tone(500, 1500, 0.7, 0.04, 'sine')
  },
  // Firework burst: one of the recorded cracker bangs, re-pitched a little so
  // repeats differ, plus a light sparkle on top.
  bang: () => {
    const { ac, out } = audio()
    if (crackerClip) {
      const src = ac.createBufferSource()
      const gain = ac.createGain()
      src.buffer = crackerClip
      src.playbackRate.value = 0.85 + Math.random() * 0.3
      gain.gain.value = 0.8 + Math.random() * 0.4
      src.connect(gain).connect(out)
      src.start(0, Math.floor(Math.random() * CRACKER_COUNT) * CRACKER_LEN, CRACKER_LEN)
    } else {
      // Until the recording has downloaded, use the generated thump.
      loadCrackers(ac)
      burst('lowpass', 700, 0.6, 0.55)
    }
    for (let k = 0; k < 6; k++) burst('highpass', 3500, 0.04, 0.05, 0.2 + Math.random() * 0.8)
  },
  spark: () => burst('highpass', 5000, 0.05, 0.025),
  ignite: () => burst('bandpass', 1800, 0.18, 0.08),
  whoosh: () => burst('bandpass', 350, 0.55, 0.16, 0, 0.12, 1600),
  pop: () => {
    tone(900, 180, 0.08, 0.3, 'triangle')
    burst('bandpass', 900, 0.45, 0.28, 0.02)
  },
  squirt: () => burst('bandpass', 1600, 0.4, 0.12, 0, 0.03, 2400),
  thunder: () => {
    const { ac, full } = audio()
    // Rain dips under the clap, then comes back.
    const rain = playing.get('rain')?.gain.gain
    rain?.setTargetAtTime(0.25, ac.currentTime, 0.05)
    rain?.setTargetAtTime(0.7, ac.currentTime + 2.5, 0.8)
    if (thunderClip) {
      // The recorded clap skips the effects mix level so it cuts through; a slight pitch change keeps repeats fresh.
      const src = ac.createBufferSource()
      const gain = ac.createGain()
      src.buffer = thunderClip
      src.playbackRate.value = 0.9 + Math.random() * 0.2
      gain.gain.value = 1
      src.connect(gain).connect(full)
      src.start()
      return
    }
    // Until the recording has downloaded, use the generated crack and rumble.
    burst('highpass', 1200, 0.25, 0.4)
    burst('lowpass', 140, 3, 1.4, 0.08, 0.15)
  },
  brush: () => burst('bandpass', 2600, 0.12, 0.05),
}
export type Sfx = keyof typeof SOUNDS

// Play a one-shot if sound is on, at most once per `gap` seconds per name.
export function sfx(name: Sfx, gap = 0.04) {
  if (!enabled) return
  const now = performance.now() / 1000
  if (now - (lastPlayed.get(name) ?? 0) < gap) return
  lastPlayed.set(name, now)
  SOUNDS[name]()
}

// During development, a code reload re-runs this file; close the old engine so
// nothing keeps playing that the new switch can't reach.
import.meta.hot?.dispose(() => { void ctx?.close() })
