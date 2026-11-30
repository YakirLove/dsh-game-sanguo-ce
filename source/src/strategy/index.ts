import { BOOK_DEFS, ITEM_DEFS } from "../content/index.ts";
import { cityLimits } from "../content/city-ranks.ts";
import { previewBattle } from "../core/battle.ts";
import { customaryTroopType, effectiveStats, foodIncome, getPersonnelCandidates, pursuitProgress, isTravelOrder, marchCapacity, MAX_MARCH_TROOPS, MAX_TRANSFER_TROOPS, RECRUIT_STEP, recruitCapacity, scaleMilitaryReadiness, stationedOfficers } from "../core/model.ts";
import { affordableMarchFood, affordableMarchSize, affordableRecruitment, affordableTransferFood, available, listOrders, marchFood, marchMusterQuote, receivingRoom } from "../core/orders.ts";
import type { Autonomy, City, FactionId, GameState, MonthReport, MilitaryReadinessSnapshot, Officer, OrderInput, OrderType, Stat, StrategyApi } from "../core/types.ts";
import {
  availableTroops, counterType, departures, invasionThreshold, majorFactions, ownCities,
  planMarch, protection, takeTroops, troopCount,
} from "./decisions.ts";
import type { MarchPlan, Protection, StrategyReadApi } from "./decisions.ts";

type CityPolicy = Autonomy | "ai";

function grantInventory(game: GameState, factionId: FactionId, api: StrategyApi) {
  const faction = game.factions[factionId];
  const officers = Object.values(game.officers).filter(officer =>
    officer.faction === factionId && officer.status === "free" && officer.availableMonth <= game.month)
    .sort((a, b) => a.index - b.index);
  for (const item of ITEM_DEFS) {
    for (let count = faction.items[item.id] ?? 0; count > 0; count--) {
      const candidates = officers.filter(officer => !officer.equipment[item.slot]);
      if (!candidates.length) break;
      const recipient = candidates[api.random(game, candidates.length) - 1];
      if (!api.equipItem(game, recipient.id, item.id).ok) break;
      api.log({ type: "item", text: `${recipient.id}获赏${item.id}`, faction: factionId, officerId: recipient.id });
    }
  }
  for (const book of BOOK_DEFS) {
    for (let count = faction.books[book.id] ?? 0; count > 0; count--) {
      const candidates = officers.map(officer => {
        const growth = book.stats.filter(stat => officer.cultivation[stat] < 10);
        return { officer, growth: growth.length, aptitude: growth.reduce((sum, stat) => sum + officer.stats[stat], 0) };
      });
      const best = candidates.sort((a, b) => b.growth - a.growth || b.aptitude - a.aptitude || a.officer.index - b.officer.index)[0];
      if (!best?.growth || !api.useBook(game, best.officer.id, book.id).ok) break;
      api.log({ type: "item", text: `${best.officer.id}使用${book.id}`, faction: factionId, officerId: best.officer.id });
    }
  }
}

function getTarget(game: GameState, city: City): City | undefined {
  if (city.autonomy !== "military" || !city.targetCityId || !city.neighbors.includes(city.targetCityId)) return;
  const target = game.cities[city.targetCityId];
  if (target.faction !== city.faction) return target;
}

function prioritizeMarches(a: MarchPlan, b: MarchPlan, lastCities: Set<string>): number {
  const rank = (plan: MarchPlan) => lastCities.has(plan.target.id) ? 0 : plan.empty ? 1 : 2;
  return rank(a) - rank(b) || Number(b.empty) - Number(a.empty) || (
    a.empty && b.empty ? b.size - a.size || b.attackSkill - a.attackSkill : a.size - b.size || b.survivors - a.survivors
  ) || a.target.index - b.target.index || a.city.index - b.city.index || a.officer.index - b.officer.index;
}

