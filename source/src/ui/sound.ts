import type { TroopType } from '../core/types'
import type { SettlementCue } from './campaign-status'

type Cue = SettlementCue | 'order' | 'march' | 'drill' | 'volley' | TroopType | 'victory' | 'defeat'
type SoundSetting = 'effects' | 'music'
type MusicScene = 'opening' | 'world' | 'report' | 'triumph' | 'elegy'

interface Note {
  pitch: number
  endPitch?: number
  duration: number
  offset?: number
  strength: number
  wave?: OscillatorType
}

interface SoundEngine {
  context: AudioContext
  effects: GainNode
  musicBus: GainNode
  noise: AudioBuffer
}

const soundKey = (setting: SoundSetting) => `sanguoce:sound-${setting}`
const effectVolume = .34
const musicVolume = .065
const cues: Record<Cue, readonly Note[]> = {
  order: [
    { pitch: 186, endPitch: 121, duration: .075, strength: .30 },
    { pitch: 64, endPitch: 44, duration: .16, offset: .018, strength: .32, wave: 'sine' },
    { pitch: 433, endPitch: 276, duration: .078, offset: .041, strength: .12 },
  ],
  confirm: [
    { pitch: 330, duration: .11, strength: .23 },
    { pitch: 495, duration: .17, offset: .07, strength: .18 },
  ],
  march: [
    { pitch: 105, endPitch: 57, duration: .22, strength: .40, wave: 'sine' },
    { pitch: 92, endPitch: 55, duration: .21, offset: .15, strength: .33, wave: 'sine' },
    { pitch: 175, endPitch: 182, duration: .45, offset: .24, strength: .26, wave: 'triangle' },
    { pitch: 261, duration: .32, offset: .34, strength: .12, wave: 'sine' },
  ],
  drill: [
    { pitch: 136, endPitch: 74, duration: .14, strength: .36, wave: 'sine' },
    { pitch: 169, endPitch: 106, duration: .10, offset: .122, strength: .28 },
    { pitch: 133, endPitch: 71, duration: .16, offset: .26, strength: .29, wave: 'sine' },
  ],
  infantry: [
    { pitch: 107, endPitch: 70, duration: .14, strength: .31, wave: 'sine' },
    { pitch: 1127, endPitch: 985, duration: .17, strength: .13, wave: 'sine' },
    { pitch: 694, duration: .18, offset: .032, strength: .11, wave: 'sine' },
  ],
  cavalry: [
    { pitch: 93, endPitch: 43, duration: .23, strength: .45, wave: 'sine' },
    { pitch: 118, endPitch: 50, duration: .16, offset: .061, strength: .27, wave: 'sine' },
    { pitch: 254, endPitch: 143, duration: .13, offset: .097, strength: .22 },
  ],
  volley: [
    { pitch: 556, endPitch: 236, duration: .15, strength: .12 },
    { pitch: 815, endPitch: 428, duration: .12, offset: .051, strength: .14, wave: 'sine' },
  ],
  archer: [
    { pitch: 378, endPitch: 190, duration: .088, strength: .18 },
    { pitch: 534, endPitch: 248, duration: .064, offset: .044, strength: .12 },
    { pitch: 370, endPitch: 180, duration: .09, offset: .109, strength: .16 },
  ],
  victory: [
    { pitch: 146.83, endPitch: 110, duration: .24, strength: .36, wave: 'sine' },
    { pitch: 293.66, duration: .3, offset: .049, strength: .24 },
    { pitch: 369.99, duration: .28, offset: .18, strength: .21 },
    { pitch: 440, duration: .37, offset: .285, strength: .2 },
    { pitch: 587.33, duration: .63, offset: .419, strength: .21 },
    { pitch: 146.83, duration: .49, offset: .419, strength: .24 },
  ],
  defeat: [
    { pitch: 81, endPitch: 46, duration: .59, strength: .30, wave: 'sine' },
    { pitch: 293.66, duration: .32, offset: .065, strength: .2 },
    { pitch: 246.94, duration: .35, offset: .233, strength: .18 },
    { pitch: 164.81, endPitch: 146.83, duration: .68, offset: .396, strength: .19 },
  ],
  'city-captured': [
    { pitch: 106, endPitch: 54, duration: .24, strength: .32, wave: 'sine' },
    { pitch: 293.66, duration: .17, offset: .07, strength: .22 },
    { pitch: 369.99, duration: .18, offset: .18, strength: .24 },
    { pitch: 440, duration: .30, offset: .34, strength: .25 },
    { pitch: 587.33, duration: .24, offset: .45, strength: .16, wave: 'sine' },
  ],
  'city-setback': [
    { pitch: 159, endPitch: 84, duration: .29, strength: .40, wave: 'sine' },
    { pitch: 246.94, duration: .26, offset: .19, strength: .24 },
    { pitch: 164.81, endPitch: 146.83, duration: .38, offset: .41, strength: .24 },
  ],
  'realm-won': [
    { pitch: 103, endPitch: 59, duration: .35, strength: .39, wave: 'sine' },
    { pitch: 293.66, duration: .24, offset: .14, strength: .26 },
    { pitch: 369.99, duration: .26, offset: .30, strength: .25 },
    { pitch: 440, duration: .28, offset: .47, strength: .26 },
    { pitch: 587.33, duration: .54, offset: .69, strength: .28 },
    { pitch: 739.99, duration: .34, offset: .86, strength: .19, wave: 'sine' },
    { pitch: 587.33, duration: .49, offset: 1.06, strength: .19 },
    { pitch: 293.66, duration: .53, offset: 1.06, strength: .22, wave: 'sine' },
    { pitch: 146.83, duration: .57, offset: 1.06, strength: .26, wave: 'sine' },
  ],
  'realm-lost': [
    { pitch: 92, endPitch: 44, duration: .61, strength: .39, wave: 'sine' },
    { pitch: 293.66, duration: .43, offset: .15, strength: .24 },
    { pitch: 246.94, duration: .44, offset: .45, strength: .23 },
    { pitch: 196, duration: .47, offset: .78, strength: .24 },
    { pitch: 146.83, duration: .57, offset: 1.07, strength: .25 },
    { pitch: 73.42, duration: .58, offset: 1.07, strength: .23, wave: 'sine' },
  ],
}

