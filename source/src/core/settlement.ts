import { buildCampaignTimeline, cityOwners, reportSnapshot } from './territory.ts'
import { resumeLegacyBattle, simulateBattle } from './battle.ts'
import { distributeReturningTroops, neighborCities, receiveRecruits, receiveSupplies, receiveTroops } from './capacity.ts'
import { closeGarrisonLedgers, openGarrisonLedgers, recordGarrison } from './garrison.ts'
import { addInventory, defenderArmy, effectiveStats, foodIncome, goldIncome, makeArmy, PLAYERS, supply, trainedMorale } from './model.ts'
import { developmentValue, isTravelOrder, ORDER_NAMES, orderCost, previewOrder } from './orders.ts'
import { appointLocalGuard, changeCaptive, doVisit, grantBattleLoot, putOfficerInService, releaseCaptive, removeStalePersonnel, retireOrDisperse } from './personnel.ts'
import { tacticFee } from '../content/tactics.ts'
import { officerTrait } from '../content/traits.ts'
import { BASE_TROOP_MORALE, blendTroopMorale, recruitMoraleAfter } from './troops.ts'
import type { BattleReport, City, FactionId, GameState, LockedMarch, MonthReport, Officer, Order, ReportEntry, Troops } from './types.ts'

export function validateMonth(game: GameState): void {
  for (const city of Object.values(game.cities)) {
    if (!city.faction) continue
    const leaving = new Set(game.orders.filter(order => order.cityId === city.id && isTravelOrder(order)).map(order => order.officerId))
    if (!Object.values(game.officers).some(officer => officer.faction === city.faction && officer.status === 'free' &&
        officer.cityId === city.id && officer.availableMonth <= game.month && !leaving.has(officer.id))) {
      throw new Error(`${city.id}至少留一将守城`)
    }
  }
  for (const order of game.orders) {
    const preview = previewOrder(game, order, order.id, false)
    if (!preview.ok) throw new Error(`${order.cityId} · ${order.officerId} · ${ORDER_NAMES[order.type]}：${preview.reason}`)
  }
}

function logOrder(report: MonthReport, order: Order, text: string, type: ReportEntry['type'] = 'order',
  extras: Pick<ReportEntry, 'personnelRequest' | 'activity' | 'summonArrival'> = {}): void {
  report.entries.push({ type, cityId: order.cityId, orderId: order.id, officerId: order.officerId, faction: order.faction, source: order.source, text,
    ...extras })
}

function executeLocal(game: GameState, order: Order, report: MonthReport): void {
  const city = game.cities[order.cityId]
  const cost = orderCost(order)
  const title = ORDER_NAMES[order.type]
  let result = ''
  let type: ReportEntry['type'] = 'order'
  let activity: ReportEntry['activity']
  const personnelRequest = order.source === 'autonomy' && city.personnel.some(
    request => request.type === order.type && request.officerId === order.targetOfficerId,
  )
  switch (order.type) {
    case 'farm':
    case 'commerce':
    case 'repair': {
      const stat = order.type === 'farm' ? 'agriculture' : order.type === 'commerce' ? 'commerce' : 'defense'
      if (city[stat] >= 100) {
        logOrder(report, order, `${title}取消，已达上限，预留已退回`)
        return
      }
      const previous = city[stat]
      city[stat] = Math.min(100, previous + developmentValue(game, order))
      activity = { kind: order.type, before: previous, after: city[stat] }
      result = `${stat === 'defense' ? '城防 ' : ''}${previous}→${city[stat]}`
      break
    }
    case 'recruit': {
      const accepted = receiveRecruits(city, order.amount!)
      if (officerTrait(order.officerId)?.id === 'rende') city.pendingInspiredRecruits = (city.pendingInspiredRecruits ?? 0) + accepted
      if (!accepted) {
        logOrder(report, order, `${title}取消，驻兵已达上限，预留已退回`)
        return
      }
      recordGarrison(report, city.id, accepted, `${order.officerId}征兵`, order.id)
      activity = { kind: 'levy', count: accepted }
      result = `新募 ${accepted} 人，下月可用`
      break
    }
    case 'train': {
      const before = city.troopMorale
      city.troopMorale = trainedMorale(before, effectiveStats(game, order.officerId).leadership, order.officerId)
      activity = { kind: 'train', before, after: city.troopMorale }
      result = `驻军 ${city.troops} 人操练，军心 ${before}→${city.troopMorale}（+${city.troopMorale - before}）`
      break
    }
    case 'pursue':
    case 'visit': {
      const visit = doVisit(game, city, order)
      result = visit.text
      if (visit.joined) activity = { kind: 'join', person: visit.joined, method: 'visit' }
      type = 'personnel'
      break
    }
    case 'recruitLocal': {
      const appointed = appointLocalGuard(game, city, order)
      if (!appointed) {
        logOrder(report, order, `${title}取消，本城已征辟过守将，预留已退回`, 'personnel')
        return
      }
      result = `${appointed}入册，下月可用`
      activity = { kind: 'join', person: appointed, method: 'local' }
      type = 'personnel'
      break
    }
    case 'recruitPrisoner':
    case 'release': {
      const captive = changeCaptive(game, order)
      result = captive.text
      if (captive.joined) activity = { kind: 'join', person: captive.joined, method: 'surrender' }
      type = 'personnel'
      if (order.type === 'release') city.personnel = city.personnel.filter(request => request.officerId !== order.targetOfficerId)
      break
    }
  }
  city.gold -= cost.gold
  city.food -= cost.food
  const spent = [cost.gold ? `${cost.gold} 钱` : '', cost.food ? `${cost.food} 粮` : ''].filter(Boolean).join('、')
  logOrder(report, order, `${title} · ${result}${spent ? `（支出 ${spent}）` : ''}`, type, {
    ...(personnelRequest ? { personnelRequest: true } : {}),
    ...(activity && order.source === 'ai' ? { activity } : {}),
  })
}