function commonSupport(game: GameState, api: StrategyApi, playable: boolean, cities: City[], sources: City[], destinations = cities, urgentFront = false) {
  const ranked = destinations.map(city => ({ city, guard: protection(game, api, city, cities) }));
  const choices = [];
  for (const { city, guard } of ranked) {
    const free = api.available(game, city.id);
    const incoming = incomingOrders(game, api, city);
    const incomingTroops = incoming.reduce((count, order) => count + troopCount(order.troops), troopCount(city.pendingTroops));
    const shortage = Math.max(0, guard.requiredTroops - troopCount(free.troops) - incomingTroops);
    const goldNeed = free.gold < 100 ? 200 - free.gold : 0;
    const nextMaintenance = Math.ceil((free.troops + incomingTroops) / 20);
    const grainGap = Math.max(0, nextMaintenance - free.food - foodIncome(city, game));
    const frontier = city.neighbors.some(id => game.cities[id].faction !== city.faction);
    const hungryFront = frontier && (grainGap > 0 || free.food < 1_000);
    if (urgentFront && !hungryFront && !(guard.threatened && shortage > 0)) continue;
    const foodNeed = Math.max(free.food < 1_000 ? 2_000 - free.food : 0, urgentFront ? grainGap : 0);
    const room = receivingRoom(game, city.id);
    const foodSupported = game.difficulty === "standard" && city.faction !== game.player
      ? Math.max(0, (free.food + foodIncome(city, game)) * 20 - free.troops - incomingTroops) : Infinity;
    const wantsOfficer = playable && free.defenderIds.length === 1 && frontier && !incoming.length;
    if (!shortage && !goldNeed && !foodNeed && !wantsOfficer) continue;
    for (const source of sources) {
      if (!city.neighbors.includes(source.id)) continue;
      const sourceGuard = protection(game, api, source, cities);
      const donor = api.available(game, source.id);
      const surplus = troopCount(donor.troops) - sourceGuard.requiredTroops;
      const officers = departures(game, api, source, sourceGuard);
      for (const officer of officers) {
        const size = Math.min(shortage, Math.max(0, surplus), MAX_TRANSFER_TROOPS, affordableTransferFood(donor.food), room.troops, foodSupported);
        const gold = Math.max(0, Math.min(goldNeed, donor.gold - 210, room.gold));
        const food = Math.max(0, Math.min(foodNeed, donor.food - 2_000, room.food));
        const transfer = !(urgentFront && foodNeed && food) && (size > 0 || (!gold && !food && wantsOfficer && !shortage && surplus >= 0));
        if (!transfer && !gold && !food) continue;
        if (!transfer && (donor.gold < 210 || donor.food < 2_000)) continue;
        const order: OrderInput = transfer
          ? { type: "transfer", cityId: source.id, targetCityId: city.id, officerId: officer.id, troops: takeTroops(donor.troops, size) }
          : { type: "transport", cityId: source.id, targetCityId: city.id, officerId: officer.id, gold, food };
        if (!api.previewOrder(game, order).ok) continue;
        choices.push({ order, city, source, officer, size: transfer ? size : 0, gold, food, guard, shortage,
          leadership: api.effectiveStats(game, officer.id).leadership });
      }
    }
  }
  const priority = (guard: Protection) => guard.leadingCity ? 0 : guard.threatened ? 1 : 2;
  const best = choices.sort((a, b) => priority(a.guard) - priority(b.guard) || Number(b.shortage > 0) - Number(a.shortage > 0) ||
    b.size - a.size || b.food - a.food || b.gold - a.gold || b.leadership - a.leadership ||
    a.city.index - b.city.index || a.source.index - b.source.index || a.officer.index - b.officer.index)[0];
  return best ? api.issueOrder(game, best.order).ok : false;
}

