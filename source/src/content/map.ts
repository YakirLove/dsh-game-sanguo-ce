import type { CityDef, CityId, FactionDef, FactionId, TroopType } from "../core/types.ts";
import { cityLimits } from "./city-ranks.ts";

export const FACTION_DEFS: readonly FactionDef[] = [
  { id: "wei", name: "魏", lordId: "曹操", color: "#31539A" },
  { id: "shu", name: "蜀", lordId: "刘备", color: "#9E3936" },
  { id: "wu", name: "吴", lordId: "孙权", color: "#39735B" },
  { id: "biao", name: "荆州", lordId: "刘表", color: "#AD722E" },
  { id: "liuzhang", name: "益州", lordId: "刘璋", color: "#73588B" },
  { id: "zhanglu", name: "汉中", lordId: "张鲁", color: "#646D48" },
];

// Ordered by the fixed city numbers in the scenario. Coordinates are map percentages.
const cityLocations: readonly [CityId, FactionId | null, number, number, string, TroopType][] = [
  ["北平", "wei", 79, 8, "河北", "cavalry"],
  ["南皮", "wei", 74, 18, "河北", "cavalry"],
  ["邺", "wei", 64, 27, "河北", "cavalry"],
  ["晋阳", "wei", 50, 16, "并州", "cavalry"],
  ["上党", "wei", 54, 26, "并州", "cavalry"],
  ["濮阳", "wei", 72, 33, "中原", "infantry"],
  ["陈留", "wei", 67, 39, "中原", "infantry"],
  ["许昌", "wei", 58, 46, "中原", "infantry"],
  ["洛阳", "wei", 50, 37, "中原", "infantry"],
  ["长安", "wei", 35, 36, "关中", "cavalry"],
  ["安定", "wei", 23, 25, "陇右", "cavalry"],
  ["宛", "wei", 49, 48, "荆北", "cavalry"],
  ["谯", "wei", 75, 46, "中原", "infantry"],
  ["下邳", "wei", 86, 40, "徐州", "infantry"],
  ["寿春", "wei", 83, 51, "淮南", "infantry"],
  ["合肥", "wei", 79, 60, "淮南", "infantry"],
  ["新野", "shu", 45, 55, "荆北", "infantry"],
  ["吴郡", "wu", 94, 63, "江东", "archer"],
  ["会稽", "wu", 94, 77, "江东", "archer"],
  ["丹阳", "wu", 85, 65, "江东", "infantry"],
  ["庐江", "wu", 73, 63, "江东", "infantry"],
  ["柴桑", "wu", 69, 71, "江东", "archer"],
  ["豫章", "wu", 78, 78, "江南", "infantry"],
  ["襄阳", "biao", 44, 64, "荆北", "infantry"],
  ["江陵", "biao", 45, 73, "荆州", "infantry"],
  ["江夏", "biao", 59, 68, "荆州", "archer"],
  ["长沙", "biao", 59, 82, "荆南", "archer"],
  ["成都", "liuzhang", 15, 72, "益州", "infantry"],
  ["梓潼", "liuzhang", 20, 58, "益州", "archer"],
  ["江州", "liuzhang", 23, 76, "益州", "infantry"],
  ["鱼复", "liuzhang", 34, 72, "巴东", "archer"],
  ["汉中", "zhanglu", 30, 49, "汉中", "archer"],
  ["上庸", null, 38, 57, "汉水", "infantry"],
  ["武陵", null, 48, 82, "荆南", "infantry"],
  ["零陵", null, 56, 92, "荆南", "infantry"],
  ["南海", null, 72, 95, "岭南", "infantry"],
];

export const ROADS: ReadonlyArray<readonly [CityId, CityId]> = [
  ["北平", "南皮"],
  ["南皮", "邺"],
  ["南皮", "晋阳"],
  ["邺", "上党"],
  ["邺", "濮阳"],
  ["晋阳", "上党"],
  ["上党", "洛阳"],
  ["濮阳", "陈留"],
  ["濮阳", "下邳"],
  ["陈留", "许昌"],
  ["陈留", "谯"],
  ["许昌", "洛阳"],
  ["许昌", "宛"],
  ["洛阳", "长安"],
  ["长安", "安定"],
  ["长安", "汉中"],
  ["宛", "新野"],
  ["谯", "寿春"],
  ["下邳", "寿春"],
  ["寿春", "合肥"],
  ["合肥", "丹阳"],
  ["合肥", "庐江"],
  ["新野", "襄阳"],
  ["新野", "上庸"],
  ["吴郡", "会稽"],
  ["吴郡", "丹阳"],
  ["会稽", "南海"],
  ["丹阳", "豫章"],
  ["庐江", "柴桑"],
  ["柴桑", "豫章"],
  ["柴桑", "江夏"],
  ["豫章", "长沙"],
  ["襄阳", "江陵"],
  ["襄阳", "江夏"],
  ["襄阳", "上庸"],
  ["江陵", "江夏"],
  ["江陵", "鱼复"],
  ["江陵", "武陵"],
  ["江夏", "长沙"],
  ["长沙", "武陵"],
  ["长沙", "零陵"],
  ["成都", "梓潼"],
  ["成都", "江州"],
  ["梓潼", "汉中"],
  ["江州", "鱼复"],
  ["汉中", "上庸"],
  ["零陵", "南海"],
];

const ownerByCity = new Map(cityLocations.map(([id, faction]) => [id, faction]));
const lordCities = new Set(["许昌", "新野", "吴郡", "襄阳", "成都", "汉中"]);
const adjacentCities = new Map<CityId, CityId[]>();
for (const [source, destination] of ROADS) {
  for (const [city, neighbor] of [[source, destination], [destination, source]]) {
    const list = adjacentCities.get(city) ?? [];
    list.push(neighbor);
    adjacentCities.set(city, list);
  }
}

const whiteCity = { gold: 100, food: 2_000, troops: 0, development: 10, defense: 10 };
const frontier = { gold: 800, food: 12_000, troops: 20_000, development: 20, defense: 40 };
const interior = { gold: 500, food: 8_000, troops: 10_000, development: 15, defense: 30 };
const armyCenters: Partial<Record<CityId, { troops: number; food: number }>> = {
  "许昌": { troops: 105_000, food: 42_000 },
  "新野": { troops: 52_000, food: 26_000 },
  "吴郡": { troops: 105_000, food: 42_000 },
  "柴桑": { troops: 56_000, food: 28_000 },
};

export const CITY_DEFS: readonly CityDef[] = cityLocations.map(
  ([id, faction, x, y, region, troopType], position) => {
    const neighbors = adjacentCities.get(id) ?? [];
    const contested = lordCities.has(id) || neighbors.some(neighbor => ownerByCity.get(neighbor) !== faction);
    const base = faction === null ? whiteCity : contested ? frontier : interior;
    const inventory = { ...base, ...armyCenters[id] };
    const limit = cityLimits(id);
    return {
      id, index: position + 1, x, y, region, faction, neighbors, troopType,
      gold: Math.min(inventory.gold, limit.gold),
      food: Math.min(inventory.food, limit.grain),
      troops: Math.min(inventory.troops, limit.troops),
      agriculture: inventory.development,
      commerce: inventory.development,
      defense: inventory.defense,
      morale: 50,
    };
  },
);
