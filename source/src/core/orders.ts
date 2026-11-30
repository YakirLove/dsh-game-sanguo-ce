import { TACTICS, tacticFee } from '../content/tactics.ts'
import { officerTrait } from '../content/traits.ts'
import { previewBattle } from './battle.ts'
import { cityLimits } from '../content/city-ranks.ts'
import { LOCAL_RECRUIT_COST, localRecruitId } from '../content/local-officers.ts'
import { stockRoom } from './capacity.ts'
import type { CityRoom } from './capacity.ts'
import { BATTALION_SIZE, canFind, customaryTroopType, developmentValue, effectiveStats, foodIncome, goldIncome, isTravelOrder, marchCapacity, MAX_MARCH_TROOPS, MAX_TRANSFER_TROOPS, MAX_TRANSPORT_FOOD, MAX_TRANSPORT_GOLD, MAX_TROOP_MORALE, MIN_MARCH_TROOPS, pursuitProgress, RECRUIT_STEP, recruitCapacity, stationedOfficers, supply, supplyBudget, trainedMorale } from './model.ts'
import { blendTroopMorale, recruitMoraleAfter } from './troops.ts'
import type { Availability, City, CityId, Cost, GameState, Order, OrderInput, OrderPreview, OrderResult, OrderSource, OrderType, TroopType } from './types.ts'

export const ORDER_NAMES: Record<OrderType, string> = {
  farm: '开垦', commerce: '兴商', visit: '寻访', pursue: '追访', recruitLocal: '征辟守将', train: '训练',
  recruit: '征兵', repair: '修城', transfer: '调动', transport: '运输', march: '出征',
  recruitPrisoner: '招降', release: '释放', summon: '调将',
}
const TROOP_TYPES = ['infantry', 'cavalry', 'archer']
const MARCH_BASE_GOLD = 50
const MUSTER_GOLD_PER_BATTALION = 4
const MARCH_FOOD_PER_BATTALION = 100
const TRANSFER_FOOD_PER_BATTALION = 20
const SUMMON_GOLD_PER_ROAD = 10
export const LOGISTICS_BASE_GOLD = 10

export { developmentValue, isTravelOrder }
export const marchFood = (count: number) => Math.ceil(count / BATTALION_SIZE) * MARCH_FOOD_PER_BATTALION
export const affordableMarchFood = (food: number) => Math.floor(food / MARCH_FOOD_PER_BATTALION) * BATTALION_SIZE
export const affordableTransferFood = (food: number) => Math.floor(food / TRANSFER_FOOD_PER_BATTALION) * BATTALION_SIZE
export const affordableRecruitment = (gold: number, food: number) => Math.min(Math.floor(gold / 2), Math.floor(food / 10)) * RECRUIT_STEP
const emptyCost = (): Cost => ({ gold: 0, food: 0, troops: 0 })
const isCount = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) >= 0

function friendlyRoute(game: GameState, origin: City, destination: City | undefined): CityId[] | undefined {
  if (!destination || origin.id === destination.id || destination.faction !== origin.faction) return undefined
  const seen = new Set([origin.id])
  const paths = [[origin.id]]
  for (const path of paths) {
    const city = game.cities[path.at(-1)!]
    for (const neighbor of city.neighbors) {
      if (seen.has(neighbor) || game.cities[neighbor]?.faction !== origin.faction) continue
      const route = [...path, neighbor]
      if (neighbor === destination.id) return route
      seen.add(neighbor)
      paths.push(route)
    }
  }
}

export function listOrders(game: GameState, cityId?: CityId) {
  return game.orders.filter(order => !cityId || order.cityId === cityId)
}

export function summonPlan(game: GameState): GameState {
  return { ...game, orders: game.orders.filter(order => order.source !== 'autonomy') }
}

