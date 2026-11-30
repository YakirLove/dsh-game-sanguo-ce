import { officerTrait } from '../content/traits.ts'
import { BATTLE_LOOT_SEQUENCE, BOOK_DEFS, VISIT_EQUIPMENT_ROLLS } from '../content/index.ts'
import { LOCAL_RECRUIT_STATS, localRecruitId } from '../content/local-officers.ts'
import { addInventory, canFind, effectiveStats, EMPTY_STATS, pursuitProgress, rollVisit } from './model.ts'
import type { BattleReport, City, CityId, FactionId, GameState, ItemId, Officer, Order, ReportEntry } from './types.ts'

export function putOfficerInService(officer: Officer, faction: FactionId, cityId: CityId, availableMonth: number) {
  officer.status = 'free'
  officer.faction = faction
  officer.cityId = cityId
  officer.availableMonth = availableMonth
  officer.discovery = {}
  delete officer.releasedLead
  officer.surrenderProgress = 0
  delete officer.captor
}

export function appointLocalGuard(game: GameState, city: City, order: Order): string | undefined {
  const id = localRecruitId(city.id)
  if (Object.hasOwn(game.officers, id)) return
  game.officers[id] = {
    id, index: 1000 + city.index, role: 'ordinary', origin: order.faction, faction: order.faction,
    cityId: city.id, status: 'free', availableMonth: game.month + 1,
    stats: { ...LOCAL_RECRUIT_STATS }, equipment: {}, cultivation: { ...EMPTY_STATS }, discovery: {}, surrenderProgress: 0,
  }
  return id
}

function makeWild(officer: Officer, month: number) {
  officer.status = 'wild'
  officer.faction = null
  officer.availableMonth = month + 1
  officer.discovery = {}
  delete officer.releasedLead
}

function nearestCity(game: GameState, start: CityId, faction: FactionId): City | undefined {
  const visited = new Set([start])
  let layer = [game.cities[start]]
  while (layer.length) {
    const destination = layer.filter(city => city.faction === faction).sort((a, b) => a.index - b.index)[0]
    if (destination) return destination
    const next: City[] = []
    for (const city of layer) {
      for (const neighbor of city.neighbors) {
        if (visited.has(neighbor)) continue
        visited.add(neighbor)
        next.push(game.cities[neighbor])
      }
    }
    layer = next
  }
}

export function captiveReleaseOutcome(game: GameState, officer: Officer) {
  const original = officer.faction
  const home = original && !game.factions[original].eliminated && nearestCity(game, officer.cityId, original)
  if (original && home) return { kind: 'return', faction: original, cityId: home.id } as const
  if (officer.role === 'ordinary') return { kind: 'wild', cityId: officer.cityId } as const
  return { kind: 'retired' } as const
}

export function releaseCaptive(game: GameState, officer: Officer): string {
  const outcome = captiveReleaseOutcome(game, officer)
  const captor = officer.captor
  delete officer.captor
  officer.surrenderProgress = 0
  if (outcome.kind === 'return') {
    putOfficerInService(officer, outcome.faction, outcome.cityId, game.month + 1)
    return `${officer.id}获释，返回${outcome.cityId}，下月可用`
  }
  if (outcome.kind === 'wild') {
    makeWild(officer, game.month)
    if (captor) officer.releasedLead = { faction: captor, cityId: outcome.cityId, month: game.month }
    return `${officer.id}获释，留在${outcome.cityId}成为在野`
  }
  officer.status = 'retired'
  return `${officer.id}获释后退场`
}

export function restoreReleasedLeads(game: GameState): void {
  const released = Object.values(game.officers).filter(officer =>
    officer.status === 'wild' && officer.role === 'ordinary' && officer.availableMonth > 0 && !officer.releasedLead)
  if (!released.length) return
  const reports = new Map((game.reports ?? []).map(report => [report.month, report]))
  if (game.settlement) reports.set(game.settlement.report.month, game.settlement.report)
  for (const officer of released) {
    const month = officer.availableMonth - 1
    const text = `${officer.id}获释，留在${officer.cityId}成为在野`
    const entry = reports.get(month)?.entries.find(candidate =>
      candidate.type === 'personnel' && candidate.cityId === officer.cityId && candidate.faction &&
      (candidate.text === `释放 · ${text}` || candidate.officerId === officer.id && candidate.text === text))
    if (entry?.faction) officer.releasedLead = { faction: entry.faction, cityId: officer.cityId, month }
  }
}

interface PersonnelResult {
  text: string
  joined?: Officer['id']
}

