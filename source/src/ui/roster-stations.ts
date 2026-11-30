import { available, summonOfficer } from '../core/index.ts'
import { isTravelOrder, stationedOfficers } from '../core/model.ts'
import type { City, GameState, Officer, Order } from '../core/types.ts'

export interface RosterStation {
  city: City
  people: Officer[]
  incoming: Order[]
  outgoing: Order[]
  arrivals: { officer: string; from: string }[]
}

export function rosterStations(state: GameState, current: string) {
  const owned = Object.values(state.cities).filter(city => city.faction === state.player)
    .sort((a, b) => Number(b.id === current) - Number(a.id === current) || a.index - b.index)
  const stations = new Map<string, RosterStation>(owned.map(city => [city.id, {
    city, people: stationedOfficers(state, city).sort((a, b) => a.index - b.index), incoming: [], outgoing: [], arrivals: [],
  }]))
  if (state.phase === 'planning') for (const order of state.orders) {
    if (order.faction !== state.player || !isTravelOrder(order)) continue
    stations.get(order.cityId)?.outgoing.push(order)
    if (order.type !== 'march' && order.targetCityId) stations.get(order.targetCityId)?.incoming.push(order)
  }
  const last = state.reports.at(-1)
  if (last?.month === state.month - 1) for (const entry of last.entries) {
    if (entry.type !== 'order' || entry.source !== 'manual' || entry.faction !== state.player || !entry.officerId || !entry.cityId) continue
    // Earlier saves store the arrival in the report line alone.
    const destination = entry.summonArrival ?? /^到达(.+)，武将下月可用$/.exec(entry.text)?.[1]
    if (destination) stations.get(destination)?.arrivals.push({ officer: entry.officerId, from: entry.cityId })
  }
  return stations
}

// Use the real signing path so the guard count includes the newly rearranged autonomous orders.
export function guardsAfterSummon(state: GameState, officer: Officer, destination: string) {
  const projected = { ...state, orders: [...state.orders], planningEntries: [...state.planningEntries] }
  if (!summonOfficer(projected, officer.id, destination).ok) return
  return available(projected, officer.cityId).defenderIds.length
}
