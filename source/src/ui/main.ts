import { traitBadge, orderTrait, battleTraits, battleTraitDetails, effectiveDefenseText } from './trait-label'
import * as rules from '../core'
import { BATTALION_SIZE, defenderArmy, supply } from '../core/model'
import { BOOK_DEFS, ITEM_DEFS, OFFICER_DEFS, CITY_DEFS, SCENARIOS, type ScenarioId } from '../content'
import { cityLimits, cityRank } from '../content/city-ranks'
import { getAutonomyStatus } from '../strategy'
import { paintBattlefield, paintCity, paintMap } from './map'
import { firstForceLeadChange } from './battle-turn'
import { battleMotionAt, battleTimeline } from './battle-presentation'
import { connectTimelapse, timelapseMarkup } from './timelapse'
import { buildCampaignTimeline, campaignAnnals, campaignChronicle } from './chronicle'
import { cityPlaces, cityStage, orderCandidateCard, orderOfficerMetric, recruitCostLabel, recruitForecast, recruitShortage, recruitSlider, type CityPlace } from './city-interior'
import { localRecruitOpportunity, localRecruitTerms } from './local-recruit'
import { marchGarrison, marchWaves, recommendedMarch, type MarchPosture } from './march'
import { campaignReceipt } from './campaign-receipt'
import { hasIsolatedHome, settlementCue } from './campaign-status'
import { campaignMapMarkup, marchIntelligence, marchWavesPanel, paintCampaignMap, plannedRoutes, receiptPanel, selectedReceipt } from './campaign-panel'
import { groupQuote, recruitmentGoalCard, recruitmentGoalFields, recruitmentGoalRange } from './recruitment-goal'
import { chosenQuantity, quantitySlider, updateQuantitySlider, withinRange } from './quantity-slider'
import { collectMonthNews, newsLabels } from './month-news'
import { rosterGroups, rosterHeader, summonSheet } from './officer-roster'
import { isSoundEnabled, playBattleClash, playSettlementSound, playSound, setMusicScene, toggleSound, unlockSound } from './sound'
import { btn, colorOf, date, escape, factionDefs, flag, modes, monthNumber, nameOf, num, option, orderTitle, portrait, portraitUrl, reportCategories, roleNames, statKeys, statNames, troopNames, warmPortraits } from './view'
import { connectWorldMap, nearestMapCity, mapAllegiance, mapFactionLegend, worldCityFigures, worldCityOverview } from './world-cities'
import { cityViewpoint, connectWorldCamera, mapScales, regionalLevel, type WorldView } from './world-camera'
import './style.css'
import './portraits.css'
import './month-news.css'
import './campaign-panel.css'
import './campaign-scenes.css'
import './officer-roster.css'
import type { Autonomy, BattleReport, City, EquipSlot, GameState, MonthReport, Officer, Order, OrderInput, OrderType, PersonnelOrder, PlayerFaction, SaveInfo, TroopType } from '../core'

const root = document.querySelector<HTMLElement>('#app')!
const orderNames = rules.ORDER_NAMES
const total = rules.totalTroops
const players = ['wei', 'shu', 'wu'] as const
type Modal = 'order' | 'orders' | 'roster' | 'officer' | 'treasury' | 'saves' | 'reports' | 'help' | 'confirm' | 'end' | 'personnel' | 'restart' | 'territory'
let game: GameState | undefined
let scenario: ScenarioId = 'chibi208'
let disconnectTimelapse: (() => void) | undefined
let country: PlayerFaction = 'shu'
let difficulty: rules.Difficulty = 'easy'
let selected = ''
let scene: 'world' | 'city' = 'world'
let activePlace: CityPlace | undefined
let cityScroll = 0
let cityPageScroll = 0
let worldPageScroll = 0
let overviewScroll = 0
let modal: Modal | undefined
let draft: OrderInput | undefined
let orderStep: 'details' | 'officer' = 'details'
let recruitmentDraft: { target: number; updating: boolean; officerIds: string[] } | undefined
let adjustingRecruit: { officerId: string; amount: number } | undefined
let marchEdited = false
let marchPosture: MarchPosture = 'protect'
let restoreOrderId: string | undefined
let mapPicking = false
let worldView: WorldView = { level: regionalLevel, center: { x: .5, y: .5 } }
let worldCamera: ReturnType<typeof connectWorldCamera> | undefined
let disconnectWorldMap: (() => void) | undefined
let targetView: WorldView | undefined
let mapDrag: { viewport: HTMLElement; pointerId: number; x: number; y: number; left: number; top: number } | undefined
let sheetOfficer = ''
let filterRoster = ''
let rosterCityFilter = ''
let rosterCityOverride: string | undefined
let rosterSummonFirst = false
type RosterPlace = { officerId: string; action: string; list: number; index: number }
let summonReview: { place: RosterPlace; destination: string } | undefined
let rosterOfficerReturn: RosterPlace | undefined
let releaseReview: { cityId: string; officerId: string } | undefined
let autonomyFeedback: { campaign: string; month: number; revision: number; cityId: string; text: string; others: number } | undefined
let autonomyHighlightTimer: number | undefined
let commandReturn: { campaign: string; month: number; cityId: string; scroll: number } | undefined
let report: MonthReport | undefined
let monthNews: { report: MonthReport; events: ReturnType<typeof collectMonthNews>; expanded?: boolean } | undefined
let receiptCity = ''
let receiptExpanded = false
let reportCategory = 'player'
let activeBattle = 0
let replayProgress = 0
let replaySpeed = 1
let replayPlaying = false
let replayFrame = 0
let replayTime = 0
let lastReplayFrame: number | undefined
let replayTimeline: ReturnType<typeof battleTimeline> | undefined
const reducedBattleMotion = matchMedia('(prefers-reduced-motion: reduce)')
let captureCueUntil = 0
const viewedReports = new Map<string, Set<string>>()
let saves: SaveInfo[] = []
let busy = false
let toast: { text: string; kind: 'error' | 'feedback'; conflictOrderId?: string } | undefined
let toastTimer: number | undefined
let saveChain = Promise.resolve(true)
let treasuryTab: 'items' | 'books' = 'items'
let lootVisit: { itemId: rules.ItemId; reportScroll: number } | undefined
let equipmentReview: { officerId: string; itemId: rules.ItemId; treasuryScroll: number } | undefined
const mapStates = new WeakMap<GameState, { revision: number; labels: Map<string, string> }>()
const rankNames = { 1: '一级都会', 2: '二级郡城', 3: '三级县城' } as const

function clearToast() {
  toast = undefined
  clearTimeout(toastTimer)
  const element = root.querySelector('#toast')
  if (element) {
    element.textContent = ''
    element.classList.remove('visible')
  }
}

function toastContent() {
  return toast ? escape(toast.text) + (toast.conflictOrderId ? btn('fix-order', '去改令', 'small wood', `data-order="${escape(toast.conflictOrderId)}"`) : '') : ''
}

function toastMessage(message: string, kind: NonNullable<typeof toast>['kind'] = 'error', conflictOrderId?: string) {
  toast = { text: message, kind, conflictOrderId }
  clearTimeout(toastTimer)
  const element = root.querySelector('#toast')
  if (element) {
    element.innerHTML = toastContent()
    element.classList.toggle('visible', !!message)
  }
  if (!conflictOrderId) toastTimer = window.setTimeout(clearToast, 4500)
}

function explain(error: unknown) {
  return error instanceof Error ? error.message : String(error)
}

function persist(state: GameState, previous?: GameState) {
  const snapshot = structuredClone(state)
  saveChain = saveChain.then(() => previous ? rules.savePlanningEdit(previous, snapshot) : rules.saveGame(snapshot)).then(info => {
    const existing = saves.findIndex(save => save.slot === info.slot)
    if (existing < 0) saves.unshift(info)
    else saves[existing] = info
    return true
  }).catch(error => { toastMessage(`自动存档失败。 ${explain(error)}`); return false })
  return saveChain
}

async function updateSaves() {
  try {
    saves = await rules.listSaves()
  } catch (error) {
    toastMessage(explain(error))
  }
}

async function changed(change: (next: GameState) => rules.OrderResult, message?: string) {
  if (!game || busy) return
  const before = game
  const next = { ...before }
  const result = change(next)
  if (!result.ok) {
    const signed = before.orders.find(order => order.id === result.conflictOrderId && order.source === 'manual')
    toastMessage(result.reason ?? '此操作未完成', 'error', signed?.id)
    return
  }
  busy = true
  root.inert = true
  try {
    if (!await persist(next, before)) return
    game = next
    if (message) toastMessage(message, 'feedback')
    return result
  } finally {
    busy = false
    root.inert = false
  }
}

function localAutonomyOrders(state: GameState, cityId: string) {
  return new Map(rules.listOrders(state, cityId).filter(order => order.source === 'autonomy')
    .map(order => [order.officerId, { order, title: orderTitle(order) }] as const))
}

async function applyAutonomy(state: GameState, cityId: string, mode: Autonomy, target?: string | null) {
  const before = localAutonomyOrders(state, cityId)
  if (await changed(next => rules.setAutonomy(next, cityId, mode, target))) {
    state = game!
    const after = localAutonomyOrders(state, cityId)
    const differences = [...new Set([...before.keys(), ...after.keys()])]
      .map(officer => ({ officer, before: before.get(officer), after: after.get(officer) }))
      .filter(change => change.before?.title !== change.after?.title)
    const first = (target ? differences.find(change => change.after?.order.targetCityId === target) : undefined)
      ?? differences.find(change => change.before && change.after)
      ?? differences[0]
    autonomyFeedback = {
      campaign: state.campaignId, month: state.month, revision: state.revision, cityId,
      text: first ? `${first.officer} · ${first.before?.title ?? '未派令'} → ${first.after?.title ?? '未派令'}` : '本月安排未变。',
      others: Math.max(0, differences.length - 1),
    }
  }
  rootLayout()
}

function rootLayout() {
  document.title = `三国策 · ${SCENARIOS[game?.scenario ?? scenario].name}`
  if (toast?.kind === 'feedback' && (modal === 'reports' || modal === 'end')) clearToast()
  const focusedSelect = document.activeElement instanceof HTMLSelectElement ? document.activeElement.name : ''
  const previous = root.querySelector<HTMLElement>('.game-screen')
  const nextView = mapPicking ? 'world' : scene
  worldCamera?.remember()
  worldCamera?.disconnect()
  worldCamera = undefined
  if (previous?.dataset.view === 'world' && !previous.hasAttribute('data-map-picking')) {
    overviewScroll = previous.querySelector<HTMLElement>('.world-city-list')?.scrollTop ?? 0
    worldPageScroll = window.scrollY
  } else if (previous?.dataset.view === 'city' && previous.dataset.selectedCity === selected) {
    cityScroll = previous.querySelector<HTMLElement>('.city-interior-page')?.scrollTop ?? 0
    cityPageScroll = window.scrollY
  }
  const dialogue = document.querySelector<HTMLElement>('.dialog-body')
  const modalScroll = dialogue?.scrollTop ?? 0
  disconnectTimelapse?.()
  disconnectTimelapse = undefined
  disconnectWorldMap?.()
  disconnectWorldMap = undefined
  root.innerHTML = (game ? gameLayout(game) : titleLayout()) + dialogLayout() + `<div id="toast" class="toast ${toast ? 'visible' : ''}" role="status">${toastContent()}</div>`
  root.querySelectorAll<HTMLImageElement>('.portrait-slot > img').forEach(showReadyPortrait)
  const replay = root.querySelector<HTMLElement>('.realm-replay')
  if (replay && game) disconnectTimelapse = connectTimelapse(replay, buildCampaignTimeline(game))
  const newDialogue = document.querySelector<HTMLElement>('.dialog-body')
  if (newDialogue) newDialogue.scrollTop = modalScroll
  const interior = root.querySelector<HTMLElement>('.city-interior-page')
  if (interior) interior.scrollTop = cityScroll
  const overview = root.querySelector<HTMLElement>('.world-city-list')
  if (overview) overview.scrollTop = overviewScroll
  const campaignCanvas = root.querySelector<HTMLCanvasElement>('[data-campaign-map] canvas')
  if (game && campaignCanvas) paintCampaignMap(campaignCanvas, worldCampaignRoutes(game))
  const cityCanvas = document.querySelector<HTMLCanvasElement>('#city-view')
  if (game && cityCanvas) paintCity(cityCanvas, game.cities[selected])
  paintCurrentBattlefield()
  const nextMap = document.querySelector<HTMLElement>('.map-viewport')
  if (nextMap && game) {
    worldCamera = connectWorldCamera(nextMap, worldView, game, next => {
      worldView = next
      const restoreFocus = root.querySelector('.atlas-overview-map')?.matches(':focus-visible')
      rootLayout()
      if (restoreFocus) root.querySelector<HTMLElement>('.atlas-overview-map')?.focus({ preventScroll: true })
    })
    disconnectWorldMap = connectWorldMap(nextMap)
  }
  const mapCanvas = root.querySelector<HTMLCanvasElement>('#world-map')
  if (mapCanvas) paintMap(mapCanvas, game, mapPicking && draft ? draft.cityId : selected, destinations(), draft?.targetCityId, SCENARIOS[scenario])
  if (game && (previous?.dataset.view !== nextView || previous.dataset.selectedCity !== selected || previous.hasAttribute('data-map-picking') !== mapPicking)) {
    window.scrollTo(0, mapPicking ? 0 : nextView === 'city' ? cityPageScroll : worldPageScroll)
  }
  if (focusedSelect) document.querySelector<HTMLSelectElement>(`select[name="${CSS.escape(focusedSelect)}"]`)?.focus({ preventScroll: true })
  setMusicScene(game ? modal === 'reports' ? 'report' : modal === 'end' ? game.phase === 'won' ? 'triumph' : 'elegy' : 'world' : 'opening')
}

function monthNewsLayout(inCity = false) {
  if (game?.phase !== 'planning' || modal || !monthNews) return ''
  const { report: settled, events } = monthNews
  const content = events.length ? newsList(events) : '<p>本月未收到新的他国动向。</p>'
  const actions = `<div class="month-news-actions">${btn('foreign-news', '查看全部', 'wood')}${btn('dismiss-news', '收起', 'wood')}</div>`
  const compactToggle = inCity ? `<button class="compact-news-toggle" data-action="toggle-news" aria-expanded="${!!monthNews.expanded}" aria-controls="month-news-copy">军情快报 <span>${escape(events[0]?.text ?? '本月暂无动向')}</span></button>` : ''
  return `<aside class="month-news" aria-label="军情快报" data-month-news data-news-month="${settled.month}" ${monthNews.expanded ? 'data-expanded' : ''}>
    <header><h2>军情快报 <small>${date(settled)}</small></h2>${compactToggle}${actions}</header>
    <div class="month-news-copy" id="month-news-copy" role="status" aria-atomic="true">${content}</div>
  </aside>`
}

function newsList(events: ReturnType<typeof collectMonthNews>) {
  return `<ul class="dispatch-list">${events.map(event => `<li data-news-kind="${event.kind}"><span class="dispatch-kind">${newsLabels[event.kind]}</span><span>${escape(event.text)}</span></li>`).join('')}</ul>`
}

function dismissMonthNews(restoreFocus: boolean) {
  if (!monthNews || modal) return
  monthNews = undefined
  rootLayout()
  if (restoreFocus) root.querySelector<HTMLElement>('[data-action="end-month"]')?.focus({ preventScroll: true })
}

function showReadyPortrait(image: HTMLImageElement) {
  if (image.complete && image.naturalWidth) image.parentElement?.setAttribute('data-ready', '')
}

root.addEventListener('load', event => {
  const image = event.target
  if (image instanceof HTMLImageElement && image.matches('.portrait-slot > img')) showReadyPortrait(image)
}, true)

function warmStartingPortraits(faction: PlayerFaction) {
  const setup = SCENARIOS[scenario]
  const city = setup.factions[faction].city
  warmPortraits(setup.garrisons?.[city] ?? OFFICER_DEFS.filter(person => person.faction === faction && person.cityId === city && !person.arrival).map(person => person.id))
}

function titleLayout() {
  const setup = SCENARIOS[scenario]
  const info = setup.factions[country]
  const cityArt = new URL(`./art/city-interior/rank-${cityRank(info.city)}.webp`, document.baseURI).href
  return `<main class="title-screen campaign-title" data-screen="title" data-lead-faction="${country}" style="--opening-art:url('${escape(cityArt)}');--ruler-color:${info.color}" ${modal ? 'inert' : ''}>
    <div class="title-landscape"><canvas id="world-map" aria-hidden="true"></canvas></div>
    <header class="title-nav"><div class="brand"><span class="brand-seal">策</span><span>${setup.era}</span></div><div class="top-actions">${btn('help', '玩法')}${btn('saves', '读档')}</div></header>
    <section class="start-frame" aria-label="选择势力">
      <div class="title-mast">
        <div class="title-copy"><div class="era-mark"><span></span>公元 ${setup.year} 年<span></span></div><h1>三国策</h1><p class="scenario-name">${setup.name}</p><p class="scenario-intro">${setup.intro.replace('。','。<br>')}</p></div>
        <div class="title-lead" aria-hidden="true"><img src="${escape(portraitUrl(info.lordId))}" alt="" fetchpriority="high">
          <div class="title-lead-caption">${flag(country)}<strong>${info.lordId}</strong><span>${info.city}</span></div>
        </div>
      </div>
      <div class="scenario-tabs" role="group" aria-label="选择剧本">${Object.values(SCENARIOS).map(s => btn('scenario', `${s.year} · ${s.name}`, '', `data-scenario="${s.id}" aria-pressed="${s.id === scenario}"`)).join('')}</div>
      <div class="faction-select">
        <div class="title-factions">${players.map(id => {
          const entry = setup.factions[id]
          const cities = CITY_DEFS.filter(c => (setup.cities[c.id]?.faction ?? c.faction) === id).length
          return `<button type="button" class="faction-card ${id === country ? 'selected' : ''}" data-faction="${id}" title="${entry.detail}" aria-pressed="${id === country}" style="--accent:${entry.color}">
            <img class="faction-portrait" src="${escape(portraitUrl(entry.lordId))}" width="724" height="724" alt=""><span class="faction-nation">${nameOf(id)}</span><span class="faction-caption"><strong>${entry.lordId}</strong><span>${entry.city} · ${cities} 城</span><small>${entry.goalHint}</small></span>
          </button>`
        }).join('')}</div>
        <div class="start-command"><p>${info.detail}</p><div class="difficulty-choice" role="group" aria-label="电脑难度"><span>电脑难度</span>${(['easy', 'standard'] as const).map(mode => btn('difficulty', mode === 'easy' ? '简单' : '标准', mode === difficulty ? 'current' : 'wood', `data-mode="${mode}" aria-pressed="${mode === difficulty}"`)).join('')}</div><div class="start-buttons">${saves.some(entry => entry.slot === 'auto') ? btn('continue', '继续战役', 'wood') : ''}${btn('start', busy ? '开局中…' : `以${info.lordId}开局`, 'gold', busy ? 'disabled' : '')}</div></div>
      </div>
    </section>
  </main>`
}

function destinations() {
  if (!game || !selected) return []
  const base = game.cities[mapPicking && draft ? draft.cityId : selected]
  if (!draft?.type || !['march', 'transfer', 'transport'].includes(draft.type)) return base.neighbors
  return base.neighbors.filter(id => draft!.type === 'march' ? game!.cities[id].faction !== game!.player : game!.cities[id].faction === game!.player)
}

function mapCityStates(state: GameState) {
  const previous = mapStates.get(state)
  if (previous?.revision === state.revision) return previous.labels
  const labels = new Map<string, string>()
  if (state.phase === 'planning') {
    for (const city of Object.values(state.cities)) {
      if (city.faction !== state.player) continue
      const mayShowMilitary = city.id !== state.homeCityId && city.autonomy === 'military' &&
        (city.targetCityId || total(city.troops) >= rules.foodIncome(city, state) * 20 - 9)
      const status = mayShowMilitary ? getAutonomyStatus(state, city.id).military : undefined
      const economy = city.agriculture === 100 && city.commerce === 100 && city.morale === 100
      const military = status && (city.targetCityId || status.label === '军事已满') ? status.label : undefined
      if (military || economy) labels.set(city.id, [military, economy ? '内政已满' : undefined].filter(Boolean).join(' · '))
    }
  }
  mapStates.set(state, { revision: state.revision, labels })
  return labels
}

function gameLayout(state: GameState) {
  const city = state.cities[selected]
  const mine = Object.values(state.cities).filter(candidate => candidate.faction === state.player)
  const allies = state.orders.filter(order => order.faction === state.player)
  const homeOrders = allies.filter(order => order.source === 'manual').length
  const view = mapPicking ? 'world' : scene
  const cityView = view === 'city'
  const owned = cityView && city.faction === state.player
  const free = owned ? rules.available(state, city.id) : undefined
  const metric = (key: string, label: string, value: number, unit = '') =>
    `<span class="scope-metric" data-scope-metric="${key}">${label} <b>${num(value)}${unit ? ` <small>${unit}</small>` : ''}</b></span>`
  const scope = cityView
    ? `<span class="scope-identity">${flag(city.faction)} <strong>${escape(city.id)}</strong></span>
      ${city.faction ? metric('morale', '军心', city.troopMorale ?? rules.BASE_TROOP_MORALE) : ''}
      ${free ? metric('troops', '可拨', total(free.troops), '兵') + metric('food', '可用', free.food, '粮') + metric('gold', '可用', free.gold, '钱')
        : city.faction ? metric('troops', '驻军', total(city.troops), '人') : ''}`
    : `${btn('territory', `${flag(state.player)} <b>${mine.length}<small> / ${Object.keys(state.cities).length} 城</small></b>`, 'scope-territory')}
      ${metric('troops', '驻军', mine.reduce((sum, current) => sum + total(current.troops), 0), '人')}
      ${metric('food', '粮草', mine.reduce((sum, current) => sum + current.food, 0), '粮')}`
  return `<main class="game-screen" data-screen="game" data-view="${view}" data-selected-city="${escape(selected)}" data-phase="${state.phase}" data-month="${state.month}" data-player="${state.player}" data-owned-cities="${mine.length}" ${mapPicking ? 'data-map-picking' : ''} ${modal && !mapPicking ? 'inert' : ''}>
    <header class="game-top scope-top" ${mapPicking ? 'inert' : ''}>
      ${cityView ? btn('back-world', '‹ 天下图', 'scope-map-back wood') : '<button data-action="home" class="brand" title="进入主公驻城"><span class="brand-seal">策</span><span>三国策</span></button>'}
      <div class="campaign-date"><strong>${date(state)}</strong></div>
      <div class="header-metrics scope-metrics" aria-label="${cityView ? '本城军资' : '全国军资'}">${scope}</div>
      <nav class="top-actions" aria-label="战役功能">
        ${btn(cityView && owned ? 'city-orders' : 'orders', cityView && owned ? '本城月令' : '全国月令')}${btn('roster', '武将册')}${btn('treasury', '国库')}${btn('reports', '月报')}${btn('saves', '存读档')}${btn('help', '玩法')}
      </nav>
      <div class="month-advance">${state.phase === 'won' || state.phase === 'lost' ? btn('end', '战役结局', 'gold') : btn('end-month', busy ? '结算中…' : state.phase === 'settling' ? '继续结算' : '结束本月', 'gold', busy ? 'disabled' : '')}</div>
    </header>
    ${view === 'city' ? cityLayout(state, city) : worldLayout(state)}
    ${cityView ? '' : monthNewsLayout()}
    <footer class="game-footer"><div><span class="footer-dot"></span> 主公驻城 · ${escape(state.homeCityId)}</div><div><b>${homeOrders}</b> 道亲派 <span class="divider"></span> <b>${allies.length - homeOrders}</b> 道自治</div><div>目标 · 占领三十六城</div></footer>
  </main>`
}