function searchProgress(game: GameState, order: Order, officer: Officer, charisma: number, prefix: string): PersonnelResult {
  const goal = officer.arrival?.threshold ?? 100
  const previous = pursuitProgress(officer, order.faction, order.cityId) ?? 0
  const progress = Math.min(goal, previous + 30 + Math.floor(charisma / 2) + (officerTrait(order.officerId)?.id === 'rende' ? 15 : 0))
  if (progress >= goal) {
    putOfficerInService(officer, order.faction, order.cityId, game.month + 1)
    return { text: `${prefix}延揽${officer.id}入仕，寻访进度 ${previous}→${progress}/${goal}，下月可用`, joined: officer.id }
  }
  officer.discovery[order.faction] = progress
  return { text: `${prefix}${officer.id}寻访进度 ${previous}→${progress}/${goal}` }
}

export function doVisit(game: GameState, city: City, order: Order): PersonnelResult {
  const oldMorale = city.morale
  const charisma = effectiveStats(game, order.officerId).charisma
  const faction = game.factions[order.faction]
  city.morale = Math.min(100, city.morale + 5)
  const prefix = `民心 +${city.morale - oldMorale}，`
  if (order.type === 'pursue') return searchProgress(game, order, game.officers[order.targetOfficerId!], charisma, prefix)
  const result = rollVisit(game, city)
  if (result <= 30) {
    const alreadyPursued = new Set(game.orders.filter(planned =>
      planned.type === 'pursue' && planned.faction === order.faction).map(planned => planned.targetOfficerId))
    const candidates = Object.values(game.officers).filter(officer =>
      !alreadyPursued.has(officer.id) && canFind(game, officer, order.faction, city.id) && pursuitProgress(officer, order.faction, city.id) === undefined,
    ).sort((a, b) => a.index - b.index)
    return candidates.length ? searchProgress(game, order, candidates[0], charisma, prefix + '发现') : { text: prefix + '听取民情' }
  }
  const drop = VISIT_EQUIPMENT_ROLLS.find(entry => result >= entry.first && result <= entry.last)
  if (drop) {
    let itemId: ItemId = drop.itemId
    if (city.id === '长沙' && game.month >= 8 && result <= 55 && !game.specialItems.includes('汉升弓')) {
      itemId = '汉升弓'
      game.specialItems.push(itemId)
    }
    addInventory(faction.pendingItems, itemId)
    return { text: prefix + `获得${itemId}，下月可赏赐` }
  }
  const book = BOOK_DEFS.find(entry => entry.roll === result)
  if (book) {
    addInventory(faction.pendingBooks, book.id)
    return { text: prefix + `获得${book.id}，下月可用` }
  }
  return { text: prefix + '听取民情' }
}

export function changeCaptive(game: GameState, order: Order): PersonnelResult {
  const officer = game.officers[order.targetOfficerId!]
  if (order.type === 'release') return { text: releaseCaptive(game, officer) }
  const charisma = effectiveStats(game, order.officerId).charisma
  const previous = officer.surrenderProgress
  const next = Math.min(100, previous + 20 + Math.floor(charisma / 2) + (officerTrait(order.officerId)?.id === 'rende' ? 15 : 0))
  if (next === 100) {
    putOfficerInService(officer, order.faction, order.cityId, game.month + 1)
    return { text: `${officer.id}归降，招降进度 ${previous}→${next}/100，下月可用`, joined: officer.id }
  }
  officer.surrenderProgress = next
  return { text: `${officer.id}招降进度 ${previous}→${next}/100` }
}

export function grantBattleLoot(game: GameState, battle: BattleReport): ItemId | undefined {
  if (!battle.rounds.length) return undefined
  const winner = battle.winner === 'attacker' ? battle.attacker : battle.defender
  const opponent = battle.winner === 'attacker' ? battle.defenderFaction : battle.attackerFaction
  const special = !!winner && winner.officerId === '赵云' && opponent === 'wei' &&
    ['新野', '襄阳'].includes(battle.cityId) && game.month >= 1 && !game.specialItems.includes('青釭剑')
  const faction = game.factions[battle.owner]
  const loot = special ? '青釭剑' : BATTLE_LOOT_SEQUENCE[faction.lootIndex++ % BATTLE_LOOT_SEQUENCE.length]
  if (special) game.specialItems.push(loot)
  addInventory(faction.pendingItems, loot)
  return loot
}

export function removeStalePersonnel(game: GameState, log: (entry: ReportEntry) => void): void {
  for (const city of Object.values(game.cities)) {
    if (!city.faction) continue
    const faction = city.faction
    city.personnel = city.personnel.filter(request => {
      const person = game.officers[request.officerId]
      const stillApplicable = request.type === 'pursue'
        ? canFind(game, person, faction, city.id) && pursuitProgress(person, faction, city.id) !== undefined
        : person.status === 'captive' && person.captor === faction && person.cityId === city.id
      if (!stillApplicable) log({ type: 'personnel', faction, cityId: city.id, officerId: person.id, text: `${person.id}的人事委托已结束` })
      return stillApplicable
    })
  }
}

export function retireOrDisperse(officer: Officer, month: number): void {
  if (officer.role === 'ordinary') makeWild(officer, month)
  else officer.status = 'retired'
}
