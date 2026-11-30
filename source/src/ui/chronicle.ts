import { buildCampaignTimeline } from '../core/territory.ts'
import { totalTroops } from '../core/model.ts'
import type { BattleReport, GameState, MonthReport, TerritorySnapshot } from '../core/types.ts'

interface ChronicleEvidence {
  month: MonthReport
  category: 'politics' | 'battle' | 'economy'
  battle?: BattleReport
}

function cityHistory(reports: MonthReport[], final: { month: MonthReport; battle: BattleReport }, since?: number) {
  const city = final.battle.cityId
  if (final.battle.defender) return
  let turnedWhite: (ChronicleEvidence & { fall: string; cause: string; location?: string }) | undefined
  let lastForce: (ChronicleEvidence & { description: string }) | undefined
  let firstUnguarded: ChronicleEvidence | undefined
  let desertion: (ChronicleEvidence & { count: number }) | undefined

  const noteForce = (evidence: NonNullable<typeof lastForce>) => {
    lastForce = evidence
    firstUnguarded = undefined
  }
  for (const month of reports) {
    if (since !== undefined && month.month < since) continue
    for (const entry of month.entries) {
      if (entry.type === 'politics') {
        const [fall, cause, places] = entry.text.split(' · ')
        const towns = places?.match(/^(.+)变为白城$/)?.[1].split('、')
        if (!fall.endsWith('灭亡') || !cause || !towns?.includes(city)) continue
        const lord = cause.match(/^(.+)战死$/)?.[1]
        const battle = lord ? month.battles.find(item => item.retreats.some(person => person.officerId === lord && person.disposition === 'dead')) : undefined
        turnedWhite = { month, category: 'politics', battle, fall, cause, location: battle?.cityId }
      } else if (entry.type === 'economy' && entry.cityId === city) {
        const prior = /^驻军月供 (\d+) 粮(?:，缺粮离散 (\d+) 人)?$/.exec(entry.text)
        const grain = entry.maintenance?.grain ?? Number(prior?.[1] ?? 0)
        const deserted = entry.maintenance?.deserted ?? Number(prior?.[2] ?? 0)
        if (grain > 0) noteForce({ month, category: 'economy', description: `${city}仍有驻军月供记录` })
        else if (deserted > 0) desertion = { month, category: 'economy', count: deserted }
      }
    }
    for (const battle of month.battles) {
      if (battle.originCityId === city && totalTroops(battle.attacker.troops) > 0) {
        noteForce({ month, category: 'battle', battle, description: `${battle.attacker.officerId}从${city}率兵出征` })
      }
      if (battle.cityId !== city) continue
      if (battle.defender && totalTroops(battle.defender.troops) > 0) {
        noteForce({ month, category: 'battle', battle, description: `${battle.defender.officerId}率军在${city}应战` })
      } else if (!battle.defender && !firstUnguarded) firstUnguarded = { month, category: 'battle', battle }
    }
  }
  if (turnedWhite && (!lastForce || turnedWhite.month.month >= lastForce.month.month)) return { kind: 'white', ...turnedWhite } as const
  if (desertion && (!lastForce || desertion.month.month > lastForce.month.month)) return { kind: 'deserted', ...desertion } as const
  if (lastForce && firstUnguarded) return { kind: 'observed', lastForce, firstUnguarded } as const
}

export function campaignChronicle(game: Pick<GameState, 'player' | 'reports'>) {
  const finalMonth = game.reports.at(-1)
  const finalCapture = finalMonth?.battles.findLast(battle => battle.owner === game.player && battle.winner === 'attacker')
  const final = finalCapture && finalMonth ? { month: finalMonth, battle: finalCapture } : undefined
  let merit: { month: MonthReport; battle: BattleReport; officerId: string; opponent: string; enemies: number; retreatTo?: string } | undefined
  let meritPriority = -1
  for (const month of game.reports) {
    for (const battle of month.battles) {
      if (battle.owner !== game.player || !battle.rounds.length || !battle.defender) continue
      const attacked = battle.winner === 'attacker'
      const winner = attacked ? battle.attacker : battle.defender
      const opponent = attacked ? battle.defender : battle.attacker
      const enemies = totalTroops(opponent.troops)
      const priority = battle === finalCapture ? 0 : winner.officerId === finalCapture?.attacker.officerId ? 1 : 2
      if (!merit || priority > meritPriority || (priority === meritPriority && enemies > merit.enemies)) {
        const retreat = battle.retreats.find(entry => entry.officerId === opponent.officerId && entry.disposition === 'retreat')
        merit = { month, battle, officerId: winner.officerId, opponent: opponent.officerId, enemies, retreatTo: retreat?.cityId }
        meritPriority = priority
      }
    }
  }
  let linkedMonths: number | undefined
  if (merit?.retreatTo && final && merit.retreatTo === final.battle.cityId) {
    const months = final.month.month - merit.month.month
    const laterThatMonth = merit.month === final.month && final.month.battles.indexOf(merit.battle) < final.month.battles.indexOf(final.battle)
    if (months > 0 || laterThatMonth) linkedMonths = months
  }
  const history = final && cityHistory(game.reports, final, linkedMonths !== undefined ? merit?.month.month : undefined)
  return { merit, final, linkedMonths, history }
}

