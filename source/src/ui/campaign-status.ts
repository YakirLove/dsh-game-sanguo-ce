import type { GameState, MonthReport } from '../core/types'

export type SettlementCue = 'confirm' | 'city-captured' | 'city-setback' | 'realm-won' | 'realm-lost'

export function settlementCue(state: GameState, report: MonthReport): SettlementCue {
  if (state.phase === 'won') return 'realm-won'
  if (state.phase === 'lost') return 'realm-lost'
  const manual = new Set(report.entries.filter(entry => entry.source === 'manual' && entry.faction === state.player).map(entry => entry.orderId))
  const latest = report.battles.findLast(battle => battle.attackerFaction === state.player && manual.has(battle.id))
  if (latest) return latest.winner === 'attacker' && state.cities[latest.cityId].faction === state.player ? 'city-captured' : 'city-setback'
  const lostCity = report.battles.some(battle => battle.defenderFaction === state.player && battle.winner === 'attacker' &&
    state.cities[battle.cityId].faction !== state.player)
  return lostCity ? 'city-setback' : 'confirm'
}

export function hasIsolatedHome(state: GameState) {
  const city = state.cities[state.homeCityId]
  return state.phase === 'planning' && city?.faction === state.player &&
    !city.neighbors.some(id => state.cities[id].faction === state.player) &&
    Object.values(state.cities).some(other => other.id !== city.id && other.faction === state.player)
}
