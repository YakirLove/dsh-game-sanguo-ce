import { BOOK_DEFS, CITY_DEFS, FACTION_DEFS, ITEM_DEFS, OFFICER_DEFS } from '../content/index.ts'
import { SCENARIOS, type ScenarioId } from '../content/scenarios.ts'
import { cityOwners } from './territory.ts'
import { officerTrait } from '../content/traits.ts'
import { BASE_TROOP_MORALE } from './troops.ts'
import type { Army, BookId, City, CityId, Equipment, Faction, FactionId, GameState, ItemId, MilitaryReadinessSnapshot, Officer, OfficerId, OrderInput, PlayerFaction, Stat, Stats, Troops, TroopType } from './types.ts'

export { BASE_TROOP_MORALE, blendTroopMorale } from './troops.ts'

export const VERSION = 5
export const ARMY_SCALE = 10
export const BATTALION_SIZE = 1_000
export const MIN_MARCH_TROOPS = BATTALION_SIZE
export const MAX_MARCH_TROOPS = 50_000
export const MAX_TRANSFER_TROOPS = 50_000
export const MAX_TRANSPORT_GOLD = 1_000
export const MAX_TRANSPORT_FOOD = 10_000
export const RECRUIT_STEP = 100
export const MAX_TROOP_MORALE = 100
export const STATS: Stat[] = ['leadership', 'might', 'intelligence', 'politics', 'charisma']
export const PLAYERS: PlayerFaction[] = ['wei', 'shu', 'wu']
export const EMPTY_STATS: Readonly<Stats> = { leadership: 0, might: 0, intelligence: 0, politics: 0, charisma: 0 }
export const itemById = new Map(ITEM_DEFS.map(definition => [definition.id, definition]))
export const bookById = new Map(BOOK_DEFS.map(definition => [definition.id, definition]))
const nativeTroops = new Map(CITY_DEFS.map(city => [city.id, city.troopType]))
export const customaryTroopType = (cityId: CityId): TroopType => nativeTroops.get(cityId) ?? 'infantry'

export const totalTroops = (troops: Troops) => troops
export const isTravelOrder = ({ type }: OrderInput) => type === 'march' || type === 'transfer' || type === 'transport' || type === 'summon'
export const marchCapacity = (leadership: number) => Math.max(MIN_MARCH_TROOPS, Math.min(MAX_MARCH_TROOPS, leadership * 525))
export const trainingMoraleGain = (leadership: number) => 4 + Math.floor(leadership / 10)
export const trainedMorale = (before: number, leadership: number, officerId?: string) => Math.min(MAX_TROOP_MORALE, before + trainingMoraleGain(leadership) + (officerTrait(officerId)?.id === 'jianxiong' ? 3 : 0))
export const troopMoraleMultiplier = (morale: number) => 0.75 + morale / 200
export const foodIncome = (city: Pick<City, 'agriculture' | 'morale'> & Partial<Pick<City, 'id' | 'faction'>>, game?: GameState) => {
  const bonus = game && city.id && Object.values(game.officers).some(o => o.cityId === city.id && o.faction === city.faction &&
    o.status === 'free' && o.availableMonth <= game.month && officerTrait(o.id)?.id === 'tuntian')
  return Math.floor(city.agriculture * (150 + city.morale) * (bonus ? 11 : 10) / 10)
}
export const goldIncome = (city: Pick<City, 'commerce'>) => city.commerce * 10
export const recruitCapacity = (politics: number, morale: number, officerId?: string) => {
  const batches = Math.floor(100 * (1 + Math.floor(politics / 20)) * (150 + morale) / 2000)
  return RECRUIT_STEP * (officerTrait(officerId)?.id === 'wangzuo' ? Math.floor(batches * 6 / 5) : batches)
}

export function scaleMilitaryReadiness(target: MilitaryReadinessSnapshot): MilitaryReadinessSnapshot {
  return { ...target, enemyTroops: target.enemyTroops * ARMY_SCALE, attackTroops: target.attackTroops * ARMY_SCALE,
    retained: target.retained * ARMY_SCALE, targetTotal: target.targetTotal * ARMY_SCALE, shortfall: target.shortfall * ARMY_SCALE }
}

export function newCampaignId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  // Plain HTTP on a LAN still provides getRandomValues, even without randomUUID.
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-')
}

export function supplyBudget(total: number, food: number) {
  const deserted = Math.max(0, total - food * 20)
  return { maintenance: Math.ceil((total - deserted) / 20), deserted }
}

export function supply(city: City) {
  const budget = supplyBudget(totalTroops(city.troops), city.food)
  return { ...budget, troops: city.troops - budget.deserted }
}