// Move at most one army one friendly road closer to a front each month.
function advanceReserves(game: GameState, api: StrategyApi, cities: City[]): boolean {
  const frontier = cities.filter(city => city.neighbors.some(id => game.cities[id].faction !== city.faction));
  const distance = new Map(frontier.map(city => [city.id, 0]));
  const queue = [...frontier];
  for (const city of queue) {
    for (const id of city.neighbors) {
      if (game.cities[id].faction !== city.faction || distance.has(id)) continue;
      distance.set(id, distance.get(city.id)! + 1);
      queue.push(game.cities[id]);
    }
  }
  const moves = [];
  for (const source of cities) {
    const steps = distance.get(source.id);
    if (!steps) continue;
    const stock = api.available(game, source.id);
    const guard = protection(game, api, source, cities);
    const officer = departures(game, api, source, guard).sort((a, b) =>
      api.effectiveStats(game, b.id).leadership - api.effectiveStats(game, a.id).leadership || a.index - b.index)[0];
    if (!officer || stock.gold < 10) continue;
    for (const id of source.neighbors) {
      if (distance.get(id) !== steps - 1) continue;
      const destination = game.cities[id];
      const target = protection(game, api, destination, cities).requiredTroops + MAX_MARCH_TROOPS;
      const supplies = api.available(game, id);
      const sustainable = (supplies.food + foodIncome(destination, game)) * 20;
      const troops = Math.min(stock.troops - guard.requiredTroops, MAX_TRANSFER_TROOPS, affordableTransferFood(stock.food),
        receivingRoom(game, id).troops, Math.min(target, sustainable) - supplies.troops - destination.pendingTroops);
      if (troops < 1_000) continue;
      const order: OrderInput = { type: "transfer", cityId: source.id, targetCityId: id, officerId: officer.id, troops };
      if (api.previewOrder(game, order, undefined, false).ok) moves.push({ order, steps, troops, destination, source });
    }
  }
  const best = moves.sort((a, b) => a.steps - b.steps || b.troops - a.troops || a.destination.index - b.destination.index || a.source.index - b.source.index)[0];
  return best ? api.issueOrder(game, best.order).ok : false;
}

function incomingOrders(game: GameState, api: StrategyReadApi, city: City) {
  return api.listOrders(game).filter(order =>
    (order.type === "transfer" || order.type === "transport" || order.type === "summon") && order.targetCityId === city.id && order.faction === city.faction);
}

function prioritySupport(game: GameState, api: StrategyApi, cities: City[], delegated: City[]): boolean {
  const proposals = [];
  for (const city of delegated) {
    const target = getTarget(game, city);
    const stationed = stationedOfficers(game, city);
    if (!target || stationed.length !== 1 || incomingOrders(game, api, city).length) continue;
    const need = invasionThreshold(target);
    if (need > MAX_MARCH_TROOPS) continue;
    const stock = api.available(game, city.id);
    const enemyTroops = availableTroops(target);
    for (const source of delegated) {
      if (!source.neighbors.includes(city.id)) continue;
      const guard = protection(game, api, source, cities);
      const available = departures(game, api, source, guard);
      const sourceTarget = getTarget(game, source);
      const sourceRequirement = sourceTarget && invasionThreshold(sourceTarget);
      // Keep the only viable commander for a donor's existing objective.
      const sourceLeaders = sourceRequirement ? available.filter(officer =>
        marchCapacity(api.effectiveStats(game, officer.id).leadership) >= sourceRequirement) : [];
      for (const officer of available) {
        if (sourceTarget && (stationedOfficers(game, source).length < 3 || sourceLeaders.length === 1 && sourceLeaders[0].id === officer.id)) continue;
        const prospective = [...stationed, officer];
        const destinationGuard = protection(game, api, city, cities, prospective);
        if (destinationGuard.requiredTroops + need > cityLimits(city.id).troops) continue;
        const remaining = troopCount(stock.troops) - destinationGuard.requiredTroops;
        const candidates = prospective.filter(person => !destinationGuard.protectedOfficers.has(person.id) &&
          marchCapacity(api.effectiveStats(game, person.id).leadership) >= need);
        if (!candidates.length) continue;
        const readyToAttack = stock.gold >= 50 && candidates.some(leader => {
          const maximum = Math.min(remaining, affordableMarchFood(stock.food), marchCapacity(api.effectiveStats(game, leader.id).leadership));
          if (maximum < need) return false;
          if (!enemyTroops) return true;
          const preferred = counterType[target.troopType];
          const customary = customaryTroopType(city.id);
          return [...new Set([preferred, customary])].some(troopType => {
            const affordable = Math.min(maximum, affordableMarchSize(city.id, troopType, stock.gold));
            return affordable >= need && api.previewBattle(game, { type: "march", cityId: city.id, officerId: leader.id,
              targetCityId: target.id, troops: takeTroops(stock.troops, affordable), troopType })?.winner === "attacker";
          });
        });
        const order: OrderInput = { type: "transfer", cityId: source.id, targetCityId: city.id, officerId: officer.id };
        if (!api.previewOrder(game, order).ok) continue;
        proposals.push({ order, readyToAttack, shortage: Math.max(0, need - remaining), city, source, officer,
          leadership: api.effectiveStats(game, officer.id).leadership });
      }
    }
  }
  const best = proposals.sort((a, b) => Number(b.readyToAttack) - Number(a.readyToAttack) || a.shortage - b.shortage ||
    a.city.index - b.city.index || b.leadership - a.leadership || a.officer.index - b.officer.index ||
    a.source.index - b.source.index)[0];
  return best ? api.issueOrder(game, best.order).ok : false;
}