interface Texture {
  offset: number
  pitch: number
  width: number
  duration: number
  strength: number
}
const textures: Partial<Record<Cue, readonly Texture[]>> = {
  order: [{ offset: 0, pitch: 750, width: .8, duration: .067, strength: .24 }],
  march: [{ offset: .125, pitch: 410, width: .72, duration: .28, strength: .23 }],
  drill: [0, .122, .26].map(offset => ({ offset, pitch: 1200, width: 1.1, duration: .067, strength: .25 })),
  infantry: [{ offset: 0, pitch: 2030, width: 1.1, duration: .12, strength: .45 }],
  cavalry: [0, .052, .112].map(offset => ({ offset, pitch: 594, width: .82, duration: .17, strength: .28 })),
  volley: [{ offset: 0, pitch: 3250, width: 1.13, duration: .25, strength: .39 }],
  archer: [0, .047, .105].map(offset => ({ offset, pitch: 2380, width: 1.25, duration: .08, strength: .21 })),
  victory: [{ offset: .419, pitch: 2875, width: 1.72, duration: .48, strength: .16 }],
  defeat: [{ offset: .03, pitch: 674, width: 1.25, duration: .36, strength: .18 }],
  'city-captured': [{ offset: .34, pitch: 2380, width: 1.18, duration: .29, strength: .19 }],
  'city-setback': [{ offset: 0, pitch: 560, width: 1.34, duration: .18, strength: .27 }],
  'realm-won': [
    { offset: .70, pitch: 2700, width: 1.52, duration: .54, strength: .19 },
    { offset: 1.06, pitch: 3180, width: 1.87, duration: .53, strength: .16 },
  ],
  'realm-lost': [{ offset: .08, pitch: 641, width: 1.05, duration: .55, strength: .23 }],
}

const enabled = { effects: true, music: false }
let engine: SoundEngine | undefined
let resuming: Promise<void> | undefined
let desiredScene: MusicScene | undefined
let music: { scene: MusicScene; player: AudioBufferSourceNode } | undefined
const musicBuffers = new Map<MusicScene, AudioBuffer>()
try {
  enabled.effects = localStorage.getItem(soundKey('effects')) !== 'off'
  enabled.music = localStorage.getItem(soundKey('music')) === 'on'
} catch {
  // The selection stays in memory when storage is unavailable.
}