export function lockMonth(game: GameState, militaryTargets?: MonthReport['militaryTargets']): void {
  validateMonth(game)
  const report: MonthReport = { month: game.month, year: game.year, monthOfYear: game.monthOfYear, entries: [...game.planningEntries], battles: [] }
  report.garrisons = openGarrisonLedgers(Object.values(game.cities))
  if (militaryTargets) report.militaryTargets = militaryTargets
  const cities = Object.values(game.cities).filter(city => city.faction).sort((a, b) => a.index - b.index)
  const income = cities.map(city => ({ city, food: foodIncome(city, game), gold: goldIncome(city) }))
  for (const city of cities) {
    const budget = supply(city)
    city.food -= budget.maintenance
    city.troops = budget.troops
    recordGarrison(report, city.id, -budget.deserted, '缺粮离散')
    report.entries.push({
      type: 'economy', cityId: city.id, faction: city.faction ?? undefined,
      maintenance: { grain: budget.maintenance, deserted: budget.deserted },
      text: `驻军月供 ${budget.maintenance} 粮${budget.deserted ? `，缺粮离散 ${budget.deserted} 人` : ''}`,
    })
  }

  const external = game.orders.filter(isTravelOrder)
  const departingMorale = new Map(external.map(order => [order.cityId, game.cities[order.cityId].troopMorale]))
  const marches = external.filter(order => order.type === 'march').map(order => ({
    order, army: makeArmy(game, order.officerId, order.troops!, order.troopType!, departingMorale.get(order.cityId)!, order),
  }))
  for (const order of external) {
    const city = game.cities[order.cityId]
    const cost = orderCost(order)
    city.gold -= cost.gold
    city.food -= cost.food
    city.troops -= cost.troops
    recordGarrison(report, city.id, -cost.troops, `${order.officerId}${ORDER_NAMES[order.type]}前往${order.targetCityId}`, order.id)
    game.officers[order.officerId].status = 'travel'
    const muster = order.musterFee ?? 0
    const money = order.type === 'march'
      ? `实付 ${cost.gold} 钱（基础军费 ${cost.gold - muster - tacticFee(order)}，异兵整备 ${muster}${tacticFee(order) ? `，计策 ${tacticFee(order)}` : ''}）` : `${cost.gold} 钱`
    const detail = order.type === 'summon' ? `${order.route!.join(' → ')} · 路费 ${money}` : `${cost.troops} 兵 · ${money}、${cost.food} 粮`
    logOrder(report, order, `${ORDER_NAMES[order.type]}前往${order.targetCityId} · ${detail}`)
  }
  for (const city of cities) if (!city.troops) city.troopMorale = BASE_TROOP_MORALE
  for (const order of game.orders) {
    if (!isTravelOrder(order)) executeLocal(game, order, report)
  }
  for (const order of external) {
    if (order.type === 'march') continue
    const destination = game.cities[order.targetCityId!]
    const origin = game.cities[order.cityId]
    const sent = orderCost(order).troops
    const morale = departingMorale.get(order.cityId)!
    const soldiers = receiveTroops(destination, sent, morale)
    recordGarrison(report, destination.id, sent - soldiers, `${order.officerId}自${origin.id}调入`, order.id)
    if (soldiers) {
      const arrivals = distributeReturningTroops(origin, neighborCities(game, origin), soldiers, report.entries, '调兵余部回营', morale)
      for (const arrival of arrivals) {
        recordGarrison(report, arrival.city, arrival.count, arrival.city === origin.id ? '调兵超额退回' : `自${origin.id}转驻的调兵余部`, order.id)
      }
    }
    if (order.type === 'transport') {
      const cargo = receiveSupplies(destination, order.gold ?? 0, order.food ?? 0)
      if (cargo.gold || cargo.food) {
        const left = receiveSupplies(origin, cargo.gold, cargo.food)
        logOrder(report, order, `${destination.id}仓容不足，退回${origin.id} ${cargo.gold - left.gold} 钱、${cargo.food - left.food} 粮${left.gold || left.food ? `；仍有 ${left.gold} 钱、${left.food} 粮未入库` : ''}`)
      }
    }
    putOfficerInService(game.officers[order.officerId], order.faction, destination.id, game.month + 1)
    logOrder(report, order, `到达${destination.id}，${order.type === 'summon' ? '武将' : '人员及拨入物资'}下月可用`,
      'order', order.type === 'summon' ? { summonArrival: destination.id } : {})
  }
  for (const { city, gold, food } of income) {
    const overflow = receiveSupplies(city, gold, food)
    report.entries.push({
      type: 'economy', cityId: city.id, faction: city.faction ?? undefined,
      text: `月初农商收入 +${gold - overflow.gold} 钱、+${food - overflow.food} 粮${overflow.gold || overflow.food ? `；仓满，${overflow.gold} 钱、${overflow.food} 粮未入库` : ''}`,
    })
  }

  const seat = [...PLAYERS.slice(game.month % 3), ...PLAYERS.slice(0, game.month % 3)]
  marches.sort((a, b) => b.army.stats.leadership - a.army.stats.leadership ||
    seat.indexOf(a.order.faction as typeof seat[number]) - seat.indexOf(b.order.faction as typeof seat[number]) ||
    game.officers[a.order.officerId].index - game.officers[b.order.officerId].index)
  game.phase = 'settling'
  game.settlement = { cursor: 0, marches, report, officerTraits: true }
  game.revision++
}