export function localRecruitReason(game: GameState, cityId: CityId, replaceId?: string): string | undefined {
  const city = game.cities[cityId]
  if (game.phase !== 'planning' || cityId !== game.homeCityId || city?.faction !== game.player)
    return '只可在主公亲管城亲派征辟'
  if (Object.hasOwn(game.officers, localRecruitId(cityId))) return '本城本局已征辟过守将'
  if (stationedOfficers(game, city).length !== 1) return '仅本城只有一名可用驻将时才可征辟'
  if (game.orders.some(order => order.type === 'recruitLocal' && order.cityId === cityId && order.id !== replaceId))
    return '本城已签发征辟令'

  // Player summons replace the origin's autonomous plans, even when its officers look busy.
  const projected = summonPlan(game)
  if (projected.orders.some(order => order.type === 'summon' && order.faction === game.player &&
      order.targetCityId === cityId && previewOrder(projected, order, order.id, false).ok))
    return '已有外城武将奉令调入'
  if (localGuardDonors(game, cityId).length) return '尚有外城武将可调入'
}

export function localGuardDonors(game: GameState, cityId: CityId) {
  const opening = { ...game, orders: [] }
  return Object.values(game.officers).filter(person => person.faction === game.player && person.status === 'free' &&
    person.availableMonth <= game.month && person.cityId !== cityId).flatMap(person => {
    const summon: OrderInput = { type: 'summon', cityId: person.cityId, officerId: person.id, targetCityId: cityId }
    const quote = previewOrder(opening, summon, undefined, false)
    return quote.ok ? [{ officerId: person.id, cityId: person.cityId, fare: quote.cost.gold }] : []
  }).sort((a, b) => a.fare - b.fare || game.officers[a.officerId].index - game.officers[b.officerId].index)
}

export function marchMusterQuote(cityId: CityId, troopType: TroopType, count: number) {
  const customary = customaryTroopType(cityId)
  const fee = troopType === customary ? 0 : Math.ceil(count / BATTALION_SIZE) * MUSTER_GOLD_PER_BATTALION
  return { customary, base: MARCH_BASE_GOLD, fee, total: MARCH_BASE_GOLD + fee }
}

export function affordableMarchSize(cityId: CityId, troopType: TroopType, gold: number): number {
  if (gold < MARCH_BASE_GOLD) return 0
  if (troopType === customaryTroopType(cityId)) return MAX_MARCH_TROOPS
  return Math.min(MAX_MARCH_TROOPS, Math.floor((gold - MARCH_BASE_GOLD) / MUSTER_GOLD_PER_BATTALION) * BATTALION_SIZE)
}

export function pricedOrderCost(order: OrderInput, musterFee = 0, route?: readonly CityId[]): Cost {
  const cost = emptyCost()
  switch (order.type) {
    case 'farm':
    case 'commerce':
    case 'visit':
    case 'pursue':
    case 'recruitPrisoner':
      cost.gold = 100
      break
    case 'recruitLocal':
      cost.gold = LOCAL_RECRUIT_COST
      break
    case 'repair':
      cost.gold = 100
      cost.food = 500
      break
    case 'train':
      cost.gold = 40
      cost.food = 200
      break
    case 'recruit':
      cost.gold = (order.amount ?? 0) / 50
      cost.food = (order.amount ?? 0) / 10
      break
    case 'march':
    case 'transfer':
      cost.troops = isCount(order.troops) ? order.troops : 0
      cost.gold = order.type === 'march' ? MARCH_BASE_GOLD + musterFee + tacticFee(order) : LOGISTICS_BASE_GOLD
      cost.food = order.type === 'march' ? Math.ceil(marchFood(cost.troops) * (order.tactic === 'assault' ? 1.2 : 1)) :
        Math.ceil(cost.troops / BATTALION_SIZE) * TRANSFER_FOOD_PER_BATTALION
      break
    case 'transport':
      cost.gold = LOGISTICS_BASE_GOLD + (order.gold ?? 0)
      cost.food = order.food ?? 0
      break
    case 'summon':
      cost.gold = route ? (route.length - 1) * SUMMON_GOLD_PER_ROAD : 0
      break
  }
  return cost
}