export function newCampaign(player: PlayerFaction, seed: number, scenario: ScenarioId = 'chibi208'): GameState {
  const setup = SCENARIOS[scenario]
  const cities: Record<CityId, City> = Object.fromEntries(CITY_DEFS.map(definition => [
    definition.id,
    { ...structuredClone(definition), ...setup.cities[definition.id], troopMorale: BASE_TROOP_MORALE, pendingTroopMorale: BASE_TROOP_MORALE,
      pendingTroops: 0, autonomy: 'balanced', personnel: [] },
  ]))
  const factions = Object.fromEntries(FACTION_DEFS.map(definition => [
    definition.id,
    { ...definition, lordId: setup.factions[definition.id as PlayerFaction]?.lordId ?? definition.lordId, eliminated: setup.eliminated.includes(definition.id), lootIndex: 0, items: {}, pendingItems: {}, books: {}, pendingBooks: {} },
  ])) as Record<FactionId, Faction>
  const officers: Record<OfficerId, Officer> = Object.fromEntries(OFFICER_DEFS.map(definition => {
    const origin = definition.faction
    const cityOwner = cities[definition.cityId].faction
    const known = definition.arrival?.known && cityOwner && (definition.role !== 'core' || origin === cityOwner)
    return [definition.id, {
      ...structuredClone(definition),
      origin,
      faction: definition.arrival ? null : origin,
      status: definition.arrival ? 'wild' : 'free',
      availableMonth: definition.arrival?.month ?? 0,
      equipment: { ...definition.equipment },
      cultivation: { ...EMPTY_STATS },
      discovery: known ? { [cityOwner]: 0 } : {},
      surrenderProgress: 0,
    } satisfies Officer]
  }))
  if (setup.garrisons) {
    for (const officer of Object.values(officers)) {
      const arrival = setup.arrivals[officer.id]
      officer.status = arrival ? 'wild' : 'retired'
      officer.faction = null
      officer.discovery = {}
      if (arrival) {
        const [month, city] = arrival
        officer.cityId = city
        officer.availableMonth = month
        officer.arrival = { ...officer.arrival, month }
      } else {
        delete officer.arrival
        officer.availableMonth = 0
      }
    }
    for (const [city, ids] of Object.entries(setup.garrisons)) {
      const faction = cities[city].faction!
      for (const id of ids) {
        const officer = officers[id]
        Object.assign(officer, { faction, origin: faction, cityId: city, status: 'free' })
        if (id === factions[faction].lordId) officer.role = 'lord'
        Object.assign(officer.equipment, setup.equipment[id])
      }
    }
  }
  return {
    version: VERSION,
    scenario, startYear: setup.year, startMonthOfYear: setup.monthOfYear,
    history: [{ month: 0, year: setup.year, monthOfYear: setup.monthOfYear, owners: cityOwners(Object.values(cities)), milestone: '起兵之初' }],
    campaignId: newCampaignId(),
    revision: 0,
    player, difficulty: 'easy',
    month: 0,
    year: setup.year,
    monthOfYear: setup.monthOfYear,
    phase: 'planning',
    seed,
    rng: seed,
    visitRng: {},
    homeCityId: officers[factions[player].lordId].cityId,
    cities, officers, factions,
    orders: [], nextOrderId: 1, reports: [], planningEntries: [], bookUses: [],
    specialItems: ['青釭剑', '汉升弓'].filter(item => Object.values(setup.equipment).some(gear => gear.weapon === item)),
  }
}

export function randomStep(seed: number): number {
  let mixed = (seed || 0x6d2b79f5) >>> 0
  mixed ^= mixed << 13
  mixed ^= mixed >>> 17
  return (mixed ^ (mixed << 5)) >>> 0
}

export function random(game: GameState, max: number): number {
  game.rng = randomStep(game.rng)
  return Math.floor(game.rng / 0x100000000 * max) + 1
}

export function rollVisit(game: GameState, city: City): number {
  const stream = game.visitRng[city.id] ?? (game.seed ^ Math.imul(city.index, 0x9e3779b9))
  const next = randomStep(stream)
  game.visitRng[city.id] = next
  return Math.floor(next / 0x100000000 * 100) + 1
}

export function statsBreakdown(game: GameState, officerId: OfficerId, equipment?: Equipment) {
  const officer = game.officers[officerId]
  const base = { ...officer.stats }
  const common = { ...EMPTY_STATS }
  const special = { ...EMPTY_STATS }
  for (const itemId of Object.values(equipment ?? officer.equipment)) {
    const item = itemById.get(itemId)
    if (!item) continue
    for (const stat of STATS) {
      common[stat] += item.bonus?.[stat] ?? 0
      if (item.specialFor === officerId) special[stat] += item.specialBonus?.[stat] ?? 0
    }
  }
  const effective = { ...base }
  for (const stat of STATS) {
    effective[stat] = Math.min(120, Math.min(110, Math.min(100, base[stat] + common[stat]) + special[stat]) + officer.cultivation[stat])
  }
  return { base, common, special, cultivation: { ...officer.cultivation }, effective }
}

