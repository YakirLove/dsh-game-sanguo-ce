import { cityLimits } from '../content/city-ranks.ts'
import { effectiveStats, marchCapacity, MIN_MARCH_TROOPS, PLAYERS, RECRUIT_STEP, recruitCapacity, stationedOfficers, supply, totalTroops } from './model.ts'
import { affordableMarchFood, affordableRecruitment, available, ORDER_NAMES, previewOrder, receivingRoom, recruitmentProjection } from './orders.ts'
import type { City, GameState, OrderInput, OrderPreview, RecruitmentGoal } from './types.ts'

const wholeDraft = (count: number) => Math.max(0, Math.floor(count / RECRUIT_STEP) * RECRUIT_STEP)

export function recruitmentTargetReason(cityId: string, target: number) {
  const maximum = cityLimits(cityId).troops
  return Number.isSafeInteger(target) && target > 0 && target <= maximum
    ? undefined : `备兵目标须为 1 至 ${maximum.toLocaleString('zh-CN')} 人。`
}

export function recruitmentGoalOfficerReason(game: GameState, goal: RecruitmentGoal) {
  const officer = game.officers[goal.officerId]
  return officer?.status === 'free' && officer.cityId === goal.cityId && officer.faction === game.player && officer.availableMonth <= game.month
    ? undefined : `${goal.officerId}本月无法在${goal.cityId}领令`
}

function retreatRisk(game: GameState, city: City) {
  const lordOrder = game.orders.find(order => order.faction === game.player && order.officerId === game.factions[game.player].lordId && order.type === 'march')
  const point = lordOrder ? game.cities[lordOrder.targetCityId!] : city
  const fallbacks = point.neighbors.map(id => game.cities[id]).filter(candidate => candidate.faction === game.player)
  if (!fallbacks.length) {
    const lost = game.reports.at(-1)?.battles.find(battle => point.neighbors.includes(battle.cityId) && battle.defenderFaction === game.player &&
      battle.winner === 'attacker' && game.cities[battle.cityId].faction !== game.player)
    return lost ? `${lost.cityId}失守，主公已无相邻退城` : undefined
  }
  if (fallbacks.length !== 1) return undefined
  const fallback = fallbacks[0]
  const defenders = available(game, fallback.id)
  const visible = fallback.neighbors.map(id => game.cities[id]).find(enemy => {
    if (!PLAYERS.some(faction => faction === enemy.faction && faction !== game.player) || enemy.gold < 50) return false
    const officers = stationedOfficers(game, enemy)
    if (officers.length < 2) return false
    const budget = supply(enemy)
    const ceiling = Math.min(totalTroops(budget.troops), affordableMarchFood(enemy.food - budget.maintenance),
      Math.max(...officers.map(officer => marchCapacity(effectiveStats(game, officer.id).leadership))))
    return ceiling >= MIN_MARCH_TROOPS && (!defenders.defenderIds.length || ceiling > totalTroops(defenders.troops))
  })
  return visible ? `唯一相邻退城${fallback.id}受${visible.id}威胁` : undefined
}

interface RecruitmentGoalQuote {
  current: number
  projected: number
  status: 'ready' | 'reached' | 'pending' | 'short' | 'paused' | 'stopped'
  reason?: string
  order?: OrderInput
  preview?: OrderPreview
}