function activeCampaignReceipt(state: GameState) {
  const last = state.reports.at(-1)
  const expected = state.phase === 'planning' ? state.month - 1 : state.phase === 'settling' ? undefined : state.month
  return last && last.month === expected ? campaignReceipt(state, last) : undefined
}

function campaignReceiptLayout(state: GameState, city: string) {
  const receipt = activeCampaignReceipt(state)
  const group = selectedReceipt(receipt, receiptCity, city)
  return receipt && group ? receiptPanel(receipt, group, receiptExpanded) : ''
}

function worldCampaignRoutes(state: GameState) {
  if (mapPicking) return plannedRoutes(state, draft, restoreOrderId)
  const receipt = activeCampaignReceipt(state)
  const group = selectedReceipt(receipt, receiptCity, selected)
  const focus = receipt?.retreatNotice?.battle
  const lines = group?.lines ?? []
  const cause = focus && focus.cityId !== group?.cityId ? receipt?.groups.find(item => item.cityId === focus.cityId)?.lines ?? [] : []
  return [...lines, ...cause, ...plannedRoutes(state, undefined, undefined, selected)]
}

function worldLayout(state: GameState) {
  const mapCity = mapPicking && draft ? draft.cityId : selected
  const scale = mapScales[worldView.level]
  const labels = mapPicking ? undefined : mapCityStates(state)
  const isolatedHome = !mapPicking && hasIsolatedHome(state)
  const neighbors = destinations()
  return `<div class="game-body" ${mapPicking ? 'data-map-picking' : ''}>
      <section class="map-frame" aria-label="天下图" data-selected-city="${escape(mapCity)}">
        <div class="map-top"><div><span class="heading-mark"></span><h1>天下图</h1><span class="map-scale-name" aria-label="地图尺度">${scale.name}</span></div>
          <div class="map-context"><p class="map-hint">${mapPicking ? `从${escape(mapCity)}点选带箭头的邻城` : '亮底「我」为己城 · 点城入内'}</p>
          <div class="map-summary" aria-hidden="true"><strong></strong><span class="map-summary-figures"></span></div></div>
          <div class="map-zoom">${mapPicking ? btn('cancel-target', '返回派令', 'small') : ''}${btn('zoom-out', '−', 'small', 'aria-label="缩小地图"' + (worldView.level === 0 ? ' disabled' : ''))}${btn('zoom-in', '+', 'small', 'aria-label="放大地图"' + (worldView.level === mapScales.length - 1 ? ' disabled' : ''))}${btn('map-fit', '全图', 'small', 'aria-pressed="' + (worldView.level === 0) + '"')}${mapPicking ? '' : isolatedHome
            ? btn('home', '主公城 · 退路中断', 'small home-road-warning', 'data-home-road-blocked')
            : btn('home', '主公城', 'small')}</div>
        </div>
        ${mapPicking ? '' : campaignReceiptLayout(state, mapCity)}
        <div class="map-viewport" tabindex="0" aria-label="可平移的天下图"><div class="map-plane"><div class="map-surface${worldView.level === 0 ? ' map-fit' : ''}"><canvas id="world-map" data-detail="${scale.detail}" aria-label="山河、三级城池、道路与渡口"></canvas>
          ${Object.values(state.cities).map(candidate => {
            const dest = neighbors.includes(candidate.id)
            const owner = mapAllegiance(candidate.faction, state.player)
            const home = owner.mine && candidate.id === state.homeCityId
            const status = labels?.get(candidate.id)
            const rank = cityRank(candidate.id)
            return `<button type="button" data-city="${escape(candidate.id)}" data-city-rank="${rank}" data-owner="${candidate.faction ?? 'neutral'}" class="map-city ${owner.mine ? 'own-city' : ''} ${home ? 'home-city' : ''} ${candidate.id === mapCity ? 'active' : ''} ${dest ? 'nearby' : ''} ${draft?.targetCityId === candidate.id ? 'draft-target' : ''}" title="${escape(candidate.id)} · ${escape(owner.description)}" aria-label="${escape(candidate.id)}，${escape(owner.description)}，${rankNames[rank]}${home ? '，主公亲管' : status ? `，${escape(status)}` : ''}" aria-pressed="${candidate.id === mapCity}" ${mapPicking ? '' : `aria-describedby="city-figures-${candidate.index}"`} style="--x:${candidate.x}%;--y:${candidate.y}%;--flag:${colorOf(candidate.faction)}">
              <span class="map-caption" data-map-hidden><span class="map-owner">${escape(owner.label)}</span><span class="city-name">${escape(candidate.id)}</span></span>
              <span class="map-seal" data-map-hidden aria-hidden="true">${escape(owner.seal)}</span>
              ${status ? `<span class="map-city-status" data-map-hidden>${escape(status)}</span>` : ''}${mapPicking ? '' : worldCityFigures(state, candidate)}
            </button>`
          }).join('')}
          ${campaignMapMarkup(worldCampaignRoutes(state))}
          <div class="map-compass" aria-hidden="true"><span>北</span><i></i><b></b></div>
        </div></div></div>
        ${marchWavesPanel(mapPicking ? marchWaves(state, draft, restoreOrderId) : marchWaves(state).filter(wave => wave.target === mapCity || wave.routes.some(route => route.order.cityId === mapCity || 'source' in route.order && route.order.source === 'manual')), !mapPicking)}
        <div class="map-footer">
          <div class="atlas-overview">
            <button type="button" class="atlas-overview-map" aria-label="天下舆图，点图定位，方向键平移" title="点图定位 · 拖动平移"><canvas width="360" height="255" aria-hidden="true"></canvas><span class="atlas-view-window" aria-hidden="true"></span></button>
            <div class="atlas-overview-caption"><strong>天下舆图</strong><span>点图定位</span>${mapPicking ? '' : btn('locate-home', '回驻城', 'small atlas-home', `aria-label="在地图定位主公驻城${escape(state.homeCityId)}"`)}</div>
          </div>
          <div class="atlas-legends"><div class="map-legend" aria-label="城池图例">${([1, 2, 3] as const).map(rank => `<span><i class="rank-glyph" data-rank="${rank}"></i>${rankNames[rank]}</span>`).join('')}<span><i class="terrain-key road-key"></i>道路</span><span><i class="terrain-key crossing-key"></i>渡口</span></div>
          <div class="map-legend faction-legend" aria-label="势力图例">${mapFactionLegend(state.player)}</div></div><p>本月第 ${monthNumber(state)} 回合</p>
        </div>
      </section>
      ${mapPicking ? '' : `<aside class="city-frame" aria-label="城池簿">${worldCityOverview(state, selected)}</aside>`}
    </div>`
}

function localOfficers(city: City) {
  if (!game || !city.faction) return []
  return Object.values(game.officers).filter(person => person.cityId === city.id && person.faction === city.faction && ['free', 'travel'].includes(person.status)).sort((a, b) => a.index - b.index)
}

function resourceGauge(kind: string, title: string, value: number, cap: number, detail: string, fullLabel: string) {
  const full = value >= cap
  const percent = Math.min(100, Math.max(0, value * 100 / cap))
  return `<div class="resource" data-city-resource="${kind}" data-capacity-full="${full}">
    <span>${title}${full ? `<b class="full-stamp">${fullLabel}</b>` : ''}</span>
    <strong>${num(value)}</strong><span class="resource-capacity">上限 ${num(cap)}</span>
    <span class="resource-meter" role="meter" aria-label="${title}储量" aria-valuemin="0" aria-valuemax="${cap}" aria-valuenow="${Math.min(value, cap)}" style="--filled:${percent}%"><i></i></span>
    ${detail ? `<small>${detail}</small>` : ''}
  </div>`
}

function marchFromHome(state: GameState, target: City): string {
  const origin = state.cities[state.homeCityId]
  if (state.phase !== 'planning' || origin?.faction !== state.player || target.faction === state.player) return ''
  if (!origin.neighbors.includes(target.id)) {
    return `<p class="city-status">此城与主公驻城${escape(origin.id)}没有直接道路。</p>`
  }
  const free = rules.available(state, origin.id)
  const unavailable = !free.officerIds.length ? '本月没有待命武将。' : free.defenderIds.length <= 1 ? '出征前须留一将守城。' : ''
  const note = unavailable || (!target.faction ? '无主白城可派兵进驻。' : '')
  return `<div class="city-primary city-march">${btn('march-from-home', `从${escape(origin.id)}出征`, 'gold', `data-to="${escape(target.id)}"${unavailable ? ' disabled' : ''}`)}</div>${note ? `<p class="city-status">${note}</p>` : ''}${unavailable ? staffingHelp(state, origin) : ''}`
}

function cityLayout(state: GameState, city: City) {
  const home = city.id === state.homeCityId && city.faction === state.player
  const owned = city.faction === state.player
  const managed = owned && state.phase === 'planning'
  const available = rules.available(state, city.id)
  const count = total(city.troops)
  const rank = cityRank(city.id)
  const caps = cityLimits(city.id)
  const orders = state.orders.filter(order => order.cityId === city.id && order.faction === state.player)
  const enemies = city.neighbors.map(id => state.cities[id]).filter(next => next.faction !== state.player)
  const personnel = owned ? rules.getPersonnelCandidates(state, city.id) : undefined
  const conflicts = managed ? new Map(rules.manualOrderConflicts(state).map(issue => [issue.id, issue.reason])) : new Map<string, string>()
  const assigned = new Set(orders.map(order => order.officerId))
  const captains = localOfficers(city).filter(person => owned || person.status === 'free' && person.availableMonth <= state.month)
    .sort((a, b) => Number(assigned.has(a.id)) - Number(assigned.has(b.id)))
  const scout = !managed && marchFromHome(state, city)
  const autonomy = managed && !home ? getAutonomyStatus(state, city.id) : undefined
  const feedback = autonomyFeedback?.cityId === city.id && autonomyFeedback.campaign === state.campaignId &&
    autonomyFeedback.month === state.month && autonomyFeedback.revision === state.revision ? autonomyFeedback : undefined
  const returnToCommands = commandReturn?.cityId === city.id && commandReturn.campaign === state.campaignId && commandReturn.month === state.month
  const settings = managed && !home ? `<section class="city-section" id="city-autonomy" tabindex="-1" aria-labelledby="city-autonomy-heading"><h3 id="city-autonomy-heading">城市自治</h3><div class="segmented">${(Object.entries(modes) as [Autonomy, string][]).map(([mode, label]) => btn('mode', label, city.autonomy === mode ? 'current' : '', `data-mode="${mode}" aria-pressed="${city.autonomy === mode}"`)).join('')}</div>
    <p class="muted">${{ balanced: '兼顾守备、收支与人才。', economy: '先保守备，再发展农商与人才。', military: '整训兵马，可指定相邻出征目标。' }[city.autonomy]}</p>
    ${city.autonomy === 'military' ? `<label class="field-label">军事目标<select name="autonomy-target">${option('', '不指定 · 屯兵备战', city.targetCityId ?? '')}${enemies.map(next => option(next.id, `${next.id} · ${nameOf(next.faction)}`, city.targetCityId)).join('')}</select></label>` : ''}
    ${feedback ? `<p class="autonomy-feedback" role="status">${escape(feedback.text)}${feedback.others ? ` <span>另 ${feedback.others} 将调整</span>` : ''}</p>` : ''}
    ${autonomy?.military ? `<div class="autonomy-status"><b>${autonomy.military.label}</b><p>${autonomy.military.detail}</p>${autonomy.military.targetReadiness
      ? militaryTargetDetails(autonomy.military)
      : `<small>守备目标 ${num(autonomy.military.retained)} · 可出征 ${num(autonomy.military.dispatchable)} · 备兵目标 ${num(autonomy.military.targetTotal)} · 下月新增 ${num(autonomy.military.incomingTroops)}</small>`}</div>` : ''}
    ${autonomy?.economyFull ? '<p class="attention">内政已满</p>' : ''}
  </section>` : ''
  const management = home ? '主公亲管' : owned ? `${modes[city.autonomy]}自治` : city.faction ? '敌城侦察' : '无主白城'
  return `<section class="city-interior-page" aria-label="${escape(city.id)}城内"><div class="city-interior-inner">
    <header class="city-interior-heading">
      <div class="city-entry-title"><h1 tabindex="-1">${escape(city.id)}城内</h1>${flag(city.faction)} <span class="city-rank" data-rank="${rank}">${rankNames[rank]}</span><span class="city-locator">${escape(city.region)} · ${management}</span>
        ${home && hasIsolatedHome(state) ? '<a class="home-road-warning" data-home-road-blocked href="#city-neighbors" aria-label="退路中断，查看相邻城">退路中断</a>' : ''}</div>
      ${returnToCommands ? btn('return-national-orders', '返回全国月令', 'small wood') : ''}
    </header>
    ${campaignReceiptLayout(state, city.id)}
    <div class="city-interior-grid"><div class="city-interior-center">
      ${marchWavesPanel(marchWaves(state).filter(wave => wave.target === city.id || wave.routes.some(route => route.order.cityId === city.id)), true)}
      ${cityStage(rank, managed, activePlace, cityCommands(home, (personnel?.leads.length ?? 0) + (personnel?.captives.length ?? 0)))}
      ${managed && home && activePlace === 'military' ? recruitmentGoalCard(state, city) : ''}
      ${scout ? `<div class="city-place-panel">${scout}</div>` : ''}
      <section class="city-roster" aria-label="驻将名册"><header class="city-roster-title"><h2>${owned ? '驻将与月令' : '驻将'}</h2>
        ${owned ? `<p class="city-status"><b>${available.officerIds.length}</b> 将待命 · ${available.defenderIds.length} 将可留守 · 月供 ${num(available.maintenance)} 粮</p>` : ''}</header>
        ${managed && available.defenderIds.length < 2 ? staffingHelp(state, city) : ''}
        <div class="city-roster-list">${captains.length ? captains.map(person => {
          const order = orders.find(item => item.officerId === person.id || item.advisorId === person.id)
          const pending = person.status === 'travel' || person.availableMonth > state.month
          const ready = managed && available.officerIds.includes(person.id)
          const personId = `data-officer="${escape(person.id)}"`
          const card = `${portrait(person.id, true)}<span><b>${escape(person.id)}</b><small>${roleNames[person.role]}</small></span>`
          const canEdit = order?.source === 'manual' && order.type !== 'summon' && managed && home
          const conflict = order && conflicts.get(order.id)
          const task = conflict ? `<span class="task attention">${escape(conflict)}</span>` : order?.advisorId === person.id ? `<span class="task">留城献策 · 助${escape(order.officerId)}</span>` : order ? `<span class="task">${order.source === 'manual' ? '已签' : '自治'} · ${orderTitle(order)}</span>`
            : `<span class="task">${pending ? '下月可用' : ready ? '待命' : '留守'}</span>`
          return `<div class="captain-row${order ? ' assigned' : ''}">${btn('officer', card, 'captain', personId)}
            <div class="city-officer-actions">${task}${canEdit ? `<button type="button" class="small wood" data-edit="${escape(order.id)}" aria-label="${escape(person.id)}改令">改令</button>` : ''}${managed && order?.source === 'manual' ? `<button type="button" class="small wood" data-cancel="${escape(order.id)}" aria-label="${escape(person.id)}撤令">撤令</button>` : ''}</div></div>`
        }).join('') : '<p class="muted">未见驻将</p>'}</div>
      </section>
    </div><aside class="city-intel" aria-label="城市详情">
    <header class="city-intel-title"><h2>城情</h2></header>
    <div class="city-view"><canvas id="city-view" aria-label="${escape(city.id)}${rankNames[rank]}外观"></canvas><span class="troop-tag">${count ? `${troopNames[city.troopType]}守备` : '无驻军'}</span></div>
    <div class="city-content"><div class="city-resources">
      ${resourceGauge('gold', '钱', city.gold, caps.gold, owned ? `可用 ${num(available.gold)}` : '', '满仓')}
      ${resourceGauge('grain', '粮', city.food, caps.grain, owned ? `可用 ${num(available.food)}` : '', '满仓')}
      ${resourceGauge('troops', '驻军', count, caps.troops, owned ? `可拨 ${num(total(available.troops))}` : '', '满兵')}
    </div>
    <div class="city-traits"><span>农业 <b>${city.agriculture}</b></span><span>商业 <b>${city.commerce}</b></span><span>城防 <b>${city.defense}</b></span><span>民心 <b>${city.morale}</b></span></div>
    ${settings}
    <section class="city-section city-neighbors" id="city-neighbors" tabindex="-1"><h3>相邻城</h3><div class="neighbor-list">${city.neighbors.map(id => `<button type="button" data-city="${escape(id)}">${flag(state.cities[id].faction)}${escape(id)}</button>`).join('')}</div></section></div></aside>${monthNewsLayout(true)}</div></div></section>`
}

function staffingHelp(state: GameState, city: City) {
  const people = rules.getPersonnelCandidates(state, city.id)
  const free = rules.available(state, city.id)
  const home = city.id === state.homeCityId
  const lead = people.leads[0]
  const reason = free.defenderIds.length < 2 ? '本城缺少可出征的副将 · 出征须留一将守城。'
    : '本月无待命武将 · 可到本城月令改派或撤回。'
  return `<div class="campaign-staffing"><p><b>${reason}</b></p>
    <div>${btn('roster-deployable', '查看可调入武将', 'small wood', `data-to="${escape(city.id)}"`)}
    ${btn('campaign-talent', lead ? `本城人才 · ${escape(lead.id)}` : people.rumors ? `本城人才 · ${people.rumors} 条风闻` : '查看本城人才', 'small wood', `data-to="${escape(city.id)}"`)}
    ${home && free.officerIds.length && people.rumors ? btn('seek-local-talent', '寻访本城', 'small wood') : ''}</div>
  </div>`
}

function cityCommands(home: boolean, personnelCount: number) {
  const place = activePlace && cityPlaces[activePlace]
  if (!place) return ''
  const personnelAction = activePlace === 'domestic'
    ? btn('personnel', `人才与俘虏${personnelCount ? ` · ${personnelCount}` : ''}`, 'wood') : ''
  const actions = home ? place.commands.map(type =>
    btn('city-command', orderNames[type], 'wood', `data-type="${type}"`)).join('')
    : btn('city-plan', activePlace === 'military' ? '设置方针与军事目标' : '设置自治方针', 'wood', 'aria-controls="city-autonomy"')
  return actions + personnelAction
}

function militaryTargetDetails(military: NonNullable<ReturnType<typeof getAutonomyStatus>['military']>) {
  const { current, previous, baseRetained, threat, garrisonGap, commanderCapacity, commanderGap, committedTroops } = military.targetReadiness!
  const name = escape(current.targetCityId)
  const totalRequired = current.attackTroops + current.retained
  const delta = (before: number, after: number) => {
    const difference = after - before
    return difference ? `${difference > 0 ? '+' : '−'}${num(Math.abs(difference))}` : '持平'
  }
  return `<div class="military-target-details">
    <p>${name}守军 ${num(current.enemyTroops)} × 1.5 → 需攻城兵 ${num(current.attackTroops)}<br><small>向上取整，至少 ${num(rules.MIN_MARCH_TROOPS)} 人。</small></p>
    <p>本城留守 ${num(current.retained)} 人<br><small>${threat
      ? `取基础 ${num(baseRetained)} 与邻敌${escape(threat.cityId)} ${num(threat.troops)}（最多按 ${num(rules.MAX_MARCH_TROOPS)} 人计）÷ 2 的较大值。后者按 ${num(BATTALION_SIZE)} 人向上取整，得 ${num(threat.roundedHalf)} 人。`
      : `按本城基础守备 ${num(baseRetained)} 人。`}</small></p>
    <p>攻守合计 ${num(totalRequired)} 人${totalRequired !== current.targetTotal ? ` · 当前补征目标 ${num(current.targetTotal)} 人` : ''}<br><small>本月留城 ${num(military.currentTroops)}${committedTroops ? ` · 已派往目标 ${num(committedTroops)}` : ''} · 驻军距攻守目标差 ${num(garrisonGap)} 人<br>已签下月接收 ${num(military.incomingTroops)} 人 · 接收后仍缺 ${num(current.shortfall)} 人</small></p>
    <p><small>${commanderCapacity ? `${committedTroops ? '已派主将' : '最佳可出征武将'}最多带 ${num(commanderCapacity)} 人 · 单将带兵差额 ${num(commanderGap)} 人` : '暂无可出征武将，需另安排主将。'}${commanderGap && !committedTroops ? '<br>补兵可以缩小驻军缺口，单将上限由所派武将决定。' : ''}</small></p>
    ${previous ? `<p class="military-target-history">较上月锁令<br><small>${name}守军 ${delta(previous.enemyTroops, current.enemyTroops)} · 攻城兵 ${delta(previous.attackTroops, current.attackTroops)} · 本城留守 ${delta(previous.retained, current.retained)}<br>攻守合计 ${num(previous.attackTroops + previous.retained)} → ${num(totalRequired)}（${delta(previous.attackTroops + previous.retained, totalRequired)}）${previous.shortfallBasis === 'attackAndHold' ? ` · 接收后缺口 ${num(previous.shortfall)} → ${num(current.shortfall)}（${delta(previous.shortfall, current.shortfall)}）` : ''}</small></p>` : ''}
  </div>`
}

const modalNames: Record<Modal, string> = { order: '签发月令', orders: '本月军政安排', roster: '武将名册', officer: '武将详情', treasury: '国库', saves: '存档与读取', reports: '月度战报', help: '掌印须知', confirm: '锁定本月', end: '战役结局', personnel: '人才与俘虏', restart: '重开战役', territory: '天下归属' }
let orderCityOnly = false
function dialogLayout() {
  if (!modal || mapPicking) return ''
  return `<div class="overlay" data-overlay ${modal === 'reports' && reportCategory !== 'foreign' && (reportConcealed() || unseenCount(game?.reports.at(-1))) ? 'data-battle-concealed' : ''}><section class="dialog dialog-${modal}" role="dialog" aria-modal="true" aria-label="${modalNames[modal]}">
    <header class="dialog-header"><span class="heading-mark"></span><h2>${modalNames[modal]}</h2>${btn('close', '×', 'small', 'aria-label="关闭窗口"')}</header>
    ${modal === 'order' ? orderLayout() : `<div class="dialog-body">${modalContents()}</div>`}
  </section></div>`
}