export function isSoundEnabled(setting: SoundSetting) {
  return enabled[setting]
}

export function toggleSound(setting: SoundSetting) {
  enabled[setting] = !enabled[setting]
  try {
    localStorage.setItem(soundKey(setting), enabled[setting] ? 'on' : 'off')
  } catch {
    // Sound can still be controlled during this session.
  }
  if (setting === 'effects' && engine) {
    const now = engine.context.currentTime
    engine.effects.gain.setValueAtTime(enabled.effects ? effectVolume : 0, now)
    if (!enabled.effects) {
      const musicGain = engine.musicBus.gain
      musicGain.cancelScheduledValues(now)
      musicGain.setTargetAtTime(musicVolume, now, .07)
    }
  }
  refreshMusic()
}

function createSound(): SoundEngine {
  const context = new AudioContext()
  const mix = context.createGain()
  mix.connect(context.destination)
  const effects = context.createGain()
  effects.gain.value = enabled.effects ? effectVolume : 0
  effects.connect(mix)
  const musicBus = context.createGain()
  musicBus.gain.value = musicVolume
  musicBus.connect(mix)
  const noise = context.createBuffer(1, Math.ceil(context.sampleRate * .6), context.sampleRate)
  const samples = noise.getChannelData(0)
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
  return { context, effects, musicBus, noise }
}

export function unlockSound(event: Event) {
  if (!event.isTrusted || navigator.userActivation && !navigator.userActivation.isActive) return
  if ((!enabled.effects && !enabled.music) || typeof AudioContext === 'undefined') return
  try {
    engine ??= createSound()
    if (engine.context.state === 'running') return refreshMusic()
    if (resuming) return
    resuming = engine.context.resume().then(refreshMusic).catch(() => undefined).finally(() => {
      resuming = undefined
    })
  } catch {
    // The game continues silently if the audio engine cannot start.
  }
}

function envelope(gain: AudioParam, start: number, duration: number, peak: number) {
  gain.setValueAtTime(0, start)
  gain.linearRampToValueAtTime(peak, start + .004)
  gain.exponentialRampToValueAtTime(.0001, start + duration)
}

function note({ context, effects }: SoundEngine, definition: Note, first: number, rate: number, level: number) {
  const { pitch, endPitch, strength, wave = 'triangle', offset = 0 } = definition
  const duration = definition.duration / rate
  const start = first + offset / rate
  const oscillator = context.createOscillator()
  const gain = context.createGain()
  oscillator.type = wave
  oscillator.frequency.setValueAtTime(pitch, start)
  if (endPitch) oscillator.frequency.exponentialRampToValueAtTime(endPitch, start + duration)
  envelope(gain.gain, start, duration, strength * level)
  oscillator.connect(gain)
  gain.connect(effects)
  oscillator.onended = () => {
    oscillator.disconnect()
    gain.disconnect()
  }
  oscillator.start(start)
  oscillator.stop(start + duration)
}

function texture({ context, effects, noise }: SoundEngine, definition: Texture, first: number, rate: number, level: number) {
  const start = first + definition.offset / rate
  const duration = definition.duration / rate
  const source = context.createBufferSource()
  const filter = context.createBiquadFilter()
  const gain = context.createGain()
  source.buffer = noise
  filter.type = 'bandpass'
  filter.frequency.value = definition.pitch
  filter.Q.value = definition.width
  envelope(gain.gain, start, duration, definition.strength * level)
  source.connect(filter)
  filter.connect(gain)
  gain.connect(effects)
  source.onended = () => {
    source.disconnect()
    filter.disconnect()
    gain.disconnect()
  }
  source.start(start)
  source.stop(start + duration)
}