function cityOrders(game: GameState, api: StrategyApi, city: City, cities: City[], policy: CityPolicy) {
  if (!city.faction) return;
  const factionId = city.faction;
  const guard = protection(game, api, city, cities);
  const assigned = () => api.listOrders(game, city.id);
  const available = () => api.available(game, city.id);
  const hasOrder = (...types: OrderType[]) => assigned().some(order => types.includes(order.type));
  const isForeignNeighbor = city.neighbors.some(id => game.cities[id].faction !== factionId);
  const candidates = getPersonnelCandidates(game, city.id);

  function tryOrder(type: OrderType, stat: Stat, extras: Partial<OrderInput> = {}, least = false) {
    const officers = available().officerIds.map(id => ({ id, score: api.effectiveStats(game, id)[stat] }));
    const best = officers.sort((a, b) => (least ? a.score - b.score : b.score - a.score) ||
      game.officers[a.id].index - game.officers[b.id].index)[0];
    if (!best) return false;
    return api.issueOrder(game, { type, cityId: city.id, officerId: best.id, ...extras }).ok;
  }

  function recruitTo(target: number, roundUp = false) {
    if (hasOrder("recruit")) return;
    const stock = available();
    const incoming = api.listOrders(game).filter(order => order.type === "transfer" && order.targetCityId === city.id)
      .reduce((sum, order) => sum + troopCount(order.troops), troopCount(city.pendingTroops));
    const need = Math.max(0, Math.min(target, cityLimits(city.id).troops) - troopCount(stock.troops) - incoming);
    if (!need) return;
    const capacity = Math.max(0, ...stock.officerIds.map(id => recruitCapacity(api.effectiveStats(game, id).politics, city.morale, id)));
    const desired = (roundUp ? Math.ceil(need / RECRUIT_STEP) : Math.floor(need / RECRUIT_STEP)) * RECRUIT_STEP;
    const room = Math.floor(receivingRoom(game, city.id).troops / RECRUIT_STEP) * RECRUIT_STEP;
    const amount = Math.min(capacity, desired, room, affordableRecruitment(stock.gold, stock.food));
    if (amount >= RECRUIT_STEP) tryOrder("recruit", "politics", { amount });
  }

  function train() {
    if (!hasOrder("train")) tryOrder("train", "leadership");
  }

  function handlePersonnel() {
    const reserved = new Set(city.personnel.map(request => request.officerId));
    if (!hasOrder("pursue", "visit")) {
      const discovered = candidates.leads.filter(officer => !reserved.has(officer.id));
      const target = discovered.sort((a, b) => (pursuitProgress(b, factionId, city.id) ?? 0) - (pursuitProgress(a, factionId, city.id) ?? 0) || a.index - b.index)[0];
      if (target) tryOrder("pursue", "charisma", { targetOfficerId: target.id });
    }
    if (!hasOrder("recruitPrisoner")) {
      const prisoners = candidates.captives.filter(officer => !reserved.has(officer.id) && officer.role === "ordinary");
      const target = prisoners.sort((a, b) => b.surrenderProgress - a.surrenderProgress || a.index - b.index)[0];
      if (target) tryOrder("recruitPrisoner", "charisma", { targetOfficerId: target.id });
    }
  }

  function develop() {
    const ranked: ("farm" | "commerce")[] = city.agriculture < city.commerce ? ["farm", "commerce"] : ["commerce", "farm"];
    for (const type of ranked) {
      if (!hasOrder(type)) tryOrder(type, "politics");
    }
  }

  const target = getTarget(game, city);
  if (policy !== "ai") {
    for (const request of city.personnel) {
      tryOrder(request.type, "charisma", { targetOfficerId: request.officerId }, request.type === "release");
    }
  }
  if ((guard.leadingCity || guard.threatened) && city.defense < 40) tryOrder("repair", "politics");

  if ((policy !== "ai" || game.difficulty === "standard") && isForeignNeighbor &&
      available().troops >= guard.requiredTroops && city.troopMorale < 55) train();

  if (policy === "military") {
    const required = target ? invasionThreshold(target) : 0;
    const canLead = departures(game, api, city, guard).some(officer =>
      marchCapacity(api.effectiveStats(game, officer.id).leadership) >= required);
    const openCapacity = guard.requiredTroops + required <= cityLimits(city.id).troops;
    const desired = !target ? foodIncome(city, game) * 20 : guard.requiredTroops + (openCapacity && canLead && !hasOrder("march") ? required : 0);
    recruitTo(desired, Boolean(target));
    train();
    return;
  }

  if (troopCount(available().troops) < guard.requiredTroops) recruitTo(guard.requiredTroops);
  if (available().food < 2_000 || foodIncome(city, game) < available().maintenance) tryOrder("farm", "politics");
  if (policy === "economy") {
    develop();
    handlePersonnel();
    if (!hasOrder("pursue", "visit")) tryOrder("visit", "charisma");
    return;
  }
  if (available().gold < 200) tryOrder("commerce", "politics");
  if (isForeignNeighbor && majorFactions.includes(factionId)) {
    const defenders = city.neighbors.map(id => game.cities[id]).filter(neighbor => neighbor.faction !== factionId).map(availableTroops);
    const weakest = Math.min(...defenders);
    recruitTo(guard.requiredTroops + (weakest ? Math.min(MAX_MARCH_TROOPS, weakest + 10_000) : 5_000));
  }
  handlePersonnel();
  if (isForeignNeighbor || guard.leadingCity) train();
  const seekTalent = policy === "ai" && game.difficulty !== "standard" ? stationedOfficers(game, city).length < 2 : candidates.rumors > 0;
  if (!hasOrder("pursue", "visit") && (city.morale < 60 || seekTalent)) tryOrder("visit", "charisma");
  develop();
}