function modalContents(): string {
  switch (modal) {
    case 'orders': return ordersLayout()
    case 'roster': return rosterLayout()
    case 'officer': return officerLayout()
    case 'treasury': return treasuryLayout()
    case 'personnel': return peopleLayout()
    case 'saves': return savesLayout()
    case 'reports': return reportsLayout()
    case 'help': return helpLayout()
    case 'territory': return territoryLayout()
    case 'confirm': return `<p class="lead">${busy ? '正在处理内政、调运与战斗…' : `${game ? date(game) : ''} · 本月月令即将锁定`}</p><p class="muted">未派令的武将留守。各势力将按月结顺序行动，完成后可查看战果。</p><div class="dialog-actions">${btn('orders', '检查派令', 'wood', busy ? 'disabled' : '')}${btn('confirm-month', busy ? '结算中…' : '确认结束本月', 'gold', busy ? 'disabled' : '')}</div>`
    case 'end': return endingLayout()
    case 'restart': return `<p class="lead">返回开局，重新选择主公。</p><p class="muted">手动存档可继续读取。开始新战役时会更新自动档。</p><div class="dialog-actions">${btn('saves', '打开存读档', 'wood')}${btn('new-campaign', '返回开局', 'gold')}</div>`
    default: return ''
  }
}

function endingLayout() {
  if (!game) return ''
  const state = game
  const { player } = state
  const lord = state.factions[player].lordId
  const won = state.phase === 'won'
  const cities = Object.values(state.cities).filter(city => city.faction === player).length
  const lookup = lostBattle(state, lord)
  const lastCity = won ? campaignChronicle(state).final?.battle.cityId : lookup?.battle.cityId
  const art = new URL(`./art/city-interior/rank-${cityRank(lastCity ?? state.homeCityId)}.webp`, document.baseURI).href
  const ending = state.reports.at(-1)?.entries.findLast(entry => entry.type === 'politics' && entry.faction === player && entry.text.includes('灭亡'))
  const headline = ending?.text.split(' · ')
  const title = won ? '天下一统' : '大业未成'
  const hint = won ? '三十六城，今归一统。' : headline?.[1] ?? '本局战事已终。'
  return `<div class="ending campaign-ending" data-ending="${won ? 'won' : 'lost'}" style="--ending-art:url('${escape(art)}')">
    <div class="ending-illustration" aria-hidden="true"><img src="${escape(portraitUrl(lord))}" alt=""></div>
    <div class="ending-title"><p>${date(state)} · ${escape(lord)}</p><h3>${title}</h3><span class="ending-verdict">${escape(hint)}</span><strong class="ending-count">${cities} ／ 36 城</strong></div>
  </div>
  ${annalsLayout(state)}
  ${won ? victoryChronicle(state) : lookup ? lossChronicle(lookup, lord, headline?.[2]) : ''}
  <div class="dialog-actions">${lookup && !won
    ? btn('chronicle-battle', '回看最终战报', 'wood', `data-month="${lookup.month.month}" data-battle="${escape(lookup.battle.id)}"`)
    : btn('reports', '回看最终战报', 'wood')}${btn('restart', '重开战役', 'gold')}</div>
  ${!won && headline?.[3] ? `<details class="ending-assets"><summary>国库去向</summary><p>${escape(headline[3])}</p></details>` : ''}`
}

function annalsLayout(state: GameState) {
  const a = campaignAnnals(state)
  return `<section class="campaign-annals"><header><span>${SCENARIOS[state.scenario ?? 'chibi208'].name} · 历时 ${a.months} 个月</span><h3>${escape(state.factions[state.player].lordId)}本纪</h3></header>
    <div class="annals-summary"><p>起兵 <b>${a.startCities}</b> 城 → 极盛 <b>${a.peakCities}</b> 城（${date(a.peak)}）→ 终局 <b>${a.endCities}</b> 城</p>
    <p>交锋 ${a.wins} 胜 ${a.losses} 败 · 攻取 ${a.captures} 城次</p>
    ${a.merit ? `<p>头号功臣 <b>${escape(a.merit.officerId)}</b> · 参胜 ${a.merit.wins} 场，歼敌 ${num(a.merit.kills)} 人</p>` : ''}</div>
    <div class="annals-spread">${timelapseMarkup()}<section class="annals-years"><h4>大事年表</h4><ol>${a.events.map(e => `<li><small>${date(e.frame)}</small><strong>${e.title}</strong><span>${escape(e.detail)}</span>
    ${e.reportMonth !== undefined && state.reports.length ? btn('annal-report', e.battleId ? '看战报' : '看月报', 'small', `data-month="${e.reportMonth}" ${e.battleId ? `data-battle="${escape(e.battleId)}"` : ''}`) : ''}</li>`).join('')}</ol></section></div></section>`
}

function lostBattle(state: GameState, lord: string) {
  for (const month of state.reports.toReversed()) {
    const battle = month.battles.findLast(item => item.retreats.some(person => person.officerId === lord && person.disposition === 'dead'))
    if (!battle) continue
    const attacked = battle.attacker.officerId === lord
    const battlefield = battle.cityId
    const backroad = attacked ? month.battles.slice(0, month.battles.indexOf(battle)).findLast(item =>
      item.cityId === battle.originCityId && item.winner === 'attacker' && item.defenderFaction === state.player && item.owner !== state.player) : undefined
    return { month, battle, attacked, battlefield, backroad }
  }
}

function lossChronicle(last: NonNullable<ReturnType<typeof lostBattle>>, lord: string, whiteCities?: string) {
  const { battle, attacked, battlefield, backroad } = last
  const remaining = attacked ? battle.attackerRemaining : battle.defenderRemaining
  const opponent = attacked ? battle.defender : battle.attacker
  const opponentSide = attacked ? '守将' : '来将'
  const rival = opponent ? `${escape(nameOf(battle.owner))}军${opponentSide} ${escape(opponent.officerId)}` : escape(nameOf(battle.owner)) + '军'
  const verdict = attacked ? `${escape(lord)}自${escape(battle.originCityId)}攻${escape(battlefield)}失利，${rival}守住城池。`
    : `${rival}自${escape(battle.originCityId)}出兵，攻破${escape(battlefield)}。`
  return `<section class="ending-last-stand" aria-label="决定性战事">
    <h4>最后一战 · ${escape(battlefield)}</h4><p>${verdict}</p>
    ${backroad ? `<p class="ending-broken-route">${escape(backroad.attacker.officerId)}在同月先夺${escape(backroad.cityId)}，${escape(lord)}已无法退回出发地。</p>` : ''}
    <p>交锋 ${num(battle.rounds.length)} 轮后，${attacked ? escape(lord) : '守军'}余兵 <strong>${num(remaining)} 人</strong>。${remaining ? '余部因无退路遣散，' : '兵尽无退路，'}${escape(lord)}战死。</p>
    ${whiteCities && whiteCities !== '无余城' ? `<p class="ending-white-cities">${escape(whiteCities)}</p>` : ''}
  </section>`
}

function victoryChronicle(state: GameState) {
  const { merit, final, linkedMonths, history } = campaignChronicle(state)
  const timestamp = (month: MonthReport) => `${date(month)} · 第 ${monthNumber(month)} 回合`
  const reference = ({ month, battle, category }: { month: MonthReport; battle?: BattleReport; category?: string }, label = '回看此战报') =>
    btn('chronicle-battle', label, 'small', `data-month="${month.month}"${battle ? ` data-battle="${escape(battle.id)}"` : ''}${category ? ` data-category="${category}"` : ''}`)
  const action = merit?.battle.winner === 'attacker' ? '攻取' : '守住'
  let lastCapture = '三十六城皆归一统。'
  if (final) {
    const { battle } = final
    const force = `${num(total(battle.attacker.troops))} 名${troopNames[battle.attacker.troopType]}`
    const march = `${escape(battle.attacker.officerId)}率 ${force}自${escape(battle.originCityId)}出发`
    const when = linkedMonths === undefined || !merit ? '' : linkedMonths === 0 ? `${escape(merit.battle.cityId)}之战同月稍后，` : `距${escape(merit.battle.cityId)}之战 ${num(linkedMonths)} 个月，`
    lastCapture = battle.rounds.length ? `${when}${march}，攻取${escape(battle.cityId)}，交锋 ${battle.rounds.length} 轮，战后余兵 ${num(battle.attackerRemaining)} 人。`
      : `${when}${march}。${escape(battle.cityId)}${battle.defenderFaction ? '无人应战' : '原为白城'}，${num(battle.attackerRemaining)} 人直接进驻。`
  }
  const city = final ? escape(final.battle.cityId) : ''
  let historyCard = ''
  if (history?.kind === 'white') {
    const cause = history.location ? history.cause.replace(/战死$/, `在${history.location}战死`) : history.cause
    historyCard = `<article class="chronicle-event chronicle-history"><p class="muted">${timestamp(history.month)}</p><h5>${city}转为白城</h5><p>${escape(cause)}，${escape(history.fall)}。月报记载${city}随之变为白城。</p>${reference(history, '回看转白月报')}</article>`
  } else if (history?.kind === 'deserted') {
    historyCard = `<article class="chronicle-event chronicle-history"><p class="muted">${timestamp(history.month)}</p><h5>${city}驻军离散</h5><p>月报记载月供为 0 粮，${num(history.count)} 人因缺粮离散。</p>${reference(history, '回看离散月报')}</article>`
  } else if (history?.kind === 'observed') {
    const { lastForce, firstUnguarded } = history
    historyCard = `<article class="chronicle-event chronicle-history"><h5>${city}的守军记录</h5><p>${date(lastForce.month)}最后记有兵力：${escape(lastForce.description)}。${date(firstUnguarded.month)}的战报记录无人应战。两条记录之间的去向未见记载。</p><div class="row-tools">${reference(lastForce, '回看有兵记录')}${reference(firstUnguarded, '回看无人应战记录')}</div></article>`
  }
  return `<section class="ending-chronicle" aria-label="本局征战纪事"><h4>本局征战纪事</h4>
    ${merit ? `<article class="chronicle-event"><p class="muted">${timestamp(merit.month)}</p><h5>功臣 · ${escape(merit.officerId)}${action}${escape(merit.battle.cityId)}</h5><p>${merit.retreatTo ? '击退' : '击败'}${escape(merit.opponent)}所率 ${num(merit.enemies)} 名敌兵，交锋 ${merit.battle.rounds.length} 轮，我军战后余 ${num(merit.battle.winner === 'attacker' ? merit.battle.attackerRemaining : merit.battle.defenderRemaining)} 人。${merit.retreatTo ? `${escape(merit.opponent)}撤往${escape(merit.retreatTo)}。` : ''}</p>${reference(merit)}</article>` : '<p class="muted">存档中暂无有交锋的胜仗可回看。</p>'}
    ${historyCard}
    <article class="chronicle-event chronicle-final">${final ? `<p class="muted">${timestamp(final.month)}</p>` : ''}<h5>最后一城${final ? ` · ${escape(final.battle.cityId)}` : ''}</h5><p>${lastCapture}</p></article></section>`
}

function scoutedDefense(state: GameState, target: City) {
  return target.faction ? defenderArmy(state, target, supply(target).troops) : undefined
}

function marchMatchupLabel(state: GameState, order: OrderInput) {
  const target = order.targetCityId ? state.cities[order.targetCityId] : undefined
  return target && !scoutedDefense(state, target) ? '目标无驻军，可自选兵种。' : '步克骑 · 骑克弓 · 弓克步'
}

const troopOrders: OrderType[] = ['march', 'transfer']
const travelOrders: OrderType[] = [...troopOrders, 'transport']
const targetedPersonnel: OrderType[] = ['pursue', 'recruitPrisoner', 'release']
const quickOrder = (type: OrderType) => type === 'train' || type === 'recruit' && !recruitmentDraft
const hasOrderDetails = (type: OrderType) => travelOrders.includes(type) || targetedPersonnel.includes(type) || type === 'recruit' && !!recruitmentDraft
const currentTroopTotal = (order: OrderInput) => order.troops ?? 0
const travelTargets = (state: GameState, order: OrderInput, city: City) => city.neighbors
  .map(id => state.cities[id]).filter(neighbor => order.type === 'march' ? neighbor.faction !== state.player : neighbor.faction === state.player)

function troopRange(state: GameState, order: OrderInput, free: rules.Availability) {
  const march = order.type === 'march'
  const training = state.orders.some(other => other.cityId === order.cityId && other.type === 'train' && other.id !== restoreOrderId)
  const available = Math.max(0, free.troops - (training ? 1 : 0))
  const room = !march && order.targetCityId ? rules.receivingRoom(state, order.targetCityId, restoreOrderId).troops : rules.MAX_TRANSFER_TROOPS
  const advisorInt = order.advisorId ? rules.effectiveStats(state, order.advisorId).intelligence : 0
  const type = order.troopType ?? rules.customaryTroopType(order.cityId)
  const max = march ? Math.min(available, Math.max(0, ...free.officerIds.map(id => {
    const stats = rules.effectiveStats(state, id)
    if (id === order.advisorId || Math.max(stats.intelligence, advisorInt) < rules.TACTICS[order.tactic ?? 'standard'].intelligence) return 0
    const gold = free.gold - rules.tacticFee({ ...order, officerId: id })
    const food = order.tactic === 'assault' ? Math.floor(free.food * 5 / 6) : free.food
    return Math.min(rules.marchCapacity(stats.leadership), rules.affordableMarchSize(order.cityId, type, gold), rules.affordableMarchFood(food))
  })))
    : Math.min(available, room, rules.MAX_TRANSFER_TROOPS, rules.affordableTransferFood(free.food))
  const min = march ? rules.MIN_MARCH_TROOPS : 0
  if (free.defenderIds.length < 2 || !free.officerIds.length || max < min || !march && free.gold < rules.LOGISTICS_BASE_GOLD)
    return { min: 0, max: 0 }
  return { min, max }
}

function cargoRanges(state: GameState, order: OrderInput, free: rules.Availability) {
  const room = order.targetCityId ? rules.receivingRoom(state, order.targetCityId, restoreOrderId) : undefined
  const ready = free.defenderIds.length >= 2 && free.officerIds.length > 0 && free.gold >= rules.LOGISTICS_BASE_GOLD
  return {
    gold: { min: 0, max: ready ? Math.max(0, Math.min(rules.MAX_TRANSPORT_GOLD, free.gold - rules.LOGISTICS_BASE_GOLD, room?.gold ?? Infinity)) : 0 },
    food: { min: 0, max: ready ? Math.max(0, Math.min(rules.MAX_TRANSPORT_FOOD, free.food, room?.food ?? Infinity)) : 0 },
  }
}

function draftRecruitmentGoal(order: OrderInput): rules.RecruitmentGoal | undefined {
  if (order.type === 'recruit' && recruitmentDraft)
    return { cityId: order.cityId, target: recruitmentDraft.target, officerId: recruitmentDraft.officerIds[0] ?? order.officerId, officerIds: recruitmentDraft.officerIds }
}

function startRecruitmentGoalDraft(state: GameState, city: City) {
  const current = state.recruitmentGoal
  return current && !current.stopped && current.cityId === city.id ? { target: current.target, updating: true, officerIds: [...(current.officerIds ?? [current.officerId])] }
    : { target: withinRange(Math.ceil((city.troops + 5_000) / 1000) * 1000, recruitmentGoalRange(state, city, false)), updating: false, officerIds: [] as string[] }
}

function draftOfficerPreview(state: GameState, order: OrderInput) {
  if (!order.officerId) return { html: '', reason: '', ready: false }
  const preview = rules.previewOrder(state, order, restoreOrderId)
  return { html: orderPreview(preview), reason: preview.reason ?? '', ready: preview.ok }
}

function orderParameterReason(order: OrderInput) {
  if (travelOrders.includes(order.type)) {
    if (!order.targetCityId) return '请先选择相邻目标城。'
    if (game) {
      const free = rules.available(game, order.cityId, restoreOrderId)
      if (free.defenderIds.length < 2) return '每城至少留一将。先调来一名武将，或撤回另一道外派令。'
      if (!free.officerIds.length) return '本月已无待命武将。'
      if (order.type !== 'march' && free.gold < rules.LOGISTICS_BASE_GOLD) return `本城可用的钱不足 ${rules.LOGISTICS_BASE_GOLD}，付不起路费。`
    }
  }
  if (targetedPersonnel.includes(order.type) && !order.targetOfficerId) return '请先选择人事对象。'
  const goal = draftRecruitmentGoal(order)
  if (goal && game && recruitmentDraft) {
    if (recruitmentGoalRange(game, game.cities[goal.cityId], recruitmentDraft.updating).full)
      return '本城预计没有一档征兵的空位。'
    if (!goal.officerIds?.length) return '请选择负责备兵的武将'
    const quote = rules.quoteRecruitmentGoal(game, goal)
    return rules.recruitmentTargetReason(goal.cityId, goal.target) ?? (!recruitmentDraft.updating && !quote.orders.length ? quote.reason : '') ?? ''
  }
  if (troopOrders.includes(order.type)) {
    if (game && order.type === 'march' && order.tactic && rules.TACTICS[order.tactic].intelligence) {
      const threshold = rules.TACTICS[order.tactic].intelligence
      const free = rules.available(game, order.cityId, restoreOrderId)
      const availableInt = free.officerIds.map(id => rules.effectiveStats(game!, id).intelligence)
      if (Math.max(0, ...availableInt) < threshold) return `需智力 ${threshold}，本城暂无可领此计的主将或军师。`
    }
    if (order.type === 'march' && currentTroopTotal(order) < rules.MIN_MARCH_TROOPS)
      return `本月无法凑齐出征所需的 ${num(rules.MIN_MARCH_TROOPS)} 人，请查看待命武将、可拨兵力和钱粮。`
  }
  if (order.type === 'transport' && !order.gold && !order.food) {
    if (game && order.targetCityId) {
      const ranges = cargoRanges(game, order, rules.available(game, order.cityId, restoreOrderId))
      if (!ranges.gold.max && !ranges.food.max) return '两城之间本月没有可拨出且能入库的钱粮。'
    }
    return '至少选一项要运的钱或粮。'
  }
  return ''
}

function orderDetails(state: GameState, order: OrderInput, city: City, free: rules.Availability) {
  const people = rules.getPersonnelCandidates(state, city.id)
  const travel = travelOrders.includes(order.type)
  const person = targetedPersonnel.includes(order.type)
  const targets = travel ? travelTargets(state, order, city) : []
  const subjects = order.type === 'pursue' ? people.leads : order.type === 'recruitPrisoner' ? people.captives.filter(person => person.role === 'ordinary') : people.captives
  const targetOptions = targets.map(target => {
    const guard = order.type === 'march' ? scoutedDefense(state, target) : undefined
    const label = order.type === 'march' ? guard ? troopNames[guard.troopType] : '无驻军' : troopNames[target.troopType]
    return option(target.id, `${target.id} · ${nameOf(target.faction)} · ${label}`, order.targetCityId)
  }).join('')
  const lead = order.type === 'pursue' ? people.leads.find(person => person.id === order.targetOfficerId) : undefined
  const troop = troopOrders.includes(order.type) ? troopRange(state, order, free) : undefined
  const cargo = order.type === 'transport' ? cargoRanges(state, order, free) : undefined
  const select = (key: string, label: string, values: string) => `<label class="field-label">${label}<select name="${key}">${values}</select></label>`
  return `
    ${travel ? `<div class="form-row">${select('targetCityId', '相邻目标', option('', '请选择目标城', order.targetCityId ?? '') + targetOptions)}${btn('pick-target', '从地图选', 'wood', targets.length ? '' : 'disabled')}</div>` : ''}
    ${order.type === 'march' ? `<div class="form-row troop-select">${select('troopType', '出征兵种', Object.entries(troopNames).map(([value, label]) => option(value, label, order.troopType)).join(''))}<p class="muted" id="march-matchup">${marchMatchupLabel(state, order)}</p></div>` : ''}
    ${order.type === 'march' ? tacticFields(state, order, free) : ''}
    ${troop ? `${quantitySlider('troopTotal', order.type === 'march' ? '出征总兵数' : '随行总兵数', currentTroopTotal(order), troop, '人', 100)}
      <p class="quantity-note">本城可拨 ${num(free.troops)} 人 · 军心 ${num(city.troopMorale)}${order.type === 'transfer' ? ' · 选 0 人可让武将独行' : ''}</p>` : ''}
    ${order.type === 'march' ? `<div class="campaign-postures" role="group" aria-label="一键拨兵">
      ${btn('march-posture', '兼顾守城', 'small wood', `data-posture="protect" aria-pressed="${!marchEdited && marchPosture === 'protect'}"${free.defenderIds.length < 2 || !free.officerIds.length ? ' disabled' : ''}`)}
      ${btn('march-posture', '集中出征', 'small wood', `data-posture="concentrate" aria-pressed="${!marchEdited && marchPosture === 'concentrate'}"${free.defenderIds.length < 2 || !free.officerIds.length ? ' disabled' : ''}`)}
    </div><p id="march-muster" class="muted">${marchMusterDetails(order)}</p>
      <p id="march-estimate" class="march-estimate">${marchEstimate(state, order, free)}</p>` : ''}
    ${order.type === 'recruit' && recruitmentDraft ? recruitmentGoalFields(state, city, recruitmentDraft.target, recruitmentDraft.updating, recruitmentDraft.officerIds) : ''}
    ${cargo ? `<div class="cargo-quantities">${quantitySlider('gold', '运钱', order.gold ?? 0, cargo.gold, '钱', 10)}
      ${quantitySlider('food', '运粮', order.food ?? 0, cargo.food, '粮', 100)}</div>
` : ''}
    ${person ? `<div class="form-row">${select('targetOfficerId', '人事对象', option('', '请选择人物', order.targetOfficerId ?? '') + subjects.map(officer => option(officer.id, officer.id, order.targetOfficerId)).join(''))}</div>` : ''}
    ${order.type === 'pursue' ? `<p class="muted" id="pursuit-lead-hint">${lead ? escape(pursuitLeadHint(state, lead)) : ''}</p>` : ''}`
}

function dispatchCost(order: OrderInput) {
  const cost = rules.pricedOrderCost(order)
  if (order.type === 'transfer') return `路费 ${num(cost.gold)} 钱 · 调兵粮 ${num(cost.food)} 粮`
  if (order.type === 'transport') return `运费 ${num(rules.LOGISTICS_BASE_GOLD)} 钱 · 随行 ${num(order.gold ?? 0)} 钱、${num(order.food ?? 0)} 粮`
  return `本令花费 ${num(cost.gold)} 钱${cost.food ? `、${num(cost.food)} 粮` : ''}`
}

function orderSummary(order: OrderInput) {
  const summary = [
    order.targetCityId, order.targetOfficerId, order.troopType && troopNames[order.troopType],
    troopOrders.includes(order.type) ? `${num(currentTroopTotal(order))} 人` : '',
    order.type === 'recruit' ? `${num(order.amount ?? 0)} 人` : '',
    order.type === 'transport' ? `${num(order.gold ?? 0)} 钱、${num(order.food ?? 0)} 粮` : '',
    order.type === 'train' ? '全驻军训练' : '',
  ].filter(Boolean)
  return summary.length ? `<p class="order-plan-summary">${escape(summary.join(' · '))}</p>` : ''
}