function emit(cue: Cue, delay: number, rate: number, level: number, duckMusic = false) {
  const play = () => {
    if (!enabled.effects || !engine || engine.context.state !== 'running' || document.hidden) return
    const first = engine.context.currentTime + .012 + delay / rate
    for (const definition of cues[cue]) note(engine, definition, first, rate, level)
    for (const definition of textures[cue] ?? []) texture(engine, definition, first, rate, level)
    if (duckMusic) {
      const duration = Math.max(...cues[cue].map(note => (note.offset ?? 0) + note.duration))
      const gain = engine.musicBus.gain
      const now = engine.context.currentTime
      gain.cancelScheduledValues(now)
      gain.setValueAtTime(gain.value, now)
      gain.linearRampToValueAtTime(musicVolume * .24, first + .024)
      gain.setValueAtTime(musicVolume * .24, first + duration)
      gain.linearRampToValueAtTime(musicVolume, first + duration + .3)
    }
  }
  if (resuming) void resuming.then(play)
  else play()
}

export function playSound(cue: Cue, rate = 1) {
  emit(cue, 0, rate, 1)
}

export function playSettlementSound(cue: SettlementCue) {
  emit(cue, 0, 1, 1, true)
}

export function playBattleClash(attacker: TroopType, defender?: TroopType, speed = 1) {
  const rate = Math.sqrt(speed)
  emit(attacker, 0, rate, 1)
  if (defender && attacker !== defender) emit(defender, .063, rate, .68)
}

// D–E–F♯–A–B pentatonic phrases, rendered once per scene as quiet plucked loops.
const scale = [146.83, 164.81, 185, 220, 246.94, 293.66, 329.63, 369.99, 440, 493.88]
const musicThemes: Record<MusicScene, { beat: number; melody: ([beat: number, pitch: number])[] }> = {
  opening: { beat: .55, melody: [[0, 3], [1, 5], [2.5, 7], [4, 5], [5, 6], [6.5, 8], [8, 7], [9.5, 4], [10.5, 5]] },
  world: { beat: .42, melody: [[0, 5], [1, 6], [2.5, 7], [3.5, 8], [5, 6], [6, 5], [7.5, 4], [8.5, 3], [10, 5]] },
  report: { beat: .33, melody: [[0, 3], [1.5, 5], [2.5, 3], [3, 4], [4.5, 3], [5.5, 5], [6, 7], [7.5, 6], [8, 5], [9.5, 4], [10.5, 3]] },
  triumph: { beat: .51, melody: [[0, 5], [1.5, 7], [3, 8], [4, 7], [5, 8], [6, 9], [8, 8], [9, 7], [10.25, 8]] },
  elegy: { beat: .7, melody: [[0, 5], [2, 4], [3, 3], [5, 2], [6, 3], [7.5, 2], [9, 1], [10.5, 0]] },
}

function musicBuffer(context: AudioContext, scene: MusicScene) {
  const existing = musicBuffers.get(scene)
  if (existing) return existing
  const { beat, melody } = musicThemes[scene]
  const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * beat * 12), context.sampleRate)
  const samples = buffer.getChannelData(0)
  function pluck(when: number, pitch: number, strength: number, duration: number) {
    const begin = Math.floor(when * context.sampleRate)
    const length = Math.min(samples.length - begin, Math.floor(duration * context.sampleRate))
    for (let sample = 0; sample < length; sample++) {
      const time = sample / context.sampleRate
      const phase = 2 * Math.PI * pitch * time
      const level = strength * Math.min(time / .012, 1) * Math.exp(-time * 5) * (1 - sample / length)
      samples[begin + sample] += level * (Math.sin(phase) + Math.sin(phase * 2) * .24 + Math.sin(phase * 3) * .08)
    }
  }
  for (const [when, pitch] of melody) pluck(when * beat, scale[pitch], .53, 1.35 * beat)
  for (const [when, pitch] of [[0, 0], [3, 3], [6, 0], [9, 1]]) pluck(when * beat, scale[pitch], .22, 2.6 * beat)
  musicBuffers.set(scene, buffer)
  return buffer
}

function refreshMusic() {
  const scene = enabled.music && !document.hidden ? desiredScene : undefined
  if (music && music.scene !== scene) {
    music.player.stop()
    music.player.disconnect()
    music = undefined
  }
  if (!scene || music || !engine || engine.context.state !== 'running') return
  const { context, musicBus } = engine
  const player = context.createBufferSource()
  player.buffer = musicBuffer(context, scene)
  player.loop = true
  player.connect(musicBus)
  player.start()
  music = { scene, player }
}

export function setMusicScene(scene?: MusicScene) {
  desiredScene = scene
  refreshMusic()
}

document.addEventListener('visibilitychange', refreshMusic)
