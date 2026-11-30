import { totalTroops } from '../core/model.ts'
import type { BattleReport, FactionId, GameState, MonthReport, ReportEntry } from '../core/types.ts'

export interface CampaignRoute {
  origin: string
  target: string
  faction: FactionId
  label: string
  status: 'win' | 'loss' | 'arrived' | 'signed' | 'draft'
  battleId?: string
}

interface ReceiptLine extends CampaignRoute {
  officer: string
  result: string
  sequence: number
}

export function campaignReceipt(game: GameState, report: MonthReport) {
  const player = game.player
  const lordId = game.factions[player].lordId
  const targetIds = new Set<string>()
  const manualDepartures = new Map<string, { entry: ReportEntry; target: string; count: number }>()
  const battleEntries = new Map<string, number>()
  const marchOutcomes = new Map<string, { entry: ReportEntry; sequence: number }>()
  report.entries.forEach((entry, sequence) => {
    if (!entry.orderId) return
    if (entry.type === 'battle') battleEntries.set(entry.orderId, sequence)
    if (entry.type !== 'order' || entry.faction !== player || entry.source !== 'manual') return
    const departure = /^出征前往(.+?) · ([0-9]+) 兵/u.exec(entry.text)
    if (departure) {
      manualDepartures.set(entry.orderId, { entry, target: departure[1], count: Number(departure[2]) })
      targetIds.add(departure[1])
    } else if (/^抵达已由友军控制的|^前往.+?取消/u.test(entry.text)) {
      marchOutcomes.set(entry.orderId, { entry, sequence })
    }
  })
  for (const battle of report.battles) {
    const settled = battleEntries.get(battle.id)
    const source = settled === undefined ? undefined : report.entries[settled].source
    if (battle.defenderFaction === player || battle.attackerFaction === player && (source === 'manual' || !source)) targetIds.add(battle.cityId)
  }
  if (!targetIds.size) return undefined
  const lines: ReceiptLine[] = []
  const battles = new Map(report.battles.map(battle => [battle.id, battle]))
  for (const [index, battle] of report.battles.entries()) {
    if (!targetIds.has(battle.cityId)) continue
    const { attacker, defender, attackerFaction, defenderFaction, cityId, originCityId, winner } = battle
    const attacking = attackerFaction === player
    const defending = defenderFaction === player
    const army = defending ? defender : attacker
    const remaining = defending ? battle.defenderRemaining : battle.attackerRemaining
    const losses = army ? Math.max(0, totalTroops(army.troops) - remaining) : 0
    const outcome = winner === 'attacker'
      ? attacking ? battle.rounds.length ? '夺城' : '进驻' : defending ? '失守' : '夺城'
      : attacking ? '未夺城' : defending ? '守住' : '攻城受挫'
    const details = army ? `交战后余 ${remaining.toLocaleString('zh-CN')} 人${losses ? `（损失 ${losses.toLocaleString('zh-CN')}）` : ''}` : '我方无人应战'
    const officer = army?.officerId ?? attacker.officerId
    const retreat = (defending ? battle.retreats.find(item => item.officerId === lordId) : undefined)
      ?? (attacking || defending && defender ? battle.retreats.find(item => item.officerId === officer) : undefined)
    const movement = retreat?.disposition === 'retreat' ? ` · ${retreat.officerId}撤往${retreat.cityId}`
      : retreat?.disposition === 'captive' ? ` · ${retreat.officerId}被俘`
      : retreat?.disposition === 'dead' ? ` · 主公退路已断，${retreat.officerId}战死` : ''
    const loot = battle.loot && battle.owner === player ? ` · 缴获${battle.loot}` : ''
    lines.push({
      origin: originCityId, target: cityId, officer, faction: attackerFaction,
      status: attacking || defending ? battle.owner === player ? 'win' : 'loss' : 'arrived',
      label: defending ? `${defender ? defender.officerId + '守城 · ' : ''}${attacker.officerId}来攻` : attacker.officerId,
      result: `${outcome} · ${details}${movement}${loot}`,
      sequence: battleEntries.get(battle.id) ?? report.entries.length + index, battleId: battle.id,
    })
  }
  for (const [id, { entry, target, count }] of manualDepartures) {
    const outcome = marchOutcomes.get(id)
    if (!outcome || battles.has(id) || !entry.cityId || !entry.officerId) continue
    const arrived = outcome.entry.text.startsWith('抵达')
    const posted = Object.values(report.garrisons ?? {}).reduce((sum, ledger) => sum +
      ledger.changes.filter(change => change.orderId === id && change.amount > 0).reduce((n, change) => n + change.amount, 0), 0)
    const result = arrived ? report.garrisons
      ? `同路援军 · 实际到营 ${posted.toLocaleString('zh-CN')} 人`
      : `同路援军 · 出发 ${count.toLocaleString('zh-CN')} 人`
      : '出征取消'
    lines.push({
      origin: entry.cityId, target, officer: entry.officerId, label: entry.officerId,
      status: arrived ? 'arrived' : 'loss', faction: player, result, sequence: outcome.sequence,
    })
  }
  lines.sort((a, b) => a.sequence - b.sequence)
  if (!lines.length) return undefined

  const lordBattle = report.battles.find(battle => battle.retreats.some(retreat => retreat.officerId === lordId && retreat.disposition === 'dead'))
  const lordCity = game.cities[game.homeCityId]
  const lostRoads = report.battles.filter(battle => battle.defenderFaction === player && battle.winner === 'attacker' &&
    lordCity.neighbors.includes(battle.cityId) && game.cities[battle.cityId].faction !== player)
  const lordCanRetreat = lordCity.neighbors.some(id => game.cities[id].faction === player)
  const blockedBy = !lordBattle && !lordCanRetreat ? lostRoads.at(-1) : undefined
  const retreatNotice = lordBattle
    ? { text: `${lordId}在${lordBattle.cityId}无路可退`, destination: lordBattle.cityId, battle: lordBattle }
    : blockedBy ? { text: `${blockedBy.cityId}失守，${lordId}在${lordCity.id}的相邻退路已断`, destination: lordCity.id, battle: blockedBy } : undefined

  const groups = [...new Set(lines.map(line => line.target))].map(cityId => {
    const battlesHere = report.battles.filter(battle => battle.cityId === cityId)
    const owner = game.cities[cityId].faction
    const captured = battlesHere.findIndex(battle => battle.attackerFaction === player && battle.winner === 'attacker')
    const lostAfterCapture = captured >= 0 && battlesHere.slice(captured + 1)
      .some(battle => battle.defenderFaction === player && battle.winner === 'attacker')
    const sequence = lostAfterCapture ? owner !== player ? '同月先夺后失' : '同月先夺后失，月底夺回' : ''
    return { cityId, owner, sequence, lines: lines.filter(line => line.target === cityId) }
  })
  return { month: report.month, groups, retreatNotice }
}
