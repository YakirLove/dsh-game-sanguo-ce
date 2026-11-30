export type CityRank = 1 | 2 | 3

export interface CityLimits {
  readonly gold: number
  readonly grain: number
  readonly troops: number
}

const LIMITS: Readonly<Record<CityRank, CityLimits>> = Object.freeze({
  1: Object.freeze({ gold: 16000, grain: 240000, troops: 240000 }),
  2: Object.freeze({ gold: 10000, grain: 150000, troops: 190000 }),
  3: Object.freeze({ gold: 6000, grain: 90000, troops: 90000 }),
})

// Strategic capacity for this scenario, independent of current ownership.
const RANK_CITIES: Readonly<Record<CityRank, readonly string[]>> = {
  1: ['邺', '许昌', '洛阳', '长安', '吴郡', '襄阳', '成都'],
  2: ['北平', '南皮', '晋阳', '濮阳', '陈留', '安定', '宛', '下邳', '寿春', '合肥', '会稽', '丹阳',
    '庐江', '柴桑', '豫章', '江陵', '江夏', '长沙', '江州', '汉中', '零陵'],
  3: ['上党', '谯', '新野', '梓潼', '鱼复', '上庸', '武陵', '南海'],
}

const byCity = new Map<string, CityRank>()
for (const rank of [1, 2, 3] as const) {
  for (const id of RANK_CITIES[rank]) byCity.set(id, rank)
}

export function cityRank(id: string): CityRank {
  const rank = byCity.get(id)
  if (!rank) throw new RangeError(`未知城池：${id}`)
  return rank
}

export function cityLimits(id: string): CityLimits {
  return LIMITS[cityRank(id)]
}
