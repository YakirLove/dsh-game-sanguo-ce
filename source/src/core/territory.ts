import { CITY_DEFS, FACTION_DEFS } from '../content/map.ts'
import { SCENARIOS } from '../content/scenarios.ts'
import { cityRank } from '../content/city-ranks.ts'
import type { City, GameState, MonthReport, TerritorySnapshot } from './types.ts'

export function cityOwners(cities: City[]) {
  return Object.fromEntries(cities.map(city => [city.id, city.faction]))
}

export function reportSnapshot(game: GameState, report: MonthReport, owners: TerritorySnapshot['owners']): TerritorySnapshot {
  const captures = report.battles.filter(b => b.winner === 'attacker').map(b => ({
    cityId: b.cityId, from: b.defenderFaction, to: b.attackerFaction, officerId: b.attacker.officerId,
  }))
  const fall = report.entries.find(e => e.type === 'politics' && e.text.includes('灭亡 ·'))
  const main = captures.find(c => c.from === game.player || c.to === game.player) ?? captures.find(c => cityRank(c.cityId) === 1)
  const join = report.entries.find(e => (e.activity?.kind === 'join' && e.activity.method !== 'local') || (e.type === 'personnel' && /加入|入仕|归降/.test(e.text)))
  const nation = main && FACTION_DEFS.find(f => f.id === main.to)?.name
  const milestone = fall?.text.split(' · ').slice(0, 2).join(' · ') ?? (main ? `${nation}军${main.officerId}取${main.cityId}` : join?.text)
  return { month: report.month + 1, year: report.year, monthOfYear: report.monthOfYear, owners,
    ...(captures.length && { captures }), ...(milestone && { milestone }) }
}

export function buildCampaignTimeline(game: GameState): TerritorySnapshot[] {
  if (game.history?.length) return game.history
  const scenario = SCENARIOS[game.scenario ?? 'chibi208']
  const owners = Object.fromEntries(CITY_DEFS.map(c => [c.id, scenario.cities[c.id]?.faction ?? c.faction]))
  const history: TerritorySnapshot[] = [{ month: 0, year: scenario.year, monthOfYear: scenario.monthOfYear, owners: {...owners}, milestone: '起兵之初' }]
  for (const report of game.reports) {
    for (const battle of report.battles) owners[battle.cityId] = battle.owner
    for (const entry of report.entries) {
      if (entry.type !== 'politics' || !entry.faction || !entry.text.includes('灭亡 ·')) continue
      for (const city of Object.keys(owners)) if (owners[city] === entry.faction) owners[city] = null
    }
    history.push(reportSnapshot(game, report, {...owners}))
  }
  return history
}