export function orderCost(order: Order): Cost {
  // An already-confirmed order without a stored surcharge predates this rule.
  return pricedOrderCost(order, order.musterFee ?? 0, order.route)
}

export function available(game: GameState, cityId: CityId, exceptOrderId?: string): Availability {
  const city = game.cities[cityId]
  const reserved = emptyCost()
  if (!city) return { ...emptyCost(), maintenance: 0, deserted: 0, reserved, officerIds: [], defenderIds: [] }
  const planning = game.phase === 'planning'
  const initial = planning ? supply(city) : { maintenance: 0, deserted: 0, troops: city.troops }
  const people = stationedOfficers(game, city)
  const busy = new Set<string>()
  const abroad = new Set<string>()
  for (const order of listOrders(game, cityId)) {
    if (!planning || order.id === exceptOrderId) continue
    busy.add(order.officerId)
    if (order.advisorId) busy.add(order.advisorId)
    if (isTravelOrder(order)) abroad.add(order.officerId)
    const cost = orderCost(order)
    reserved.gold += cost.gold
    reserved.food += cost.food
    reserved.troops += cost.troops
  }
  return {
    gold: city.gold - reserved.gold,
    food: city.food - initial.maintenance - reserved.food,
    troops: Math.max(0, initial.troops - reserved.troops),
    maintenance: initial.maintenance,
    deserted: initial.deserted,
    reserved,
    officerIds: people.filter(officer => !busy.has(officer.id)).map(officer => officer.id),
    defenderIds: people.filter(officer => !abroad.has(officer.id)).map(officer => officer.id),
  }
}

function projectedStocks(game: GameState, city: City, orders: readonly Order[], exceptOrderId?: string): CityRoom {
  const cityId = city.id
  const budget = supply(city)
  let gold = city.gold
  let food = city.food - budget.maintenance
  let troops = budget.troops + city.pendingTroops
  const development = { farm: city.agriculture, commerce: city.commerce, repair: city.defense }
  for (const order of orders) {
    if (order.id === exceptOrderId || order.faction !== city.faction) continue
    if (order.cityId === cityId) {
      if (order.type === 'farm' || order.type === 'commerce' || order.type === 'repair') {
        if (development[order.type] >= 100) continue
        development[order.type] += developmentValue(game, order)
      }
      const cost = orderCost(order)
      gold -= cost.gold
      food -= cost.food
      if (order.type === 'march' || order.type === 'transfer') troops -= cost.troops
      if (order.type === 'recruit') troops += order.amount!
    } else if (order.targetCityId === cityId) {
      if (order.type === 'transfer') troops += order.troops ?? 0
      if (order.type === 'transport') {
        gold += order.gold ?? 0
        food += order.food ?? 0
      }
    }
  }
  return { gold, food, troops }
}

export function receivingRoom(game: GameState, cityId: CityId, exceptOrderId?: string): CityRoom {
  const city = game.cities[cityId]
  if (!city) return { gold: 0, food: 0, troops: 0 }
  if (game.phase !== 'planning' || !city.faction) return stockRoom(city)
  const { gold, food, troops } = projectedStocks(game, city, game.orders, exceptOrderId)
  const limits = cityLimits(cityId)
  return { gold: Math.max(0, limits.gold - gold), food: Math.max(0, limits.grain - food), troops: Math.max(0, limits.troops - troops) }
}

function recruitmentOrders(game: GameState, city: City, replaceId?: string): Order[] {
  return game.orders.filter(order => order.faction === city.faction && order.id !== replaceId &&
    (order.cityId === city.id || order.targetCityId === city.id) && previewOrder(game, order, order.id, false).ok)
}

export function recruitmentProjection(game: GameState, city: City, replaceId?: string) {
  return projectRecruitment(game, city, recruitmentOrders(game, city, replaceId))
}

