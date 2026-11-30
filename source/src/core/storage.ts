import { SCENARIOS } from '../content/scenarios.ts'
import { migrateCityStocks, troopShare } from './capacity.ts'
import { ARMY_SCALE, BASE_TROOP_MORALE, EMPTY_STATS, newCampaignId, RECRUIT_STEP, scaleMilitaryReadiness, VERSION } from './model.ts'
import { ORDER_NAMES, previewOrder, receivingRoom } from './orders.ts'
import { restoreReleasedLeads } from './personnel.ts'
import type { GameState, MonthReport, Order, SaveInfo } from './types.ts'

interface SaveRecord extends SaveInfo {
  game: GameState
}

const STORE = 'campaigns'
export const AUTO_SLOT = 'auto'
export const RECOVERY_SLOT = 'recovery'
let connection: Promise<IDBDatabase> | undefined

function database(): Promise<IDBDatabase> {
  if (connection) return connection
  connection = new Promise<IDBDatabase>((resolve, reject) => {
    if (!globalThis.indexedDB) {
      reject(new Error('当前浏览器无法访问 IndexedDB 存档'))
      return
    }
    const open = indexedDB.open('sanguoce', 1)
    open.onupgradeneeded = () => open.result.createObjectStore(STORE, { keyPath: 'slot' })
    open.onsuccess = () => {
      open.result.onversionchange = () => {
        open.result.close()
        connection = undefined
      }
      resolve(open.result)
    }
    open.onerror = () => reject(new Error('无法打开存档数据库', { cause: open.error }))
    open.onblocked = () => reject(new Error('存档数据库暂被另一窗口占用'))
  }).catch(error => {
    connection = undefined
    throw error
  })
  return connection
}

function record(game: GameState, slot: string, name?: string): SaveRecord {
  return {
    slot, name: name?.trim() || (slot === AUTO_SLOT ? '自动存档' : slot === RECOVERY_SLOT ? '锁月前恢复点' : '手动存档'),
    scenario: game.scenario ?? 'chibi208', lordId: game.factions[game.player].lordId,
    year: game.year, monthOfYear: game.monthOfYear, player: game.player, phase: game.phase, updatedAt: Date.now(), game,
  }
}

function info({ game: _game, ...metadata }: SaveRecord): SaveInfo {
  return { ...metadata, scenario: metadata.scenario ?? _game.scenario ?? 'chibi208', lordId: metadata.lordId ?? _game.factions[_game.player].lordId }
}

async function readRecord<T>(query: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await database()
  return new Promise((resolve, reject) => {
    const request = query(db.transaction(STORE, 'readonly').objectStore(STORE))
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(new Error('读取存档失败', { cause: request.error }))
  })
}

async function writeRecords(records: SaveRecord[], matches?: (current: SaveRecord | undefined) => boolean): Promise<void> {
  const db = await database()
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(STORE, 'readwrite')
    const store = transaction.objectStore(STORE)
    let failure: Error | undefined
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(failure ?? new Error('写入存档失败', { cause: transaction.error }))
    const write = () => {
      try {
        for (const value of records) store.put(value)
      } catch (error) {
        failure = new Error('存档数据无法写入', { cause: error })
        transaction.abort()
      }
    }
    if (!matches) return write()
    const current = store.get(AUTO_SLOT) as IDBRequest<SaveRecord | undefined>
    current.onsuccess = () => {
      if (matches(current.result)) return write()
      failure = new Error('自动存档已更新，请重新续玩以恢复最新月结进度')
      transaction.abort()
    }
  })
}

export async function saveGame(game: GameState, slot = AUTO_SLOT, name?: string): Promise<SaveInfo> {
  const value = record(structuredClone(game), slot, name)
  // Another window may be settling the month from the same planning snapshot.
  const matches = slot === AUTO_SLOT ? (current: SaveRecord | undefined) =>
    !current || current.game.campaignId !== value.game.campaignId ||
    (current.game.revision <= value.game.revision && current.game.phase === value.game.phase) : undefined
  await writeRecords([value], matches)
  return info(value)
}

export async function savePlanningEdit(before: GameState, after: GameState): Promise<SaveInfo> {
  const value = record(after, AUTO_SLOT)
  await writeRecords([value], current => !!current && current.game.campaignId === before.campaignId &&
    current.game.phase === 'planning' && current.game.revision === before.revision)
  return info(value)
}

