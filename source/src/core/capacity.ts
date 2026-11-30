import { cityLimits } from '../content/city-ranks.ts'
import { BASE_TROOP_MORALE, blendTroopMorale } from './troops.ts'
import type { City, GameState, ReportEntry, Troops } from './types.ts'

export interface CityRoom {
  gold: number
  food: number
  troops: number
}

export function stockRoom(city: City): CityRoom {
  const limits = cityLimits(city.id)
  return {
    gold: Math.max(0, limits.gold - city.gold),
    food: Math.max(0, limits.grain - city.food),
    troops: Math.max(0, limits.troops - city.troops - city.pendingTroops),
  }
}

export function troopShare(troops: Troops, limit: number): Troops {
  return Math.min(troops, limit)
}

export function neighborCities(game: GameState, city: City, faction = city.faction): City[] {
  if (!faction) return []
  return city.neighbors.map(id => game.cities[id]).filter(neighbor => neighbor.faction === faction)
    .sort((a, b) => a.index - b.index)
}

export function receiveTroops(city: City, troops: Troops, morale = BASE_TROOP_MORALE): Troops {
  const accepted = troopShare(troops, stockRoom(city).troops)
  if (accepted) {
    const regularArrivals = city.pendingTroops - (city.pendingRecruits ?? 0)
    city.pendingTroopMorale = blendTroopMorale(regularArrivals, city.pendingTroopMorale, accepted, morale)
    city.pendingTroops += accepted
  }
  return troops - accepted
}

export function receiveRecruits(city: City, recruits: Troops): Troops {
  const accepted = troopShare(recruits, stockRoom(city).troops)
  if (accepted) {
    city.pendingTroops += accepted
    city.pendingRecruits = (city.pendingRecruits ?? 0) + accepted
  }
  return accepted
}

export function distributeReturningTroops(preferred: City, alternatives: City[], troops: Troops, entries: ReportEntry[], reason: string, morale: number) {
  let remaining = receiveTroops(preferred, troops, morale)
  const arrivals = [{ city: preferred.id, count: troops - remaining }]
  for (const other of alternatives) {
    if (!remaining) break
    if (other.id === preferred.id || other.faction !== preferred.faction) continue
    const before = remaining
    remaining = receiveTroops(other, remaining, morale)
    const admitted = before - remaining
    if (admitted) arrivals.push({ city: other.id, count: admitted })
    if (admitted) entries.push({
      type: 'battle', cityId: preferred.id, faction: preferred.faction ?? undefined,
      text: `${reason} · ${preferred.id}驻兵额不足，${admitted} 人转驻${other.id}，下月可用`,
    })
  }
  if (remaining) entries.push({
    type: 'battle', cityId: preferred.id, faction: preferred.faction ?? undefined,
    text: `${reason} · 邻近己城驻兵额不足，遣散 ${remaining} 人`,
  })
  return arrivals
}

export function receiveSupplies(city: City, gold: number, food: number): Pick<CityRoom, 'gold' | 'food'> {
  const room = stockRoom(city)
  const acceptedGold = Math.min(room.gold, gold)
  const acceptedFood = Math.min(room.food, food)
  city.gold += acceptedGold
  city.food += acceptedFood
  return { gold: gold - acceptedGold, food: food - acceptedFood }
}

export function migrateCityStocks(game: GameState, entries: ReportEntry[]): void {
  const cities = Object.values(game.cities).sort((a, b) => a.index - b.index)
  const overflows = cities.map(city => {
    const limit = cityLimits(city.id)
    const leaving = { gold: Math.max(0, city.gold - limit.gold), food: Math.max(0, city.food - limit.grain) }
    city.gold -= leaving.gold
    city.food -= leaving.food
    const troops = city.troops
    const pending = city.pendingTroops
    const pendingMorale = city.pendingTroopMorale
    city.troops = troopShare(troops, limit.troops)
    city.pendingTroops = 0
    const departing = troops - city.troops
    const pendingOverflow = receiveTroops(city, pending, pendingMorale)
    return { city, leaving, troops: departing + pendingOverflow,
      morale: blendTroopMorale(departing, city.troopMorale, pendingOverflow, pendingMorale) }
  })
  for (const { city, leaving, troops, morale } of overflows) {
    let supplies = leaving
    let soldiers = troops
    for (const other of neighborCities(game, city)) {
      if (!supplies.gold && !supplies.food && !soldiers) break
      const nextSupplies = receiveSupplies(other, supplies.gold, supplies.food)
      const nextSoldiers = receiveTroops(other, soldiers, morale)
      const moved = { gold: supplies.gold - nextSupplies.gold, food: supplies.food - nextSupplies.food,
        troops: soldiers - nextSoldiers }
      if (moved.gold || moved.food || moved.troops) entries.push({
        type: 'economy', cityId: city.id, faction: city.faction ?? undefined,
        text: `旧档整理 · ${city.id}超额库存转入${other.id}：${moved.gold} 钱、${moved.food} 粮、${moved.troops} 兵`,
      })
      supplies = nextSupplies
      soldiers = nextSoldiers
    }
    const remainingTroops = soldiers
    if (supplies.gold || supplies.food || remainingTroops) entries.push({
      type: 'economy', cityId: city.id, faction: city.faction ?? undefined,
      text: `旧档整理 · 容量不足，超额 ${supplies.gold} 钱、${supplies.food} 粮未入库，遣散 ${remainingTroops} 人`,
    })
  }
  if (game.phase !== 'settling') {
    for (const city of cities) {
      city.troopMorale = blendTroopMorale(city.troops, city.troopMorale, city.pendingTroops, city.pendingTroopMorale)
      city.troops += city.pendingTroops
      city.pendingTroops = 0
      city.pendingTroopMorale = BASE_TROOP_MORALE
    }
  }
}