function findRetreat(game: GameState, from: City, faction: FactionId, preferred?: string): City | undefined {
  if (preferred && game.cities[preferred]?.faction === faction) return game.cities[preferred]
  return from.neighbors.map(neighbor => game.cities[neighbor]).filter(city => city.faction === faction)
    .sort((a, b) => a.index - b.index)[0]
}

function fleeOrCapture(game: GameState, people: Officer[], troops: Troops, destination: City | undefined, captor: FactionId,
  prison: City, battle: BattleReport, report: MonthReport, morale: number, pending = 0): number {
  let dispersed = troops
  if (destination && people.length) {
    const arrivals = distributeReturningTroops(destination, neighborCities(game, prison, destination.faction), troops, report.entries, '战后撤退', morale)
    dispersed -= arrivals.reduce((sum, arrival) => sum + arrival.count, 0)
    for (const arrival of arrivals) {
      const breakdown = pending && arrival.count === troops
        ? `（参战余部 ${arrival.count - pending} 人、原待到营 ${pending} 人）` : ''
      const route = arrival.city === destination.id ? '撤入' : '满额后转驻'
      recordGarrison(report, arrival.city, arrival.count, `自${prison.id}${route}${breakdown}`, battle.id)
    }
  } else if (troops) {
    report.entries.push({
      type: 'battle', cityId: prison.id, faction: people[0]?.faction ?? undefined,
      text: `战后撤退 · 无退路，遣散 ${troops} 人（参战余部 ${troops - pending} 人、未参战到营 ${pending} 人）`,
    })
  }
  for (const officer of people) {
    if (destination) {
      putOfficerInService(officer, officer.faction!, destination.id, game.month + 1)
      battle.retreats.push({ officerId: officer.id, cityId: destination.id, disposition: 'retreat' })
    } else if (officer.role === 'lord') {
      officer.status = 'dead'
      officer.cityId = prison.id
      battle.retreats.push({ officerId: officer.id, disposition: 'dead' })
    } else {
      officer.status = 'captive'
      officer.cityId = prison.id
      officer.captor = captor
      officer.surrenderProgress = 0
      officer.availableMonth = game.month + 1
      battle.retreats.push({ officerId: officer.id, cityId: prison.id, disposition: 'captive' })
    }
  }
  return dispersed
}

