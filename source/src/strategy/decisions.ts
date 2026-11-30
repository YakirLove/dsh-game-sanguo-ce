import { TACTICS } from "../content/tactics.ts";
import type {
  City, FactionId, GameState, Officer, OrderInput, StrategyApi, Troops, TroopType,
} from "../core/types.ts";
import { BATTALION_SIZE, customaryTroopType, marchCapacity, MAX_MARCH_TROOPS, MIN_MARCH_TROOPS, stationedOfficers } from "../core/model.ts";
import { affordableMarchFood, affordableMarchSize, marchMusterQuote, pricedOrderCost } from "../core/orders.ts";

export type StrategyReadApi = Pick<StrategyApi, "available" | "listOrders" | "effectiveStats" | "previewBattle">;

export const majorFactions: readonly FactionId[] = ["wei", "shu", "wu"];

export const troopCount = (troops?: Troops) => troops ?? 0;

export const availableTroops = (city: City) => Math.min(troopCount(city.troops), city.food * 20);

export const invasionThreshold = (city: City) => Math.max(MIN_MARCH_TROOPS, Math.ceil(availableTroops(city) * 1.5));

export const counterType: Record<TroopType, TroopType> = {
  infantry: "archer", cavalry: "infantry", archer: "cavalry",
};

export function takeTroops(troops: Troops, count: number): Troops {
  return Math.min(troops, count);
}

export function ownCities(game: GameState, faction: FactionId): City[] {
  return Object.values(game.cities).filter(city => city.faction === faction).sort((a, b) => a.index - b.index);
}

export interface Protection {
  leadingCity: boolean;
  threatened: boolean;
  requiredTroops: number;
  baseRetained: number;
  threat?: { cityId: string; troops: number; roundedHalf: number };
  protectedOfficers: Set<string>;
}

export function protection(game: GameState, api: StrategyReadApi, city: City, cities: City[], officers = stationedOfficers(game, city)): Protection {
  const lord = officers.find(officer => officer.role === "lord");
  const leadingCity = Boolean(lord) || cities.length === 1;
  let threat = 0;
  let threatCityId: string | undefined;
  for (const neighborId of city.neighbors) {
    const neighbor = game.cities[neighborId];
    if (!neighbor.faction || neighbor.faction === city.faction || !majorFactions.includes(neighbor.faction)) continue;
    const strength = availableTroops(neighbor);
    if (strength >= MIN_MARCH_TROOPS && strength > threat && stationedOfficers(game, neighbor).length >= 2) {
      threat = strength;
      threatCityId = neighborId;
    }
  }
  const threatened = threat > 0;
  const baseRetained = leadingCity ? 16_000 : threatened ? 8_000 : 3_000;
  const roundedHalf = Math.ceil(Math.min(threat, MAX_MARCH_TROOPS) / (2 * BATTALION_SIZE)) * BATTALION_SIZE;
  const requiredTroops = Math.max(baseRetained, roundedHalf);
  const protectedOfficers = new Set<string>();
  if (lord) protectedOfficers.add(lord.id);
  if (leadingCity || threatened) {
    const guard = officers.slice().sort((a, b) => api.effectiveStats(game, b.id).leadership -
      api.effectiveStats(game, a.id).leadership || a.index - b.index)[0];
    if (guard) protectedOfficers.add(guard.id);
  }
  return { leadingCity, threatened, requiredTroops, baseRetained,
    threat: threatCityId ? { cityId: threatCityId, troops: threat, roundedHalf } : undefined, protectedOfficers };
}

export function departures(game: GameState, api: StrategyReadApi, city: City, guard: Protection): Officer[] {
  const free = api.available(game, city.id);
  if (free.defenderIds.length < 2) return [];
  return free.officerIds.filter(id => !guard.protectedOfficers.has(id)).map(id => game.officers[id]);
}

export function marchLimit(game: GameState, api: StrategyReadApi, city: City, officer: Officer, guard: Protection): number {
  const available = api.available(game, city.id);
  return Math.min(
    Math.max(0, troopCount(available.troops) - guard.requiredTroops),
    marchCapacity(api.effectiveStats(game, officer.id).leadership),
    affordableMarchFood(available.food),
  );
}

export interface MarchPlan {
  order: OrderInput;
  city: City;
  target: City;
  officer: Officer;
  size: number;
  survivors: number;
  leadership: number;
  attackSkill: number;
  empty: boolean;
}

export function planMarch(
  game: GameState, api: StrategyReadApi, city: City, target: City, guard: Protection,
  mode: "autonomy" | "ai",
): MarchPlan[] {
  const available = api.available(game, city.id);
  if (available.gold < 50) return [];
  const defenders = target.faction ? availableTroops(target) : 0;
  const empty = defenders === 0;
  const required = mode === "ai" ? MIN_MARCH_TROOPS : invasionThreshold(target);
  if (required > MAX_MARCH_TROOPS) return [];

  const plans: MarchPlan[] = [];
  for (const officer of departures(game, api, city, guard)) {
    const physicalLimit = marchLimit(game, api, city, officer, guard);
    if (physicalLimit < required) continue;
    const { leadership, might } = api.effectiveStats(game, officer.id);
    const preferred = empty ? "infantry" : counterType[target.troopType];
    const customary = customaryTroopType(city.id);
    const preferredLimit = Math.min(physicalLimit, affordableMarchSize(city.id, preferred, available.gold));
    const choices = [{ troopType: preferred, limit: preferredLimit }];
    if (customary !== preferred && preferredLimit < physicalLimit) choices.push({ troopType: customary, limit: physicalLimit });

    for (const { troopType, limit } of choices) {
      if (limit < required) continue;
      const scoutingForce = 5_000;
      const sizes = empty ? [Math.min(scoutingForce, limit)] : [limit];
      if (mode === "ai" && !empty) {
        for (let size = Math.floor((limit - 1) / scoutingForce) * scoutingForce; size >= scoutingForce; size -= scoutingForce) sizes.unshift(size);
      }
      const matches = sizes.find(size => {
        const order: OrderInput = { type: "march", cityId: city.id, officerId: officer.id, targetCityId: target.id,
          troops: takeTroops(available.troops, size), troopType };
        let battle = empty ? undefined : api.previewBattle(game, order);
        if (battle && mode === "ai" && game.difficulty === "standard") {
          for (const tactic of ["fire", "feint"] as const) {
            if (api.effectiveStats(game, officer.id).intelligence < TACTICS[tactic].intelligence) continue;
            const candidate = { ...order, tactic };
            const cost = pricedOrderCost(candidate, marchMusterQuote(city.id, troopType, size).fee);
            if (cost.gold > available.gold || cost.food > available.food) continue;
            const trial = api.previewBattle(game, candidate);
            if (trial && (trial.winner === "attacker" && battle.winner === "defender" ||
                trial.winner === battle.winner && trial.attackerRemaining > battle.attackerRemaining)) {
              battle = trial;
              order.tactic = tactic;
            }
          }
        }
        const survivors = battle?.attackerRemaining ?? size;
        if ((!empty && battle?.winner !== "attacker") || (mode === "ai" && survivors * 2 < size)) return false;
        plans.push({ order, city, target, officer, size, survivors, leadership, attackSkill: leadership + might, empty });
        return true;
      });
      if (matches !== undefined) break;
    }
  }
  return plans;
}