function orderCandidates(state: GameState, order: OrderInput, city: City) {
  const batch = rules.RECRUIT_STEP
  const enlist = order.type === 'recruit' && !recruitmentDraft
  const free = rules.available(state, city.id, restoreOrderId)
  const cityLimit = enlist ? Math.min(rules.affordableRecruitment(free.gold, free.food),
    Math.floor(rules.receivingRoom(state, city.id, restoreOrderId).troops / batch) * batch) : 0
  const candidates = localOfficers(city).map(officer => {
    const limit = enlist ? Math.min(cityLimit, rules.recruitCapacity(rules.effectiveStats(state, officer.id).politics, city.morale, officer.id)) : 0
    const midpoint = Math.round((batch + limit) / (2 * batch)) * batch
    const chosen = adjustingRecruit?.officerId === officer.id ? adjustingRecruit.amount : restoreOrderId ? order.amount : undefined
    const amount = Math.max(batch, Math.min(limit, chosen ?? midpoint))
    const proposed = { ...order, officerId: officer.id, ...(enlist && { amount }) }
    const preview = rules.previewOrder(state, proposed, restoreOrderId, enlist || order.type === 'march')
    const assigned = state.orders.find(item => (item.officerId === officer.id || item.advisorId === officer.id) && item.id !== restoreOrderId)
    const busy = !!assigned
    const reason = busy ? `本月已领${orderNames[assigned.type]}令` : preview.ok ? undefined : preview.reason ?? '暂不可领令'
    const metric = orderOfficerMetric(state, order, officer, preview)
    if (enlist) {
      metric.score = [limit, metric.stats.politics]
      metric.result = recruitCostLabel(amount, preview)
    }
    return { officer, reason, metric, busy, amount, limit, preview }
  }).sort((a, b) => {
    if (a.busy !== b.busy) return Number(a.busy) - Number(b.busy)
    if (Boolean(a.reason) !== Boolean(b.reason)) return Number(Boolean(a.reason)) - Number(Boolean(b.reason))
    for (const [index, value] of a.metric.score.entries()) {
      const difference = (b.metric.score[index] ?? 0) - value
      if (difference) return difference
    }
    return a.officer.index - b.officer.index
  })
  return `<section class="order-candidate-comparison" aria-label="选择武将">
    <h3 tabindex="-1">选择武将</h3>
    ${candidates.length ? `<ul>${candidates.map(({ officer, metric, reason, busy, amount, limit, preview }, index) => {
      const card = orderCandidateCard(officer, metric, !quickOrder(order.type) && officer.id === order.officerId, reason, index === 0 && !reason)
      if (!enlist || reason) return `<li class="candidate-row${busy ? ' assigned' : ''}">${card}</li>`
      const open = officer.id === adjustingRecruit?.officerId
      return `<li class="candidate-row recruit-row" data-recruit-amount="${amount}" data-recruit-max="${limit}">${card}
        ${limit > batch ? btn('adjust-recruit', '调人数', 'adjust-recruit', `aria-label="调整${escape(officer.id)}征兵人数" aria-expanded="${open}"`) : ''}
        ${open && limit > batch ? recruitSlider(officer.id, limit, amount, preview) : ''}</li>`
    }).join('')}</ul>`
      : '<p class="muted">本城没有可用武将。</p>'}
  </section>`
}

function orderLayout() {
  if (!game || !draft) return ''
  const city = game.cities[draft.cityId]
  const free = rules.available(game, city.id, restoreOrderId)
  const old = game.orders.find(order => order.id === restoreOrderId)
  const details = orderStep === 'details'
  if (travelOrders.includes(draft.type) && !travelTargets(game, draft, city).length) {
    const march = draft.type === 'march'
    const purpose = draft.type === 'transport' ? '运输钱粮' : '调动人马'
    const reason = !city.neighbors.length ? '本城没有相连的道路。' : march
      ? `${city.neighbors.map(escape).join('、')}均属己方。可将人马调往前线，或在前线城设置军事自治目标。`
      : `${purpose}需要一座道路相连的己方城。本城通往${city.neighbors.map(escape).join('、')}，占领其中一城后即可派遣。`
    const next = march ? btn('plan-transfer', '调动武将', 'gold') : btn('march-from-home', '查看出征', 'gold')
    return `<form id="order-form" data-order-step="details" data-order-type="${draft.type}"><div class="dialog-body">
      <div class="order-intro"><div><p>${escape(city.id)} · 军事</p><strong>${orderNames[draft.type]}</strong></div></div>
      <h3>${escape(city.id)}${march ? '没有可出征的相邻城' : '尚无相邻己城'}</h3>
      <p class="quick-order-hint">${reason}</p></div>
      <footer class="order-footer"><div class="dialog-actions">${old ? `<button type="button" class="wood" data-cancel="${escape(old.id)}">撤回原令</button>` : ''}
      ${btn('close', '返回', 'wood')}${city.neighbors.length && free.defenderIds.length > 1 && free.officerIds.length ? next : ''}</div></footer></form>`
  }
  const quick = quickOrder(draft.type)
  const trainingCost = draft.type === 'train' && free.officerIds.length
    ? rules.previewOrder(game, { ...draft, officerId: free.officerIds[0] }, restoreOrderId, false).cost : undefined
  const preview = details || quick ? undefined : draftOfficerPreview(game, draft)
  const reason = details ? orderParameterReason(draft) : preview?.reason ?? ''
  return `<form id="order-form" data-order-step="${orderStep}" data-order-type="${draft.type}" novalidate>
    <div class="dialog-body">
      <div class="order-intro"><div><p>${escape(city.id)} · ${old ? '改派月令' : '签发月令'}</p><strong>${orderNames[draft.type]}</strong></div>
        ${draft.type === 'recruit' && !old && (quick || details) ? btn('toggle-recruitment-goal', recruitmentDraft ? '返回本月征兵' : '设置备兵目标', 'small wood', `aria-pressed="${!!recruitmentDraft}"`) : ''}</div>
      ${['farm', 'commerce', 'visit', 'repair', 'pursue', 'recruitPrisoner', 'transfer', 'transport'].includes(draft.type)
        ? `<p class="quick-order-hint" data-dispatch-cost>${dispatchCost(draft)}</p>` : ''}
      ${draft.type === 'recruitLocal' ? localRecruitTerms(game, city.id) : ''}
      ${details ? orderDetails(game, draft, city, free) : (quick ? draft.type === 'train'
        ? `<p class="quick-order-hint">点将操练全驻军 · ${num(marchGarrison(game, city, free, restoreOrderId))} 人 · 军心 ${city.troopMorale}${trainingCost ? ` · 花 ${num(trainingCost.gold)} 钱、${num(trainingCost.food)} 粮` : ''}</p>`
        : `<p class="quick-order-hint">点将按默认人数征兵。点「调人数」可比较月供和军心，再确认征兵。普通新兵军心 ${rules.NEW_RECRUIT_MORALE}，仁德武将募兵军心 40，下月按人数与驻军合编。</p>`
        : orderSummary(draft)) + orderCandidates(game, draft, city)}
      ${draft.type === 'visit' && !old ? localRecruitOpportunity(game, city.id) : ''}
      ${draft.type === 'march' && (free.defenderIds.length < 2 || !free.officerIds.length) ? staffingHelp(game, city) : ''}
      ${draft.type === 'march' ? `<div id="march-intelligence">${marchIntelligenceLayout(game, draft, city, free)}</div>` : ''}
      ${!details && !quick ? `<div id="order-preview" aria-live="polite">${preview?.html ?? ''}</div>` : ''}
    </div>
    <footer class="order-footer">
      <div class="order-footer-status">
        ${draft.type === 'march' ? `<p id="march-garrison" class="march-garrison" aria-live="polite">${marchGarrisonHint(game, city, free, draft.troops)}</p>` : ''}
        <p id="order-issue-reason" class="attention" aria-live="polite">${escape(reason)}</p>
      </div>
      <div class="dialog-actions">${old ? `<button data-cancel="${old.id}" type="button" class="wood">撤回原令</button>` : ''}
      ${!details && hasOrderDetails(draft.type) ? btn('order-back', '返回设置', 'wood') : btn('close', '返回', 'wood')}
      ${details ? btn(recruitmentDraft ? 'sign-goal' : 'choose-order-officer', recruitmentDraft ? recruitmentDraft.updating ? '保存备兵目标' : '确认备兵并签令' : '选择武将', 'gold', reason ? 'disabled' : '') : quick ? '' : btn('issue', recruitmentDraft?.updating ? '保存备兵目标' : old ? '确认改令' : '确认派令', 'gold', preview?.ready ? '' : 'disabled')}</div>
    </footer></form>`
}

function marchIntelligenceLayout(state: GameState, order: OrderInput, city: City, free: rules.Availability) {
  const waves = marchWaves(state, order, restoreOrderId).filter(wave => wave.target === order.targetCityId)
  return marchIntelligence(state, order, city, free.defenderIds.length) + marchWavesPanel(waves)
}

function tacticFields(state: GameState, order: OrderInput, free: rules.Availability) {
  const advisors = free.officerIds.filter(id => id !== order.officerId)
    .map(id => ({ id, intelligence: rules.effectiveStats(state, id).intelligence }))
    .sort((a, b) => b.intelligence - a.intelligence || state.officers[a.id].index - state.officers[b.id].index)
  return `<fieldset class="tactic-fields"><legend>战前计策</legend>
    <label>随军军师（可选）<select name="advisorId">${option('', '不派军师', order.advisorId ?? '')}${advisors.map(({ id, intelligence }) => {
      const trait = rules.officerTrait(id)
      return option(id, `${id} · 智 ${intelligence}${trait ? ' · ' + trait.name : ''}`, order.advisorId)
    }).join('')}</select></label><div class="tactic-options">${Object.entries(rules.TACTICS).map(([id, t]) => {
      const tactic = id as rules.BattleTactic
      return `<label><span><input type="radio" name="tactic" value="${id}" ${(order.tactic ?? 'standard') === id ? 'checked' : ''}>${t.name} · +${rules.tacticFee({ ...order, tactic })}钱</span><small>${t.summary}${t.intelligence ? ' 需智' + t.intelligence + '，可派军师。' : ''}</small></label>`
    }).join('')}</div></fieldset>`
}

function marchMusterDetails(order: OrderInput) {
  if (!order.troopType) return ''
  const count = order.troops ? total(order.troops) : 0
  const quote = rules.marchMusterQuote(order.cityId, order.troopType, count)
  const cost = rules.pricedOrderCost(order, quote.fee)
  return `本城惯用${troopNames[quote.customary]} · 军费 ${num(cost.gold)} 钱（异兵整备 ${num(quote.fee)} 钱${order.tactic && order.tactic !== 'standard' ? '，计策 ' + rules.tacticFee(order) + ' 钱，选将后按特技核价' : ''}） · 军粮 ${num(cost.food)} 粮<small> · 以 ${num(BATTALION_SIZE)} 人为一档向上计费。</small>`
}

function marchEstimate(state: GameState, order: OrderInput, free: rules.Availability) {
  if (!order.targetCityId || !order.troops) return ''
  const leaders = free.officerIds.map(id => ({ id, leadership: rules.effectiveStats(state, id).leadership }))
  const leader = leaders.sort((a, b) => b.leadership - a.leadership).find(({ id }) => rules.previewOrder(state, { ...order, officerId: id }, restoreOrderId, false).ok)
  if (!leader) return '本月暂无可按此计策、钱粮及兵数出征的主将。'
  const result = rules.previewBattle(state, { ...order, officerId: leader.id }, restoreOrderId)
  if (!result) return ''
  if (result.reinforcement) return `前路预计已夺城 · ${escape(leader.id)}率 ${num(result.attackerRemaining)} 人友军进驻`
  if (!result.defender) return `${escape(order.targetCityId)}无人应战 · 预计进驻 ${num(result.attackerRemaining)} 人`
  return `以${escape(leader.id)}试算 · <strong>${result.winner === 'attacker' ? '预计夺城' : '预计守方占优'}</strong> · 我军余 ${num(result.attackerRemaining)} 人，守军余 ${num(result.defenderRemaining)} 人`
}

function marchGarrisonHint(state: GameState, city: City, free: rules.Availability, troops = 0) {
  const remaining = marchGarrison(state, city, free, restoreOrderId) - troops
  return `出征后${escape(city.id)}留守 <strong>${num(remaining)}</strong> 人${remaining ? '' : ' · <span class="attention">将无士兵守城</span>'}`
}

function orderPreview(result: rules.OrderPreview) {
  if (!game || !draft) return ''
  const { available, cost, remaining } = result
  const battle = result.battle
  const defense = battle?.defender
  const city = game.cities[draft.cityId]
  const book = (value?: number) => value === undefined ? '—' : num(value)
  const target = draft.targetCityId ? game.cities[draft.targetCityId] : undefined
  const observed = !battle && target && draft.type === 'march' ? scoutedDefense(game, target) : undefined
  const captive = draft.type === 'recruitPrisoner'
    ? rules.getPersonnelCandidates(game, city.id).captives.find(person => person.id === draft?.targetOfficerId && person.role === 'ordinary')
    : undefined
  const release = draft.type === 'release'
    ? rules.getPersonnelCandidates(game, city.id).captives.find(person => person.id === draft?.targetOfficerId) : undefined
  const travel = result.ok && target && ['transfer', 'transport'].includes(draft.type) ? rules.previewManualTransfer(game, draft, restoreOrderId) : undefined
  const effects: Partial<Record<OrderType, string>> = { farm: '农业', commerce: '商业', repair: '城防', visit: '民心', pursue: '追访进度', recruitPrisoner: '招降进度' }
  return `<section class="preview ${result.ok ? '' : 'invalid'}">
    <div class="preview-heading"><h3>${result.ok ? `${escape(draft.officerId)} · 派令预览` : escape(result.reason ?? '所需条件未满足')}</h3>${result.capacity ? `<span>武将上限 ${num(result.capacity)} 人</span>` : ''}</div>
    <div class="ledger"><span>本城账目</span><b>钱</b><b>粮</b><b>兵</b><span>原有库存</span><span>${num(city.gold)}</span><span>${num(city.food)}</span><span>${num(total(city.troops))}</span><span>本令拨出</span><span>${num(cost.gold)}</span><span>${num(cost.food)}</span><span>${num(total(cost.troops))}</span><span>确认后可用</span><strong>${book(remaining?.gold)}</strong><strong>${book(remaining?.food)}</strong><strong>${book(remaining ? total(remaining.troops) : undefined)}</strong></div>
    <p class="muted">月供 ${num(available.maintenance)} 粮 · 已预留 ${num(available.reserved.gold)} 钱、${num(available.reserved.food)} 粮、${num(total(available.reserved.troops))} 兵</p>
    ${result.expectedCancel ? `<p class="attention">前序同类事务预计已使${effects[draft.type]}达到 100，本令预计取消并退回预留。</p>` : result.effect !== undefined && effects[draft.type] ? `<p class="effect">预计${effects[draft.type]} +${result.effect}${result.production?.levelAfter === 100 ? '，达到上限 100' : ''}</p>` : ''}
    ${orderTrait(draft.officerId, draft.type)}
    ${result.production && !result.expectedCancel ? productionDetails(game, city, result.production) : ''}
    ${result.training ? `<p class="effect">预计训练 ${num(result.training.troops)} 人 · 军心 ${result.training.moraleBefore} → ${result.training.moraleAfter}（+${result.effect ?? 0}）</p>` : ''}
    ${result.recruitment ? recruitmentDetails(result.recruitment) : ''}
    ${captive ? `<p class="captive-recruitment-preview"><b>${escape(captive.id)}</b> · ${captiveHint(game, captive)}</p>` : ''}
    ${release ? `<div class="production-preview release-forecast"><p><b>释放去向</b> · ${releaseForecast(game, release)}</p><p class="muted">按当前归属估算，执行时重新判定。</p></div>` : ''}
    ${travel && target && draft.type === 'transfer' ? transferDetails(draft.officerId, city.id, target.id, travel) : ''}
    ${travel && target ? arrivalRisk(game, target, travel.defenders, draft.type) : ''}
    ${result.ok && target ? lordRelocationPreview(game, draft, city, target) : ''}
    ${battle ? `<div class="forecast">${battleTraits(battle)}<b>${battle.reinforcement ? '友军进驻' : !defense ? '预计直接进驻' : battle.winner === 'attacker' ? '预计可夺城' : '预计守方占优'}</b>
      <p>${defense ? `守将 ${escape(defense.officerId)} · ${troopNames[defense.troopType]} ${num(total(defense.troops))} · 城防 ${battle.defense}` : battle.reinforcement ? '前路预计已夺城，本路下月可用' : '已知守备 · 无驻军'}</p>
      <p>预计余兵：我方 ${num(battle.attackerRemaining)}，守方 ${num(battle.defenderRemaining)}。${defense && draft.troopType ? `基础兵种倍率 ×${rules.troopMultiplier(draft.troopType, defense.troopType).toFixed(2)}。` : ''}</p>
      <small>月底按抵达时的城防、守军和前序战果结算。</small></div>` : target && draft.type === 'march' ? `<p class="muted">已知守备 · ${observed ? `${troopNames[observed.troopType]} ${num(total(observed.troops))} · 城防 ${target.defense}` : '无驻军'}</p>` : ''}
  </section>`
}

function arrivalRisk(state: GameState, target: City, defenders: number, type: OrderType) {
  const roads = target.neighbors.map(id => state.cities[id]).filter(city => city.faction === target.faction).sort((a, b) => a.index - b.index)
  return `<p class="production-preview" data-arrival-risk><b>${escape(target.id)}当月可守 ${num(defenders)} 人</b> · 本次到营的将兵下月才能应战。
    ${type === 'transport' ? '钱粮先入目的城仓，失守时随城移交。' : ''}
    当前退路为${roads.length ? roads.map(city => escape(city.id)).join('、') : '无'}。城破时按当时归属撤离，无路可退则待到营兵遣散，普通将领被俘，主公战死。</p>`
}

function lordRelocationPreview(state: GameState, order: OrderInput, origin: City, target: City) {
  if (order.officerId !== state.factions[state.player].lordId || !['transfer', 'march'].includes(order.type)) return ''
  const from = escape(origin.id)
  const to = escape(target.id)
  const change = `下月${to}由主公亲管，仍归我方的${from}转为自治。`
  return `<p class="lord-relocation-preview"><b>亲管迁移</b> · ${order.type === 'transfer'
    ? `主公到任并留驻${to}后，${change}`
    : `若夺城或进驻后留驻${to}，${change}若战败退回${from}，则继续亲管${from}。实际以月末驻地为准。`}</p>`
}

function transferDetails(
  officerId: string, origin: string, destination: string, forecast: NonNullable<ReturnType<typeof rules.previewManualTransfer>>,
) {
  const { departingTroops, otherOutboundTroops, reverse, guardTarget, netToDestination } = forecast
  const direction = (source: string, target: string) => `${escape(source)} → ${escape(target)}`
  const signed = (amount: number) => `${amount > 0 ? '+' : amount < 0 ? '−' : ''}${num(Math.abs(amount))}`
  return `<div class="production-preview transfer-preview">
    <p><b>本令 ${direction(origin, destination)}</b> · ${escape(officerId)}${departingTroops ? `带 ${num(departingTroops)} 兵` : '独行，不带兵'}${otherOutboundTroops ? ` · 同向另有 ${num(otherOutboundTroops)} 兵` : ''}</p>
    ${reverse.length ? reverse.map(order => {
      const cargo = order.type === 'transport' ? `运 ${num(order.gold)} 钱、${num(order.food)} 粮，不带兵`
        : order.troops ? `带 ${num(order.troops)} 兵` : '独行，不带兵'
      const purpose = order.source === 'autonomy' && order.troops && guardTarget !== undefined ? ` · 补守备缺额（守备目标 ${num(guardTarget)} 人）` : ''
      return `<p><b>反向${order.source === 'autonomy' ? '自治' : '亲派'} ${direction(destination, origin)}</b> · ${escape(order.officerId)}${cargo}${purpose}</p>`
    }).join('') : '<p>按当前安排，两城没有反向调运。</p>'}
    <p><b>两城预计净调兵</b> · ${escape(destination)} ${signed(netToDestination)} 兵，${escape(origin)} ${signed(-netToDestination)} 兵</p>
    <p class="muted">按签发本令后重排的自治和已签月令估算，改令会更新。调入兵力下月可用。</p>
  </div>`
}

function recruitmentDetails({ recruits, nextAvailable, maintenanceBefore, maintenanceAfter, nextDeserted, moraleBefore, moraleAfter }: NonNullable<rules.OrderPreview['recruitment']>) {
  const difference = maintenanceAfter - maintenanceBefore
  const change = difference ? `${difference > 0 ? '+' : '−'}${num(Math.abs(difference))} 粮` : '持平'
  return `<div class="production-preview recruitment-preview">
    <p><b>下月到营 +${num(recruits)} 人</b> · 本城预计可用 ${num(nextAvailable)} 人</p>
    <p><b>合编时预计军心</b> ${num(moraleBefore)} → ${num(moraleAfter)}</p>
    <p><b>本城预计下月月供</b> ${num(maintenanceBefore)} → ${num(maintenanceAfter)} 粮（${change}）</p>
    ${nextDeserted ? `<p class="attention">预计下月缺粮离散 ${num(nextDeserted)} 人。</p>` : ''}
    <p class="muted">预览按本令与已签月令估算，后续调兵和战事可能改变兵数和粮耗。月报可查本城驻军对账。</p>
  </div>`
}

function productionDetails(state: GameState, city: City, production: NonNullable<rules.OrderPreview['production']>) {
  const grain = production.projectedMorale !== undefined
  const unit = grain ? '粮' : '钱'
  const nextMonth = { year: state.year + Number(state.monthOfYear === 12), monthOfYear: state.monthOfYear % 12 + 1 }
  const limits = cityLimits(city.id)
  return `<div class="production-preview">
    <p><b>${date(nextMonth)}首次计产</b> · 基础月${grain ? '粮产' : '钱收'} ${num(production.before)} → ${num(production.after)}（+${num(production.after - production.before)} ${unit}）</p>
    <p class="muted">${grain ? `按预计民心 ${production.projectedMorale} · ` : ''}${unit}仓上限 ${num(grain ? limits.grain : limits.gold)}，实际入库受剩余仓位限制。</p>
  </div>`
}

const commandConcerns = ['超带兵上限', '超驻兵上限', '需援将', '军费不足', '行军粮不足', '预演不利']

