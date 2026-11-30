import { totalTroops } from '../core/model.ts'
import type { BattleResult } from '../core/types.ts'

export function firstForceLeadChange(battle: BattleResult | undefined, frame: number) {
  if (!battle?.defender || frame < 1 || frame > battle.rounds.length) return
  let lastLeader = Math.sign(totalTroops(battle.attacker.troops) - totalTroops(battle.defender.troops))
  for (let index = 0; index < frame; index++) {
    const round = battle.rounds[index]
    const margin = round.attackerRemaining - round.defenderRemaining
    const leader = Math.sign(margin)
    if (!leader) continue
    if (lastLeader && lastLeader !== leader) {
      if (index !== frame - 1) return
      const leadingArmy = leader > 0 ? battle.attacker : battle.defender
      const otherArmy = leader > 0 ? battle.defender : battle.attacker
      return { leadingArmy, otherArmy, margin: Math.abs(margin) }
    }
    lastLeader = leader
  }
}
