import { BATTALION_SIZE, customaryTroopType, marchCapacity, MAX_MARCH_TROOPS, MIN_MARCH_TROOPS, stationedOfficers, supply, totalTroops } from '../core/model.ts'
import { forecastMarches, marchArrivalOrder } from '../core/battle.ts'
import { affordableMarchFood, affordableMarchSize } from '../core/orders.ts'
import type { Availability, City, GameState, OrderInput } from '../core/types.ts'

const majorFactions = new Set(['wei', 'shu', 'wu'])
export type MarchPosture = 'protect' | 'concentrate'

export function marchGarrison(_game: GameState, _city: City, free: Availability, _replacing?: string) {
  return totalTroops(free.troops)
}

export function visibleMilitaryRoads(game: GameState, city: City) {
  return city.neighbors.map(id => game.cities[id]).flatMap(neighbor => {
    if (!neighbor.faction || neighbor.faction === game.player) return []
    const troops = totalTroops(neighbor.troops)
    const officers = stationedOfficers(game, neighbor).length
    const supplied = supply(neighbor)
    const deployable = Math.floor(Math.min(totalTroops(supplied.troops), affordableMarchFood(neighbor.food - supplied.maintenance)))
    return [{ city: neighbor, troops, officers, canMarch: majorFactions.has(neighbor.faction) && officers >= 2 &&
      deployable >= MIN_MARCH_TROOPS && neighbor.gold >= 50,
    canReinforce: officers >= 2 && totalTroops(supplied.troops) >= MIN_MARCH_TROOPS }]
  }).sort((a, b) => b.troops - a.troops || a.city.index - b.city.index)
}

export function recommendedMarch(game: GameState, city: City, target: City | undefined, free: Availability, leadership: number, posture: MarchPosture = 'protect', troopType = customaryTroopType(city.id)): number {
  const visibleDefenders = target?.faction ? totalTroops(supply(target).troops) : 0
  const garrison = marchGarrison(game, city, free)
  const adjacentThreat = Math.max(0, ...visibleMilitaryRoads(game, city).filter(road => road.canMarch).map(road => road.troops))
  const expectedGuard = Math.max(BATTALION_SIZE, Math.ceil(Math.min(adjacentThreat, MAX_MARCH_TROOPS) / (4 * BATTALION_SIZE)) * BATTALION_SIZE)
  const reserve = Math.min(expectedGuard, Math.max(1, garrison - MIN_MARCH_TROOPS))
  const objective = visibleDefenders ? Math.max(5_000, Math.ceil(visibleDefenders * 1.25 / BATTALION_SIZE) * BATTALION_SIZE) : 5_000
  const requested = posture === 'concentrate' ? garrison : Math.min(objective, garrison - reserve)
  const count = Math.min(requested, marchCapacity(leadership), affordableMarchFood(free.food), affordableMarchSize(city.id, troopType, free.gold))
  return count >= MIN_MARCH_TROOPS && free.defenderIds.length >= 2 ? count : 0
}

export function marchWaves(game: GameState, draft?: OrderInput, replacing?: string) {
  const marches: Array<{ order: OrderInput; planned: boolean }> = game.orders
    .filter(order => order.type === 'march' && order.faction === game.player && order.id !== replacing)
    .map(order => ({ order, planned: false }))
  if (draft?.type === 'march' && draft.targetCityId && draft.troops && totalTroops(draft.troops) > 0)
    marches.push({ order: draft, planned: true })
  marches.sort((a, b) => marchArrivalOrder(game, a.order, b.order))
  const groups = new Map<string, typeof marches>()
  for (const march of marches) {
    const target = march.order.targetCityId
    if (!target) continue
    const group = groups.get(target) ?? []
    group.push(march)
    groups.set(target, group)
  }
  return [...groups].map(([target, routes]) => {
    const forecasts = forecastMarches(game, target, routes.map(route => route.order))
    return { target, routes: routes.map(route => ({ ...route, forecast: forecasts.get(route.order) })),
      troops: routes.reduce((count, { order }) => count + totalTroops(order.troops!), 0) }
  })
}
