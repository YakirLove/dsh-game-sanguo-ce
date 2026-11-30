import type { BookDef, ItemDef, ItemId } from "../core/types.ts";

const items: Omit<ItemDef, "index">[] = [
  { id: "铁剑", slot: "weapon", bonus: { might: 3 } },
  { id: "百炼剑", slot: "weapon", bonus: { might: 5 } },
  { id: "宝剑", slot: "weapon", bonus: { might: 8 } },
  { id: "长枪", slot: "weapon", bonus: { might: 4 } },
  { id: "倚天剑", slot: "weapon", bonus: { might: 5 }, specialFor: "曹操", specialBonus: { might: 3, leadership: 5 } },
  { id: "合肥长刀", slot: "weapon", bonus: { might: 5 }, specialFor: "张辽", specialBonus: { might: 4, leadership: 4 } },
  { id: "双股剑", slot: "weapon", bonus: { might: 4 }, specialFor: "刘备", specialBonus: { might: 4, leadership: 3 } },
  { id: "青龙偃月刀", slot: "weapon", bonus: { might: 5 }, specialFor: "关羽", specialBonus: { might: 6, leadership: 4 } },
  { id: "丈八蛇矛", slot: "weapon", bonus: { might: 5 }, specialFor: "张飞", specialBonus: { might: 6, intelligence: 3 } },
  { id: "白羽扇", slot: "weapon", bonus: { intelligence: 3 }, specialFor: "诸葛亮", specialBonus: { intelligence: 5, leadership: 3 } },
  { id: "古锭刀", slot: "weapon", bonus: { might: 5 }, specialFor: "孙权", specialBonus: { might: 4, leadership: 4 } },
  { id: "周郎佩剑", slot: "weapon", bonus: { might: 4 }, specialFor: "周瑜", specialBonus: { intelligence: 5, leadership: 3 } },
  { id: "青釭剑", slot: "weapon", bonus: { might: 5 }, specialFor: "赵云", specialBonus: { might: 5, leadership: 3 } },
  { id: "汉升弓", slot: "weapon", bonus: { might: 4 }, specialFor: "黄忠", specialBonus: { might: 5, leadership: 3 } },
  { id: "皮甲", slot: "armor", armor: 0.05 },
  { id: "铁甲", slot: "armor", armor: 0.1 },
  { id: "精甲", slot: "armor", armor: 0.15 },
  { id: "护心铠", slot: "armor", armor: 0.12, bonus: { leadership: 2 } },
  { id: "健马", slot: "mount", mount: [0.05, 0, 0] },
  { id: "骏马", slot: "mount", mount: [0.05, 0.05, 0.05] },
  { id: "名驹", slot: "mount", mount: [0.1, 0.1, 0.1] },
  { id: "乌鬃马", slot: "mount", mount: [0.1, 0, 0] },
  { id: "赤兔", slot: "mount", mount: [0.15, 0.1, 0.1] },
  { id: "的卢", slot: "mount", mount: [0.15, 0.05, 0.05] },
];

export const ITEM_DEFS: readonly ItemDef[] = items.map((item, position) => ({ ...item, index: position + 1 }));

export const BATTLE_LOOT_SEQUENCE: readonly ItemId[] = [
  "铁剑", "皮甲", "健马", "百炼剑", "铁甲", "骏马", "宝剑", "精甲", "名驹", "长枪", "护心铠", "乌鬃马",
];

export const VISIT_EQUIPMENT_ROLLS = [
  { first: 31, last: 48, itemId: "铁剑" },
  { first: 49, last: 53, itemId: "长枪" },
  { first: 54, last: 55, itemId: "百炼剑" },
  { first: 56, last: 70, itemId: "健马" },
  { first: 71, last: 73, itemId: "乌鬃马" },
  { first: 74, last: 75, itemId: "骏马" },
] as const;

const books: Omit<BookDef, "index" | "roll">[] = [
  { id: "《左传》", stats: ["leadership"] },
  { id: "《汉书》", stats: ["might"] },
  { id: "《周易》", stats: ["intelligence"] },
  { id: "《尚书》", stats: ["politics"] },
  { id: "《论语》", stats: ["charisma"] },
  { id: "《孙子兵法》", stats: ["leadership", "intelligence"] },
  { id: "《六韬》", stats: ["leadership", "might"] },
  { id: "《春秋》", stats: ["intelligence", "politics"] },
  { id: "《孟子》", stats: ["politics", "charisma"] },
  { id: "《史记》", stats: ["might", "charisma"] },
];

export const BOOK_DEFS: readonly BookDef[] = books.map((book, position) => ({
  ...book, index: position + 1, roll: position + 76,
}));
