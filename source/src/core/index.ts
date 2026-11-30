import { captureMilitaryTargets, planAi, planAutonomy } from '../strategy/index.ts'
import { ownCities, protection } from '../strategy/decisions.ts'
import { previewBattle } from './battle.ts'
import { addInventory, bookById, effectiveStats, getPersonnelCandidates, itemById, newCampaign, random, STATS, statsBreakdown } from './model.ts'
import { available, listOrders, manualOrderConflicts, previewOrder, queueOrder, summonPlan } from './orders.ts'
import { quoteRecruitmentGoal, recruitmentGoalOfficerReason, recruitmentTargetReason } from './recruitment-goal.ts'
import { lockMonth, settleNext } from './settlement.ts'
import { commitSettlement } from './storage.ts'
import type { ActionResult, Autonomy, BookId, CityId, Difficulty, EquipSlot, GameState, ItemId, Officer, OfficerId, OrderInput, OrderResult, OrderSource, PersonnelOrder, PlayerFaction, RecruitmentGoal, Stat, StrategyApi } from './types.ts'

import { SCENARIOS, type ScenarioId } from '../content/scenarios.ts'
export * from '../content/scenarios.ts'
export * from './types.ts'
export { AUTO_SLOT, RECOVERY_SLOT, listSaves, loadGame, saveGame, savePlanningEdit } from './storage.ts'
export { garrisonLedger } from './garrison.ts'
export { quoteRecruitmentGoal, recruitmentGoalOfficerReason, recruitmentTargetReason } from './recruitment-goal.ts'
export { affordableMarchFood, affordableMarchSize, affordableRecruitment, affordableTransferFood, available, listOrders, localRecruitReason, localGuardDonors, LOGISTICS_BASE_GOLD, marchFood, marchMusterQuote, manualOrderConflicts, pricedOrderCost, ORDER_NAMES, previewOrder, receivingRoom } from './orders.ts'
export { BASE_TROOP_MORALE, BATTALION_SIZE, MAX_MARCH_TROOPS, MAX_TRANSFER_TROOPS, MAX_TRANSPORT_FOOD, MAX_TRANSPORT_GOLD, MAX_TROOP_MORALE, MIN_MARCH_TROOPS, RECRUIT_STEP, customaryTroopType, effectiveStats, foodIncome, getPersonnelCandidates, marchCapacity, recruitCapacity, releasedLeadAt, statsBreakdown, totalTroops, trainingMoraleGain, troopMoraleMultiplier } from './model.ts'
export { previewBattle, simulateBattle, troopMultiplier } from './battle.ts'
export { captiveReleaseOutcome } from './personnel.ts'
export { NEW_RECRUIT_MORALE, recruitMoraleAfter } from './troops.ts'

export const DEFAULT_SEED = 20807

function failure(reason: string): ActionResult {
  return { ok: false, reason }
}

function strategy(game: GameState, source: OrderSource): StrategyApi {
  return {
    available, listOrders, previewOrder, effectiveStats, previewBattle, random,
    issueOrder: (state, input) => queueOrder(state, input, source),
    equipItem: equip,
    useBook: consumeBook,
    log: entry => game.planningEntries.push(entry),
  }
}

function refreshAutonomy(game: GameState): void {
  game.orders = game.orders.filter(order => order.source !== 'autonomy')
  planAutonomy(game, strategy(game, 'autonomy'))
  game.orders.sort((a, b) => {
    if (a.source !== 'autonomy') return b.source === 'autonomy' ? -1 : 0
    if (b.source !== 'autonomy') return 1
    return game.cities[a.cityId].index - game.cities[b.cityId].index
  })
}

function edit(game: GameState, change: (next: GameState) => OrderResult): OrderResult {
  if (game.phase !== 'planning') return failure('当前无法修改月令')
  // Completed reports never change during planning and can be large in a long campaign.
  const next = { ...structuredClone({ ...game, reports: [] }), reports: game.reports }
  const result = change(next)
  if (!result.ok) return result
  refreshAutonomy(next)
  const conflicts = manualOrderConflicts(next)
  if (conflicts.length) {
    const previous = manualOrderConflicts(game)
    const introduced = conflicts.find(conflict => !previous.some(old => old.id === conflict.id)) ??
      (conflicts.length >= previous.length ? conflicts.find(conflict => !previous.some(old => old.id === conflict.id && old.reason === conflict.reason)) : undefined)
    if (introduced) return { ok: false, reason: introduced.reason, conflictOrderId: introduced.id }
  }
  next.revision++
  Object.assign(game, next)
  return result
}