function clearCityPlans(city: City, report: MonthReport, reason: string, faction: FactionId | null = city.faction): void {
  if (city.personnel.length || city.targetCityId) report.entries.push({
    type: 'politics', cityId: city.id, faction: faction ?? undefined, text: `${reason}，已清除本城人事委托与出征目标`,
  })
  city.personnel = []
  delete city.targetCityId
}

function clearPendingTroops(city: City): void {
  city.pendingTroops = 0
  delete city.pendingInspiredRecruits
  delete city.pendingRecruits
  city.pendingTroopMorale = BASE_TROOP_MORALE
}

function removeFaction(game: GameState, factionId: FactionId, report: MonthReport): void {
  const faction = game.factions[factionId]
  faction.eliminated = true
  const abandoned = Object.values(game.cities).filter(city => city.faction === factionId)
  for (const city of abandoned) {
    clearCityPlans(city, report, '势力灭亡')
    recordGarrison(report, city.id, -city.troops - city.pendingTroops, '势力灭亡，原有部队解散')
    city.faction = null
    city.troops = 0
    clearPendingTroops(city)
    city.troopMorale = BASE_TROOP_MORALE
    city.autonomy = 'balanced'
  }
  let lostItems = 0
  for (const key of ['items', 'pendingItems', 'books', 'pendingBooks'] as const) {
    lostItems += Object.values(faction[key]).reduce((count, quantity) => count + quantity, 0)
    faction[key] = {}
  }
  for (const officer of Object.values(game.officers)) {
    if (officer.status === 'captive' && officer.captor === factionId) {
      report.entries.push({ type: 'personnel', cityId: officer.cityId, officerId: officer.id, faction: factionId, text: releaseCaptive(game, officer) })
    }
    if (officer.faction === factionId && (officer.status === 'free' || officer.status === 'travel')) {
      retireOrDisperse(officer, game.month)
      report.entries.push({
        type: 'personnel', cityId: officer.cityId, officerId: officer.id, faction: factionId,
        text: `${officer.id}${officer.role === 'ordinary' ? '转为在野' : '随故国退场'}`,
      })
    }
  }
  const lord = game.officers[faction.lordId]
  report.entries.push({
    type: 'politics', faction: factionId, cityId: lord.cityId,
    text: `${faction.name}灭亡 · ${lord.status === 'dead' ? `${lord.id}战死` : '城池清零'} · ${abandoned.length ? `${abandoned.map(city => city.id).join('、')}变为白城` : '无余城'}${lostItems ? ` · 国库 ${lostItems} 件未穿戴物品或书册退出` : ''}`,
  })
}

function checkGame(game: GameState, report: MonthReport): GameState['phase'] {
  const cities = Object.values(game.cities)
  for (const faction of Object.values(game.factions)) {
    if (!faction.eliminated && (game.officers[faction.lordId].status === 'dead' || !cities.some(city => city.faction === faction.id))) {
      removeFaction(game, faction.id, report)
    }
  }
  if (game.factions[game.player].eliminated) return 'lost'
  if (cities.every(city => city.faction === game.player)) return 'won'
  return 'settling'
}

function stopRecruitmentGoal(game: GameState, report: MonthReport, cause: 'capture' | 'relocation') {
  const goal = game.recruitmentGoal
  if (!goal || goal.stopped) return
  goal.stopped = cause
  goal.stoppedMonth = report.month
  const reason = cause === 'capture' ? `${goal.cityId}失守，原备兵计划已结束` : `主公已移驻${game.homeCityId}，${goal.cityId}备兵计划已结束`
  goal.stoppedReason = `${report.year} 年 ${report.monthOfYear} 月 · ${reason}`
}

