import { ARMY_SCALE, BASE_TROOP_MORALE, defenderArmy, effectiveStats, makeArmy, supply, troopMoraleMultiplier } from './model.ts'
import { TRAITS } from '../content/traits.ts'
import type { Army, BattleTrait, BattleForecast, BattleResult, GameState, OrderInput, Troops, TroopType } from './types.ts'

const COUNTERS: Record<TroopType, TroopType> = { infantry: 'cavalry', cavalry: 'archer', archer: 'infantry' }

export function troopMultiplier(attacker: TroopType, defender: TroopType): number {
  if (attacker === defender) return 1
  return COUNTERS[attacker] === defender ? 1.25 : 0.8
}

function traitTracker(army: Army | undefined, side: BattleTrait['side']) {
  const active = new Map<string, BattleTrait>()
  const holders = [[army?.officerId, army?.traitId], [army?.advisorId, army?.advisorTraitId]]
  function has(id: string) {
    if (army?.traitId !== id && army?.advisorTraitId !== id) return false
    for (const [officerId, trait] of holders) {
      if (officerId && trait === id && !active.has(officerId)) {
        const { name, summary } = TRAITS[id]
        active.set(officerId, { side, officerId, traitId: id, name, summary })
      }
    }
    return true
  }
  return { has, active }
}
type HasTrait = (id: string) => boolean

function losses(attacker: Army, troops: Troops, defender: Army, defenderTroops: Troops, round: number,
  defense: number, casualtyUnit: number, advancing: boolean, has: HasTrait, enemy: HasTrait): number {
  const { leadership, might, intelligence } = attacker.stats
  const tactic = advancing ? attacker.tactic : undefined
  const enemyTactic = advancing ? undefined : defender.tactic
  let counter = troopMultiplier(attacker.troopType, defender.troopType)
  let damage = 1
  let received = 1
  let morale = attacker.troopMorale ?? BASE_TROOP_MORALE
  if (counter > 1 && has('weizhen')) counter = 1.35
  if (counter < 1) {
    if (has('shensuan')) counter = 1
    else if (tactic === 'feint' || attacker.troopType === 'archer' && has('baibuchuanyang')) counter = .9
  }
  if (round === 1 && has('weizhen')) damage *= 1.15
  if (has('wanrendi')) {
    damage *= 1.10
    if (advancing && round === 1) defense *= .5
  }
  if ((attacker.troops < defender.troops || round === 1) && has('tuxi')) damage *= attacker.troops < defender.troops ? 1.18 : 1.12
  if (attacker.troopType === 'archer' && has('baibuchuanyang')) damage *= 1.16
  if (has('jianxiong')) damage *= 1.08
  if (advancing && has('qixi')) {
    defense *= .6
    if (round === 1) damage *= 1.1
  }
  if (tactic === 'fire') {
    defense *= .5
    if (round === 1) damage *= has('huoshen') ? 1.32 : 1.22
  }
  if (tactic === 'assault' && round <= 2) damage *= 1.18
  if (tactic === 'feint') damage *= .92
  if (morale < 60 && has('yishenshidan')) morale = 60
  if (enemy('yishenshidan')) received *= .88
  if (enemy('jianxiong')) received *= .92
  if (advancing && enemy('jianbi')) received *= .92
  if (enemy('guimou')) received *= .92
  if (enemyTactic && enemyTactic !== 'standard' && enemy('shensuan')) received *= .95
  if (enemyTactic === 'fire' && round === 3) received *= 1.10
  if (enemyTactic === 'assault') received *= 1.15
  if (enemyTactic === 'feint') received *= .8
  const raw = (troops / casualtyUnit) * (100 + leadership + might + intelligence * (has('huoshen') ? 1 : .5)) / 1000 *
    troopMoraleMultiplier(morale) * counter * (1 + (attacker.mount[round - 1] ?? 0)) *
    (1 - defender.armor) * (1 - defense / 500) * damage * received
  return Math.min(defenderTroops, Math.max(1, Math.floor(raw)) * casualtyUnit)
}