export function effectiveStats(game: GameState, officerId: OfficerId): Stats {
  return statsBreakdown(game, officerId).effective
}

export function developmentValue(game: GameState, order: OrderInput): number {
  const politics = effectiveStats(game, order.officerId).politics
  const base = order.type === 'repair' ? 10 + Math.floor(politics / 10) : 1 + Math.floor(politics / 20)
  const trait = officerTrait(order.officerId)?.id
  return Math.ceil(base * (trait === 'wangzuo' ? 1.5 : trait === 'tuntian' && order.type === 'farm' ? 1.4 : 1))
}

export function stationedOfficers(game: GameState, city: City): Officer[] {
  if (!city.faction) return []
  return Object.values(game.officers).filter(officer =>
    officer.status === 'free' && officer.faction === city.faction &&
    officer.cityId === city.id && officer.availableMonth <= game.month,
  )
}

export function makeArmy(game: GameState, officerId: OfficerId, troops: Troops, troopType: TroopType, troopMorale: number, order?: OrderInput): Army {
  const { armor, mount } = game.officers[officerId].equipment
  const advisorId = order?.advisorId
  const trait = officerTrait(officerId)
  const advisorTrait = officerTrait(advisorId)
  const stats = effectiveStats(game, officerId)
  if (advisorId && game.officers[advisorId]) stats.intelligence = Math.max(stats.intelligence, effectiveStats(game, advisorId).intelligence)
  return {
    officerId,
    ...(trait && { traitId: trait.id }),
    ...(advisorId && { advisorId }),
    ...(order?.tactic && { tactic: order.tactic }),
    ...(advisorTrait?.category === 'strategy' && { advisorTraitId: advisorTrait.id }),
    troops,
    troopType,
    troopMorale,
    stats,
    armor: (armor && itemById.get(armor)?.armor) || 0,
    mount: (mount && itemById.get(mount)?.mount?.slice()) || [],
  }
}

export function defenderArmy(game: GameState, city: City, troops: Troops, troopMorale = city.troopMorale,
  leaving: ReadonlySet<OfficerId> = new Set()): Army | undefined {
  if (!totalTroops(troops)) return undefined
  const defender = stationedOfficers(game, city)
    .filter(officer => !leaving.has(officer.id))
    .map(officer => ({ officer, leadership: effectiveStats(game, officer.id).leadership }))
    .sort((a, b) => b.leadership - a.leadership || a.officer.index - b.officer.index)[0]
  return defender ? makeArmy(game, defender.officer.id, troops, city.troopType, troopMorale) : undefined
}

export function addInventory(inventory: Record<ItemId | BookId, number>, item: ItemId | BookId, amount = 1): void {
  const count = (inventory[item] ?? 0) + amount
  if (count > 0) inventory[item] = count
  else delete inventory[item]
}

export function canFind(game: GameState, officer: Officer, faction: FactionId, cityId: CityId): boolean {
  return officer.status === 'wild' && officer.cityId === cityId && officer.availableMonth <= game.month &&
    (officer.role !== 'core' || officer.origin === faction)
}

export function releasedLeadAt(officer: Officer, faction: FactionId, cityId: CityId) {
  const lead = officer.releasedLead
  if (officer.status === 'wild' && officer.role === 'ordinary' && officer.cityId === cityId &&
      lead?.faction === faction && lead.cityId === cityId) return lead
}

export function pursuitProgress(officer: Officer, faction: FactionId, cityId: CityId): number | undefined {
  return officer.discovery[faction] ?? (releasedLeadAt(officer, faction, cityId) ? 0 : undefined)
}

export function getPersonnelCandidates(game: GameState, cityId: CityId) {
  const faction = game.cities[cityId]?.faction
  const people = Object.values(game.officers).sort((a, b) => a.index - b.index)
  return {
    leads: faction ? people.filter(officer =>
      canFind(game, officer, faction, cityId) && pursuitProgress(officer, faction, cityId) !== undefined) : [],
    captives: faction ? people.filter(officer =>
      officer.status === 'captive' && officer.captor === faction && officer.cityId === cityId &&
      officer.availableMonth <= game.month) : [],
    rumors: faction ? people.filter(officer =>
      canFind(game, officer, faction, cityId) && pursuitProgress(officer, faction, cityId) === undefined).length : 0,
  }
}
