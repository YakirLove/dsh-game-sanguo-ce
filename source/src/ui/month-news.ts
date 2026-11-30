import { reportedRecruitCount } from '../core/garrison.ts'
import type { BattleReport, CityId, FactionActivity, FactionId, GameState, MonthReport, ReportEntry } from '../core/types.ts'

interface MonthNews {
  kind: 'fall' | 'capture' | 'defense' | 'occupation' | FactionActivity['kind']
  faction: FactionId
  cityId?: CityId
  battleId?: string
  playerDefense?: true
  count?: number
  text: string
}

export const newsLabels: Record<MonthNews['kind'], string> = {
  fall: '覆灭', capture: '攻城', defense: '守城', occupation: '进驻', reinforce: '出征',
  join: '招贤', levy: '征兵', train: '练兵', repair: '城防', farm: '开垦', commerce: '兴商',
}
const importance: Record<MonthNews['kind'], number> = {
  fall: 9, capture: 8, defense: 7, occupation: 6, reinforce: 5, join: 4, levy: 3, repair: 2, train: 1, farm: 0, commerce: 0,
}
const quantity = new Intl.NumberFormat('zh-CN')

// Older reports saved the outcome as text. Read successful results only, never plans or mere search progress.
function legacyActivity(entry: ReportEntry, report: MonthReport): FactionActivity | undefined {
  const text = entry.text
  if (entry.type === 'personnel') {
    const visit = /^(?:寻访|追访) · .*?延揽(.+?)入仕，/.exec(text)
    if (visit) return { kind: 'join', person: visit[1], method: 'visit' }
    const surrender = /^招降 · (.+?)归降，/.exec(text)
    if (surrender) return { kind: 'join', person: surrender[1], method: 'surrender' }
    const local = /^征辟守将 · (.+?)入册，/.exec(text)
    if (local) return { kind: 'join', person: local[1], method: 'local' }
  }
  if (entry.type !== 'order') return
  const levy = reportedRecruitCount(entry)
  if (levy !== undefined) return { kind: 'levy', count: levy }
  const training = /^训练 · 驻军 \d+ 人操练，军心 (\d+)→(\d+)/.exec(text)
  if (training) return { kind: 'train', before: Number(training[1]), after: Number(training[2]) }
  const development = /^(修城|开垦|兴商) · (?:城防 )?(\d+)→(\d+)/.exec(text)
  if (development) return { kind: development[1] === '修城' ? 'repair' : development[1] === '开垦' ? 'farm' : 'commerce',
    before: Number(development[2]), after: Number(development[3]) }
  if (text.startsWith('抵达已由友军控制的')) {
    const departure = report.entries.find(row => row.orderId === entry.orderId && row.text.startsWith('出征前往'))
    const route = departure && /^出征前往(.+?) · (\d+) 兵/.exec(departure.text)
    if (route) return { kind: 'reinforce', target: route[1], count: Number(route[2]) }
  }
}

function localNews(entry: ReportEntry, report: MonthReport, game: Pick<GameState, 'player' | 'factions'>): MonthNews | undefined {
  const { faction, cityId, officerId } = entry
  if (!faction || faction === game.player || !cityId || !officerId || !entry.orderId ||
      (entry.source && entry.source !== 'ai')) return
  const activity = entry.activity ?? legacyActivity(entry, report)
  if (!activity) return
  const actor = `${game.factions[faction].name}军${officerId}`
  const base = { kind: activity.kind, cityId, faction }
  switch (activity.kind) {
    case 'levy': return activity.count > 0 ? { ...base, count: activity.count, text: `${actor}在${cityId}征得 ${quantity.format(activity.count)} 名新兵。` } : undefined
    case 'join': {
      const verb = { visit: '招揽', surrender: '招降', local: '征辟' }[activity.method]
      return { ...base, text: `${actor}在${cityId}${verb}了${activity.person}。` }
    }
    case 'reinforce': return { ...base, text: `${actor}从${cityId}率 ${quantity.format(activity.count)} 人出征，抵达时${activity.target}已由友军占领。` }
    default: {
      if (activity.after <= activity.before) return
      const action = { train: '操练驻军，军心', repair: '修缮城墙，城防', farm: '开垦农田，农业', commerce: '兴办商市，商业' }[activity.kind]
      return { ...base, text: `${actor}在${cityId}${action}由 ${activity.before} 升至 ${activity.after}。` }
    }
  }
}