function projectRecruitment(game: GameState, city: City, orders: Order[]) {
  const projected = projectedStocks(game, city, orders)
  const grainLimit = cityLimits(city.id).grain
  const grain = Math.max(0, projected.food + foodIncome(city, game))
  const before = supplyBudget(projected.troops, Math.min(grainLimit, grain))
  return { troops: projected.troops, grain, grainLimit, maintenance: before.maintenance, deserted: before.deserted }
}

function recruitmentForecast(game: GameState, city: City, recruits: number, recruitmentFood: number, officerId: string, replaceId?: string): NonNullable<OrderPreview['recruitment']> {
  const orders = recruitmentOrders(game, city, replaceId)
  const projected = projectRecruitment(game, city, orders)
  const { grain, grainLimit } = projected
  const nextGarrison = projected.troops + recruits
  const after = supplyBudget(nextGarrison, Math.max(0, Math.min(grainLimit, grain - recruitmentFood)))
  let staying = supply(city).troops
  let recruitBatch = recruits + (city.pendingRecruits ?? 0)
  let inspired = (city.pendingInspiredRecruits ?? 0) + (officerTrait(officerId)?.id === 'rende' ? recruits : 0)
  let incoming = city.pendingTroops - (city.pendingRecruits ?? 0)
  let incomingMorale = city.pendingTroopMorale
  let training: Order | undefined
  for (const order of orders) {
    if (order.cityId === city.id) {
      if (order.type === 'train') training = order
      if (order.type === 'recruit') {
        recruitBatch += order.amount!
        if (officerTrait(order.officerId)?.id === 'rende') inspired += order.amount!
      }
      if (order.type === 'march' || order.type === 'transfer') staying -= order.troops ?? 0
    } else if (order.type === 'transfer') {
      const sent = order.troops ?? 0
      incomingMorale = blendTroopMorale(incoming, incomingMorale, sent, game.cities[order.cityId].troopMorale)
      incoming += sent
    }
  }
  const standingMorale = training ? trainedMorale(city.troopMorale, effectiveStats(game, training.officerId).leadership, training.officerId) : city.troopMorale
  const moraleBefore = blendTroopMorale(staying, standingMorale, incoming, incomingMorale)
  return {
    recruits, nextAvailable: nextGarrison - after.deserted, maintenanceBefore: projected.maintenance,
    maintenanceAfter: after.maintenance, nextDeserted: after.deserted,
    moraleBefore, moraleAfter: recruitMoraleAfter(staying + incoming, moraleBefore, recruitBatch, inspired),
  }
}

