import type { BattleReport } from '../core/types'
import { firstForceLeadChange } from './battle-turn'

export type BattleMotion = {
  phase: 'formation' | 'round' | 'result'
  roundIndex: number
  fraction: number
}

export const impactMoment = .49
const formationDuration = 800
const roundDuration = 1350
const resultDuration = 960

export function battleTimeline(battle: BattleReport) {
  const rounds = battle.rounds.map((_, index) => {
    const duration = firstForceLeadChange(battle, index + 1) ? 1900 : roundDuration
    return { duration, impact: duration * impactMoment }
  })
  const formation = battle.defender ? formationDuration : 1250
  let onset = formation
  const roundsTimed = rounds.map(round => {
    const start = onset
    onset += round.duration
    return { start, end: onset, impact: start + round.impact }
  })
  return { formation, rounds: roundsTimed, result: onset, end: onset + resultDuration }
}

export function battleMotionAt(timeline: ReturnType<typeof battleTimeline>, time: number): BattleMotion {
  if (time < timeline.formation) return { phase: 'formation', roundIndex: -1, fraction: time / timeline.formation }
  const roundIndex = timeline.rounds.findIndex(round => time < round.end)
  if (roundIndex >= 0) {
    const round = timeline.rounds[roundIndex]
    return { phase: 'round', roundIndex, fraction: (time - round.start) / (round.end - round.start) }
  }
  return { phase: 'result', roundIndex: -1, fraction: Math.min(1, (time - timeline.result) / resultDuration) }
}