function commandConcernsLayout(state: GameState) {
  if (state.phase !== 'planning') return ''
  const issues = Object.values(state.cities)
    .filter(city => city.faction === state.player && city.id !== state.homeCityId && city.autonomy === 'military' && city.targetCityId)
    .flatMap(city => {
      const readiness = getAutonomyStatus(state, city.id).military
      if (!readiness?.targetReadiness) return []
      const priority = commandConcerns.indexOf(readiness.label)
      return priority < 0 ? [] : [{ city, readiness, priority }]
    })
    .sort((a, b) => a.priority - b.priority || a.city.index - b.city.index)
  if (!issues.length) return ''
  return `<section class="scroll-card command-concerns" aria-label="需处理的城"><h3>需处理的城 <small>${issues.length} 城</small></h3>
    <ul>${issues.map(({ city, readiness }) => {
      const content = `<span><strong>${escape(city.id)} → ${escape(city.targetCityId!)} · ${escape(readiness.label)}</strong><small>${escape(readiness.detail)}</small></span><span class="command-locate">定位</span>`
      return `<li>${btn('locate-command-concern', content, 'command-concern', `data-to="${escape(city.id)}"`)}</li>`
    }).join('')}</ul></section>`
}

function ordersLayout() {
  if (!game) return ''
  const state = game
  const orders = state.orders.filter(order => order.faction === state.player &&
    (!orderCityOnly || order.cityId === selected || order.type === 'summon' && order.targetCityId === selected))
  const manual = state.orders.filter(order => order.faction === state.player && order.source === 'manual')
  const groups = [...new Set(orders.map(order => order.cityId))]
  return `<div class="split-heading"><p class="lead">${orderCityOnly ? `${escape(selected)} · ` : ''}${orders.length} 道已安排月令</p>${orderCityOnly ? btn('orders', '看全国', 'wood') : ''}</div>
  ${orderCityOnly ? '' : commandConcernsLayout(state)}
  ${groups.map(id => {
    const city = state.cities[id]
    const free = rules.available(state, id)
    return `<section class="scroll-card"><h3>${escape(id)} <small>${id === state.homeCityId ? '主公亲管' : `${modes[city.autonomy]}自治`}</small></h3>
      ${orders.filter(order => order.cityId === id).map(order => {
        const index = manual.indexOf(order)
        const preview = rules.previewOrder(state, order, order.id, false)
        return `<div class="list-row${preview.ok ? '' : ' attention'}"><div><strong>${escape(order.officerId)} · ${orderTitle(order)}</strong><small>${num(preview.cost.gold)} 钱 · ${num(preview.cost.food)} 粮${total(preview.cost.troops) ? ` · ${num(total(preview.cost.troops))} 兵` : ''}${!preview.ok ? ` · ${escape(preview.reason ?? '')}` : ''}</small></div>
        ${order.source === 'manual' && state.phase === 'planning' ? `<div class="row-tools">
          ${btn('move-order', '↑', 'small', `data-order="${order.id}" data-direction="-1" aria-label="提前${escape(order.officerId)}月令" ${index <= 0 ? 'disabled' : ''}`)}
          ${btn('move-order', '↓', 'small', `data-order="${order.id}" data-direction="1" aria-label="延后${escape(order.officerId)}月令" ${index >= manual.length - 1 ? 'disabled' : ''}`)}
          ${order.type === 'summon' ? '' : `<button data-edit="${order.id}" class="small" type="button">改令</button>`}<button data-cancel="${order.id}" class="small" type="button">撤令</button></div>` : ''}</div>`
      }).join('')}<p class="muted">留守 ${free.defenderIds.length} 将 · 月供 ${num(free.maintenance)} 粮 · 未拨 ${num(total(free.troops))} 兵</p></section>`
    }).join('') || '<p class="empty">本月尚无月令，待命武将会留在所在城。</p>'}`
}

function playerOfficers() {
  if (!game) return []
  return Object.values(game.officers).filter(person => person.faction === game!.player && ['free', 'travel', 'captive'].includes(person.status)).sort((a, b) => a.index - b.index)
}

function rosterDestination(state: GameState) {
  const city = state.cities[rosterCityOverride ?? (scene === 'city' ? selected : state.homeCityId)]
  return city?.faction === state.player ? city.id : state.homeCityId
}

function rosterView(state: GameState) {
  return { current: rosterDestination(state), cityFilter: rosterCityFilter, query: filterRoster, incomingFirst: rosterSummonFirst }
}

function rosterLayout() {
  if (!game) return ''
  const view = rosterView(game)
  if (summonReview) return summonSheet(game, summonReview.place.officerId, summonReview.destination, view.current)
  const officers = playerOfficers()
  return rosterHeader(game, view, officers.length) + `<div id="roster-rows">${rosterGroups(game, view, officers)}</div>`
}

function rosterPlace(officerId: string, action: string): RosterPlace {
  return { officerId, action, list: root.querySelector('.roster-groups')?.scrollTop ?? 0, index: root.querySelector('.roster-index')?.scrollTop ?? 0 }
}

function restoreRoster(place: RosterPlace) {
  root.querySelector('.roster-groups')?.scrollTo(0, place.list)
  root.querySelector('.roster-index')?.scrollTo(0, place.index)
  const row = root.querySelector(`[data-roster-person="${CSS.escape(place.officerId)}"]`)
  const button = row?.querySelector<HTMLElement>(`[data-action="${place.action}"]:not(:disabled)`)
    ?? row?.querySelector<HTMLElement>('[data-action="revoke-summon"]')
    ?? row?.querySelector<HTMLElement>('[data-action="officer"]')
  button?.focus({ preventScroll: true })
}

function selectRosterCity(city: string) {
  const indexScroll = root.querySelector('.roster-index')?.scrollTop ?? 0
  rosterCityFilter = city
  filterRoster = ''
  rootLayout()
  root.querySelector('.roster-index')?.scrollTo(0, indexScroll)
  root.querySelector<HTMLElement>(`.roster-index [data-roster-city="${CSS.escape(city)}"]`)?.focus({ preventScroll: true })
}

function closeSummonReview() {
  if (!summonReview) return
  const { place } = summonReview
  summonReview = undefined
  rootLayout()
  restoreRoster(place)
}

async function saveRosterOrder(place: RosterPlace, change: { destination: string } | { revoke: string }) {
  const saved = await changed(next => 'revoke' in change ? rules.cancelOrder(next, change.revoke) : rules.summonOfficer(next, place.officerId, change.destination))
  if (saved) {
    summonReview = undefined
    if ('revoke' in change) toastMessage(`已撤回${place.officerId}的调令`, 'feedback')
    else {
      toastMessage(`已签调令 · ${place.officerId}月底赴${change.destination}`, 'feedback')
      playSound('order')
    }
  }
  rootLayout()
  if (!summonReview) {
    restoreRoster(place)
    if (saved && rosterSummonFirst && 'destination' in change && change.destination === rosterDestination(game!)) {
      const receipt = root.querySelector<HTMLElement>(`[data-action="revoke-incoming"][data-officer="${CSS.escape(place.officerId)}"]`)
      receipt?.scrollIntoView({ block: 'nearest' })
      receipt?.focus({ preventScroll: true })
    }
  }
}

const slots: Record<EquipSlot, string> = { weapon: '兵器', armor: '护甲', mount: '坐骑' }
function officerLayout() {
  if (!game) return ''
  const person = game.officers[sheetOfficer]
  if (!person) return '<p class="empty">暂无武将资料。</p>'
  const own = person.faction === game.player
  const manage = own && game.phase === 'planning' && person.status === 'free' && person.availableMonth <= game.month
  const stats = rules.statsBreakdown(game, person.id)
  const state = game
  const order = game.orders.find(item => item.officerId === person.id || item.advisorId === person.id)
  return `<div class="officer-top" style="--portrait-accent:${colorOf(person.faction)}">${portrait(person.id)}<div><span class="city-locator">${nameOf(person.faction)} · ${roleNames[person.role]}</span><h3>${escape(person.id)}</h3>${traitBadge(person.id, true)}<p>${escape(person.cityId)}${person.status === 'captive' ? ' · 被俘' : order && own ? ` · ${order.advisorId === person.id ? `留城献策 · 助${escape(order.officerId)}` : orderTitle(order)}` : person.availableMonth > game.month ? ' · 下月可用' : ''}</p><a class="transparent-portrait" href="${escape(portraitUrl(person.id))}" target="_blank" rel="noopener">透明立绘</a></div></div>
    <section class="scroll-card"><h3>五维能力</h3><div class="stat-table"><span></span><span>先天</span><span>装备</span><span>专属</span><span>培养</span><span>有效</span>
    ${statKeys.map(stat => `<b>${statNames[stat]}</b><span>${stats.base[stat]}</span><span>+${stats.common[stat]}</span><span>+${stats.special[stat]}</span><span>+${stats.cultivation[stat]}／10</span><strong>${stats.effective[stat]}</strong>`).join('')}</div><p class="muted">先天加通用装备，合计最高 100。再加本人专属，合计最高 110。最后加永久培养，每项可再加至多 10 点。</p></section>
    <section class="scroll-card"><h3>随身装备</h3>${(Object.keys(slots) as EquipSlot[]).map(slot => {
      const item = ITEM_DEFS.find(candidate => candidate.id === person.equipment[slot])
      return `<div class="list-row"><div><strong>${slots[slot]} · ${item ? escape(item.id) : '空'}</strong>${item ? `<small>${itemEffect(item, person.id)}</small>` : ''}</div>${item && manage ? btn('unequip', '收回', 'small', `data-slot="${slot}"`) : ''}</div>`
    }).join('')}</section>
    ${manage ? `<div class="dialog-actions">${btn('treasury', '赴国库赏赐与培养', 'gold')}</div>` : ''}${own && state.phase === 'planning' && person.status === 'free' ? `<div class="dialog-actions">${btn('go-city', `查看${escape(person.cityId)}`, 'wood', `data-to="${escape(person.cityId)}"`)}</div>` : ''}`
}

function itemEffect(item: typeof ITEM_DEFS[number], target?: string) {
  return [
    ...Object.entries(item.bonus ?? {}).map(([stat, value]) => `${statNames[stat as rules.Stat]} +${value}`),
    item.specialFor ? `★ ${escape(item.specialFor)}${target === item.specialFor ? '（生效）' : ''} ${Object.entries(item.specialBonus ?? {}).map(([stat, value]) => `${statNames[stat as rules.Stat]} +${value}`).join('、')}` : '',
    item.armor ? `全军减伤 ${Math.round(item.armor * 100)}%` : '',
    item.mount ? `各轮杀伤 ${item.mount.map(value => `+${Math.round(value * 100)}%`).join('／')}` : '',
  ].filter(Boolean).join(' · ')
}

const signedStat = (delta: number) => `${delta > 0 ? '+' : '−'}${Math.abs(delta)}`

function equipmentChanges(changes: ReturnType<typeof rules.previewEquipItem>['changes']) {
  return changes.length ? changes.map(({ stat, current, after, delta }) =>
    `${statNames[stat]} ${current} → ${after}（${signedStat(delta)}）`).join(' · ') : '有效五维不变'
}

function treasuryLayout() {
  if (!game) return ''
  const state = game
  const faction = game.factions[game.player]
  const focusedItem = lootVisit && ITEM_DEFS.find(item => item.id === lootVisit?.itemId)
  const back = btn('back-to-battle-report', '返回原战报', 'wood')
  if (focusedItem && (reportConcealed() || unseenCount(state.reports.at(-1)) > 0)) {
    return `<section class="scroll-card focused-loot"><h3>${escape(focusedItem.id)}</h3><p class="muted">已定位本场缴获。余下战事揭晓后可查看库存、选择武将并赏赐。</p></section><div class="dialog-actions">${back}</div>`
  }
  if (equipmentReview) {
    const { officerId, itemId } = equipmentReview
    const preview = rules.previewEquipItem(state, officerId, itemId)
    return `<section class="scroll-card equipment-review"><h3>确认赏赐${escape(officerId)}</h3>
      <p>${preview.oldItem ? `${escape(preview.oldItem)} → ` : ''}${escape(itemId)}</p>
      <p class="equipment-net">${equipmentChanges(preview.changes)}</p>
      ${preview.reason ? `<p class="attention">${escape(preview.reason)}</p>` : ''}</section>
      <div class="dialog-actions">${btn('cancel-equip', '取消', 'wood')}${btn('confirm-equip', '确认赏赐', 'gold', preview.ok ? '' : 'disabled')}</div>`
  }
  const available = playerOfficers().filter(person => person.status === 'free' && person.availableMonth <= state.month)
  if (!available.some(person => person.id === sheetOfficer)) sheetOfficer = available.find(person => person.id === faction.lordId)?.id ?? available[0]?.id ?? ''
  const own = state.officers[sheetOfficer]
  const recipients = `<label class="field-label">分配给<select name="treasury-officer">${available.map(person => {
    const changes = focusedItem && rules.previewEquipItem(state, person.id, focusedItem.id).changes
    const totals = changes && changes.length ? ` · ${changes.map(({ stat, delta }) => `${statNames[stat]}${signedStat(delta)}`).join('、')}` : ''
    return option(person.id, `${person.id} · ${person.cityId}${totals}`, sheetOfficer)
  }).join('') || option('', '没有可用武将')}</select></label>`
  const equipmentRow = (item: typeof ITEM_DEFS[number]) => {
    const preview = own && rules.previewEquipItem(state, sheetOfficer, item.id)
    return `<div class="list-row equipment-choice"><div><strong>${escape(item.id)} <span class="inventory-count">×${faction.items[item.id] ?? 0}</span></strong>
      <small>${slots[item.slot]} · ${itemEffect(item, sheetOfficer)}${preview?.oldItem && preview.oldItem !== item.id ? ` · 替换 ${escape(preview.oldItem)}` : ''}${faction.pendingItems[item.id] ? ` · 下月 +${faction.pendingItems[item.id]}` : ''}</small>
      ${preview ? `<small class="equipment-net">${equipmentChanges(preview.changes)}</small>` : ''}</div>${btn('equip', '赏赐', 'small', `data-item="${escape(item.id)}" ${preview?.ok ? '' : 'disabled'}`)}</div>`
  }
  if (focusedItem) {
    const itemStatus = !faction.items[focusedItem.id] && !faction.pendingItems[focusedItem.id] ? '国库暂无可分配的同类物品，战利品可能已赏赐或不可用。'
      : state.phase !== 'planning' ? '仅在下达月令时可赏赐。' : !faction.items[focusedItem.id] ? '已入库，下月可赏赐。' : ''
    return `<div class="split-heading"><p class="lead">本场缴获 · ${escape(focusedItem.id)}</p>${recipients}</div><section class="scroll-card focused-loot">${equipmentRow(focusedItem)}${itemStatus ? `<p class="muted">${itemStatus}</p>` : ''}</section><div class="dialog-actions">${back}</div>`
  }
  const bag = treasuryTab === 'items' ? faction.items : faction.books
  const pending = treasuryTab === 'items' ? faction.pendingItems : faction.pendingBooks
  const rows = treasuryTab === 'items' ? ITEM_DEFS.filter(item => bag[item.id] || pending[item.id]).map(equipmentRow) : BOOK_DEFS.filter(book => bag[book.id] || pending[book.id]).map(book => {
    const preview = own ? rules.previewBook(state, sheetOfficer, book.id) : undefined
    return `<div class="list-row"><div><strong>${escape(book.id)} <span class="inventory-count">×${bag[book.id] ?? 0}</span></strong><small>${preview?.changes.length ? preview.changes.map(change => `${statNames[change.stat]} ${change.added ? `+${change.added}（有效属性 ${change.after}）` : '已满'}`).join('、') : book.stats.map(stat => `${statNames[stat]} +1`).join('、')}${pending[book.id] ? ` · 下月 +${pending[book.id]}` : ''}</small></div>${btn('use-book', '研习', 'small', `data-book="${escape(book.id)}" ${!preview?.ok ? 'disabled' : ''}`)}</div>`
  })
  return `<div class="split-heading"><div class="segmented">${btn('treasury-tab', '装备', treasuryTab === 'items' ? 'current' : '', 'data-tab="items"')}${btn('treasury-tab', '培养道具', treasuryTab === 'books' ? 'current' : '', 'data-tab="books"')}</div>${recipients}</div>
  <section class="scroll-card">${rows.join('') || `<p class="empty">${treasuryTab === 'items' ? '国库暂时没有可赏赐的装备。实战获胜或寻访可能获得装备。' : '国库暂时没有培养道具。寻访乡里可能获得书册。'}</p>`}</section>
  ${own ? `<p class="muted">当前穿戴 · ${(Object.keys(slots) as EquipSlot[]).map(slot => `${slots[slot]} ${escape(own.equipment[slot] ?? '空')}`).join(' · ')}</p>${btn('officer', '查看武将详情', 'wood', `data-officer="${escape(own.id)}"`)}` : ''}
  ${treasuryTab === 'books' && state.bookUses.some(use => use.faction === state.player) ? `<section class="scroll-card"><h3>培养记录</h3>${[...state.bookUses].reverse().filter(use => use.faction === state.player).slice(0, 12).map(use => `<div class="list-row"><span>${escape(use.officerId)} · ${escape(use.bookId)}</span><small>${use.increased.map(stat => `${statNames[stat]} +1`).join('、')}</small></div>`).join('')}</section>` : ''}`
}

const talentJobs: Record<rules.Stat, string[]> = {
  leadership: ['训练', '出征'], might: ['出征'], intelligence: ['出征'], politics: ['开垦', '兴商'], charisma: ['寻访', '招降'],
}

function talentHint(person: Officer, stats = person.stats, jobLimit = 2) {
  const strongest = statKeys.reduce((best, stat) => stats[stat] > stats[best] ? stat : best)
  return `${statNames[strongest]} ${stats[strongest]} · 适合${talentJobs[strongest].slice(0, jobLimit).join('、')}`
}

function captiveHint(state: GameState, person: Officer) {
  const stats = rules.effectiveStats(state, person.id)
  return `单将可带 ${num(rules.marchCapacity(stats.leadership))} 人 · ${talentHint(person, stats, 1)}`
}

function releaseForecast(state: GameState, person: Officer) {
  const outcome = rules.captiveReleaseOutcome(state, person)
  const name = escape(person.id)
  if (outcome.kind === 'return') return `预计${name}返回${escape(nameOf(outcome.faction))}的${escape(outcome.cityId)}，次月可受原势力派令。`
  if (outcome.kind === 'wild') return `原势力当前无可接收城，预计${name}留在${escape(outcome.cityId)}成为在野，次月可寻访。`
  return `原势力当前无可接收城，核心武将${name}预计退场。`
}

function releasedLeadSource(state: GameState, person: Officer) {
  const released = rules.releasedLeadAt(person, state.player, person.cityId)
  if (!released) return ''
  const month = state.reports.find(report => report.month === released.month)
  return `${month ? `${date(month)}在` : '曾在'}${released.cityId}获释，现仍在当地`
}

function pursuitLeadHint(state: GameState, person: Officer) {
  return [releasedLeadSource(state, person), talentHint(person)].filter(Boolean).join(' · ')
}

function peopleLayout() {
  if (!game) return ''
  const city = game.cities[selected]
  const state = game
  const people = rules.getPersonnelCandidates(game, selected)
  const canManage = state.phase === 'planning' && city.faction === state.player
  const release = releaseReview?.cityId === city.id && people.captives.find(person => person.id === releaseReview?.officerId)
  if (release) return `<section class="scroll-card release-forecast"><h3>委托释放${escape(release.id)}</h3><p>${releaseForecast(state, release)}</p><p class="muted">释放耗 0 钱和当地武将一道月令。若本月无人可办，待下一次可执行时按当时归属重新判定。</p></section>
    <div class="dialog-actions">${btn('cancel-release', '返回', 'wood')}${btn('confirm-release', '确认委托释放', 'gold', canManage ? '' : 'disabled')}</div>`
  const offer = (person: Officer, type: PersonnelOrder) => btn('personnel-order', orderNames[type], 'small', `data-officer="${escape(person.id)}" data-type="${type}"`)
  const row = (person: Officer, lead: boolean) => {
    const progress = lead ? `寻访进度 ${person.discovery[state.player] ?? 0}／${person.arrival?.threshold ?? 100}`
      : person.role === 'ordinary' ? `招降进度 ${person.surrenderProgress}／100` : '核心武将 · 可继续关押或释放'
    const actions = lead ? offer(person, 'pursue') : (person.role === 'ordinary' ? offer(person, 'recruitPrisoner') : '') + offer(person, 'release')
    return `<div class="list-row"><div class="person-summary">${portrait(person.id)}<div><strong>${escape(person.id)}</strong><small>${progress}</small>
      <small class="${lead ? 'talent-hint' : 'captive-hint'}">${lead ? escape(pursuitLeadHint(state, person)) : captiveHint(state, person)}</small>
      ${!lead && canManage ? `<small class="release-forecast">释放 · ${releaseForecast(state, person)}</small>` : ''}
      </div></div><div class="row-tools">${canManage ? actions : ''}</div></div>`
  }
  return `<p class="lead">${escape(city.id)} · ${city.id === state.homeCityId ? '主公亲管' : `${modes[city.autonomy]}自治`}</p>
    ${localRecruitOpportunity(state, city.id)}
    <section class="scroll-card"><h3>人才线索</h3>${people.leads.map(person => row(person, true)).join('') || '<p class="muted">尚无已具名的人才。</p>'}<p class="muted">${people.rumors ? `当地另有 ${people.rumors} 条未具名线索，可寻访发现。` : '暂无其他人事风闻。'}</p></section>
    <section class="scroll-card"><h3>在押俘虏</h3>${people.captives.map(person => row(person, false)).join('') || '<p class="muted">本月暂无可处置俘虏。</p>'}</section>
    ${city.personnel.length ? `<section class="scroll-card"><h3>点名委托</h3>${city.personnel.map((request, index) => {
      const order = state.orders.find(entry => entry.cityId === city.id && entry.targetOfficerId === request.officerId && entry.type === request.type)
      const preview = order ? rules.previewOrder(state, order, order.id, false) : undefined
      const captive = people.captives.find(person => person.id === request.officerId)
      const lead = request.type === 'pursue' && people.leads.find(person => person.id === request.officerId)
      const source = lead ? releasedLeadSource(state, lead) : ''
      const hint = source ? `<small class="talent-hint">${escape(source)}</small>` : captive && (request.type === 'recruitPrisoner' ? `<small class="captive-hint">${captiveHint(state, captive)}</small>`
        : request.type === 'release' ? `<small class="release-forecast">${releaseForecast(state, captive)} 执行时按当月归属重新判定。</small>` : '')
      return `<div class="list-row"><div><strong>${orderNames[request.type]} ${escape(request.officerId)}</strong><small>${order ? `${escape(order.officerId)}执行 · ${preview?.cost.gold ?? 0} 钱${preview?.effect ? ` · 预计进度 +${preview.effect}` : ''}` : '待办 · 当前可用武将或钱粮不足'}</small>${hint || ''}</div>${canManage ? `<div class="row-tools">${btn('move-person', '↑', 'small', `data-officer="${escape(request.officerId)}" data-direction="-1" aria-label="提前委托" ${index === 0 ? 'disabled' : ''}`)}${btn('move-person', '↓', 'small', `data-officer="${escape(request.officerId)}" data-direction="1" aria-label="延后委托" ${index === city.personnel.length - 1 ? 'disabled' : ''}`)}${btn('cancel-person', '取消', 'small', `data-officer="${escape(request.officerId)}"`)}</div>` : ''}</div>`
    }).join('')}</section>` : ''}`
}