export function collectMonthNews(report: MonthReport, game: Pick<GameState, 'player' | 'factions'>, scope: 'brief' | 'all' = 'brief'): MonthNews[] {
  const { player, factions } = game
  const battles = new Map(report.battles.map(battle => [battle.id, battle]))
  const falls = new Map<string, string>()
  const candidates: MonthNews[] = []
  const fallenFactions = new Set<FactionId>()
  let latestBattle: BattleReport | undefined
  for (const entry of report.entries) {
    if (entry.type === 'battle' && entry.orderId) latestBattle = battles.get(entry.orderId)
    if (entry.type !== 'politics' || !entry.faction || entry.faction === player || fallenFactions.has(entry.faction)) continue
    const faction = factions[entry.faction]
    const [outcome, reason] = entry.text.split(' · ')
    const death = `${faction.lordId}战死`
    if (outcome !== `${faction.name}灭亡` || (reason !== death && reason !== '城池清零')) continue
    fallenFactions.add(entry.faction)

    // Settlement records a faction's fall immediately after the battle that caused it.
    const defeated = latestBattle?.winner === 'attacker' ? latestBattle.defenderFaction : latestBattle?.attackerFaction
    const cause = defeated === entry.faction ? latestBattle : undefined
    const ending = `${faction.name}势力覆灭`
    const text = reason === death ? `${death}，${ending}` : ending
    if (cause) {
      if (cause.attackerFaction !== player) falls.set(cause.id, text)
    } else {
      const place = entry.cityId && reason === death ? `在${entry.cityId}` : ''
      const summary = reason === death ? `${faction.lordId}${place}战死，${ending}` : `${faction.lordId}已无城可守，${ending}`
      candidates.push({ kind: 'fall', faction: entry.faction, cityId: entry.cityId, text: `${summary}。` })
    }
  }

  for (const battle of report.battles) {
    if (battle.attackerFaction === player) continue
    const { id: battleId, cityId, attacker, attackerFaction, defender, defenderFaction, winner, owner } = battle
    const playerDefense = defenderFaction === player
    const attackingGeneral = `${factions[attackerFaction].name}军${attacker.officerId}`
    const sortie = `${attackingGeneral}从${battle.originCityId}率 ${quantity.format(attacker.troops)} 人出征`
    const defendingArmy = playerDefense ? '我方' : defenderFaction && `${factions[defenderFaction].name}军`
    const defendingGeneral = defendingArmy && defender ? `${defendingArmy}${defender.officerId}` : undefined
    let result: Pick<MonthNews, 'kind' | 'text'> | undefined
    if (winner === 'attacker' && owner === attackerFaction) {
      result = defendingGeneral ? { kind: 'capture', text: `${sortie}，攻陷${cityId}，${defendingGeneral}失守` }
        : defendingArmy ? { kind: 'capture', text: `${sortie}，夺取${defendingArmy}无人应战的${cityId}` }
          : { kind: 'occupation', text: `${sortie}，进驻白城${cityId}` }
    } else if (winner === 'defender' && owner === defenderFaction && defendingGeneral && battle.rounds.length) {
      result = { kind: 'defense', text: `${sortie}攻打${cityId}，${defendingGeneral}守住城池` }
    }
    if (!result) continue
    const fall = falls.get(battleId)
    candidates.push({
      kind: fall ? 'fall' : result.kind, faction: attackerFaction, cityId, battleId,
      ...(playerDefense ? { playerDefense: true } : {}),
      text: `${result.text}${fall ? `。${fall}` : ''}。`,
    })
  }

  // When a city changes hands twice, show the later battle first. The archive retains both.
  candidates.reverse()
  for (const entry of report.entries) {
    const event = localNews(entry, report, game)
    if (event) candidates.push(event)
  }
  candidates.sort((a, b) => Number(!!b.playerDefense) - Number(!!a.playerDefense) ||
    importance[b.kind] - importance[a.kind] || (b.count ?? 0) - (a.count ?? 0))
  if (scope === 'all') return candidates

  // A single faction's levies should not crowd the other factions out of the bulletin.
  const brief: MonthNews[] = []
  const seen = new Set<string>()
  const hasMajorActivity = candidates.length > 0 && importance[candidates[0].kind] >= importance.levy
  const garrisonNews = candidates[0]?.kind === 'levy' ? candidates.filter(event => event.kind === 'train' || event.kind === 'repair') : []
  for (const event of candidates) {
    if (hasMajorActivity && importance[event.kind] < importance.levy) break
    const key = (event.battleId || event.kind === 'fall') ? `battle:${event.cityId ?? event.faction}` : `${event.kind}:${event.faction}`
    if (seen.has(key)) continue
    seen.add(key)
    brief.push(event)
    if (brief.length === (garrisonNews.length ? 2 : 3)) break
  }
  if (garrisonNews.length) {
    brief.push(garrisonNews.find(event => !brief.some(selected => selected.faction === event.faction)) ?? garrisonNews[0])
  }
  return brief
}