export { buildCampaignTimeline }

interface Annal {
  title: string
  detail: string
  frame: TerritorySnapshot
  reportMonth?: number
  battleId?: string
}
export function campaignAnnals(game: GameState) {
  const frames = buildCampaignTimeline(game)
  const first = frames[0], last = frames.at(-1)!
  const count = (frame: TerritorySnapshot) => Object.values(frame.owners).filter(owner => owner === game.player).length
  const peak = frames.reduce((best, frame) => count(frame) > count(best) ? frame : best, first)
  const byMonth = new Map(frames.map(frame => [frame.month, frame]))
  const events: Annal[] = [{ title: '起兵', detail: `${count(first)} 城起兵`, frame: first, reportMonth: game.reports[0]?.month }]
  const merits = new Map<string, { officerId: string; wins: number; kills: number }>()
  let wins = 0, losses = 0, captures = 0
  let decisive: Annal | undefined, largest = -1, finalBattle: Annal | undefined
  const falls: Annal[] = []
  for (const report of game.reports) {
    const frame = byMonth.get(report.month + 1)
    if (!frame) continue
    const source = { frame, reportMonth: report.month }
    for (const battle of report.battles) {
      const attack = battle.attackerFaction === game.player
      if (!attack && battle.defenderFaction !== game.player) continue
      const event = { ...source, battleId: battle.id, detail: `${battle.attacker.officerId}攻${battle.cityId}` }
      if (report === game.reports.at(-1)) finalBattle = { ...event, title: '终局之战' }
      if (attack && battle.winner === 'attacker') {
        captures++
        if (captures === 1) events.push({ ...event, title: '首夺城池' })
      }
      if (!battle.rounds.length) continue
      if (battle.owner !== game.player) { losses++; continue }
      wins++
      const army = attack ? battle.attacker : battle.defender
      if (!army) continue
      const kills = battle.rounds.reduce((sum, r) => sum + (attack ? r.defenderLoss : r.attackerLoss), 0)
      for (const id of new Set([army.officerId, army.advisorId])) {
        if (!id) continue
        const merit = merits.get(id) ?? { officerId: id, wins: 0, kills: 0 }
        merit.wins++; merit.kills += kills
        merits.set(id, merit)
      }
      if (kills > largest) {
        largest = kills
        decisive = { ...event, title: '大捷', detail: `${army.officerId}${attack ? '取' : '守'}${battle.cityId}，歼敌 ${kills.toLocaleString('zh-CN')} 人` }
      }
    }
    for (const entry of report.entries) {
      if (entry.type === 'politics' && entry.text.includes('灭亡 ·')) falls.push({ ...source, title: '势力灭亡', detail: entry.text.split(' · ').slice(0, 2).join(' · ') })
    }
  }
  if (peak.month > 0 && peak.month !== last.month) {
    events.push({ title: '领土峰值', detail: `辖城 ${count(peak)} 座`, frame: peak, reportMonth: peak.month - 1 })
  }
  events.push(...falls.slice(-3))
  if (decisive) events.push(decisive)
  if (game.phase === 'won' || game.phase === 'lost') events.push(finalBattle ?? { title: '终局', detail: game.phase === 'won' ? '天下一统' : '大业未成', frame: last, reportMonth: game.reports.at(-1)?.month })
  return { months: game.reports.length, startCities: count(first), peakCities: count(peak), peak, endCities: count(last),
    wins, losses, captures, merit: [...merits.values()].sort((a,b) => b.wins - a.wins || b.kills - a.kills)[0],
    events: events.sort((a,b) => a.frame.month - b.frame.month) }
}