function reconcileLegacyOrders(game: GameState): void {
  for (let index = game.orders.length - 1; index >= 0; index--) {
    const order = game.orders[index]
    const before = previewOrder(game, order, order.id, false)
    if (before.ok) continue
    const adjusted = { ...order }
    if (order.type === 'recruit') adjusted.amount = Math.floor(Math.min(order.amount ?? 0, before.capacity ?? 0) / RECRUIT_STEP) * RECRUIT_STEP
    if (order.type === 'transfer' && order.troops) {
      adjusted.troops = troopShare(order.troops, before.capacity ?? 0)
    }
    if (order.type === 'transport' && order.targetCityId) {
      const room = receivingRoom(game, order.targetCityId, order.id)
      adjusted.gold = Math.min(order.gold ?? 0, room.gold)
      adjusted.food = Math.min(order.food ?? 0, room.food)
    }
    const kept = previewOrder(game, adjusted, order.id, false).ok
    if (kept) game.orders[index] = adjusted
    else game.orders.splice(index, 1)
    game.planningEntries.push({
      type: 'order', cityId: order.cityId, officerId: order.officerId, orderId: order.id, faction: order.faction,
      source: order.source,
      text: `旧档整理 · ${ORDER_NAMES[order.type]}已${kept ? '按当前容量调整' : '撤回并释放原预留'}：${before.reason}`,
    })
  }
}

function mergeLegacyTroops(troops: unknown): number {
  if (typeof troops === 'number') return troops
  const { recruit = 0, trained = 0, elite = 0 } = (troops ?? {}) as { recruit?: number; trained?: number; elite?: number }
  return recruit + trained + elite
}

function mergeReportTroops(report: MonthReport): void {
  for (const battle of report.battles ?? []) {
    if (battle.attacker) battle.attacker.troops = mergeLegacyTroops(battle.attacker.troops)
    if (battle.defender) battle.defender.troops = mergeLegacyTroops(battle.defender.troops)
    for (const result of [battle, ...(battle.rounds ?? [])]) {
      if (result.attackerTroops !== undefined) result.attackerTroops = mergeLegacyTroops(result.attackerTroops)
      if (result.defenderTroops !== undefined) result.defenderTroops = mergeLegacyTroops(result.defenderTroops)
    }
  }
}

function mergeOrderTroops(order: Order): void {
  if (order.troops !== undefined) order.troops = mergeLegacyTroops(order.troops)
  if (order.type === 'train') {
    delete order.amount
    delete (order as Order & { tier?: string }).tier
  }
}

function migrateArmyScale(game: GameState): void {
  game.armyScaleChangedMonth = game.month
  const seen = new Set<Order>()
  function scaleOrder(order: Order) {
    if (seen.has(order)) return
    seen.add(order)
    if (order.troops !== undefined) order.troops *= ARMY_SCALE
    if (order.type === 'recruit' && order.amount !== undefined) order.amount *= ARMY_SCALE
    if (order.type === 'transport' && order.food !== undefined) order.food *= ARMY_SCALE
  }
  for (const city of Object.values(game.cities)) {
    city.food *= ARMY_SCALE
    city.troops *= ARMY_SCALE
    city.pendingTroops *= ARMY_SCALE
  }
  for (const order of game.orders) scaleOrder(order)
  const settlement = game.settlement
  if (!settlement) return
  settlement.legacyResolution = true
  for (const march of settlement.marches) {
    scaleOrder(march.order)
    const { army } = march
    march.army = { ...army, troops: army.troops * ARMY_SCALE }
  }

  // Keep completed battle snapshots and their original chronicle text. The live ledger closes at the new scale.
  for (const ledger of Object.values(settlement.report.garrisons ?? {})) {
    if (ledger.opening !== undefined) ledger.opening *= ARMY_SCALE
    if (ledger.closing !== undefined) ledger.closing *= ARMY_SCALE
    for (const change of ledger.changes) change.amount *= ARMY_SCALE
  }
  const targets = settlement.report.militaryTargets ?? {}
  for (const [id, target] of Object.entries(targets)) if (target) targets[id] = scaleMilitaryReadiness(target)
}