export function planAi(game: GameState, factionId: FactionId, api: StrategyApi): void {
  const cities = ownCities(game, factionId);
  if (!cities.length || game.factions[factionId].eliminated) return;
  grantInventory(game, factionId, api);
  const playable = majorFactions.includes(factionId);
  const standard = game.difficulty === "standard";
  const sentForward = standard && (commonSupport(game, api, playable, cities, cities, cities, true) ||
    playable && advanceReserves(game, api, cities));
  if (!sentForward) commonSupport(game, api, playable, cities, cities);
  if (playable) {
    const lastCities = new Set(Object.values(game.factions).filter(faction => faction.id !== factionId && !faction.eliminated)
      .map(faction => ownCities(game, faction.id)).filter(owned => owned.length === 1).map(([only]) => only.id));
    const plans = cities.flatMap(city => {
      const guard = protection(game, api, city, cities);
      return city.neighbors.map(id => game.cities[id]).filter(target => target.faction !== factionId)
        .flatMap(target => planMarch(game, api, city, target, guard, "ai"));
    });
    const selected = plans.sort((a, b) => (standard ? Number(!b.target.faction) - Number(!a.target.faction) : 0) ||
      prioritizeMarches(a, b, lastCities))[0];
    if (selected) {
      const uncontested = standard && !selected.target.faction;
      const roll = uncontested ? undefined : api.random(game, 100);
      const issued = (roll === undefined || roll <= (standard ? 60 : 30)) && api.issueOrder(game, selected.order).ok;
      api.log({ type: "ai", faction: factionId, cityId: selected.city.id,
        text: issued ? `${selected.officer.id}受命出征${selected.target.id}（${uncontested ? "抢占白城" : `掷数 ${roll}`}）` :
          `评估出征${selected.target.id}，本月留守（掷数 ${roll}）` });
    }
  }
  for (const city of cities) cityOrders(game, api, city, cities, "ai");
}