export function newGame(player: PlayerFaction, seed?: number, difficulty: Difficulty = 'easy', scenario: ScenarioId = 'chibi208'): GameState {
  const initialSeed = seed ?? (scenario === 'chibi208' && difficulty === 'standard' ? crypto.getRandomValues(new Uint32Array(1))[0] : SCENARIOS[scenario].defaultSeed)
  const game = newCampaign(player, initialSeed >>> 0, scenario)
  game.difficulty = difficulty
  refreshAutonomy(game)
  return game
}

export function issueOrder(game: GameState, input: OrderInput, replaceId?: string): OrderResult {
  if (game.phase !== 'planning') return failure('当前无法派令')
  if (input.type === 'summon') return failure('请从武将册选择调将')
  if (input.cityId !== game.homeCityId || game.cities[input.cityId]?.faction !== game.player)
    return failure('请选择主公亲管城派令')
  return edit(game, next => queueOrder(next, input, 'manual', replaceId))
}

export function setRecruitmentGoal(game: GameState, goal: RecruitmentGoal, update = false): OrderResult {
  if (game.phase !== 'planning' || game.homeCityId !== goal.cityId || game.cities[goal.cityId]?.faction !== game.player)
    return failure('只可在当前主公亲管城设置备兵目标')
  const { cityId, target } = goal
  const ids = [...new Set(goal.officerIds ?? [goal.officerId])]
  const reason = recruitmentTargetReason(cityId, target)
  if (reason || !ids.length) return failure(reason ?? '请选择负责备兵的武将')
  const saved = { cityId, target, officerId: ids[0], ...(goal.officerIds && { officerIds: ids }) }
  return edit(game, next => {
    const updating = update && next.recruitmentGoal?.cityId === cityId && !next.recruitmentGoal.stopped
    if (updating && ids.every(officerId => recruitmentGoalOfficerReason(next, { ...saved, officerId })))
      return failure('所选武将均无法在本城领令')
    next.recruitmentGoal = saved
    return updating ? { ok: true } : signGoal(next, saved)
  })
}

function signGoal(game: GameState, goal: RecruitmentGoal): OrderResult {
  const quote = quoteRecruitmentGoal(game, goal)
  if (!quote.orders.length) return failure(quote.reason ?? '本月无需补兵')
  const orders = []
  for (const input of quote.orders) {
    const result = queueOrder(game, input, 'manual')
    if (!result.ok || !result.order) return result
    orders.push(result.order)
  }
  return { ok: true, order: orders[0], orders, totalAmount: quote.totalAmount }
}

export function recruitToGoal(game: GameState): OrderResult {
  return edit(game, next => next.recruitmentGoal ? signGoal(next, next.recruitmentGoal) : failure('尚未设置备兵目标'))
}

export function endRecruitmentGoal(game: GameState): ActionResult {
  if (game.phase !== 'planning' || !game.recruitmentGoal) return failure('当前没有可结束的备兵计划')
  delete game.recruitmentGoal
  game.revision++
  return { ok: true }
}

export function previewSummon(game: GameState, officerId: OfficerId, targetCityId: CityId) {
  const officer = game.officers[officerId]
  const originCityId = officer?.cityId
  const failed = (reason: string) => ({ ok: false, reason, originCityId, targetCityId,
    cost: { gold: 0, food: 0, troops: 0 }, route: undefined, order: undefined,
    remainingDefenders: undefined, availableMonth: undefined })
  if (game.phase !== 'planning') return failed('当前无法调将')
  if (!officer || officer.faction !== game.player || game.cities[originCityId]?.faction !== game.player)
    return failed('只可调遣己城的己方武将')
  if (game.cities[targetCityId]?.faction !== game.player || originCityId === targetCityId)
    return failed('请选择另一座己方城池')
  const order: OrderInput = { type: 'summon', officerId, cityId: originCityId, targetCityId }
  const preview = previewOrder(summonPlan(game), order, undefined, false)
  return { ok: preview.ok, reason: preview.reason, originCityId, targetCityId, cost: preview.cost,
    route: preview.route, order, remainingDefenders: Math.max(0, preview.available.defenderIds.length - 1),
    availableMonth: game.month + 1 }
}