export function previewOrder(game: GameState, order: OrderInput, replaceId?: string, includeDetails = true): OrderPreview {
  const free = available(game, order.cityId, replaceId)
  const failed = (reason: string, cost = emptyCost(), capacity?: number): OrderPreview => ({ ok: false, reason, cost, available: free, capacity })
  const city = game.cities[order.cityId]
  const officer = game.officers[order.officerId]
  if (game.phase !== 'planning') return failed('当前无法派令')
  if (!Object.hasOwn(ORDER_NAMES, order.type)) return failed('未知命令')
  if (order.troops !== undefined && !isCount(order.troops)) return failed('人数须填写非负整数')
  if (!city?.faction || !officer || officer.cityId !== city.id || officer.faction !== city.faction ||
      officer.status !== 'free' || officer.availableMonth > game.month) return failed('执行武将本月不在此城待命')
  if (!free.officerIds.includes(officer.id)) return failed('该武将当月已领令')
  if (order.type !== 'march' && (order.advisorId || order.tactic)) return failed('只有出征令可选军师与计策')
  if (order.advisorId && (order.advisorId === officer.id || !free.officerIds.includes(order.advisorId))) return failed('军师须为另一名本城待命武将')
  const stats = effectiveStats(game, officer.id)
  if (order.tactic !== undefined) {
    if (!Object.hasOwn(TACTICS, order.tactic)) return failed('未知战前计策')
    const threshold = TACTICS[order.tactic].intelligence
    const intelligence = Math.max(stats.intelligence, order.advisorId ? effectiveStats(game, order.advisorId).intelligence : 0)
    if (intelligence < threshold) return failed(`计策需作战智力 ${threshold}，可派高智军师`)
  }
  const target = order.targetCityId ? game.cities[order.targetCityId] : undefined
  const subject = order.targetOfficerId ? game.officers[order.targetOfficerId] : undefined
  const signed = game.orders.find(candidate => candidate === order)
  const route = order.type === 'summon' ? friendlyRoute(game, city, target) : undefined
  const quote = order.type === 'march' && order.troopType
    ? marchMusterQuote(city.id, order.troopType, isCount(order.troops) ? order.troops : 0) : undefined
  const cost = signed ? orderCost(signed) : pricedOrderCost(order, quote?.fee ?? 0, route)
  let capacity: number | undefined
  let effect: number | undefined
  let production: OrderPreview['production']
  let training: OrderPreview['training']
  let expectedCancel = false

  if (isTravelOrder(order)) {
    if (order.type === 'summon') {
      if (!route) return failed('调将须沿己方道路到另一座己城', cost)
      if (signed && (!signed.route || signed.route.length !== route.length || signed.route.some((id, index) => id !== route[index])))
        return failed('调将道路已变化，请重新派令', cost)
    } else {
      if (!target || !city.neighbors.includes(target.id)) return failed('请选择道路直接相连的目标城', cost)
      if (order.type === 'march' && target.faction === city.faction) return failed('出征目标必须为敌城或白城', cost)
      if (order.type !== 'march' && target.faction !== city.faction) return failed('调动和运输只可到己方相邻城', cost)
    }
    if (free.defenderIds.length <= 1) return failed('至少留一将守城', cost)
  }

  switch (order.type) {
    case 'farm':
    case 'commerce':
    case 'repair': {
      const value = city[order.type === 'farm' ? 'agriculture' : order.type === 'commerce' ? 'commerce' : 'defense']
      if (value >= 100) return failed(`${ORDER_NAMES[order.type]}已满`, cost)
      const plannedOrders = listOrders(game, city.id)
      let plannedValue = value
      for (const planned of plannedOrders) {
        if (planned.id === replaceId) break
        if (planned.type === order.type) plannedValue = Math.min(100, plannedValue + developmentValue(game, planned))
      }
      effect = Math.min(100 - plannedValue, developmentValue(game, order))
      expectedCancel = effect === 0
      const levelAfter = plannedValue + effect
      if (order.type === 'farm') {
        const visits = plannedOrders.filter(planned => planned.id !== replaceId && (planned.type === 'visit' || planned.type === 'pursue')).length
        const morale = Math.min(100, city.morale + 5 * visits)
        production = {
          before: foodIncome({ ...city, agriculture: plannedValue, morale }, game), after: foodIncome({ ...city, agriculture: levelAfter, morale }, game),
          levelAfter, projectedMorale: morale,
        }
      } else if (order.type === 'commerce') {
        production = { before: goldIncome({ commerce: plannedValue }), after: goldIncome({ commerce: levelAfter }), levelAfter }
      }
      break
    }
    case 'visit':
    case 'pursue': {
      const previous = listOrders(game, city.id)
      const preceding = replaceId ? previous.slice(0, previous.findIndex(o => o.id === replaceId)) : previous
      effect = Math.max(0, Math.min(5, 100 - city.morale - preceding.filter(o => o.type === 'visit' || o.type === 'pursue').length * 5))
      if (order.type === 'pursue') {
        const progress = subject && pursuitProgress(subject, city.faction, city.id)
        if (!subject || !canFind(game, subject, city.faction, city.id) || progress === undefined)
          return failed('本城没有这条可追访的线索', cost)
        effect = Math.min((subject.arrival?.threshold ?? 100) - progress, 30 + Math.floor(stats.charisma / 2) + (officerTrait(officer.id)?.id === 'rende' ? 15 : 0))
      }
      break
    }
    case 'recruitPrisoner':
    case 'release':
      if (!subject || subject.status !== 'captive' || subject.captor !== city.faction || subject.cityId !== city.id || subject.availableMonth > game.month)
        return failed('该人物不在本城本月可处置的俘虏清单', cost)
      if (order.type === 'recruitPrisoner') {
        if (subject.role !== 'ordinary') return failed('核心武将只能继续关押或释放', cost)
        effect = Math.min(100 - subject.surrenderProgress, 20 + Math.floor(stats.charisma / 2) + (officerTrait(officer.id)?.id === 'rende' ? 15 : 0))
      }
      break
    case 'recruitLocal': {
      const reason = signed?.source && signed.source !== 'manual' ? '只可在主公亲管城亲派征辟'
        : localRecruitReason(game, city.id, replaceId)
      if (reason) return failed(reason, cost)
      break
    }
    case 'train': {
      const troops = free.troops
      if (troops <= 0) return failed('本城无可操练的驻军', cost)
      if (city.troopMorale >= MAX_TROOP_MORALE) return failed('驻军军心已满', cost)
      if (listOrders(game, city.id).some(planned => planned.id !== replaceId && planned.type === 'train'))
        return failed('同城每月只能操练一次', cost)
      const moraleAfter = trainedMorale(city.troopMorale, stats.leadership, officer.id)
      training = { troops, moraleBefore: city.troopMorale, moraleAfter }
      effect = moraleAfter - city.troopMorale
      break
    }
    case 'recruit':
      capacity = recruitCapacity(stats.politics, city.morale, officer.id)
      if (!isCount(order.amount) || order.amount < RECRUIT_STEP || order.amount % RECRUIT_STEP !== 0 || order.amount > capacity)
        return failed(`本将可征募 ${RECRUIT_STEP} 至 ${capacity} 人，每档 ${RECRUIT_STEP} 人`, cost, capacity)
      capacity = Math.min(capacity, Math.floor(receivingRoom(game, city.id, replaceId).troops / RECRUIT_STEP) * RECRUIT_STEP)
      if (order.amount > capacity) return failed(`${city.id}驻兵已达上限或容量不足，本令最多可征 ${capacity} 人`, cost, capacity)
      effect = order.amount
      break
    case 'march':
    case 'transfer':
      capacity = order.type === 'march' ? marchCapacity(stats.leadership) : MAX_TRANSFER_TROOPS
      effect = cost.troops
      if (effect > capacity || (order.type === 'march' && effect < MIN_MARCH_TROOPS))
        return failed(`人数须在 ${order.type === 'march' ? MIN_MARCH_TROOPS : 0} 至 ${capacity} 之间`, cost, capacity)
      if (order.type === 'march' && !TROOP_TYPES.includes(order.troopType ?? '')) return failed('请选择出征兵种', cost, capacity)
      if (order.type === 'transfer') {
        capacity = Math.min(capacity, receivingRoom(game, target!.id, replaceId).troops)
        if (effect > capacity) return failed(`${target!.id}本月最多接收 ${capacity} 兵，仍可安排武将独行`, cost, capacity)
      }
      if (effect > 0 && effect === free.troops && listOrders(game, city.id).some(planned => planned.id !== replaceId && planned.type === 'train'))
        return failed('本城已有训练令，须留下驻军', cost, capacity)
      break
    case 'transport': {
      const gold = order.gold ?? 0
      const food = order.food ?? 0
      if (!isCount(gold) || !isCount(food) || gold > MAX_TRANSPORT_GOLD || food > MAX_TRANSPORT_FOOD || (!gold && !food))
        return failed(`钱粮至少运一项，最多运 ${MAX_TRANSPORT_GOLD} 钱、${MAX_TRANSPORT_FOOD} 粮`, cost)
      const room = receivingRoom(game, target!.id, replaceId)
      if (gold > room.gold || food > room.food)
        return failed(`${target!.id}本月最多收 ${Math.min(MAX_TRANSPORT_GOLD, room.gold)} 钱、${Math.min(MAX_TRANSPORT_FOOD, room.food)} 粮`, cost)
      break
    }
  }

  if (subject && game.orders.some(planned => planned.id !== replaceId && planned.faction === city.faction &&
      planned.targetOfficerId === subject.id)) return failed('该人物本月已有一道人事令', cost)

  if (cost.gold > free.gold) return failed(`缺 ${cost.gold - free.gold} 钱`, cost, capacity)
  if (cost.food > free.food) return failed(`缺 ${cost.food - free.food} 粮`, cost, capacity)
  if (cost.troops > free.troops) return failed(`可用 ${free.troops} 人，已预留的士兵不能重复拨用`, cost, capacity)
  return {
    ok: true, cost, available: free,
    remaining: { gold: free.gold - cost.gold, food: free.food - cost.food, troops: free.troops - cost.troops },
    effect, capacity, expectedCancel, production, training, route,
    recruitment: includeDetails && order.type === 'recruit' ? recruitmentForecast(game, city, order.amount!, cost.food, officer.id, replaceId) : undefined,
    battle: includeDetails ? previewBattle(game, order, replaceId) : undefined,
  }
}