export function simulateBattle(attacker: Army, defender: Army | undefined, defense: number, casualtyUnit = 1): BattleResult {
  let attackerRemaining = attacker.troops
  let defenderRemaining = defender?.troops ?? 0
  const rounds: BattleResult['rounds'] = []
  const attack = traitTracker(attacker, 'attacker')
  const guard = traitTracker(defender, 'defender')
  const fort = defenderRemaining && guard.has('jianbi') ? Math.min(100, defense + 25) : defense
  for (let round = 1; defender && round <= 3 && attackerRemaining && defenderRemaining; round++) {
    const defenderLoss = losses(attacker, attackerRemaining, defender, defenderRemaining, round, fort, casualtyUnit, true, attack.has, guard.has)
    const attackerLoss = losses(defender, defenderRemaining, attacker, attackerRemaining, round, 0, casualtyUnit, false, guard.has, attack.has)
    attackerRemaining -= attackerLoss
    defenderRemaining -= defenderLoss
    rounds.push({ round, attackerLoss, defenderLoss, attackerTroops: attackerRemaining, defenderTroops: defenderRemaining,
      attackerRemaining, defenderRemaining })
  }
  return {
    winner: attackerRemaining > defenderRemaining ? 'attacker' : 'defender',
    attacker: { ...attacker, traits: [...attack.active.values()] }, defender: defender && { ...defender, traits: [...guard.active.values()] },
    traits: [...attack.active.values(), ...guard.active.values()], defense, attackerTroops: attackerRemaining, defenderTroops: defenderRemaining,
    attackerRemaining, defenderRemaining, rounds,
  }
}

// Locked legacy orders retain the result of their original integer casualty rounding.
export function resumeLegacyBattle(attacker: Army, defender: Army | undefined, defense: number): BattleResult {
  return simulateBattle(attacker, defender, defense, ARMY_SCALE)
}

export function marchArrivalOrder(game: GameState, a: OrderInput, b: OrderInput) {
  const rank = (order: OrderInput) => game.officers[order.officerId] ? effectiveStats(game, order.officerId).leadership : -1
  return rank(b) - rank(a) || (game.officers[a.officerId]?.index ?? Infinity) - (game.officers[b.officerId]?.index ?? Infinity)
}

// All waves in this projection belong to one faction. Other factions' plans are private.
export function forecastMarches(game: GameState, targetId: string, waves: readonly OrderInput[]) {
  const results = new Map<OrderInput, BattleForecast>()
  const city = game.cities[targetId]
  if (!city) return results
  let owner = city.faction
  let defense = city.defense
  let defender = defenderArmy(game, city, game.phase === 'planning' ? supply(city).troops : city.troops)
  for (const order of waves.slice().sort((a, b) => marchArrivalOrder(game, a, b))) {
    const origin = game.cities[order.cityId]
    if (!origin?.faction || !order.troops || !Number.isSafeInteger(order.troops) || order.troops < 0 ||
        !order.troopType || !game.officers[order.officerId]) continue
    const army = makeArmy(game, order.officerId, order.troops, order.troopType, origin.troopMorale, order)
    const reinforcement = owner === origin.faction
    const result = simulateBattle(army, reinforcement ? undefined : defender, defense)
    results.set(order, reinforcement ? { ...result, reinforcement: true } : result)
    if (reinforcement) continue
    if (result.rounds.length) defense = Math.max(0, defense - 10)
    if (result.winner === 'attacker') {
      owner = origin.faction
      defender = makeArmy(game, order.officerId, result.attackerRemaining, army.troopType, army.troopMorale ?? BASE_TROOP_MORALE)
    } else {
      defender = defender && result.defenderRemaining ? { ...defender, troops: result.defenderRemaining } : undefined
    }
  }
  return results
}

export function previewBattle(game: GameState, order: OrderInput, replaceId?: string): BattleForecast | undefined {
  if (order.type !== 'march' || !order.targetCityId || !game.officers[order.officerId]) return
  const faction = game.cities[order.cityId]?.faction
  const waves = game.phase === 'planning' ? game.orders.filter(planned => planned.faction === faction && planned.type === 'march' &&
    planned.targetCityId === order.targetCityId && planned.id !== replaceId && planned.officerId !== order.officerId) : []
  return forecastMarches(game, order.targetCityId, [...waves, order]).get(order)
}