function quoteOfficer(game: GameState, goal: RecruitmentGoal): RecruitmentGoalQuote {
  const city = game.cities[goal.cityId]
  const current = city ? totalTroops(city.troops) : 0
  const stopped = (reason: string): RecruitmentGoalQuote => ({ status: 'stopped', current, projected: current, reason })
  if (goal.stoppedReason) return stopped(goal.stoppedReason)
  if (goal.stopped === 'capture' || city?.faction !== game.player) return stopped(`${goal.cityId}失守，原备兵计划已结束`)
  if (goal.stopped === 'relocation' && game.homeCityId === goal.cityId) return stopped(`主公曾迁离${goal.cityId}，原备兵计划已结束`)
  if (goal.stopped === 'relocation' || game.homeCityId !== goal.cityId) return stopped(`主公已移驻${game.homeCityId}，${goal.cityId}备兵计划已结束`)
  if (game.phase !== 'planning') return stopped('当前月份不可派令')
  const projection = recruitmentProjection(game, city)
  const projected = projection.troops - projection.deserted
  const status = (kind: RecruitmentGoalQuote['status'], reason: string): RecruitmentGoalQuote => ({ status: kind, current, projected, reason })
  const invalid = recruitmentTargetReason(city.id, goal.target)
  if (invalid) return status('paused', invalid)
  const threat = retreatRisk(game, city)
  if (threat) return status('paused', threat)
  const free = available(game, city.id)
  const signed = game.orders.find(order => order.officerId === goal.officerId || order.advisorId === goal.officerId)
  if (signed && signed.type === 'recruit' && signed.cityId === goal.cityId)
    return status('pending', `${goal.officerId}本月已签征兵 ${signed.amount!.toLocaleString('zh-CN')} 人，月底到营`)
  if (projected >= goal.target) return status('reached', current >= goal.target ? '已达目标' : '已安排调入或征兵，预计下月达标')
  const gap = goal.target - projection.troops
  if (gap <= 0) return status('paused', '现有驻兵已足，预计下月的粮饷不足')
  if (gap < RECRUIT_STEP) return status('short', `尚差 ${gap.toLocaleString('zh-CN')} 人，不足一档`)
  const unavailable = recruitmentGoalOfficerReason(game, goal)
  if (unavailable) return status('paused', unavailable)
  if (signed || !free.officerIds.includes(goal.officerId)) return status('paused', signed
    ? `${goal.officerId}本月已领${ORDER_NAMES[signed.type]}令` : `${goal.officerId}本月不在待命`)
  const officerLimit = recruitCapacity(effectiveStats(game, goal.officerId).politics, city.morale, goal.officerId)
  const funds = affordableRecruitment(free.gold, free.food)
  const room = receivingRoom(game, city.id).troops
  // Recruits use one grain per ten people now and one per twenty next month.
  const sustainable = Math.min(projection.grainLimit * 20 - projection.troops, (projection.grain * 20 - projection.troops) / 3)
  const amount = wholeDraft(Math.min(gap, officerLimit, funds, room, sustainable))
  const order: OrderInput = { type: 'recruit', cityId: city.id, officerId: goal.officerId, amount: amount || RECRUIT_STEP }
  const preview = previewOrder(game, order, undefined, false)
  if (!preview.ok) return status('paused', preview.reason ?? '本月不可征兵')
  if (!amount) return status('paused', '补兵后下月粮饷不足')
  return { status: 'ready', current, projected, order, preview }
}

export function quoteRecruitmentGoal(game: GameState, goal: RecruitmentGoal) {
  const ids = [...new Set(goal.officerIds ?? [goal.officerId])]
  const politics = (id: string) => game.officers[id] ? effectiveStats(game, id).politics : -1
  ids.sort((a, b) => politics(b) - politics(a))
  const plan = { ...game, orders: [...game.orders] }
  const orders: OrderInput[] = []
  const totalCost = { gold: 0, food: 0 }
  let totalAmount = 0
  const officerQuotes = ids.map(officerId => {
    const quote = quoteOfficer(plan, { ...goal, officerId })
    if (quote.order && quote.preview) {
      const order = quote.order
      orders.push(order)
      plan.orders.push({ ...order, id: `quote-${orders.length}`, source: 'manual', faction: game.player })
      totalAmount += order.amount!
      totalCost.gold += quote.preview.cost.gold
      totalCost.food += quote.preview.cost.food
    }
    return { officerId, ...quote }
  })
  const quote = officerQuotes.find(q => q.order) ?? officerQuotes.find(q => q.status === 'pending') ?? officerQuotes[0]
    ?? { current: game.cities[goal.cityId]?.troops ?? 0, projected: 0, status: 'paused' as const, reason: '请选择负责备兵的武将', order: undefined, preview: undefined }
  const projected = officerQuotes[0]?.projected ?? quote.projected
  return { ...quote, projected, nextAvailable: projected + totalAmount, orders, totalAmount, totalCost, officerQuotes,
    remainingIdleOfficers: available(plan, goal.cityId).officerIds.length }
}