function savesLayout() {
  const canSave = game && game.phase !== 'settling' && !busy
  const records = [rules.AUTO_SLOT, rules.RECOVERY_SLOT, 'manual-1', 'manual-2', 'manual-3']
  return `<p class="muted">存档保存在此浏览器。月结中退出后，可继续自动档恢复进度。</p>${records.map((slot, index) => {
    const record = saves.find(entry => entry.slot === slot)
    const setup = SCENARIOS[record?.scenario ?? 'chibi208']
    const lord = record ? record.lordId ?? setup.factions[record.player].lordId : ''
    const label = index < 2 ? (index ? '锁月前恢复点' : '自动存档') : `存档 ${index - 1}`
    return `<div class="save-row"><div>${record ? portrait(lord) : '<span class="save-empty-icon">卷</span>'}<div><strong>${label}</strong><small>${record ? `${setup.name} · ${date(record)} · ${escape(lord)} · ${new Date(record.updatedAt).toLocaleString('zh-CN', { hour12: false })}` : '空位'}${record?.phase === 'settling' ? ' · 月结中' : ''}</small></div></div><div class="row-tools">${index >= 2 && canSave ? btn('save', '保存', 'small', `data-save-slot="${slot}"`) : ''}${btn('load', '读取', 'small', `data-save-slot="${slot}" ${record && !busy ? '' : 'disabled'}`)}</div></div>`
  }).join('')}${game ? `<div class="dialog-actions">${btn('restart', '重开战役', 'wood', busy ? 'disabled' : '')}</div>` : ''}`
}

function territoryLayout() {
  if (!game) return ''
  const state = game
  return [...factionDefs.keys(), null].map(id => {
    const cities = Object.values(state.cities).filter(city => city.faction === id)
    return `<section class="scroll-card"><h3>${flag(id)} ${id ? nameOf(id) : '白城'} <small>${cities.length} 城</small></h3><div class="neighbor-list">${cities.map(city => btn('go-city', escape(city.id), 'small', `data-to="${escape(city.id)}"`)).join('') || '<span class="muted">暂无城池</span>'}</div></section>`
  }).join('')
}

function helpLayout() {
  return `<div class="help-intro"><span class="brand-seal">策</span><p class="lead">每回合一个月。保住主公，占领三十六城。</p></div>
    <section class="scroll-card"><h3>电脑难度${game ? ` · ${game.difficulty === 'standard' ? '标准' : '简单'}` : ''}</h3><p>简单模式使用固定种子，电脑对合格方案有三成机会出兵。标准模式每局使用新种子，优先援助前线、抢占白城，攻打有主城有六成机会出兵。每个大国每月最多出征一路。</p></section>
    <section class="scroll-card"><h3>看地图</h3><p>开局先看主公驻城周边。点「全图」看天下，点底部舆图前往其他地方。点「回驻城」找回主公，再点城牌即可入城。</p></section>
    <section class="scroll-card"><h3>发令</h3><p>进主公城，打开「内政」或「军事」，选好行动及所需目标、规模，再选执行武将。候选卡可对照五维能力与预计效果。征兵点将即签，若点「调人数」，可反复调整后再确认。</p><p>每将每月只领一道令。在「本城月令」可改派或撤回。其他己城可设自治方针、指定军事目标或委托人事。</p></section>
    <section class="scroll-card"><h3>备战</h3><p>驻军统一看人数和军心。新征士兵以 30 点军心到营，仁德武将所募为 40，次月和驻军按人数合编。征得越多，原有的高军心摊得越低。训练全体留城士兵能提高军心，最高 100，统率高的武将练得更多。军心影响进攻和防守。</p><p>出征时拖动总兵数，留守人数和军费随之更新，选将可比较战果。步兵克骑兵，骑兵克弓兵，弓兵克步兵。</p></section>
    <section class="scroll-card"><h3>调将</h3><p>武将册按己城列出驻将。点「调往他城」选去处，或点外城武将旁的「调入」召来当前城。天下图默认调入主公城。调令可在武将名下撤回。原城至少留一将，武将月底赴任，下月可用。</p></section>
    <section class="scroll-card"><h3>月结</h3><p>点「结束本月」锁定阵容。内政、调运完成后按实际抵达顺序结算战事。可暂停、提速或重看记载的交锋。</p><p>人才和俘虏在城池界面办理。装备、培养道具在国库分配。</p></section>
    <section class="scroll-card sound-settings"><h3>声音</h3><div class="row-tools">
    ${btn('sound-effects', `音效${isSoundEnabled('effects') ? '开启' : '关闭'}`, 'wood', `aria-pressed="${isSoundEnabled('effects')}"`)}
    ${btn('sound-music', `音乐${isSoundEnabled('music') ? '开启' : '关闭'}`, 'wood', `aria-pressed="${isSoundEnabled('music')}"`)}
    </div></section>${btn('close', '返回', 'gold')}`
}

function shownBattles(): BattleReport[] {
  if (!report) return []
  return report.battles
}

function reportKey(month: MonthReport) {
  return `sanguoce:report-view:${game?.campaignId}:${month.month}`
}

function revealedBattles(month: MonthReport) {
  const key = reportKey(month)
  const cached = viewedReports.get(key)
  if (cached) return cached
  let saved: unknown
  try {
    saved = JSON.parse(localStorage.getItem(key) ?? 'null')
  } catch {
    // The viewing checklist is optional when browser storage is unavailable.
  }
  const revealed = new Set(month.battles.filter(battle => Array.isArray(saved) && saved.includes(battle.id)).map(battle => battle.id))
  viewedReports.set(key, revealed)
  return revealed
}

function revealBattles(battles: BattleReport[]) {
  if (!report) return
  const revealed = revealedBattles(report)
  const previousSize = revealed.size
  for (const battle of battles) revealed.add(battle.id)
  if (revealed.size === previousSize) return
  try {
    localStorage.setItem(reportKey(report), JSON.stringify([...revealed]))
  } catch {
    // Keep the in-memory checklist when browser storage is unavailable.
  }
}

function unseenCount(month = report) {
  return month ? month.battles.length - revealedBattles(month).size : 0
}

function nextUnseenBattle() {
  if (!report) return -1
  const seen = revealedBattles(report)
  for (let offset = 1; offset <= report.battles.length; offset++) {
    const index = (activeBattle + offset) % report.battles.length
    if (!seen.has(report.battles[index].id)) return index
  }
  return -1
}

function battleConcealed() {
  const battle = shownBattles()[activeBattle]
  return !!battle && replayProgress <= battle.rounds.length
}

function paintCurrentBattlefield() {
  const canvas = root.querySelector<HTMLCanvasElement>('#battlefield')
  const battle = shownBattles()[activeBattle]
  if (canvas && battle && replayTimeline) {
    const motion = battleMotionAt(replayTimeline, replayTime)
    paintBattlefield(canvas, battle, motion, reducedBattleMotion.matches, paintCurrentBattlefield)
  }
}

function reportConcealed() {
  return battleConcealed() || unseenCount() > 0
}

function armyCard(battle: BattleReport, side: 'attacker' | 'defender', troops: rules.Troops | undefined, lost?: number, defeated = false) {
  const army = battle[side]
  const faction = side === 'attacker' ? battle.attackerFaction : battle.defenderFaction
  const morale = army?.troopMorale
  const count = troops ?? 0
  return `<div class="battle-army" style="--army-color:${colorOf(faction)}">${army ? portrait(army.officerId, true) : `<span class="empty-army">${flag(faction)}</span>`}<div>
    <small>${side === 'attacker' ? '进军' : '守城'} · ${nameOf(faction)}${typeof morale === 'number' && Number.isFinite(morale) ? ` · <span class="battle-morale">军心 ${morale}</span>` : ''}</small>
    <strong>${army ? escape(army.officerId) : '无可战守军'}</strong><span class="battle-strength">${army ? troopNames[army.troopType] : '—'} <b>${num(count)}</b> 人</span>
    <b class="loss battle-loss">${lost ? `−${num(lost)}` : defeated && army ? count ? '败退' : '溃散' : ''}</b></div></div>`
}

const aftermath: Record<BattleReport['retreats'][number]['disposition'], string> = { retreat: '撤往', captive: '被俘', dead: '战死', rescued: '获救', transferred: '移押', wild: '转在野', retired: '退场' }
const roundRow = (item: BattleReport['rounds'][number]) => `<div class="battle-round"><b>第 ${item.round} 轮</b><span>进军 −${num(item.attackerLoss)}，余 ${num(item.attackerRemaining)}</span><span>守城 −${num(item.defenderLoss)}，余 ${num(item.defenderRemaining)}</span></div>`

function battleOutcome(battle: BattleReport) {
  const action = battle.winner === 'defender' ? '守住' : battle.defender ? '夺取' : '进驻'
  return `${nameOf(battle.owner)}军${action}${battle.cityId}`
}

function battleLoot(battle: BattleReport) {
  return battle.loot ? `${nameOf(battle.owner)}军缴获 ${battle.loot}` : ''
}

function battleLootLink(battle: BattleReport) {
  if (!battle.loot) return ''
  if (battle.owner !== game?.player) return `<span>${escape(battleLoot(battle))}</span>`
  return `<span>我军缴获 ${btn('battle-loot', escape(battle.loot), 'battle-destination', `data-battle="${escape(battle.id)}" aria-label="在国库查看${escape(battle.loot)}"`)}</span>`
}

function retreatDestinations(battle: BattleReport) {
  const destinations = new Map<string, string[]>()
  for (const item of battle.retreats) {
    if (item.disposition !== 'retreat' || !item.cityId) continue
    const people = destinations.get(item.cityId) ?? []
    people.push(item.officerId)
    destinations.set(item.cityId, people)
  }
  if (!destinations.size) return ''
  return `<ul class="battle-retreats" aria-label="撤退去向">${[...destinations].map(([city, people]) =>
    `<li><span>${people.map(escape).join('、')}撤往</span>${btn('go-city', escape(city), 'battle-destination', `data-to="${escape(city)}" aria-label="定位${escape(city)}"`)}</li>`).join('')}</ul>`
}

function battleLayout() {
  const battles = shownBattles()
  if (!battles.length) return '<p class="empty">本月没有交锋或进驻记录。</p>'
  const battle = battles[activeBattle]
  const done = !battleConcealed()
  const showCapture = done && performance.now() < captureCueUntil
  const round = battle.rounds[replayProgress - 1]
  const ac = done ? battle.attackerTroops : round?.attackerTroops ?? battle.attacker.troops
  const dc = done ? battle.defenderTroops : round?.defenderTroops ?? battle.defender?.troops
  const outcome = escape(battleOutcome(battle))
  const otherAftermath = battle.retreats.filter(item => item.disposition !== 'retreat')
  const turning = firstForceLeadChange(battle, replayProgress)
  const advantage = turning && rules.troopMultiplier(turning.leadingArmy.troopType, turning.otherArmy.troopType) > 1
    ? `${troopNames[turning.leadingArmy.troopType][0]}克${troopNames[turning.otherArmy.troopType][0]}` : ''
  return `<section class="battle-report" data-battle="${escape(battle.id)}" data-replay-step="${replayProgress}">
    <div class="battle-top"><h3>${escape(battle.originCityId)} <span>→</span> ${escape(battle.cityId)}</h3><span>${done ? outcome : round ? `第 ${round.round} 次交锋` : battle.defender ? '两军列阵' : '进驻途中'}</span></div>
    ${battleTraits(battle)}<div class="battle-armies">${armyCard(battle, 'attacker', ac, round?.attackerLoss, done && battle.winner === 'defender')}<span class="versus">战</span>${armyCard(battle, 'defender', dc, round?.defenderLoss, done && battle.winner === 'attacker')}</div>
    <div class="battle-stage">
      <canvas id="battlefield" aria-label="${escape(battle.cityId)}城门与双方阵列 · ${rankNames[cityRank(battle.cityId)]}"></canvas>
      <div class="battle-city-label">${escape(battle.cityId)} <span>${rankNames[cityRank(battle.cityId)]}</span></div>
      ${done ? `<div class="battle-outcome" ${showCapture ? 'data-capture-cue' : ''}>${flag(battle.owner)}<strong>${outcome}</strong></div>` : ''}
    </div>
    <div class="replay-tools"><div class="row-tools">${btn('replay', '重看', 'wood')}${btn('pause', replayPlaying ? '暂停' : '继续', 'wood', done ? 'disabled' : '')}${btn('show-outcome', '看结果', 'wood', done ? 'disabled' : '')}</div><label class="field-label">速度<select name="replay-speed">${[1, 2, 4].map(speed => option(String(speed), `${speed}×`, String(replaySpeed))).join('')}</select></label></div>
    ${turning ? `<p class="battle-turning" role="status"><b>${escape(turning.leadingArmy.officerId)}反超 ${num(turning.margin)} 人</b>${advantage ? `<span>${advantage}</span>` : ''}</p>` : ''}
    ${done ? `<details open><summary>战果 · ${outcome}</summary><div class="battle-details">${battleTraitDetails(battle)}${retreatDestinations(battle)}<p>出征 ${num(total(battle.attacker.troops))} 人，余 ${num(battle.attackerRemaining)} 人。守军 ${num(battle.defender ? total(battle.defender.troops) : 0)} 人，余 ${num(battle.defenderRemaining)} 人。${battleLootLink(battle)}</p>
      ${battle.defender ? `<p>基础城防 ${battle.defense}（基础减伤 ${(battle.defense / 5).toFixed(1)}%）${effectiveDefenseText(battle)} · ${troopNames[battle.attacker.troopType]}对${troopNames[battle.defender.troopType]}，基础兵种倍率 ×${rules.troopMultiplier(battle.attacker.troopType, battle.defender.troopType).toFixed(2)}。</p><p>进军护甲减伤 ${Math.round(battle.attacker.armor * 100)}%，守城护甲减伤 ${Math.round(battle.defender.armor * 100)}%。战马轮次加成 · 进军 ${battle.attacker.mount.map(value => `${Math.round(value * 100)}%`).join('／') || '无'} · 守城 ${battle.defender.mount.map(value => `${Math.round(value * 100)}%`).join('／') || '无'}。</p>` : ''}
      ${battle.capture ? `<p class="capture-ledger">城库随城移交 ${num(battle.capture.gold)} 钱、${num(battle.capture.food)} 粮。守军交锋损失 ${num((battle.defender?.troops ?? 0) - battle.defenderRemaining)} 人。${battle.capture.pending ? `待到营 ${num(battle.capture.pending)} 人未参战，其中 ${num(battle.capture.pendingDispersed)} 人遣散。` : ''}</p>` : ''}
      ${battle.rounds.map(roundRow).join('')}
      ${otherAftermath.length ? `<p>${otherAftermath.map(item => `${escape(item.officerId)}${aftermath[item.disposition]}${item.cityId ? escape(item.cityId) : ''}`).join(' · ')}</p>` : ''}
    </div></details>` : battle.rounds.slice(0, replayProgress).map(roundRow).join('')}
  </section>`
}

function reportMaintenance(entry: rules.ReportEntry) {
  if (entry.maintenance) return entry.maintenance
  const old = entry.type === 'economy' && /^驻军月供 (\d+) 粮(?:，缺粮离散 (\d+) 人)?$/.exec(entry.text)
  return old ? { grain: Number(old[1]), deserted: Number(old[2] ?? 0) } : undefined
}

function recruitmentGarrisonLedger(month: MonthReport, city: string, orderId: string) {
  const ledger = rules.garrisonLedger(month, city)
  if (!ledger) return ''
  const signed = (count: number) => `${count < 0 ? '−' : '+'}${num(Math.abs(count))}`
  const complete = ledger.opening !== undefined && ledger.closing !== undefined
  const totals = complete ? ` · ${num(ledger.opening!)} ${signed(ledger.closing! - ledger.opening!)} = ${num(ledger.closing!)}` : ''
  return `<details class="production-preview garrison-ledger"><summary>${escape(city)}驻军对账${totals}</summary>
    ${complete ? '<p class="muted">开月实驻 · 本月净变动 · 结月实驻</p>' : '<p class="muted">旧月报只列有记录的增减，缺少完整开月、结月兵数。</p>'}
    ${ledger.changes.map(change => `<p>${change.orderId === orderId ? '本令 · ' : ''}${escape(change.text)} <b>${signed(change.amount)}</b></p>`).join('')}
  </details>`
}

function reportsLayout() {
  if (!game) return ''
  const history = game.reports
  const current = report
  if (!current) return '<p class="empty">本局暂无月报。结束第一个月后，这里会列出月结结果。</p>'
  const player = game.player
  const battlesByOrder = new Map(current.battles.map(battle => [battle.id, battle]))
  const battleFor = (entry: rules.ReportEntry) => entry.type === 'battle' && entry.orderId ? battlesByOrder.get(entry.orderId) : undefined
  const entries = current.entries.filter(entry => reportCategory === 'all' || reportCategory === 'player' &&
    (entry.faction === player || entry.type === 'politics' || battleFor(entry)?.defenderFaction === player) || reportCategory === entry.type)
  const categories = [option('player', '我方与局势', reportCategory), option('foreign', '各方动向', reportCategory), option('all', '全部事项', reportCategory), ...Object.entries(reportCategories).map(([value, label]) => option(value, label, reportCategory))]
  const canRead = !busy && game.phase !== 'settling'
  const monthSelect = `<label class="field-label">战报月份<select name="report-month" ${history.length && canRead ? '' : 'disabled'}>${[...history].reverse().map(item => option(String(item.month), date(item), String(current.month))).join('') || option(String(current.month), date(current))}</select></label>`
  const filterSelect = `<label class="field-label">筛选<select name="report-filter">${categories.join('')}</select></label>`
  const done = `<div class="dialog-actions">${btn('report-done', game.phase === 'won' || game.phase === 'lost' ? '查看战役结局' : scene === 'city' ? '返回城内' : '返回天下图', 'gold', canRead ? '' : 'disabled')}</div>`
  if (reportCategory === 'foreign') {
    const events = collectMonthNews(current, game, 'all')
    return `<div class="dispatch-archive-controls">${monthSelect}${filterSelect}</div>
      <section class="scroll-card report-journal foreign-dispatches"><h3>各方动向 <small>${events.length} 条</small></h3>
      ${events.length ? newsList(events) : '<p class="muted">本月未收到新的他国动向。</p>'}</section>${done}`
  }
  const concealed = reportConcealed()
  const unseen = unseenCount(current)
  const battleInProgress = battleConcealed()
  const seen = revealedBattles(current)
  const battleOptions = current.battles.map((item, index) => {
    const viewing = index === activeBattle && battleInProgress
    const status = viewing && replayPlaying ? '观看中' : seen.has(item.id) ? '已揭晓' : viewing ? '已暂停' : '待观看'
    return option(String(index), `${index + 1}. ${item.originCityId} → ${item.cityId} · ${nameOf(item.attackerFaction)} · ${status}`, String(activeBattle))
  }).join('')
  const waitMessage = current.battles.length > 1 ? '所有战事揭晓后展开月结简报。' : '交锋结束后展开月结简报。点「看结果」可跳过本场演出。'
  const highlights = new Map<string, rules.ReportEntry>()
  const routine: rules.ReportEntry[] = []
  const shortages: rules.ReportEntry[] = []
  const regular: rules.ReportEntry[] = []
  let routineGrain = 0
  if (!concealed) for (const entry of entries) {
    if (entry.faction === player && entry.orderId && (entry.source === 'manual' || entry.personnelRequest))
      highlights.set(entry.orderId, entry)
    const maintenance = reportMaintenance(entry)
    if (!maintenance) regular.push(entry)
    else if (maintenance.deserted) shortages.push(entry)
    else { routine.push(entry); routineGrain += maintenance.grain }
  }
  const priority = [...highlights.values()]
  const highlighted = new Set(priority)
  const renderRow = (entry: rules.ReportEntry, warning = false) => {
    const battle = battleFor(entry)
    const ownOrder = entry.faction === player && !!entry.orderId && !!entry.officerId
    const outcome = battle && ownOrder && battle.winner === 'defender' ? `未能夺取${battle.cityId}` : battle && battleOutcome(battle)
    const text = battle ? [outcome, `双方余兵 ${num(battle.attackerRemaining)}／${num(battle.defenderRemaining)}`, battleLoot(battle)].filter(Boolean).join(' · ') : entry.text
    const city = battle?.cityId ?? entry.cityId
    const source = entry.personnelRequest ? '点名委托' : entry.source === 'manual' ? '亲派' : entry.source === 'autonomy' ? '自治' : undefined
    const attribution = ownOrder ? [source, battle?.originCityId ?? entry.cityId, entry.officerId].filter(Boolean).join(' · ') : ''
    const ledger = !concealed && ownOrder && entry.type === 'order' && text.startsWith('征兵 · ') && city && entry.orderId
      ? recruitmentGarrisonLedger(current, city, entry.orderId) : ''
    return `<div class="journal-row${warning ? ' journal-warning' : ''}"><span>${reportCategories[entry.type]}</span><div><p>${attribution ? `<b>${escape(attribution)}</b> · ` : ''}${escape(text)}</p>${ledger}</div>${city && game!.cities[city] && canRead ? btn('go-city', escape(city), 'small', `data-to="${escape(city)}"`) : ''}</div>`
  }
  return `<div class="split-heading report-month">${monthSelect}${btn('foreign-news', '各方动向', 'wood')}
    ${current.battles.length > 1 ? `<label class="field-label battle-select">战事<select name="battle-select">${battleOptions}</select></label>` : ''}<p class="muted">${busy ? '月结中…' : `${current.battles.length} 处战事`}</p></div>
    ${battleLayout()}
    ${current.battles.length > 1 ? `<div class="split-heading report-queue"><p class="muted">已揭晓 ${current.battles.length - unseen}／${current.battles.length} 场</p><div class="row-tools">${unseen && !battleInProgress ? btn('next-battle', '继续下一场', 'gold') : ''}${unseen ? btn('report-all', '直接看全部战果', 'wood') : ''}</div></div>` : ''}
    ${priority.length || shortages.length ? `<section class="scroll-card report-priority">${priority.length ? `<h3>我的月令</h3>${priority.map(entry => renderRow(entry)).join('')}` : ''}${shortages.length ? `<h3 class="attention">缺粮与离散</h3>${shortages.map(entry => renderRow(entry, true)).join('')}` : ''}</section>` : ''}
    ${concealed ? `<p class="muted report-wait">${waitMessage}</p>` : `<section class="scroll-card report-journal"><div class="split-heading"><div><h3>月结简报</h3><p class="muted">当前 ${entries.length} 条／全部 ${current.entries.length} 条</p></div>${filterSelect}</div>
    ${routine.length ? `<details class="report-maintenance"><summary>例行驻军月供 · ${routine.length} 城 · ${num(routineGrain)} 粮</summary>${routine.map(entry => renderRow(entry)).join('')}</details>` : ''}
    ${regular.filter(entry => !highlighted.has(entry)).map(entry => renderRow(entry)).join('')}
    ${entries.length ? '' : '<p class="muted">此筛选下暂无记录。</p>'}</section>`}
    ${done}`
}

