import type { ScenarioId } from '../content/scenarios.ts'

export type PlayerFaction = 'wei' | 'shu' | 'wu'
export type Difficulty = 'easy' | 'standard'
export type FactionId = PlayerFaction | 'biao' | 'zhanglu' | 'liuzhang'
export type CityId = string
export type OfficerId = string
export type ItemId = string
export type BookId = string
export type Stat = 'leadership' | 'might' | 'intelligence' | 'politics' | 'charisma'
export type Stats = Record<Stat, number>
export type Troops = number
export type TroopType = 'infantry' | 'cavalry' | 'archer'
export type EquipSlot = 'weapon' | 'armor' | 'mount'
export type Equipment = Partial<Record<EquipSlot, ItemId>>
export type Role = 'lord' | 'core' | 'ordinary'
export type Autonomy = 'balanced' | 'economy' | 'military'
export type OrderSource = 'manual' | 'autonomy' | 'ai'
export type PersonnelOrder = 'pursue' | 'recruitPrisoner' | 'release'
export type OrderType =
  | PersonnelOrder
  | 'farm' | 'commerce' | 'visit' | 'recruitLocal' | 'train' | 'recruit' | 'repair'
  | 'transfer' | 'transport' | 'march' | 'summon'

export interface CityDef {
  id: CityId
  index: number
  x: number
  y: number
  region: string
  faction: FactionId | null
  gold: number
  food: number
  troops: Troops
  agriculture: number
  commerce: number
  defense: number
  morale: number
  troopType: TroopType
  neighbors: CityId[]
  population?: number
}

export interface OfficerDef {
  id: OfficerId
  index: number
  faction: FactionId | null
  cityId: CityId
  role: Role
  stats: Stats
  equipment?: Equipment
  arrival?: { month: number; known?: boolean; threshold?: number; note?: string }
}

export interface ItemDef {
  id: ItemId
  index: number
  slot: EquipSlot
  bonus?: Partial<Stats>
  specialFor?: OfficerId
  specialBonus?: Partial<Stats>
  armor?: number
  mount?: number[]
  tier?: string
}

export interface BookDef {
  id: BookId
  index: number
  stats: Stat[]
  roll: number
}

export interface FactionDef {
  id: FactionId
  name: string
  lordId: OfficerId
  color: string
}

export interface PersonnelRequest {
  type: PersonnelOrder
  officerId: OfficerId
}

export interface City extends CityDef {
  troopMorale: number
  pendingTroops: Troops
  // New levies are included in pendingTroops and merge as one batch after the other arrivals.
  pendingInspiredRecruits?: Troops
  pendingRecruits?: Troops
  pendingTroopMorale: number
  autonomy: Autonomy
  targetCityId?: CityId
  personnel: PersonnelRequest[]
}

export type OfficerStatus = 'free' | 'wild' | 'captive' | 'travel' | 'dead' | 'retired'

export interface Officer extends Omit<OfficerDef, 'equipment'> {
  origin: FactionId | null
  status: OfficerStatus
  availableMonth: number
  equipment: Equipment
  cultivation: Stats
  discovery: Partial<Record<FactionId, number>>
  releasedLead?: { faction: FactionId; cityId: CityId; month: number }
  captor?: FactionId
  surrenderProgress: number
}

export interface Faction extends FactionDef {
  eliminated: boolean
  lootIndex: number
  items: Record<ItemId, number>
  pendingItems: Record<ItemId, number>
  books: Record<BookId, number>
  pendingBooks: Record<BookId, number>
}

export type BattleTactic = 'standard' | 'fire' | 'assault' | 'feint'
export interface BattleTrait {
  side: 'attacker' | 'defender'
  officerId: OfficerId
  traitId: string
  name: string
  summary: string
}

export interface OrderInput {
  tactic?: BattleTactic
  advisorId?: OfficerId
  type: OrderType
  officerId: OfficerId
  cityId: CityId
  targetCityId?: CityId
  targetOfficerId?: OfficerId
  amount?: number
  troops?: Troops
  troopType?: TroopType
  gold?: number
  food?: number
}

export interface Order extends OrderInput {
  id: string
  faction: FactionId
  source: OrderSource
  musterFee?: number
  route?: CityId[]
}

export interface Cost {
  gold: number
  food: number
  troops: Troops
}

export interface Availability extends Cost {
  maintenance: number
  deserted: number
  reserved: Cost
  officerIds: OfficerId[]
  defenderIds: OfficerId[]
}

export interface OrderPreview {
  ok: boolean
  reason?: string
  cost: Cost
  available: Availability
  remaining?: Cost
  effect?: number
  training?: { moraleBefore: number; moraleAfter: number; troops: number }
  route?: CityId[]
  production?: { before: number; after: number; levelAfter: number; projectedMorale?: number }
  recruitment?: {
    recruits: number
    nextAvailable: number
    maintenanceBefore: number
    maintenanceAfter: number
    nextDeserted: number
    moraleBefore: number
    moraleAfter: number
  }
  capacity?: number
  battle?: BattleForecast
  expectedCancel?: boolean
}

export interface ActionResult {
  conflictOrderId?: string
  ok: boolean
  reason?: string
}

export interface OrderResult extends ActionResult {
  orders?: Order[]
  totalAmount?: number
  order?: Order
}

export interface Army {
  advisorId?: OfficerId
  tactic?: BattleTactic
  traitId?: string
  advisorTraitId?: string
  traits?: BattleTrait[]
  officerId: OfficerId
  troops: Troops
  troopType: TroopType
  troopMorale?: number
  stats: Stats
  armor: number
  mount: number[]
}

