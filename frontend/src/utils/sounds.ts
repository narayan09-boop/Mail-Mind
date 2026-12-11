/**
 * MailMind Procedural Web Audio Sound Engine
 * Synthesizes crisp, gentle UI, task, notification, sync, calendar, and Milo AI sound effects
 * cleanly via Web Audio API with zero external audio assets or network latency.
 */

export type SoundEffect =
  | 'click'
  | 'hover'
  | 'button'
  | 'tab'
  | 'toggle'
  | 'modalOpen'
  | 'modalClose'
  | 'miloWake'
  | 'send'
  | 'receive'
  | 'taskComplete'
  | 'taskReopen'
  | 'archive'
  | 'markRead'
  | 'star'
  | 'unstar'
  | 'syncStart'
  | 'syncComplete'
  | 'calendarBook'
  | 'memorySave'
  | 'memoryForget'
  | 'confirmPrompt'
  | 'alert'
  | 'delete'
  | 'toast'
  | 'error'

const STORAGE_KEY = 'mailmind_sounds_enabled'

let audioCtx: AudioContext | null = null
let enabledCache: boolean | null = null
let lastHoverMs = 0
let lastSoundMs: Record<string, number> = {}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    // Still honor explicit user audio clicks if needed, just stay gentle
  }
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctx) return null
  if (!audioCtx) {
    try {
      audioCtx = new Ctx()
    } catch {
      return null
    }
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {})
  }
  return audioCtx
}

export function isSoundEnabled(): boolean {
  if (enabledCache !== null) return enabledCache
  if (typeof window === 'undefined') return true
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    enabledCache = raw === null ? true : raw === 'true'
  } catch {
    enabledCache = true
  }
  return enabledCache
}

export function setSoundEnabled(next: boolean): void {
  enabledCache = next
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, String(next))
    } catch {
      // ignore storage errors
    }
  }
  if (next) {
    playSound('toggle')
  }
}

function playTone(
  ctx: AudioContext,
  opts: {
    freq: number
    endFreq?: number
    type?: OscillatorType
    delay?: number
    duration: number
    gain: number
    attack?: number
  },
) {
  const now = ctx.currentTime + (opts.delay || 0)
  const osc = ctx.createOscillator()
  const gainNode = ctx.createGain()

  osc.type = opts.type || 'sine'
  osc.frequency.setValueAtTime(opts.freq, now)
  if (opts.endFreq && opts.endFreq !== opts.freq) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.endFreq), now + opts.duration)
  }

  const attack = opts.attack ?? 0.006
  gainNode.gain.setValueAtTime(0.0001, now)
  gainNode.gain.linearRampToValueAtTime(opts.gain, now + attack)
  gainNode.gain.exponentialRampToValueAtTime(0.0001, now + opts.duration)

  osc.connect(gainNode)
  gainNode.connect(ctx.destination)

  osc.start(now)
  osc.stop(now + opts.duration + 0.02)
}

function playNoiseSweep(
  ctx: AudioContext,
  opts: {
    startFreq: number
    endFreq: number
    duration: number
    gain: number
    delay?: number
    q?: number
  },
) {
  const sampleRate = ctx.sampleRate
  const length = Math.max(1, Math.floor(sampleRate * opts.duration))
  const buffer = ctx.createBuffer(1, length, sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < length; i++) {
    data[i] = (Math.random() * 2 - 1) * 0.65
  }

  const now = ctx.currentTime + (opts.delay || 0)
  const src = ctx.createBufferSource()
  src.buffer = buffer

  const filter = ctx.createBiquadFilter()
  filter.type = 'bandpass'
  filter.Q.setValueAtTime(opts.q ?? 2.2, now)
  filter.frequency.setValueAtTime(opts.startFreq, now)
  filter.frequency.exponentialRampToValueAtTime(Math.max(60, opts.endFreq), now + opts.duration)

  const gainNode = ctx.createGain()
  gainNode.gain.setValueAtTime(0.0001, now)
  gainNode.gain.linearRampToValueAtTime(opts.gain, now + opts.duration * 0.25)
  gainNode.gain.exponentialRampToValueAtTime(0.0001, now + opts.duration)

  src.connect(filter)
  filter.connect(gainNode)
  gainNode.connect(ctx.destination)

  src.start(now)
  src.stop(now + opts.duration + 0.02)
}

