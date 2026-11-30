import type { CityId, Stats } from '../core/types.ts'
import { CITY_DEFS } from './map.ts'

export const LOCAL_RECRUIT_COST = 200
export const LOCAL_RECRUIT_STATS: Readonly<Stats> = {
  leadership: 52, might: 50, intelligence: 46, politics: 47, charisma: 48,
}

export const localRecruitId = (cityId: CityId) => `${cityId}校尉`

const localRecruitIds = new Set(CITY_DEFS.map(city => localRecruitId(city.id)))
export const isLocalRecruit = (officerId: string) => localRecruitIds.has(officerId)