export function planAutonomy(game: GameState, api: StrategyApi): void {
  const cities = ownCities(game, game.player);
  const delegated = cities.filter(city => city.id !== game.homeCityId);
  const ordinarySupport = delegated.filter(city => city.autonomy !== "military");
  if (!prioritySupport(game, api, cities, delegated)) {
    const destinations = cities.filter(city => city.autonomy !== "military" || city.id === game.homeCityId);
    commonSupport(game, api, true, cities, ordinarySupport, destinations);
  }
  for (const city of delegated) {
    const target = getTarget(game, city);
    if (!target) continue;
    const guard = protection(game, api, city, cities);
    const plans = planMarch(game, api, city, target, guard, "autonomy");
    const selected = plans.sort((a, b) => (a.empty ? b.size - a.size || b.leadership - a.leadership : b.survivors - a.survivors) ||
      a.officer.index - b.officer.index)[0];
    if (selected) api.issueOrder(game, selected.order);
  }
  for (const city of delegated) cityOrders(game, api, city, cities, city.autonomy);
}

const snapshotApi: StrategyReadApi = { available, listOrders, effectiveStats, previewBattle };

export interface AutonomyStatus {
  economyFull: boolean;
  military?: {
    label: string;
    detail: string;
    retained: number;
    targetTotal: number;
    currentTroops: number;
    incomingTroops: number;
    dispatchable: number;
    targetReadiness?: {
      current: MilitaryReadinessSnapshot;
      previous?: MilitaryReadinessSnapshot;
      baseRetained: number;
      threat?: Protection["threat"];
      garrisonGap: number;
      commanderCapacity: number;
      commanderGap: number;
      committedTroops: number;
    };
  };
}