export function summonOfficer(game: GameState, officerId: OfficerId, targetCityId: CityId): OrderResult {
  const quote = previewSummon(game, officerId, targetCityId)
  if (!quote.ok || !quote.order) return failure(quote.reason ?? '当前无法调将')
  const order = quote.order
  return edit(game, next => {
    next.orders = summonPlan(next).orders
    return queueOrder(next, order, 'manual')
  })
}

export function previewManualTransfer(game: GameState, order: OrderInput, replaceId?: string) {
  if ((order.type !== 'transfer' && order.type !== 'transport') || !order.targetCityId) return undefined
  // Autonomy only writes the order queue. Reuse the real signing path without touching the live queue.
  const projected = { ...game, orders: [...game.orders], planningEntries: [...game.planningEntries] }
  const signed = issueOrder(projected, order, replaceId).order
  if (!signed) return undefined
  const size = (input: OrderInput) => input.type === 'transfer' ? input.troops ?? 0 : 0
  const originatingCity = order.cityId
  const destinationCity = order.targetCityId
  const route = projected.orders.filter(candidate => candidate.faction === projected.player &&
    (candidate.type === 'transfer' || candidate.type === 'transport'))
  const departingTroops = size(order)
  const otherOutboundTroops = route.filter(candidate =>
    candidate.cityId === originatingCity && candidate.targetCityId === destinationCity && candidate.id !== signed.id)
    .reduce((total, candidate) => total + size(candidate), 0)
  const reverse = route.filter(candidate => candidate.cityId === destinationCity && candidate.targetCityId === originatingCity)
    .map(candidate => ({ officerId: candidate.officerId, type: candidate.type, source: candidate.source,
      troops: size(candidate), gold: candidate.gold ?? 0, food: candidate.food ?? 0 }))
  const guardTarget = reverse.some(candidate => candidate.source === 'autonomy' && candidate.troops > 0)
    ? protection(projected, strategy(projected, 'autonomy'), projected.cities[originatingCity], ownCities(projected, projected.player)).requiredTroops
    : undefined
  const netToDestination = departingTroops + otherOutboundTroops - reverse.reduce((total, candidate) => total + candidate.troops, 0)
  return { departingTroops, otherOutboundTroops, reverse, guardTarget, netToDestination, defenders: available(projected, destinationCity).troops }
}

export function cancelOrder(game: GameState, orderId: string): ActionResult {
  if (game.phase !== 'planning') return failure('当前无法撤令')
  const index = game.orders.findIndex(order => order.id === orderId && order.source === 'manual')
  if (index < 0) return failure('这道手动月令已不存在')
  return edit(game, next => {
    next.orders.splice(index, 1)
    return { ok: true }
  })
}

function move<T>(array: T[], index: number, direction: -1 | 1): boolean {
  const target = index + direction
  if (index < 0 || target < 0 || target >= array.length) return false
  const item = array[index]
  array[index] = array[target]
  array[target] = item
  return true
}

export function reorderOrder(game: GameState, orderId: string, direction: -1 | 1): ActionResult {
  if (game.phase !== 'planning') return failure('当前无法调整月令')
  return edit(game, next => {
    const manual = next.orders.filter(order => order.source === 'manual')
    if (!move(manual, manual.findIndex(order => order.id === orderId), direction)) return failure('月令已在边界')
    next.orders = manual
    return { ok: true }
  })
}

function delegatedCity(game: GameState, cityId: CityId) {
  const city = game.cities[cityId]
  return game.phase === 'planning' && city?.faction === game.player && cityId !== game.homeCityId ? city : undefined
}

export function setAutonomy(game: GameState, cityId: CityId, mode: Autonomy, targetCityId?: CityId | null): ActionResult {
  const city = delegatedCity(game, cityId)
  if (!city) return failure('只有己方非亲管城市可以设置自治')
  if (!['balanced', 'economy', 'military'].includes(mode)) return failure('未知自治方针')
  const target = targetCityId ? game.cities[targetCityId] : undefined
  if (targetCityId && (mode !== 'military' || !target || target.faction === game.player || !city.neighbors.includes(target.id))) {
    return failure('军事自治目标须为相邻的敌城或白城')
  }
  return edit(game, next => {
    if (mode !== 'military' || targetCityId === null) delete next.cities[cityId].targetCityId
    else if (target) next.cities[cityId].targetCityId = target.id
    next.cities[cityId].autonomy = mode
    return { ok: true }
  })
}

