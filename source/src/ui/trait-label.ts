import { troopMultiplier } from '../core/battle'
import { officerTrait } from '../content/traits'
import { TACTICS } from '../content/tactics'
import type { BattleResult, OrderType } from '../core/types'
import { escape } from './view'

export function traitBadge(id: string, full = false) {
  const trait = officerTrait(id)
  return trait ? `<small class="officer-trait" title="${escape(trait.detail)}"><b>${trait.name}</b> ${full ? trait.detail : trait.summary}</small>` : ''
}

export function orderTrait(id: string, type: OrderType) {
  const trait = officerTrait(id)
  const relevant: Record<string, OrderType[]> = { wangzuo: ['farm', 'commerce', 'repair', 'recruit'], rende: ['recruit', 'visit', 'pursue', 'recruitPrisoner'], tuntian: ['farm'], jianxiong: ['train'] }
  return trait && relevant[trait.id]?.includes(type) ? traitBadge(id, true) : ''
}

export function battleTraits(battle: BattleResult) {
  const army = battle.attacker
  return `<p class="battle-traits"><b>计策与特技</b> · ${TACTICS[army.tactic ?? 'standard'].name} · ${army.advisorId ? '军师 ' + escape(army.advisorId) : '未派军师'}${(battle.traits ?? []).map(t => `<span title="${escape(t.summary)}">${t.side === 'attacker' ? '攻' : '守'} · ${escape(t.officerId)}「${escape(t.name)}」</span>`).join('')}</p>`
}

export function battleTraitDetails(battle: BattleResult) {
  return (battle.traits ?? []).map(t => {
    const side = t.side === 'attacker' ? '攻' : '守'
    const own = battle[t.side]
    const opponent = t.side === 'attacker' ? battle.defender : battle.attacker
    const effects = []
    if (t.traitId === 'weizhen' && own && opponent && troopMultiplier(own.troopType, opponent.troopType) > 1)
      effects.push('首轮杀伤提高15%，兵种克制倍率提高至1.35。')
    if (t.traitId === 'jianbi') effects.push('城防提高25点（最高100），守军承伤减少8%。')
    if (t.traitId === 'guimou') effects.push('每轮承伤减少8%。')
    if (t.traitId === 'tuxi' && own && opponent && own.troops >= opponent.troops) effects.push('首轮杀伤提高12%。')
    if (t.traitId === 'shensuan' && own && opponent) {
      if (troopMultiplier(own.troopType, opponent.troopType) < 1) effects.push('消除己方兵种劣势。')
      if (t.side === 'attacker' && own.tactic && own.tactic !== 'standard') effects.push('施计时承伤减少5%。')
    }
    const effect = effects.join('') || t.summary
    return `<p>${side} · ${escape(t.officerId)}「${escape(t.name)}」 · ${escape(effect)}</p>`
  }).join('')
}

export function effectiveDefenseText(battle: BattleResult) {
  const active = (side: 'attacker' | 'defender', id: string) =>
    battle.traits?.some(t => t.side === side && t.traitId === id)
  let defense = battle.defense
  const steps: string[] = []
  if (active('defender', 'jianbi')) {
    defense = Math.min(100, defense + 25)
    steps.push(`坚壁提至 ${defense}`)
  }
  if (active('attacker', 'qixi')) {
    defense *= .6
    steps.push(`奇袭按 ${Number(defense.toFixed(2))} 计`)
  }
  if (battle.attacker.tactic === 'fire') {
    defense *= .5
    steps.push(`火攻减半按 ${Number(defense.toFixed(2))} 计`)
  }
  if (active('attacker', 'wanrendi')) steps.push(`万人敌使首轮按 ${Number((defense / 2).toFixed(2))} 计`)
  return steps.length ? '，' + steps.join('，') : ''
}