export function getAutonomyStatus(game: GameState, cityId: string): AutonomyStatus {
  const city = game.cities[cityId];
  const result: AutonomyStatus = { economyFull: city.agriculture === 100 && city.commerce === 100 && city.morale === 100 };
  if (city.autonomy !== "military" || city.id === game.homeCityId || city.faction !== game.player) return result;

  const outward = game.orders.filter(isTravelOrder);
  const beforeLocal = { ...game, orders: outward };
  const stock = available(beforeLocal, city.id);
  const guard = protection(game, snapshotApi, city, ownCities(game, game.player));
  const target = getTarget(game, city);
  const required = target ? invasionThreshold(target) : 0;
  const currentTroops = troopCount(stock.troops);
  const dispatchable = Math.max(0, currentTroops - guard.requiredTroops);
  const incoming = incomingOrders(game, snapshotApi, city);
  const incomingTroops = incoming.reduce((sum, order) => sum + troopCount(order.troops), troopCount(city.pendingTroops)) +
    listOrders(game, city.id).filter(order => order.type === "recruit").reduce((sum, order) => sum + (order.amount ?? 0), 0);
  const currentMarch = outward.find(order => order.cityId === city.id && order.type === "march");
  const commanders = departures(beforeLocal, snapshotApi, city, guard);
  const maxCapacity = Math.max(0, ...commanders.map(officer => marchCapacity(effectiveStats(game, officer.id).leadership)));
  const enoughCapacity = maxCapacity >= required;
  const cityCap = cityLimits(city.id).troops;
  const roomForAttack = guard.requiredTroops + required <= cityCap;
  const targetTotal = Math.min(cityCap,
    target ? guard.requiredTroops + (roomForAttack && enoughCapacity && !currentMarch ? required : 0) : foodIncome(city, game) * 20);
  let label = "备兵中";
  let detail = `本城 ${currentTroops} 人，备兵目标 ${targetTotal} 人。`;
  if (currentMarch) {
    label = "本月出征";
    detail = `${currentMarch.officerId}率 ${troopCount(currentMarch.troops)} 人前往${currentMarch.targetCityId}。`;
  } else if (target && required > MAX_MARCH_TROOPS) {
    label = "超带兵上限";
    detail = `攻${target.id}至少需要 ${required} 人，单将最多带 ${MAX_MARCH_TROOPS.toLocaleString('zh-CN')} 人。`;
  } else if (target && !roomForAttack) {
    label = "超驻兵上限";
    detail = `至少留守 ${guard.requiredTroops} 人，攻${target.id}需另拨 ${required} 人，本城最多驻 ${cityCap} 人。`;
  } else if (target && !commanders.length) {
    const transfer = incoming[0];
    label = transfer ? "援将将至" : "需援将";
    detail = transfer
      ? `${game.officers[transfer.officerId].id}自${transfer.cityId}本月底到任，最早下月出征。`
      : stock.defenderIds.length === 1 ? "目前仅一将留守，需一名邻城副将到任。" : "目前没有可离城的武将。";
  } else if (target && !enoughCapacity) {
    label = "超带兵上限";
    detail = `需要 ${required} 人，本城可出征武将最多带 ${maxCapacity} 人。`;
  } else if (currentTroops + incomingTroops >= targetTotal && currentTroops < targetTotal && target) {
    label = "待到营";
    detail = `现驻 ${currentTroops} 人，另有 ${incomingTroops} 人下月可用。`;
  } else if (target && currentTroops >= targetTotal) {
    const preferred = marchMusterQuote(city.id, availableTroops(target) ? counterType[target.troopType] : "infantry", required);
    if (stock.gold < 50 || stock.food < marchFood(required)) {
      label = stock.gold < 50 ? "军费不足" : "行军粮不足";
      detail = `出征至少需 50 钱、${marchFood(required)} 粮。`;
    } else if (stock.gold < preferred.total) {
      label = "整备费不足";
      detail = `按计划兵种至少需 ${preferred.total} 钱（基础军费 ${preferred.base}、异兵整备 ${preferred.fee}）。`;
    } else {
      label = "预演不利";
      detail = `可拨兵已达门槛，委任预演尚未能夺取${target.id}。`;
    }
  } else if (!target && targetTotal - currentTroops < RECRUIT_STEP) {
    label = "军事已满";
    detail = `备兵上限 ${targetTotal} 人，驻军 ${currentTroops} 人。`;
  } else if (target) {
    detail = `至少留守 ${guard.requiredTroops} 人，攻${target.id}还差 ${Math.max(0, targetTotal - currentTroops - incomingTroops)} 人。`;
  }
  result.military = { label, detail, retained: guard.requiredTroops, targetTotal, currentTroops, incomingTroops, dispatchable };
  if (target) {
    const committedTroops = currentMarch?.targetCityId === target.id ? troopCount(currentMarch.troops) : 0;
    const totalRequired = guard.requiredTroops + required;
    const garrisonGap = Math.max(0, totalRequired - currentTroops - committedTroops);
    const commanderCapacity = committedTroops && currentMarch ? marchCapacity(effectiveStats(game, currentMarch.officerId).leadership) : maxCapacity;
    const lastReport = game.reports.at(-1);
    const historic = lastReport?.month === game.month - 1 ? lastReport.militaryTargets?.[city.id] : undefined;
    const previous = historic && game.month - 1 < (game.armyScaleChangedMonth ?? 0) ? scaleMilitaryReadiness(historic) : historic;
    result.military.targetReadiness = {
      current: { targetCityId: target.id, enemyTroops: availableTroops(target), attackTroops: required,
        retained: guard.requiredTroops, targetTotal, shortfall: Math.max(0, garrisonGap - incomingTroops),
        shortfallBasis: "attackAndHold" },
      previous: previous?.targetCityId === target.id ? previous : undefined,
      baseRetained: guard.baseRetained, threat: guard.threat,
      garrisonGap, commanderCapacity, commanderGap: Math.max(0, required - commanderCapacity), committedTroops,
    };
  }
  return result;
}

export function captureMilitaryTargets(game: GameState): MonthReport["militaryTargets"] {
  const targets: NonNullable<MonthReport["militaryTargets"]> = {};
  for (const city of ownCities(game, game.player)) {
    if (!city.targetCityId || city.autonomy !== "military") continue;
    const readiness = getAutonomyStatus(game, city.id).military?.targetReadiness;
    if (readiness) targets[city.id] = readiness.current;
  }
  return Object.keys(targets).length ? targets : undefined;
}