export function setPersonnelRequest(game: GameState, cityId: CityId, type: PersonnelOrder, officerId: OfficerId): ActionResult {
  const city = delegatedCity(game, cityId)
  if (!city) return failure('只有己方非亲管城市可以设人事委托')
  const { leads, captives } = getPersonnelCandidates(game, cityId)
  const person = (type === 'pursue' ? leads : captives).find(candidate => candidate.id === officerId)
  if (!person) return failure('此人物当前不可委托处理')
  if (type === 'recruitPrisoner' && person.role !== 'ordinary') return failure('核心武将只能继续关押或释放')
  return edit(game, next => {
    const existing = next.cities[cityId].personnel.find(request => request.officerId === officerId)
    if (existing) existing.type = type
    else next.cities[cityId].personnel.push({ type, officerId })
    return { ok: true }
  })
}

export function cancelPersonnelRequest(game: GameState, cityId: CityId, officerId: OfficerId): ActionResult {
  const city = delegatedCity(game, cityId)
  const index = city?.personnel.findIndex(request => request.officerId === officerId) ?? -1
  if (!city || index < 0) return failure('没有这条人事委托')
  return edit(game, next => {
    next.cities[cityId].personnel.splice(index, 1)
    return { ok: true }
  })
}

export function reorderPersonnelRequest(game: GameState, cityId: CityId, officerId: OfficerId, direction: -1 | 1): ActionResult {
  const city = delegatedCity(game, cityId)
  if (!city) return failure('没有这条人事委托')
  return edit(game, next => {
    const requests = next.cities[cityId].personnel
    return move(requests, requests.findIndex(request => request.officerId === officerId), direction)
      ? { ok: true } : failure('人事委托已在边界')
  })
}

function awardableOfficer(game: GameState, officerId: OfficerId): (Officer & { faction: NonNullable<Officer['faction']> }) | undefined {
  const officer = game.officers[officerId]
  if (game.phase === 'planning' && officer?.status === 'free' && officer.faction && officer.availableMonth <= game.month)
    return officer as Officer & { faction: NonNullable<Officer['faction']> }
}

function equipmentAward(game: GameState, officerId: OfficerId, itemId: ItemId) {
  const person = awardableOfficer(game, officerId)
  const item = itemById.get(itemId)
  if (!person || !item) return { ok: false, reason: '请选择本国可用的自由武将与装备' } as const
  const inventory = game.factions[person.faction].items
  const oldItem = person.equipment[item.slot]
  if (!inventory[itemId]) return { ok: false, reason: '国库没有已解锁的该装备' } as const
  if (oldItem === itemId) return { ok: false, reason: '该武将已经穿戴这类装备' } as const
  return { ok: true, person, item, inventory, oldItem } as const
}

export function previewEquipItem(game: GameState, officerId: OfficerId, itemId: ItemId) {
  const person = game.officers[officerId]
  const item = itemById.get(itemId)
  if (person?.faction !== game.player || !item) return { ok: false, reason: '请选择己方武将与装备', oldItem: undefined, changes: [] }
  const award = equipmentAward(game, officerId, itemId)
  const oldItem = person.equipment[item.slot]
  const current = effectiveStats(game, officerId)
  const replacement = statsBreakdown(game, officerId, { ...person.equipment, [item.slot]: itemId }).effective
  const changes = STATS.filter(stat => current[stat] !== replacement[stat]).map(stat => ({
    stat, current: current[stat], after: replacement[stat], delta: replacement[stat] - current[stat],
  }))
  return { ok: award.ok, reason: award.ok ? undefined : award.reason, oldItem, changes }
}

function equip(game: GameState, officerId: OfficerId, itemId: ItemId): ActionResult {
  const award = equipmentAward(game, officerId, itemId)
  if (!award.ok) return award
  const { person, item, inventory, oldItem } = award
  addInventory(inventory, itemId, -1)
  if (oldItem) addInventory(inventory, oldItem)
  person.equipment[item.slot] = itemId
  return { ok: true }
}

export function equipItem(game: GameState, officerId: OfficerId, itemId: ItemId): ActionResult {
  if (game.officers[officerId]?.faction !== game.player) return failure('只可赏赐己方武将')
  return edit(game, next => equip(next, officerId, itemId))
}