export interface RoundReport {
  round: number
  attackerLoss: number
  defenderLoss: number
  attackerTroops: Troops
  defenderTroops: Troops
  attackerRemaining: number
  defenderRemaining: number
}

export interface BattleResult {
  traits?: BattleTrait[]
  winner: 'attacker' | 'defender'
  attacker: Army
  defender?: Army
  defense: number
  attackerTroops: Troops
  defenderTroops: Troops
  attackerRemaining: number
  defenderRemaining: number
  rounds: RoundReport[]
}

export interface BattleForecast extends BattleResult {
  reinforcement?: boolean
}

export interface BattleReport extends BattleResult {
  id: string
  originCityId: CityId
  cityId: CityId
  attackerFaction: FactionId
  defenderFaction: FactionId | null
  owner: FactionId
  capture?: { gold: number; food: number; pending: number; pendingDispersed: number }
  loot?: ItemId
  retreats: { officerId: OfficerId; cityId?: CityId; disposition: 'retreat' | 'captive' | 'dead' | 'rescued' | 'transferred' | 'wild' | 'retired' }[]
}

export interface ReportEntry {
  type: 'economy' | 'order' | 'battle' | 'personnel' | 'item' | 'politics' | 'ai'
  text: string
  faction?: FactionId
  cityId?: CityId
  officerId?: OfficerId
  orderId?: string
  source?: OrderSource
  personnelRequest?: true
  summonArrival?: CityId
  maintenance?: { grain: number; deserted: number }
  activity?: FactionActivity
}

export type FactionActivity =
  | { kind: 'levy'; count: number }
  | { kind: 'join'; person: OfficerId; method: 'visit' | 'surrender' | 'local' }
  | { kind: 'reinforce'; target: CityId; count: number }
  | { kind: 'train' | 'repair' | 'farm' | 'commerce'; before: number; after: number }

export interface MilitaryReadinessSnapshot {
  targetCityId: CityId
  enemyTroops: number
  attackTroops: number
  retained: number
  targetTotal: number
  shortfall: number
  shortfallBasis?: 'attackAndHold'
}

export interface GarrisonChange {
  amount: number
  text: string
  orderId?: string
}

export interface GarrisonLedger {
  opening?: number
  closing?: number
  changes: GarrisonChange[]
}

export interface MonthReport {
  month: number
  year: number
  monthOfYear: number
  entries: ReportEntry[]
  battles: BattleReport[]
  militaryTargets?: Partial<Record<CityId, MilitaryReadinessSnapshot>>
  garrisons?: Record<CityId, GarrisonLedger>
}

export interface LockedMarch {
  order: Order
  army: Army
}

export interface Settlement {
  cursor: number
  marches: LockedMarch[]
  report: MonthReport
  officerTraits?: true
  legacyResolution?: true
}

export interface BookUse {
  month: number
  faction: FactionId
  officerId: OfficerId
  bookId: BookId
  increased: Stat[]
}

export interface RecruitmentGoal {
  cityId: CityId
  officerId: OfficerId
  target: number
  officerIds?: OfficerId[]
  stoppedReason?: string
  stoppedMonth?: number
  stopped?: 'capture' | 'relocation'
}

export interface TerritoryCapture {
  cityId: CityId
  from: FactionId | null
  to: FactionId
  officerId: OfficerId
}
export interface TerritorySnapshot {
  month: number
  year: number
  monthOfYear: number
  owners: Record<CityId, FactionId | null>
  captures?: TerritoryCapture[]
  milestone?: string
}

export interface GameState {
  scenario?: ScenarioId
  startYear?: number
  startMonthOfYear?: number
  history?: TerritorySnapshot[]
  difficulty: Difficulty
  version: number
  campaignId: string
  revision: number
  armyScaleChangedMonth?: number
  player: PlayerFaction
  month: number
  year: number
  monthOfYear: number
  phase: 'planning' | 'settling' | 'won' | 'lost'
  seed: number
  rng: number
  visitRng: Partial<Record<CityId, number>>
  homeCityId: CityId
  recruitmentGoal?: RecruitmentGoal
  cities: Record<CityId, City>
  officers: Record<OfficerId, Officer>
  factions: Record<FactionId, Faction>
  orders: Order[]
  nextOrderId: number
  reports: MonthReport[]
  planningEntries: ReportEntry[]
  bookUses: BookUse[]
  specialItems: ItemId[]
  settlement?: Settlement
}

export interface StrategyApi {
  listOrders(game: GameState, cityId?: CityId): Order[]
  available(game: GameState, cityId: CityId): Availability
  previewOrder(game: GameState, order: OrderInput, replaceId?: string, includeDetails?: boolean): OrderPreview
  issueOrder(game: GameState, order: OrderInput): OrderResult
  effectiveStats(game: GameState, officerId: OfficerId): Stats
  previewBattle(game: GameState, order: OrderInput): BattleResult | undefined
  random(game: GameState, max: number): number
  equipItem(game: GameState, officerId: OfficerId, itemId: ItemId): ActionResult
  useBook(game: GameState, officerId: OfficerId, bookId: BookId): ActionResult
  log(entry: ReportEntry): void
}

export interface SaveInfo {
  scenario?: ScenarioId
  lordId?: OfficerId
  slot: string
  name: string
  year: number
  monthOfYear: number
  player: PlayerFaction
  phase: GameState['phase']
  updatedAt: number
}