function stopReplay() {
  cancelAnimationFrame(replayFrame)
  replayFrame = 0
  lastReplayFrame = undefined
  replayPlaying = false
}

function finishReplay(all = false) {
  const current = shownBattles()[activeBattle]
  if (!current) return
  if (battleConcealed() && current.winner === 'attacker' && current.owner === current.attackerFaction &&
      current.defenderFaction && current.defender && current.rounds.length) captureCueUntil = performance.now() + 1400
  replayProgress = current.rounds.length + 1
  revealBattles(all ? shownBattles() : [current])
}

function playBattleResult(battle: BattleReport) {
  if (battle.attackerFaction === game?.player || battle.defenderFaction === game?.player) {
    playSound(battle.owner === game?.player ? 'victory' : 'defeat')
  } else playSound('confirm')
}

function skipReplay(all = false) {
  const battle = shownBattles()[activeBattle]
  if (!battle || !replayTimeline) return
  if (battleConcealed()) replayTime = replayTimeline.result
  finishReplay(all)
  replayPlaying = false
  rootLayout()
  if (all) playSound('confirm')
  else playBattleResult(battle)
  playback()
}

function playback() {
  if (replayFrame || modal !== 'reports' || !replayTimeline ||
    (!replayPlaying && (replayTime < replayTimeline.result || replayTime >= replayTimeline.end))) return
  replayFrame = requestAnimationFrame(advanceReplay)
}

function advanceReplay(now: number) {
  replayFrame = 0
  const current = shownBattles()[activeBattle]
  const timeline = replayTimeline
  if (modal !== 'reports' || !current || !timeline) return
  const delta = lastReplayFrame === undefined ? 0 : Math.min(50, now - lastReplayFrame)
  lastReplayFrame = now
  const selecting = CSS.supports('selector(select:open)') && document.querySelector('.dialog-reports select:open')
  if (document.hidden || selecting) return playback()
  const previous = replayTime
  replayTime = Math.min(timeline.end, replayTime + delta * replaySpeed)
  const impact = timeline.rounds[replayProgress]?.impact
  if (previous < timeline.result && replayTime >= timeline.result) {
    finishReplay()
    replayPlaying = false
    rootLayout()
    playBattleResult(current)
  } else if (impact !== undefined && replayTime >= impact) {
    replayProgress++
    const focusedAction = root.querySelector<HTMLElement>('.replay-tools button:focus-visible')?.dataset.action
    rootLayout()
    if (focusedAction) root.querySelector<HTMLElement>(`.replay-tools [data-action="${focusedAction}"]`)?.focus({ preventScroll: true })
    playBattleClash(current.attacker.troopType, current.defender?.troopType, replaySpeed)
  } else {
    const motion = battleMotionAt(timeline, replayTime)
    const before = battleMotionAt(timeline, previous)
    const release = motion.phase === 'round' && motion.fraction >= .24 &&
      (before.roundIndex !== motion.roundIndex || before.fraction < .24)
    if (release && (current.attacker.troopType === 'archer' || current.defender?.troopType === 'archer')) playSound('volley', replaySpeed)
    if (!reducedBattleMotion.matches || motion.phase !== before.phase || replayTime === timeline.end) paintCurrentBattlefield()
  }
  playback()
}

function prepareReplay(current: BattleReport | undefined, alreadySeen: boolean) {
  stopReplay()
  captureCueUntil = 0
  replayTimeline = current && battleTimeline(current)
  replayProgress = current && alreadySeen ? current.rounds.length + 1 : 0
  replayTime = alreadySeen ? replayTimeline?.end ?? 0 : 0
  replayPlaying = !!current && !alreadySeen
  rootLayout()
  playback()
}

function selectBattle(index: number) {
  activeBattle = index
  const current = shownBattles()[activeBattle]
  prepareReplay(current, !!report && !!current && revealedBattles(report).has(current.id))
}

function seeReport(next?: MonthReport, battleId?: string, category = 'player') {
  modal = 'reports'
  report = next
  reportCategory = category
  if (category === 'foreign') {
    stopReplay()
    rootLayout()
    root.querySelector('.dialog-body')?.scrollTo(0, 0)
    return
  }
  const seen = next && revealedBattles(next)
  const unseen = next?.battles.findIndex(battle => !seen?.has(battle.id)) ?? -1
  const playerBattle = next?.battles.findIndex(battle => battle.attackerFaction === game?.player || battle.defenderFaction === game?.player) ?? -1
  const requested = next?.battles.findIndex(battle => battle.id === battleId) ?? -1
  selectBattle(requested >= 0 ? requested : unseen >= 0 ? unseen : Math.max(0, playerBattle))
}

function strongestLeadership(state: GameState, available: rules.Availability) {
  return Math.max(0, ...available.officerIds.map(id => rules.effectiveStats(state, id).leadership))
}

function defaults(city: City, type: OrderType): OrderInput {
  if (!game) throw new Error('暂无进行中的战役')
  const free = rules.available(game, city.id, restoreOrderId)
  const order: OrderInput = { type, cityId: city.id, officerId: '' }
  if (type === 'march') {
    order.troopType = rules.customaryTroopType(city.id)
  } else if (type === 'transfer') {
    order.troops = 0
  } else if (type === 'transport') {
    order.gold = 0
    order.food = Math.min(100, free.food)
  }
  return order
}

interface OpenOrderOptions {
  type?: OrderType
  subject?: string
  old?: Order
  target?: string
  recruitmentGoal?: boolean
}

function openOrder({ type = 'farm', subject, old, target, recruitmentGoal }: OpenOrderOptions = {}) {
  if (!game || game.phase !== 'planning') return
  const city = game.cities[game.homeCityId]
  if (target && (type !== 'march' || city.faction !== game.player || !city.neighbors.includes(target) || game.cities[target]?.faction === game.player)) return
  if (old?.type === 'summon' || old && old.cityId !== city.id) return
  adjustingRecruit = undefined
  restoreOrderId = old?.id
  recruitmentDraft = recruitmentGoal ? startRecruitmentGoalDraft(game, city) : undefined
  if (scene !== 'city' || selected !== city.id) {
    selected = city.id
    clearCitySelection()
  }
  scene = 'city'
  modal = 'order'
  marchEdited = !!old && old.type === 'march'
  marchPosture = 'protect'
  draft = old ? { ...old } : defaults(city, type)
  if (draft.type === 'train') delete draft.amount
  orderStep = hasOrderDetails(draft.type) ? 'details' : 'officer'
  if (target) draft.targetCityId = target
  refreshTravelQuantities()
  if (subject) draft.targetOfficerId = subject
  mapPicking = false
  rootLayout()
  const body = root.querySelector<HTMLElement>('.dialog-order .dialog-body')
  body?.scrollTo(0, 0)
  root.querySelector<HTMLElement>(orderStep === 'details'
    ? '.dialog-order .dialog-header [data-action="close"]' : '.order-candidate-comparison h3')?.focus({ preventScroll: true })
}

function closeModal() {
  if (busy && (modal === 'confirm' || modal === 'reports' || modal === 'order' || modal === 'roster')) return
  if (modal === 'personnel' && releaseReview) {
    releaseReview = undefined
    rootLayout()
    return
  }
  if (modal === 'roster' && summonReview) return closeSummonReview()
  if (modal === 'officer' && rosterOfficerReturn) {
    const place = rosterOfficerReturn
    rosterOfficerReturn = undefined
    show('roster')
    return restoreRoster(place)
  }
  if (modal === 'treasury' && equipmentReview) return closeEquipmentReview()
  if (modal === 'treasury' && lootVisit) {
    const scroll = lootVisit.reportScroll
    lootVisit = undefined
    show('reports')
    root.querySelector('.dialog-body')?.scrollTo(0, scroll)
    return
  }
  const returnFromOrder = modal === 'order'
  modal = undefined
  mapPicking = false
  draft = undefined
  recruitmentDraft = undefined
  restoreOrderId = undefined
  stopReplay()
  rootLayout()
  if (returnFromOrder) focusCityHeading()
}

function closeEquipmentReview() {
  const scroll = equipmentReview?.treasuryScroll ?? 0
  equipmentReview = undefined
  rootLayout()
  root.querySelector('.dialog-body')?.scrollTo(0, scroll)
}

function clearCitySelection() {
  activePlace = undefined
  cityScroll = 0
  cityPageScroll = 0
}

function focusCityHeading() {
  root.querySelector<HTMLElement>('.city-entry-title h1')?.focus({ preventScroll: true })
}

function enterCity(id: string) {
  if (!game?.cities[id]) return
  if (mapPicking && draft) {
    if (!destinations().includes(id)) return toastMessage('请选择高亮的相邻目标城')
    if (draft.targetCityId !== id) draft.officerId = ''
    draft.targetCityId = id
    refreshTravelQuantities()
    return returnToOrder()
  }
  // A city opened from the register can be well outside the frame the player left.
  const viewport = root.querySelector<HTMLElement>('.map-viewport')
  const marker = viewport?.querySelector<HTMLElement>(`.map-city[data-city="${CSS.escape(id)}"]`)
  if (worldView.level && marker && viewport) {
    const gate = marker.getBoundingClientRect(), bounds = viewport.getBoundingClientRect()
    const x = gate.left + gate.width / 2, y = gate.top + gate.height * .75
    if (x < bounds.left || x > bounds.right || y < bounds.top || y > bounds.bottom)
      worldView = cityViewpoint(game.cities[id], worldView.level)
  }
  if (scene !== 'city' || selected !== id) clearCitySelection()
  selected = id
  scene = 'city'
  rootLayout()
  focusCityHeading()
}

function focusMapCity() {
  root.querySelector<HTMLElement>('.map-city.active')?.focus({ preventScroll: true })
}

function returnToWorld(id = selected, locate = false) {
  if (!game?.cities[id]) return
  selected = id
  scene = 'world'
  if (locate) worldView = cityViewpoint(game.cities[id])
  rootLayout()
  if (locate) {
    worldPageScroll = 0
    window.scrollTo(0, 0)
  }
  focusMapCity()
}

function pickTargetOnMap() {
  if (!game || !draft || mapPicking) return
  worldCamera?.remember()
  targetView = worldView
  worldView = cityViewpoint(game.cities[draft.cityId])
  mapPicking = true
  rootLayout()
  root.querySelector<HTMLElement>('.map-viewport')?.focus({ preventScroll: true })
}

function returnToOrder() {
  if (!mapPicking) return
  mapPicking = false
  if (targetView) {
    worldView = targetView
    targetView = undefined
  }
  rootLayout()
  root.querySelector<HTMLElement>('[data-action="pick-target"]')?.focus({ preventScroll: true })
}

function refreshTravelQuantities() {
  if (!game || !draft || !travelOrders.includes(draft.type)) return
  const city = game.cities[draft.cityId]
  const free = rules.available(game, city.id, restoreOrderId)
  const field = (name: string) => root.querySelector<HTMLInputElement>(`#order-form input[name="${name}"]`)
  if (draft.type === 'transport') {
    const ranges = cargoRanges(game, draft, free)
    for (const key of ['gold', 'food'] as const) {
      draft[key] = withinRange(draft[key] ?? 0, ranges[key])
      const slider = field(key)
      if (slider) updateQuantitySlider(slider, draft[key], ranges[key])
    }
    return
  }
  if (draft.type === 'march' && !marchEdited) {
    const target = draft.targetCityId ? game.cities[draft.targetCityId] : undefined
    draft.troops = recommendedMarch(game, city, target, free, strongestLeadership(game, free), marchPosture, draft.troopType)
  }
  const range = troopRange(game, draft, free)
  draft.troops = withinRange(currentTroopTotal(draft), range)
  const slider = field('troopTotal')
  if (slider) updateQuantitySlider(slider, draft.troops, range)
}

function changeDraftOfficer(officerId: string) {
  if (!game || !draft || modal !== 'order' || orderStep !== 'officer' || draft.officerId === officerId) return
  if (!draftOfficerPreview(game, { ...draft, officerId }).ready) return
  draft.officerId = officerId
  root.querySelectorAll<HTMLButtonElement>('[data-order-candidate]').forEach(button =>
    button.setAttribute('aria-pressed', String(button.dataset.orderCandidate === officerId)))
  paintDraft()
}

async function signOrder(order: OrderInput) {
  if (modal !== 'order' || orderStep !== 'officer' || !order.officerId || busy) return
  const result = await changed(next => rules.issueOrder(next, order, restoreOrderId))
  if (!result) return
  const recruits = result.order?.type === 'recruit' ? ` · ${num(result.order.amount!)} 人` : ''
  const notice = `${order.officerId} · 已${restoreOrderId ? '改派' : '签发'}${orderNames[order.type]}令${recruits}`
  toastMessage(notice, 'feedback')
  closeModal()
  playSound(order.type === 'march' ? 'march' : order.type === 'train' || order.type === 'recruit' ? 'drill' : 'order')
  if (order.type === 'recruit' || order.type === 'train')
    root.querySelector<HTMLElement>(`.city-action-list [data-type="${order.type}"]`)?.focus({ preventScroll: true })
}

function paintDraft() {
  if (!game || !draft) return
  const details = orderStep === 'details'
  const fee = root.querySelector('[data-dispatch-cost]')
  if (fee) fee.textContent = dispatchCost(draft)
  const result = details ? undefined : draftOfficerPreview(game, draft)
  const preview = document.querySelector('#order-preview')
  if (preview) preview.innerHTML = result?.html ?? ''
  const next = root.querySelector<HTMLButtonElement>('[data-action="choose-order-officer"], [data-action="sign-goal"], [data-action="issue"]')
  const error = details ? orderParameterReason(draft) : result?.reason ?? ''
  if (next) next.disabled = details ? !!error : !result?.ready
  const reason = root.querySelector('#order-issue-reason')
  if (reason) reason.textContent = error
  root.querySelectorAll<HTMLButtonElement>('[data-action="march-posture"]').forEach(button =>
    button.setAttribute('aria-pressed', String(!marchEdited && marchPosture === button.dataset.posture)))
  const group = draftRecruitmentGoal(draft)
  const summary = root.querySelector('[data-group-quote]')
  if (summary && group) summary.innerHTML = groupQuote(game, group)
  const muster = root.querySelector('#march-muster')
  if (muster) muster.innerHTML = marchMusterDetails(draft)
  const estimate = root.querySelector('#march-estimate')
  if (estimate) estimate.innerHTML = marchEstimate(game, draft, rules.available(game, draft.cityId, restoreOrderId))
  const matchup = root.querySelector('#march-matchup')
  if (matchup) matchup.textContent = marchMatchupLabel(game, draft)
  const guard = root.querySelector('#march-garrison')
  if (guard) guard.innerHTML = marchGarrisonHint(game, game.cities[draft.cityId], rules.available(game, draft.cityId, restoreOrderId), draft.troops)
  const intelligence = root.querySelector('#march-intelligence')
  if (intelligence) {
    const city = game.cities[draft.cityId]
    intelligence.innerHTML = marchIntelligenceLayout(game, draft, city, rules.available(game, city.id, restoreOrderId))
  }
  const leadHint = root.querySelector('#pursuit-lead-hint')
  if (leadHint) {
    const lead = rules.getPersonnelCandidates(game, draft.cityId).leads.find(person => person.id === draft?.targetOfficerId)
    leadHint.textContent = lead ? pursuitLeadHint(game, lead) : ''
  }
  const canvas = document.querySelector<HTMLCanvasElement>('#world-map')
  if (canvas) paintMap(canvas, game, mapPicking ? draft.cityId : selected, destinations(), draft.targetCityId)
}

async function settleCurrent() {
  if (!game || busy) return
  const month = game.month
  const previousReportCount = game.reports.length
  const ownedSelection = game.cities[selected]?.faction === game.player
  monthNews = undefined
  receiptCity = ''
  receiptExpanded = false
  if (toast?.kind === 'feedback') clearToast()
  busy = true
  modal = 'confirm'
  rootLayout()
  try {
    await saveChain
    game = await rules.endMonth(game, snapshot => { game = snapshot }, true)
    if (!game.cities[selected] || (scene === 'city' && ownedSelection && game.cities[selected].faction !== game.player)) {
      selected = game.homeCityId
      clearCitySelection()
    }
    await updateSaves()
    busy = false
    modal = game.phase === 'won' || game.phase === 'lost' ? 'end' : undefined
    const completed = game.reports[previousReportCount]
    if (game.phase === 'planning' && completed?.month === month) {
      monthNews = { report: completed, events: collectMonthNews(completed, game) }
    }
    rootLayout()
    if (completed?.month === month) playSettlementSound(settlementCue(game, completed))
  } catch (error) {
    busy = false
    rootLayout()
    toastMessage(explain(error))
  }
}

async function openSave(slot: string) {
  if (busy) return
  busy = true
  rootLayout()
  try {
    await saveChain
    const loaded = await rules.loadGame(slot)
    if (!loaded) return toastMessage('没有此存档')
    if (slot !== rules.AUTO_SLOT && loaded.phase !== 'settling' && !await persist(loaded)) return
    monthNews = undefined
    receiptCity = ''
    receiptExpanded = false
    game = loaded
    selected = loaded.homeCityId
    scene = 'world'
    clearCitySelection()
    warmPortraits(localOfficers(loaded.cities[selected]).map(person => person.id))
    scenario = loaded.scenario ?? 'chibi208'
    country = loaded.player
    draft = undefined
    mapPicking = false
    targetView = undefined
    worldView = cityViewpoint(loaded.cities[loaded.homeCityId])
    worldPageScroll = 0
    overviewScroll = 0
    modal = loaded.phase === 'won' || loaded.phase === 'lost' ? 'end' : undefined
    toastMessage(loaded.phase === 'settling' ? '已恢复待结算月份，点继续结算' : '已读取战役', 'feedback')
  } catch (error) {
    toastMessage(explain(error))
  } finally {
    busy = false
    rootLayout()
  }
}

async function startGame() {
  if (busy) return
  warmStartingPortraits(country)
  busy = true
  rootLayout()
  try {
    const next = rules.newGame(country, undefined, difficulty, scenario)
    if (!await persist(next)) return
    monthNews = undefined
    receiptCity = ''
    receiptExpanded = false
    game = next
    selected = next.homeCityId
    scene = 'world'
    clearCitySelection()
    mapPicking = false
    targetView = undefined
    worldView = cityViewpoint(next.cities[next.homeCityId])
    worldPageScroll = 0
    overviewScroll = 0
    modal = undefined
    playSound('confirm')
  } catch (error) {
    toastMessage(explain(error))
  } finally {
    busy = false
    rootLayout()
  }
}

function show(modalName: Modal) {
  if (modalName !== 'reports') stopReplay()
  if (modalName !== 'officer') rosterOfficerReturn = undefined
  modal = modalName
  rootLayout()
}