export function migrateSave(game: GameState): GameState {
  if (game.version > VERSION || !game.cities || !game.factions || !game.officers ||
      (game.phase === 'settling' && (!game.settlement || game.settlement.cursor > game.settlement.marches.length))) {
    throw new Error('此存档无法恢复，可尝试锁月前恢复点或手动存档')
  }
  game.scenario ??= 'chibi208'
  game.startYear ??= SCENARIOS[game.scenario].year
  game.startMonthOfYear ??= SCENARIOS[game.scenario].monthOfYear
  game.difficulty ??= 'easy'
  restoreReleasedLeads(game)
  if (game.version === VERSION) return game
  game.campaignId ??= newCampaignId()
  game.revision ??= 0
  game.visitRng ??= {}
  game.bookUses ??= []
  game.specialItems ??= []
  game.planningEntries ??= []
  game.reports ??= []
  for (const officer of Object.values(game.officers)) officer.cultivation = { ...EMPTY_STATS, ...officer.cultivation }
  for (const faction of Object.values(game.factions)) {
    faction.books ??= {}
    faction.pendingBooks ??= {}
    faction.lootIndex ??= 0
  }
  for (const city of Object.values(game.cities)) {
    city.autonomy ??= 'balanced'
    city.personnel ??= []
    city.troops = mergeLegacyTroops(city.troops)
    city.pendingTroops = mergeLegacyTroops(city.pendingTroops)
    city.troopMorale ??= BASE_TROOP_MORALE
    city.pendingTroopMorale ??= BASE_TROOP_MORALE
  }
  for (const order of game.orders) mergeOrderTroops(order)
  for (const report of game.reports) mergeReportTroops(report)
  if (game.settlement) {
    for (const march of game.settlement.marches) {
      mergeOrderTroops(march.order)
      march.army.troops = mergeLegacyTroops(march.army.troops)
      if (march.army.troopMorale === undefined) march.army = { ...march.army, troopMorale: BASE_TROOP_MORALE }
    }
    mergeReportTroops(game.settlement.report)
  }
  game.homeCityId ??= game.officers[game.factions[game.player].lordId].cityId
  if (game.version < 4) migrateArmyScale(game)
  const entries = game.settlement?.report.entries ??
    ((game.phase === 'won' || game.phase === 'lost') ? game.reports.at(-1)?.entries : undefined) ?? game.planningEntries
  if (game.version < 3) migrateCityStocks(game, entries)
  if (game.version < 4 && game.phase === 'planning') reconcileLegacyOrders(game)
  game.version = VERSION
  return game
}

export async function loadGame(slot = AUTO_SLOT): Promise<GameState | undefined> {
  const existing = await readRecord<SaveRecord | undefined>(store => store.get(slot))
  if (!existing) return undefined
  const { campaignId, revision, version } = existing.game
  const game = migrateSave(existing.game)
  if (slot !== AUTO_SLOT) {
    game.campaignId = newCampaignId()
    if (game.phase === 'settling') await saveGame(game)
  } else if (campaignId === undefined || revision === undefined) {
    // An older automatic checkpoint must acquire an identity before the next settlement write.
    await writeRecords([existing], current => current?.updatedAt === existing.updatedAt &&
      current.game.campaignId === campaignId && current.game.revision === revision && current.game.version === version)
  }
  return game
}

export async function listSaves(): Promise<SaveInfo[]> {
  const all = await readRecord<SaveRecord[]>(store => store.getAll())
  return all.sort((a, b) => b.updatedAt - a.updatedAt).map(info)
}

export async function commitSettlement(before: GameState, after: GameState, requireCurrent = false): Promise<void> {
  const beforeIsPlanning = before.phase === 'planning'
  const writes = [record(after, AUTO_SLOT)]
  if (beforeIsPlanning) writes.push(record(before, RECOVERY_SLOT))
  await writeRecords(writes, current => {
    if (requireCurrent) return current?.game.campaignId === before.campaignId && current.game.phase === before.phase && current.game.revision === before.revision
    if (beforeIsPlanning && (!current || current.game.campaignId !== before.campaignId)) return true
    if (!current) return false
    const saved = current.game
    return saved.campaignId === before.campaignId && saved.phase === before.phase &&
      (beforeIsPlanning ? saved.revision <= before.revision : saved.revision === before.revision)
  })
}
