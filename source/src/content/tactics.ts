import type { BattleTactic, OrderInput } from '../core/types.ts'
import { officerTrait } from './traits.ts'

export const TACTICS: Record<BattleTactic, { name: string; gold: number; intelligence: number; summary: string }> = {
  standard: { name: '堂堂正阵', gold: 0, intelligence: 0, summary: '按常阵交锋。' },
  fire: { name: '火攻', gold: 80, intelligence: 80, summary: '城防减半，首轮杀伤 +22%，第三轮承伤 +10%。' },
  assault: { name: '强袭破阵', gold: 40, intelligence: 0, summary: '前两轮杀伤 +18%，全程承伤 +15%，军粮 +20%。' },
  feint: { name: '虚实牵制', gold: 50, intelligence: 75, summary: '承伤 -20%，兵种劣势减半，杀伤 -8%。' },
}

export function tacticFee(order: Pick<OrderInput, 'officerId' | 'advisorId' | 'tactic'>) {
  const tactic = order.tactic ?? 'standard'
  const traits = [officerTrait(order.officerId)?.id, officerTrait(order.advisorId)?.id]
  const gold = TACTICS[tactic].gold
  return Math.max(0, (tactic === 'fire' && traits.includes('huoshen') ? gold / 2 : gold) - (traits.includes('guimou') ? 40 : 0))
}
