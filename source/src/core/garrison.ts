import { totalTroops } from './model.ts'
import type { City, CityId, GarrisonLedger, MonthReport, ReportEntry } from './types.ts'

export function openGarrisonLedgers(cities: City[]): Record<CityId, GarrisonLedger> {
  return Object.fromEntries(cities.map(city => {
    const pending = totalTroops(city.pendingTroops)
    return [city.id, { opening: totalTroops(city.troops), changes: pending ? [{ amount: pending, text: '开月已有待到营部队' }] : [] }]
  }))
}

export function recordGarrison(report: MonthReport, city: CityId, amount: number, text: string, orderId?: string): void {
  if (amount) report.garrisons?.[city]?.changes.push({ amount, text, ...(orderId ? { orderId } : {}) })
}

export function closeGarrisonLedgers(report: MonthReport, cities: City[]): void {
  if (!report.garrisons) return
  for (const city of cities) {
    const ledger = report.garrisons[city.id]
    if (!ledger || ledger.opening === undefined) continue
    const pending = totalTroops(city.pendingTroops)
    recordGarrison(report, city.id, -pending, '战役结束，待到营未并入驻军')
    ledger.closing = totalTroops(city.troops)
    const tracked = ledger.changes.reduce((sum, change) => sum + change.amount, ledger.opening)
    recordGarrison(report, city.id, ledger.closing - tracked, '其他已结算兵力变化，来源未记录')
  }
}

export function reportedRecruitCount(entry: ReportEntry): number | undefined {
  if (entry.type !== 'order' || !entry.orderId) return
  if (entry.activity?.kind === 'levy') return entry.activity.count
  const match = /^征兵 · (?:新兵 \+|新募 )(\d+)(?: 人)?，下月可用/.exec(entry.text)
  return match ? Number(match[1]) : undefined
}

export function garrisonLedger(report: MonthReport, city: CityId): GarrisonLedger | undefined {
  if (report.garrisons?.[city]) return report.garrisons[city]
  const changes = new Map<string, GarrisonLedger['changes'][number]>()
  for (const entry of report.entries) {
    if (entry.cityId !== city) continue
    const recruited = reportedRecruitCount(entry)
    if (recruited !== undefined && entry.orderId) changes.set(entry.orderId, {
      amount: recruited, text: entry.officerId ? `${entry.officerId}征兵` : '本城征兵', orderId: entry.orderId,
    })
    const deserted = entry.maintenance?.deserted
    if (deserted) changes.set('maintenance', { amount: -deserted, text: '缺粮离散' })
  }
  return changes.size ? { changes: [...changes.values()] } : undefined
}