export function unequipItem(game: GameState, officerId: OfficerId, slot: EquipSlot): ActionResult {
  const person = awardableOfficer(game, officerId)
  const item = person?.equipment[slot]
  if (!person || person.faction !== game.player || !item) return failure('此装备无法收回')
  return edit(game, next => {
    delete next.officers[officerId].equipment[slot]
    addInventory(next.factions[person.faction].items, item)
    return { ok: true }
  })
}

export function previewBook(game: GameState, officerId: OfficerId, bookId: BookId) {
  const person = awardableOfficer(game, officerId)
  const book = bookById.get(bookId)
  const empty = (reason: string) => ({ ok: false, reason, count: 0, increased: [] as Stat[], changes: [] })
  if (!person || !book) return empty('请选择本国可用的自由武将与培养道具')
  const count = game.factions[person.faction].books[bookId] ?? 0
  const effective = effectiveStats(game, officerId)
  const changes = book.stats.map(stat => {
    const current = person.cultivation[stat]
    const added = Number(current < 10)
    return { stat, current, added, after: effective[stat] + added }
  })
  const increased = changes.filter(change => change.added).map(change => change.stat)
  const reason = !count ? '国库没有已解锁的该道具' : !increased.length ? '本件培养已满' : undefined
  return { ok: !reason, reason, count, increased, changes }
}

function consumeBook(game: GameState, officerId: OfficerId, bookId: BookId): ActionResult {
  const preview = previewBook(game, officerId, bookId)
  if (!preview.ok) return failure(preview.reason!)
  const person = game.officers[officerId]
  const faction = person.faction!
  addInventory(game.factions[faction].books, bookId, -1)
  for (const stat of preview.increased) person.cultivation[stat]++
  game.bookUses.push({ month: game.month, faction, officerId, bookId, increased: preview.increased })
  return { ok: true }
}

export function useBook(game: GameState, officerId: OfficerId, bookId: BookId): ActionResult {
  if (game.officers[officerId]?.faction !== game.player) return failure('只可培养己方武将')
  return edit(game, next => consumeBook(next, officerId, bookId))
}

export function beginMonthSettlement(game: GameState): GameState {
  if (game.phase !== 'planning') throw new Error('本月无法重复锁定')
  const militaryTargets = captureMilitaryTargets(game)
  const locked = structuredClone(game)
  for (const faction of Object.values(game.factions)) {
    if (faction.eliminated || faction.id === game.player) continue
    // Only this faction's inventory and officers may change while it plans.
    const own = Object.values(game.officers).filter(person => person.faction === faction.id)
    const officers = { ...game.officers }
    for (const person of own) officers[person.id] = structuredClone(person)
    const view: GameState = { ...game, officers, orders: [], planningEntries: [], bookUses: [],
      factions: { ...game.factions, [faction.id]: structuredClone(faction) },
      nextOrderId: locked.nextOrderId, rng: locked.rng }
    planAi(view, faction.id, strategy(view, 'ai'))
    for (const person of own) locked.officers[person.id] = officers[person.id]
    locked.factions[faction.id] = view.factions[faction.id]
    locked.orders.push(...view.orders)
    locked.planningEntries.push(...view.planningEntries)
    locked.bookUses.push(...view.bookUses)
    locked.nextOrderId = view.nextOrderId
    locked.rng = view.rng
  }
  lockMonth(locked, militaryTargets)
  return locked
}

export function advanceMonthSettlement(game: GameState): GameState {
  const next = structuredClone(game)
  settleNext(next)
  if (next.phase === 'planning') refreshAutonomy(next)
  return next
}

const pending = new Set<string>()

export async function endMonth(game: GameState, onProgress?: (snapshot: GameState) => void, requireCurrent = false): Promise<GameState> {
  if (pending.has(game.campaignId)) throw new Error('本月正在结算')
  if (game.phase === 'won' || game.phase === 'lost') return game
  pending.add(game.campaignId)
  try {
    let current = game
    if (current.phase === 'planning') {
      const locked = beginMonthSettlement(current)
      await commitSettlement(current, locked, requireCurrent)
      current = locked
      onProgress?.(current)
    }
    while (current.phase === 'settling') {
      const next = advanceMonthSettlement(current)
      await commitSettlement(current, next)
      current = next
      onProgress?.(current)
    }
    return current
  } finally {
    pending.delete(game.campaignId)
  }
}

export * from '../content/traits.ts'
export * from '../content/tactics.ts'