function executeMarch(game: GameState, march: LockedMarch, report: MonthReport): void {
  const { army, order } = march
  const attackerMorale = army.troopMorale ?? BASE_TROOP_MORALE
  const attacker = game.officers[order.officerId]
  const target = game.cities[order.targetCityId!]
  if (game.factions[order.faction].eliminated || attacker.status !== 'travel') {
    logOrder(report, order, `前往${target.id}的命令取消，所属势力已灭亡`)
    return
  }
  if (target.faction === order.faction) {
    putOfficerInService(attacker, order.faction, target.id, game.month + 1)
    const origin = game.cities[order.cityId]
    const alternate = neighborCities(game, target).filter(city => city.id !== origin.id)
    if (origin.faction === order.faction) alternate.unshift(origin)
    const arrivals = distributeReturningTroops(target, alternate, army.troops, report.entries, '同路援军', attackerMorale)
    for (const arrival of arrivals) {
      const route = arrival.city === target.id ? `同路援军自${origin.id}到营` : `${target.id}满额，余兵转驻`
      recordGarrison(report, arrival.city, arrival.count, route, order.id)
    }
    logOrder(report, order, `抵达已由友军控制的${target.id}，到营人员与驻兵下月可用`, 'order',
      order.source === 'ai' ? { activity: { kind: 'reinforce', target: target.id, count: army.troops } } : {})
    return
  }

  const incumbent = target.faction
  const defender = incumbent ? defenderArmy(game, target, target.troops) : undefined
  // A saved mid-month battle keeps the rules in force when its armies left.
  if (defender && !game.settlement?.officerTraits) delete defender.traitId
  const fight = game.settlement?.legacyResolution ? resumeLegacyBattle : simulateBattle
  const result = fight(army, defender, target.defense)
  march.army = result.attacker
  const battle: BattleReport = {
    ...result, id: order.id, originCityId: order.cityId, cityId: target.id,
    attackerFaction: order.faction, defenderFaction: incumbent,
    owner: result.winner === 'attacker' ? order.faction : incumbent!, retreats: [],
  }
  if (result.rounds.length) {
    recordGarrison(report, target.id, result.defenderRemaining - target.troops, `与${order.officerId}交锋的守城损失`, order.id)
  }
  if (result.rounds.length) target.defense = Math.max(0, target.defense - 10)
  if (result.winner === 'attacker') {
    const pending = target.pendingTroops
    const formerTroops = result.rounds.length ? result.defenderRemaining : target.troops
    recordGarrison(report, target.id, -formerTroops - pending, '城池易主，原驻兵与待到营移出', order.id)
    if (incumbent) {
      const recruits = target.pendingRecruits ?? 0
      const regular = pending - recruits
      const seasonedMorale = blendTroopMorale(result.defenderTroops, target.troopMorale, regular, target.pendingTroopMorale)
      const morale = recruitMoraleAfter(result.defenderTroops + regular, seasonedMorale, recruits, target.pendingInspiredRecruits)
      const soldiers = result.defenderTroops + pending
      const defenders = Object.values(game.officers).filter(person =>
        person.faction === incumbent && person.cityId === target.id && person.status === 'free')
      const retreat = findRetreat(game, target, incumbent)
      const dispersed = fleeOrCapture(game, defenders, soldiers, retreat, order.faction, target, battle, report, morale, pending)
      // Count remaining defenders first when retreat cities can only accept part of the column.
      battle.capture = { gold: target.gold, food: target.food, pending, pendingDispersed: Math.min(pending, dispersed) }
      for (const person of Object.values(game.officers)) {
        if (person.status !== 'captive' || person.captor !== incumbent || person.cityId !== target.id) continue
        if (person.faction === order.faction) {
          putOfficerInService(person, order.faction, target.id, game.month + 1)
          battle.retreats.push({ officerId: person.id, cityId: target.id, disposition: 'rescued' })
        } else {
          person.captor = order.faction
          person.surrenderProgress = 0
          person.availableMonth = game.month + 1
          battle.retreats.push({ officerId: person.id, cityId: target.id, disposition: 'transferred' })
        }
      }
    }
    if (incumbent === game.player && game.recruitmentGoal?.cityId === target.id) stopRecruitmentGoal(game, report, 'capture')
    clearCityPlans(target, report, '城池易主')
    target.faction = order.faction
    target.troops = result.attackerTroops
    clearPendingTroops(target)
    target.troopMorale = attackerMorale
    target.autonomy = 'balanced'
    target.troopType = army.troopType
    putOfficerInService(attacker, order.faction, target.id, game.month)
    recordGarrison(report, target.id, result.attackerRemaining, `${order.officerId}自${order.cityId}进驻`, order.id)
  } else {
    target.troops = result.defenderTroops
    if (!result.defenderRemaining) target.troopMorale = BASE_TROOP_MORALE
    fleeOrCapture(game, [attacker], result.attackerTroops, findRetreat(game, target, order.faction, order.cityId), incumbent!, target, battle, report, attackerMorale)
  }
  battle.loot = grantBattleLoot(game, battle)
  report.battles.push(battle)
  const summary = result.rounds.length ? (result.winner === 'attacker' ? '夺取' : '未能夺取') : '进驻'
  logOrder(report, order, `${summary}${target.id} · 双方余兵 ${result.attackerRemaining}／${result.defenderRemaining}${battle.loot ? ` · 缴获 ${battle.loot}` : ''}`, 'battle')
}