export function manualOrderConflicts(game: GameState) {
  return game.orders.filter(order => order.source === 'manual').flatMap(order => {
    const preview = previewOrder(game, order, order.id, false)
    if (preview.ok) return []
    const number = (value: number) => value.toLocaleString('zh-CN')
    const requested = order.type === 'recruit' ? order.amount : order.troops
    let reason = preview.reason
    if (requested !== undefined && preview.capacity !== undefined && requested > preview.capacity) {
      reason = `${reason}。已安排 ${number(requested)} 人，上限 ${number(preview.capacity)} 人，超出 ${number(requested - preview.capacity)} 人`
    } else if (order.type === 'transport' && order.targetCityId && reason?.includes('本月最多收')) {
      const room = receivingRoom(game, order.targetCityId, order.id)
      const gold = (order.gold ?? 0) - room.gold
      const food = (order.food ?? 0) - room.food
      const excess = [gold > 0 ? `${number(gold)} 钱` : '', food > 0 ? `${number(food)} 粮` : ''].filter(Boolean)
      reason += `，超出 ${excess.join('、')}`
    }
    return [{ id: order.id, reason: `${order.cityId} · ${order.officerId} · ${ORDER_NAMES[order.type]}：${reason}` }]
  })
}

export function queueOrder(game: GameState, input: OrderInput, source: OrderSource, replaceId?: string): OrderResult {
  if (input.type === 'recruitLocal' && source !== 'manual') return { ok: false, reason: '只可在主公亲管城亲派征辟' }
  const oldIndex = replaceId === undefined ? -1 : game.orders.findIndex(order => order.id === replaceId && order.source === source)
  if (replaceId !== undefined && oldIndex < 0) return { ok: false, reason: '原命令已不存在' }
  const old = game.orders[oldIndex]
  const city = game.cities[input.cityId]
  if (!city?.faction) return { ok: false, reason: '该城没有可派令的势力' }
  const preview = previewOrder(game, { ...input }, old?.id, false)
  if (!preview.ok) return { ok: false, reason: preview.reason }
  const order: Order = {
    ...input,
    id: old?.id ?? `m${game.month}-${game.nextOrderId++}`, faction: city.faction, source,
    musterFee: input.type === 'march' ? preview.cost.gold - MARCH_BASE_GOLD - tacticFee(input) : undefined,
    ...(preview.route ? { route: preview.route } : {}),
  }
  if (order.type === 'train') delete order.amount
  if (oldIndex < 0) game.orders.push(order)
  else game.orders[oldIndex] = order
  return { ok: true, order }
}