root.addEventListener('click', async event => {
  if (busy) return
  if (event.target instanceof HTMLElement && event.target.hasAttribute('data-overlay')) return closeModal()
  const button = (event.target as Element)?.closest<HTMLButtonElement>('button')
  if (!button || button.disabled) return
  const data = button.dataset
  const action = data.action
  if (action === 'scenario' && !game && data.scenario && Object.hasOwn(SCENARIOS, data.scenario)) {
    scenario = data.scenario as ScenarioId
    warmStartingPortraits(country)
    rootLayout()
    root.querySelector<HTMLElement>(`[data-scenario="${scenario}"]`)?.focus({preventScroll:true})
    return
  }
  if (data.faction) { country = data.faction as PlayerFaction; warmStartingPortraits(country); rootLayout(); return }
  if (action === 'difficulty' && !game) { difficulty = data.mode === 'standard' ? 'standard' : 'easy'; rootLayout(); return }
  if (action === 'start') return void startGame()
  if (action === 'continue') return void openSave(rules.AUTO_SLOT)
  if (action === 'load') return void openSave(data.saveSlot!)
  if (action === 'saves') { show('saves'); await updateSaves(); if (modal === 'saves') rootLayout(); return }
  if (action === 'help') return show('help')
  if (action === 'sound-effects' || action === 'sound-music') {
    const setting = action === 'sound-effects' ? 'effects' : 'music'
    toggleSound(setting)
    unlockSound(event)
    if (setting === 'effects') playSound('confirm')
    rootLayout()
    return
  }
  if (action === 'close') return closeModal()
  if (!game || busy) return
  const state = game
  if (data.city) {
    if (event.detail && button.matches('.map-city') && matchMedia('(max-width: 820px), (pointer: coarse)').matches) {
      return enterCity(nearestMapCity(button, event.clientX, event.clientY))
    }
    return enterCity(data.city)
  }
  if (action === 'fix-order') {
    const old = state.orders.find(order => order.id === data.order)
    clearToast()
    if (old && old.type !== 'summon') openOrder({ type: old.type, subject: old.targetOfficerId, old })
    else { orderCityOnly = false; show('orders') }
    return
  }
  if (data.edit) {
    const old = state.orders.find(item => item.id === data.edit && item.source === 'manual')
    if (old) openOrder({ type: old.type, subject: old.targetOfficerId, old })
    return
  }
  if (data.cancel) {
    if (await changed(next => rules.cancelOrder(next, data.cancel!), '已撤回月令，可用武将与资源已释放')) {
      if (modal === 'order') closeModal()
      else rootLayout()
    }
    return
  }
  switch (action) {
    case 'home': return enterCity(state.homeCityId)
    case 'enter-city': return enterCity(data.to ?? selected)
    case 'back-world': return returnToWorld()
    case 'city-place': {
      const place = data.place as CityPlace
      if (scene !== 'city' || !Object.hasOwn(cityPlaces, place)) return
      activePlace = activePlace === place ? undefined : place
      rootLayout()
      root.querySelector<HTMLElement>(`[data-action="city-place"][data-place="${place}"]`)?.focus({ preventScroll: true })
      return
    }
    case 'city-plan': {
      const plan = root.querySelector<HTMLElement>('#city-autonomy')
      if (!plan) return
      plan.focus({ preventScroll: true })
      plan.scrollIntoView({ block: 'nearest' })
      plan.setAttribute('data-guided-focus', '')
      clearTimeout(autonomyHighlightTimer)
      autonomyHighlightTimer = window.setTimeout(() => plan.removeAttribute('data-guided-focus'), 1600)
      return
    }
    case 'city-command': {
      const type = data.type as OrderType
      if (scene === 'city' && selected === state.homeCityId && activePlace && cityPlaces[activePlace].commands.includes(type)) {
        return openOrder({ type })
      }
      return
    }
    case 'plan-transfer':
      if (modal === 'order' && draft?.type === 'march') openOrder({ type: 'transfer' })
      return
    case 'choose-order-officer':
    case 'order-back': {
      if (modal !== 'order' || !draft || action === 'choose-order-officer' && orderParameterReason(draft)) return
      orderStep = action === 'choose-order-officer' ? 'officer' : 'details'
      rootLayout()
      root.querySelector('.dialog-order .dialog-body')?.scrollTo(0, 0)
      root.querySelector<HTMLElement>(orderStep === 'officer'
        ? '.order-candidate-comparison h3' : '#order-form :is(input, select, [data-action="choose-order-officer"])')?.focus({ preventScroll: true })
      return
    }
    case 'march-posture': {
      if (modal !== 'order' || orderStep !== 'details' || draft?.type !== 'march') return
      marchPosture = data.posture === 'concentrate' ? 'concentrate' : 'protect'
      marchEdited = false
      refreshTravelQuantities()
      paintDraft()
      return
    }
    case 'select-order-officer': {
      const officerId = data.orderCandidate
      if (!officerId || !draft) return
      if (quickOrder(draft.type)) {
        if (adjustingRecruit?.officerId === officerId) {
          root.querySelector<HTMLElement>('[data-action="confirm-recruit"]')?.focus()
          return
        }
        const amount = button.closest<HTMLElement>('.recruit-row')?.dataset.recruitAmount
        signOrder({ ...draft, officerId, ...(amount && { amount: Number(amount) }) })
      } else changeDraftOfficer(officerId)
      return
    }
    case 'adjust-recruit': {
      const row = button.closest<HTMLElement>('.recruit-row')
      const officerId = row?.querySelector<HTMLElement>('[data-order-candidate]')?.dataset.orderCandidate
      if (!row || !officerId || draft?.type !== 'recruit' || recruitmentDraft || orderStep !== 'officer') return
      if (adjustingRecruit?.officerId === officerId) {
        adjustingRecruit = undefined
        rootLayout()
        root.querySelector<HTMLElement>(`[data-order-candidate="${CSS.escape(officerId)}"]`)?.focus({ preventScroll: true })
        return
      }
      adjustingRecruit = { officerId, amount: Number(row.dataset.recruitAmount) }
      rootLayout()
      const slider = root.querySelector<HTMLInputElement>('[data-recruit-officer]')
      slider?.focus({ preventScroll: true })
      slider?.closest('.recruit-control')?.scrollIntoView({ block: 'nearest' })
      return
    }
    case 'confirm-recruit':
      if (adjustingRecruit && draft?.type === 'recruit') return signOrder({ ...draft, ...adjustingRecruit })
      return
    case 'march-from-home': return openOrder({ type: 'march', target: data.to })
    case 'pick-target': return pickTargetOnMap()
    case 'cancel-target': return returnToOrder()
    case 'toggle-recruitment-goal': {
      if (draft?.type !== 'recruit' || restoreOrderId) return
      recruitmentDraft = recruitmentDraft ? undefined : startRecruitmentGoalDraft(state, state.cities[draft.cityId])
      orderStep = recruitmentDraft ? 'details' : 'officer'
      draft.officerId = ''
      rootLayout()
      root.querySelector<HTMLElement>(recruitmentDraft ? '[name="recruitmentTarget"]' : '.order-candidate-comparison h3')?.focus({ preventScroll: true })
      return
    }
    case 'edit-recruitment-goal': return openOrder({ type: 'recruit', recruitmentGoal: true })
    case 'end-recruitment-goal':
      if (await changed(next => rules.endRecruitmentGoal(next), '已结束备兵计划')) rootLayout()
      return
    case 'select-all-goal': {
      if (recruitmentDraft && draft) recruitmentDraft.officerIds = rules.available(state, draft.cityId).officerIds
      rootLayout()
      return
    }
    case 'sign-goal': {
      const goal = draft && draftRecruitmentGoal(draft)
      if (!goal) return
      const result = await changed(next => rules.setRecruitmentGoal(next, goal, recruitmentDraft?.updating))
      if (result) {
        toastMessage(result.orders ? `已签 ${result.orders.length} 道征兵令，共补 ${num(result.totalAmount ?? 0)} 人` : '已更新备兵目标', 'feedback')
        closeModal()
      }
      return
    }
    case 'recruit-to-goal': {
      const result = await changed(next => rules.recruitToGoal(next))
      if (result) {
        toastMessage(`已签 ${result.orders?.length} 道征兵令，共补 ${num(result.totalAmount ?? 0)} 人`, 'feedback')
        playSound('drill')
        rootLayout()
      }
      return
    }
    case 'issue': if (draft) signOrder(draft); return
    case 'mode': return applyAutonomy(state, selected, data.mode as Autonomy)
    case 'orders':
    case 'city-orders': orderCityOnly = action === 'city-orders'; return show('orders')
    case 'locate-command-concern': {
      if (!data.to) return
      commandReturn = { campaign: state.campaignId, month: state.month, cityId: data.to, scroll: document.querySelector('.dialog-body')?.scrollTop ?? 0 }
      closeModal()
      return enterCity(data.to)
    }
    case 'return-national-orders': {
      const scroll = commandReturn?.scroll ?? 0
      commandReturn = undefined
      orderCityOnly = false
      show('orders')
      document.querySelector('.dialog-body')?.scrollTo(0, scroll)
      return
    }
    case 'move-order': await changed(next => rules.reorderOrder(next, data.order!, Number(data.direction) as -1 | 1)); rootLayout(); return
    case 'personnel': return show('personnel')
    case 'personnel-order':
      if (selected === state.homeCityId) openOrder({ type: data.type as PersonnelOrder, subject: data.officer })
      else if (data.type === 'release' && data.officer && rules.getPersonnelCandidates(state, selected).captives.some(person => person.id === data.officer)) {
        releaseReview = { cityId: selected, officerId: data.officer }
        rootLayout()
      }
      else if (await changed(next => rules.setPersonnelRequest(next, selected, data.type as PersonnelOrder, data.officer!), '人事委托已更新')) rootLayout()
      return
    case 'cancel-release': return closeModal()
    case 'confirm-release': {
      if (!releaseReview || modal !== 'personnel') return
      const { cityId, officerId } = releaseReview
      if (await changed(next => rules.setPersonnelRequest(next, cityId, 'release', officerId), '释放委托已更新')) closeModal()
      return
    }
    case 'move-person': await changed(next => rules.reorderPersonnelRequest(next, selected, data.officer!, Number(data.direction) as -1 | 1)); rootLayout(); return
    case 'cancel-person': await changed(next => rules.cancelPersonnelRequest(next, selected, data.officer!), '已取消委托'); rootLayout(); return
    case 'roster':
    case 'roster-deployable': {
      if (modal === 'order') closeModal()
      filterRoster = ''
      rosterCityFilter = ''
      summonReview = undefined
      rosterCityOverride = action === 'roster-deployable' ? data.to : undefined
      rosterSummonFirst = action === 'roster-deployable'
      show('roster')
      root.querySelector('.dialog-body')?.scrollTo(0, 0)
      return
    }
    case 'toggle-roster-summon': {
      rosterSummonFirst = !rosterSummonFirst
      rosterCityOverride = rosterSummonFirst ? data.to : undefined
      rosterCityFilter = ''
      filterRoster = ''
      rootLayout()
      root.querySelector<HTMLElement>('[data-action="toggle-roster-summon"]')?.focus({ preventScroll: true })
      return
    }
    case 'roster-city': return selectRosterCity(data.rosterCity ?? '')
    case 'campaign-talent': {
      if (!data.to || state.cities[data.to]?.faction !== state.player) return
      if (modal) closeModal()
      if (scene !== 'city' || selected !== data.to) enterCity(data.to)
      return show('personnel')
    }
    case 'seek-local-talent': return openOrder({ type: 'visit' })
    case 'recruit-local': return openOrder({ type: 'recruitLocal' })
    case 'summon-preview':
    case 'summon-away': {
      if (modal !== 'roster' || !data.officer) return
      let destination = rosterDestination(state)
      if (action === 'summon-away') {
        const targets = Object.values(state.cities).filter(city => city.faction === state.player && city.id !== state.officers[data.officer!].cityId)
        destination = targets.length === 1 ? targets[0].id : ''
      }
      if (destination) {
        const quote = rules.previewSummon(state, data.officer, destination)
        if (!quote.ok) return toastMessage(quote.reason ?? '暂不可调任')
      }
      summonReview = { place: rosterPlace(data.officer, action), destination }
      rootLayout()
      root.querySelector('.dialog-body')?.scrollTo(0, 0)
      const focus = destination ? '[data-action="confirm-summon"]' : '.summon-target:not(:disabled)'
      root.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true })
      return
    }
    case 'summon-destination': {
      if (!summonReview || !data.to || !rules.previewSummon(state, summonReview.place.officerId, data.to).ok) return
      const scroll = root.querySelector('.summon-target-list')?.scrollTop ?? 0
      summonReview.destination = data.to
      rootLayout()
      root.querySelector('.summon-target-list')?.scrollTo(0, scroll)
      root.querySelector<HTMLElement>('.summon-target[aria-pressed="true"]')?.focus({ preventScroll: true })
      return
    }
    case 'cancel-summon': return closeSummonReview()
    case 'confirm-summon': {
      if (modal !== 'roster' || !summonReview?.destination) return
      return saveRosterOrder(summonReview.place, { destination: summonReview.destination })
    }
    case 'revoke-incoming':
    case 'revoke-summon': {
      const order = state.orders.find(item => item.id === data.order && item.source === 'manual' && item.type === 'summon')
      if (modal === 'roster' && order) return saveRosterOrder(rosterPlace(order.officerId, action), { revoke: order.id })
      return
    }
    case 'officer':
      sheetOfficer = data.officer!
      rosterOfficerReturn = modal === 'roster' ? rosterPlace(sheetOfficer, action) : undefined
      return show('officer')
    case 'treasury': return show('treasury')
    case 'treasury-tab': treasuryTab = data.tab as typeof treasuryTab; rootLayout(); return
    case 'equip': {
      if (!data.item || modal !== 'treasury') return
      const preview = rules.previewEquipItem(state, sheetOfficer, data.item)
      if (!preview.ok) return toastMessage(preview.reason ?? '此装备暂不可赏赐')
      equipmentReview = { officerId: sheetOfficer, itemId: data.item, treasuryScroll: root.querySelector('.dialog-body')?.scrollTop ?? 0 }
      rootLayout()
      root.querySelector('.dialog-body')?.scrollTo(0, 0)
      return
    }
    case 'cancel-equip': return closeEquipmentReview()
    case 'confirm-equip': {
      if (!equipmentReview || modal !== 'treasury') return
      const { officerId, itemId } = equipmentReview
      if (await changed(next => rules.equipItem(next, officerId, itemId), `已赏赐${officerId} · ${itemId}`)) closeEquipmentReview()
      else rootLayout()
      return
    }
    case 'unequip': await changed(next => rules.unequipItem(next, sheetOfficer, data.slot as EquipSlot), '已收回装备'); rootLayout(); return
    case 'use-book': await changed(next => rules.useBook(next, sheetOfficer, data.book!), `${sheetOfficer}已研习${data.book}`); rootLayout(); return
    case 'locate-home': {
      if (mapPicking) return
      const restoreFocus = button.matches(':focus-visible')
      selected = state.homeCityId
      worldView = cityViewpoint(state.cities[state.homeCityId])
      rootLayout()
      if (restoreFocus) root.querySelector<HTMLElement>('[data-action="locate-home"]')?.focus({ preventScroll: true })
      return
    }
    case 'map-fit':
    case 'zoom-out':
    case 'zoom-in': {
      const restoreFocus = button.matches(':focus-visible')
      const level = action === 'map-fit' ? 0 : Math.max(0, Math.min(mapScales.length - 1, worldView.level + (action === 'zoom-in' ? 1 : -1)))
      if (level === worldView.level) return
      worldCamera?.remember()
      worldView = { level, center: { ...worldView.center } }
      rootLayout()
      if (restoreFocus) {
        const control = root.querySelector<HTMLButtonElement>(`.map-zoom [data-action="${action}"]`)
        const focus = control?.disabled ? root.querySelector<HTMLElement>('.map-viewport') : control
        focus?.focus({ preventScroll: true })
      }
      return
    }
    case 'territory': return show('territory')
    case 'go-city': rosterOfficerReturn = undefined; closeModal(); return returnToWorld(data.to, true)
    case 'toggle-campaign-receipt':
    case 'select-campaign-receipt': {
      if (action === 'toggle-campaign-receipt') receiptExpanded = !receiptExpanded
      else if (data.target) receiptCity = data.target
      rootLayout()
      root.querySelector<HTMLElement>(`[data-action="${action}"]${data.target ? `[data-target="${CSS.escape(data.target)}"]` : ''}`)?.focus({ preventScroll: true })
      return
    }
    case 'campaign-battle': {
      const month = state.reports.at(-1)
      if (month?.battles.some(battle => battle.id === data.battle)) return seeReport(month, data.battle)
      return
    }
    case 'foreign-news': return seeReport(modal === 'reports' ? report : monthNews?.report, undefined, 'foreign')
    case 'toggle-news':
      if (monthNews) {
        monthNews.expanded = !monthNews.expanded
        rootLayout()
        root.querySelector<HTMLButtonElement>('[data-action="toggle-news"]')?.focus({ preventScroll: true })
      }
      return
    case 'dismiss-news': return dismissMonthNews(button.matches(':focus-visible'))
    case 'end-month': {
      if (state.phase === 'settling') return void settleCurrent()
      const conflict = rules.manualOrderConflicts(state)[0]
      if (conflict) {
        orderCityOnly = false
        show('orders')
        return toastMessage(conflict.reason, 'error', conflict.id)
      }
      return show('confirm')
    }
    case 'confirm-month': return void settleCurrent()
    case 'reports': return seeReport(state.reports.at(-1))
    case 'annal-report':
    case 'chronicle-battle': {
      const month = state.reports.find(entry => entry.month === Number(data.month))
      if (month && (state.phase === 'won' || state.phase === 'lost')) return seeReport(month, data.battle, data.category)
      return
    }
    case 'battle-loot': {
      if (modal !== 'reports' || !report || state.phase === 'settling') return
      const battle = report.battles.find(entry => entry.id === data.battle)
      if (battle?.owner !== state.player || !battle.loot || !revealedBattles(report).has(battle.id)) return
      lootVisit = { itemId: battle.loot, reportScroll: root.querySelector('.dialog-body')?.scrollTop ?? 0 }
      show('treasury')
      root.querySelector('.dialog-body')?.scrollTo(0, 0)
      return
    }
    case 'back-to-battle-report': return closeModal()
    case 'report-done':
      if (state.phase === 'won' || state.phase === 'lost') return show('end')
      return closeModal()
    case 'replay': prepareReplay(shownBattles()[activeBattle], false); return
    case 'pause': {
      if (replayPlaying) stopReplay()
      else replayPlaying = true
      rootLayout()
      if (button.matches(':focus-visible')) root.querySelector<HTMLElement>('.replay-tools [data-action="pause"]')?.focus({ preventScroll: true })
      playback()
      return
    }
    case 'show-outcome': return skipReplay()
    case 'report-all': return skipReplay(true)
    case 'next-battle': {
      const next = nextUnseenBattle()
      if (next >= 0) selectBattle(next)
      return
    }
    case 'end': return show('end')
    case 'restart': return show('restart')
    case 'new-campaign': game = undefined; monthNews = undefined; selected = ''; scene = 'world'; clearCitySelection(); void updateSaves().then(rootLayout); return closeModal()
    case 'save': {
      try {
        await saveChain
        await rules.saveGame(state, data.saveSlot!, `存档 ${data.saveSlot!.at(-1)}`)
        await updateSaves()
        toastMessage('已写入手动存档', 'feedback')
        if (modal === 'saves') rootLayout()
      } catch (error) { toastMessage(explain(error)) }
      return
    }
  }
})

root.addEventListener('change', event => {
  const input = event.target
  if (input instanceof HTMLInputElement && game && draft && !busy) {
    if (input.name === 'tactic') {
      draft.tactic = input.value as rules.BattleTactic
      refreshTravelQuantities()
      rootLayout()
      return
    }
    if (input.name === 'goalOfficer' && recruitmentDraft) {
      recruitmentDraft.officerIds = [...root.querySelectorAll<HTMLInputElement>('[name="goalOfficer"]:checked')].map(box => box.value)
      paintDraft()
      return
    }
  }
  if (!(input instanceof HTMLSelectElement) || !game || busy) return
  const choice = input.value
  if (input.name === 'autonomy-target') {
    applyAutonomy(game, selected, 'military', choice || null)
  } else if (input.name === 'roster-city') selectRosterCity(choice)
  else if (input.name === 'treasury-officer') { sheetOfficer = choice; rootLayout() }
  else if (input.name === 'report-month') seeReport(game.reports.find(item => item.month === Number(choice)), undefined, reportCategory === 'foreign' ? 'foreign' : 'player')
  else if (input.name === 'report-filter') {
    if (choice === 'foreign' || reportCategory === 'foreign') seeReport(report, undefined, choice)
    else { reportCategory = choice; rootLayout() }
  }
  else if (input.name === 'battle-select') selectBattle(Number(choice))
  else if (input.name === 'replay-speed') { replaySpeed = Number(choice); lastReplayFrame = undefined; playback() }
  else if (draft && orderStep === 'details' && input.closest('#order-form')) {
    draft.officerId = ''
    if (input.name === 'advisorId') { draft.advisorId = choice || undefined; refreshTravelQuantities(); rootLayout(); return }
    if (input.name === 'targetCityId') { draft.targetCityId = choice || undefined; refreshTravelQuantities() }
    else if (input.name === 'troopType') { draft.troopType = choice as TroopType; refreshTravelQuantities() }
    else if (input.name === 'targetOfficerId') draft.targetOfficerId = choice || undefined
    paintDraft()
  }
  if (!input.isConnected) {
    const replacement = root.querySelector<HTMLSelectElement>(`select[name="${CSS.escape(input.name)}"]`)
    window.requestAnimationFrame(() => {
      if (document.activeElement === document.body) replacement?.focus({ preventScroll: true })
    })
  }
})

root.addEventListener('input', event => {
  const input = event.target
  if (!(input instanceof HTMLInputElement)) return
  if (input.dataset.recruitOfficer && game && draft?.type === 'recruit') {
    const amount = input.valueAsNumber
    adjustingRecruit = { officerId: input.dataset.recruitOfficer, amount }
    const quote = rules.previewOrder(game, { ...draft, amount, officerId: input.dataset.recruitOfficer }, restoreOrderId)
    const row = input.closest<HTMLElement>('.recruit-row')!
    row.dataset.recruitAmount = String(amount)
    input.setAttribute('aria-valuetext', `${num(amount)} 人`)
    row.querySelector('[data-candidate-effect]')!.textContent = recruitCostLabel(amount, quote)
    row.querySelector('.recruit-forecast')!.textContent = recruitForecast(quote)
    const shortage = row.querySelector<HTMLElement>('.recruit-shortage')!
    shortage.textContent = recruitShortage(quote)
    shortage.hidden = !shortage.textContent
    return
  }
  if (input.name === 'roster-filter' && game && !busy) {
    filterRoster = input.value
    rosterCityFilter = ''
    const view = rosterView(game)
    const rows = root.querySelector('#roster-rows')
    if (rows) rows.innerHTML = rosterGroups(game, view, playerOfficers())
    const receiver = root.querySelector<HTMLButtonElement>('.roster-reinforce')
    if (receiver && !rosterSummonFirst) {
      receiver.dataset.to = view.current
      receiver.textContent = `从他城调入${view.current}`
    }
    return
  }
  if (!game || !draft || orderStep !== 'details' || !input.dataset.quantityUnit || !input.closest('#order-form')) return
  const amount = chosenQuantity(input, event.isTrusted && input.hasAttribute('data-quantity-drag'))
  updateQuantitySlider(input, amount)
  draft.officerId = ''
  if (input.name === 'recruitmentTarget' && recruitmentDraft) recruitmentDraft.target = amount
  else if (input.name === 'gold' || input.name === 'food') draft[input.name] = amount
  else if (input.name === 'troopTotal') {
    marchEdited = draft.type === 'march'
    draft.troops = amount
  }
  paintDraft()
})

root.addEventListener('pointerdown', event => {
  const input = event.target
  if (!(input instanceof HTMLInputElement) || !event.isPrimary || event.button !== 0) return
  if (input.dataset.recruitOfficer) input.dataset.dragStart = input.value
  if (input.dataset.quantityUnit) input.setAttribute('data-quantity-drag', '')
}, true)

root.addEventListener('pointercancel', event => {
  const input = event.target
  if (!(input instanceof HTMLInputElement) || input.dataset.dragStart === undefined) return
  input.value = input.dataset.dragStart
  delete input.dataset.dragStart
  input.dispatchEvent(new Event('input', { bubbles: true }))
})

root.addEventListener('keydown', event => {
  const input = event.target
  if (!(input instanceof HTMLInputElement)) return
  if (input.dataset.quantityUnit) input.removeAttribute('data-quantity-drag')
  if (!input.dataset.recruitOfficer) return
  delete input.dataset.dragStart
  if (event.key !== 'Enter') return
  event.preventDefault()
  root.querySelector<HTMLButtonElement>('[data-action="confirm-recruit"]')?.focus()
})

root.addEventListener('submit', event => {
  event.preventDefault()
  const form = event.target as HTMLFormElement
  form.querySelector<HTMLButtonElement>('[data-action="choose-order-officer"], [data-action="sign-goal"], [data-action="issue"]')?.click()
})

window.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || event.defaultPrevented) return
  if (document.activeElement instanceof HTMLSelectElement || event.target instanceof Element && event.target.closest('select')) return
  if (mapPicking) returnToOrder()
  else if (modal) closeModal()
  else if (monthNews && document.activeElement?.closest('[data-month-news]')) dismissMonthNews(true)
  else if (scene === 'city') returnToWorld()
})

window.addEventListener('click', unlockSound, { capture: true })
window.addEventListener('keydown', unlockSound, { capture: true })
window.addEventListener('resize', paintCurrentBattlefield)
reducedBattleMotion.addEventListener('change', paintCurrentBattlefield)
document.addEventListener('visibilitychange', () => { lastReplayFrame = undefined })
root.addEventListener('pointerdown', event => {
  if (event.pointerType !== 'mouse' || event.button !== 0 || !(event.target instanceof Element) || event.target.closest('button')) return
  const viewport = event.target.closest<HTMLElement>('.map-viewport')
  if (!viewport || viewport.scrollWidth === viewport.clientWidth && viewport.scrollHeight === viewport.clientHeight) return
  mapDrag = { viewport, pointerId: event.pointerId, x: event.clientX, y: event.clientY, left: viewport.scrollLeft, top: viewport.scrollTop }
  viewport.setPointerCapture(event.pointerId)
  viewport.classList.add('dragging')
})
root.addEventListener('pointermove', event => {
  if (mapDrag?.pointerId !== event.pointerId) return
  const { viewport, x, y, left, top } = mapDrag
  viewport.scrollTo(left + x - event.clientX, top + y - event.clientY)
})
root.addEventListener('lostpointercapture', event => {
  if (mapDrag?.pointerId !== event.pointerId) return
  mapDrag.viewport.classList.remove('dragging')
  mapDrag = undefined
})
rootLayout()
void updateSaves().then(rootLayout)