/**
 * Plays a distinct studio-synthesized sound effect for the given UI/AI event.
 */
export function playSound(effect: SoundEffect): void {
  if (!isSoundEnabled()) return
  const ctx = getAudioContext()
  if (!ctx) return

  const nowMs = performance.now()
  if (effect === 'hover') {
    if (nowMs - lastHoverMs < 95) return
    lastHoverMs = nowMs
  }
  const prevMs = lastSoundMs[effect] || 0
  if (nowMs - prevMs < 40 && effect !== 'click') return
  lastSoundMs[effect] = nowMs

  try {
    switch (effect) {
      case 'click':
        playTone(ctx, { freq: 720, endFreq: 380, type: 'triangle', duration: 0.042, gain: 0.048, attack: 0.002 })
        break

      case 'hover':
        playTone(ctx, { freq: 980, endFreq: 1120, type: 'sine', duration: 0.028, gain: 0.015, attack: 0.004 })
        break

      case 'button':
        playTone(ctx, { freq: 340, endFreq: 520, type: 'triangle', duration: 0.065, gain: 0.06, attack: 0.003 })
        playTone(ctx, { freq: 680, type: 'sine', delay: 0.02, duration: 0.055, gain: 0.035 })
        break

      case 'tab':
        playTone(ctx, { freq: 480, endFreq: 620, type: 'sine', duration: 0.055, gain: 0.045, attack: 0.003 })
        break

      case 'toggle':
        playTone(ctx, { freq: 520, endFreq: 760, type: 'sine', duration: 0.07, gain: 0.05 })
        break

      case 'modalOpen':
        playTone(ctx, { freq: 420, endFreq: 640, type: 'sine', duration: 0.11, gain: 0.045 })
        playTone(ctx, { freq: 840, type: 'sine', delay: 0.035, duration: 0.12, gain: 0.03 })
        break

      case 'modalClose':
        playTone(ctx, { freq: 600, endFreq: 360, type: 'sine', duration: 0.09, gain: 0.04 })
        break

      case 'miloWake':
        playTone(ctx, { freq: 523.25, type: 'triangle', duration: 0.13, gain: 0.065 })
        playTone(ctx, { freq: 659.25, type: 'sine', delay: 0.065, duration: 0.15, gain: 0.055 })
        playTone(ctx, { freq: 783.99, type: 'sine', delay: 0.13, duration: 0.22, gain: 0.05 })
        break

      case 'send':
        playNoiseSweep(ctx, { startFreq: 500, endFreq: 2400, duration: 0.14, gain: 0.04, q: 1.8 })
        playTone(ctx, { freq: 440, endFreq: 880, type: 'sine', delay: 0.02, duration: 0.16, gain: 0.065 })
        playTone(ctx, { freq: 1174.66, type: 'triangle', delay: 0.08, duration: 0.18, gain: 0.045 })
        break

      case 'receive':
        playTone(ctx, { freq: 659.25, type: 'sine', duration: 0.16, gain: 0.06 })
        playTone(ctx, { freq: 880, type: 'sine', delay: 0.06, duration: 0.24, gain: 0.055 })
        break

      case 'taskComplete':
        playTone(ctx, { freq: 523.25, type: 'triangle', duration: 0.11, gain: 0.07 })
        playTone(ctx, { freq: 659.25, type: 'triangle', delay: 0.055, duration: 0.13, gain: 0.07 })
        playTone(ctx, { freq: 783.99, type: 'sine', delay: 0.11, duration: 0.16, gain: 0.065 })
        playTone(ctx, { freq: 1046.5, type: 'sine', delay: 0.17, duration: 0.28, gain: 0.06 })
        break

      case 'taskReopen':
        playTone(ctx, { freq: 640, endFreq: 420, type: 'triangle', duration: 0.12, gain: 0.05 })
        break

      case 'archive':
        playNoiseSweep(ctx, { startFreq: 1900, endFreq: 420, duration: 0.18, gain: 0.055, q: 2.0 })
        playTone(ctx, { freq: 540, endFreq: 320, type: 'sine', duration: 0.14, gain: 0.045 })
        break

      case 'markRead':
        playTone(ctx, { freq: 784, type: 'sine', duration: 0.07, gain: 0.055 })
        playTone(ctx, { freq: 1174.66, type: 'sine', delay: 0.045, duration: 0.13, gain: 0.05 })
        break

      case 'star':
        playTone(ctx, { freq: 987.77, type: 'sine', duration: 0.12, gain: 0.055 })
        playTone(ctx, { freq: 1479.98, type: 'triangle', delay: 0.05, duration: 0.2, gain: 0.05 })
        break

      case 'unstar':
        playTone(ctx, { freq: 740, endFreq: 490, type: 'sine', duration: 0.1, gain: 0.04 })
        break

      case 'syncStart':
        playTone(ctx, { freq: 440, endFreq: 660, type: 'sine', duration: 0.14, gain: 0.045 })
        playTone(ctx, { freq: 660, endFreq: 880, type: 'sine', delay: 0.08, duration: 0.14, gain: 0.035 })
        break

      case 'syncComplete':
        playTone(ctx, { freq: 587.33, type: 'sine', duration: 0.12, gain: 0.06 })
        playTone(ctx, { freq: 739.99, type: 'sine', delay: 0.05, duration: 0.14, gain: 0.055 })
        playTone(ctx, { freq: 880, type: 'sine', delay: 0.1, duration: 0.24, gain: 0.055 })
        break

      case 'calendarBook':
        playTone(ctx, { freq: 392, type: 'triangle', duration: 0.11, gain: 0.06 })
        playTone(ctx, { freq: 493.88, type: 'triangle', delay: 0.055, duration: 0.12, gain: 0.06 })
        playTone(ctx, { freq: 587.33, type: 'sine', delay: 0.11, duration: 0.18, gain: 0.06 })
        playTone(ctx, { freq: 783.99, type: 'sine', delay: 0.165, duration: 0.26, gain: 0.055 })
        break

      case 'memorySave':
        playTone(ctx, { freq: 880, type: 'sine', duration: 0.16, gain: 0.05 })
        playTone(ctx, { freq: 1108.73, type: 'sine', delay: 0.06, duration: 0.18, gain: 0.05 })
        playTone(ctx, { freq: 1318.51, type: 'sine', delay: 0.12, duration: 0.28, gain: 0.045 })
        break

      case 'memoryForget':
        playTone(ctx, { freq: 659.25, endFreq: 440, type: 'sine', duration: 0.16, gain: 0.045 })
        break

      case 'confirmPrompt':
        playTone(ctx, { freq: 698.46, type: 'triangle', duration: 0.12, gain: 0.055 })
        playTone(ctx, { freq: 587.33, type: 'sine', delay: 0.09, duration: 0.18, gain: 0.05 })
        break

      case 'alert':
        playTone(ctx, { freq: 587.33, type: 'triangle', duration: 0.12, gain: 0.065 })
        playTone(ctx, { freq: 783.99, type: 'triangle', delay: 0.11, duration: 0.18, gain: 0.06 })
        break

      case 'delete':
        playNoiseSweep(ctx, { startFreq: 900, endFreq: 180, duration: 0.14, gain: 0.05, q: 1.5 })
        playTone(ctx, { freq: 240, endFreq: 110, type: 'triangle', duration: 0.14, gain: 0.065 })
        break

      case 'toast':
        playTone(ctx, { freq: 880, type: 'sine', duration: 0.09, gain: 0.038 })
        break

      case 'error':
        playTone(ctx, { freq: 260, endFreq: 190, type: 'sawtooth', duration: 0.14, gain: 0.04 })
        playTone(ctx, { freq: 196, endFreq: 150, type: 'triangle', delay: 0.1, duration: 0.18, gain: 0.05 })
        break
    }
  } catch {
    // Ignore browser audio policy restrictions cleanly
  }
}