function finish(game: GameState, phase: 'planning' | 'won' | 'lost'): void {
  const { report, marches, cursor } = game.settlement!
  removeStalePersonnel(game, entry => report.entries.push(entry))
  if (phase !== 'planning') {
    for (const { order } of marches.slice(cursor)) {
      if (order.faction === game.player) logOrder(report, order, `前往${order.targetCityId}的出征取消，本局已结束`)
    }
  }
  if (phase === 'planning') {
    game.month++
    const totalMonths = (game.startYear ?? 208) * 12 + (game.startMonthOfYear ?? 7) - 1 + game.month
    game.year = Math.floor(totalMonths / 12)
    game.monthOfYear = totalMonths % 12 + 1
    for (const city of Object.values(game.cities)) {
      const recruits = city.pendingRecruits ?? 0
      const arrivals = city.pendingTroops - recruits
      const before = blendTroopMorale(city.troops, city.troopMorale, arrivals, city.pendingTroopMorale)
      city.troopMorale = recruitMoraleAfter(city.troops + arrivals, before, recruits, city.pendingInspiredRecruits)
      city.troops += city.pendingTroops
      clearPendingTroops(city)
      if (recruits) report.entries.push({
        type: 'order', cityId: city.id, faction: city.faction ?? undefined,
        text: `新募 ${recruits} 人到营 · 军心 ${before}→${city.troopMorale}`,
      })
      if (city.targetCityId && game.cities[city.targetCityId].faction === city.faction) {
        delete city.targetCityId
        report.entries.push({ type: 'politics', cityId: city.id, faction: city.faction ?? undefined, text: '出征目标已由本国取得，目标已清除' })
      }
    }
    const home = game.cities[game.officers[game.factions[game.player].lordId].cityId]
    if (game.homeCityId !== home.id) clearCityPlans(home, report, '主公移驻')
    game.homeCityId = home.id
    for (const faction of Object.values(game.factions)) {
      for (const [id, count] of Object.entries(faction.pendingItems)) addInventory(faction.items, id, count)
      for (const [id, count] of Object.entries(faction.pendingBooks)) addInventory(faction.books, id, count)
      faction.pendingItems = {}
      faction.pendingBooks = {}
    }
  }
  if (game.recruitmentGoal?.cityId !== game.homeCityId) stopRecruitmentGoal(game, report, 'relocation')
  closeGarrisonLedgers(report, Object.values(game.cities))
  game.history = buildCampaignTimeline(game)
  game.reports.push(report)
  game.history.push(reportSnapshot(game, report, cityOwners(Object.values(game.cities))))
  game.orders = []
  game.planningEntries = []
  delete game.settlement
  game.phase = phase
}

export function settleNext(game: GameState): void {
  if (game.phase !== 'settling' || !game.settlement) throw new Error('没有待结算的月份')
  const { marches, cursor, report } = game.settlement
  const march = marches[cursor]
  if (march) {
    executeMarch(game, march, report)
    game.settlement.cursor++
  }
  const phase = checkGame(game, report)
  if (phase === 'lost' || phase === 'won') finish(game, phase)
  else if (game.settlement.cursor >= marches.length) finish(game, 'planning')
  game.revision++
}
