import { traitBadge, orderTrait } from './trait-label'
import type { CityRank } from '../content/city-ranks'
import { BASE_TROOP_MORALE, effectiveStats, marchCapacity, RECRUIT_STEP, recruitCapacity } from '../core'
import { trainedMorale } from '../core/model'
import type { GameState, Officer, OrderInput, OrderPreview, OrderType, Stat } from '../core'
import { btn, escape, num, portrait, statKeys, statNames } from './view'
import './city-interior.css'

export type CityPlace = 'domestic' | 'military'

export const cityPlaces: Record<CityPlace, { name: string; commands: readonly OrderType[] }> = {
  domestic: { name: '内政', commands: ['farm', 'commerce', 'visit', 'repair'] },
  military: { name: '军事', commands: ['recruit', 'train', 'march', 'transfer', 'transport'] },
}

export function orderOfficerMetric(state: GameState, order: OrderInput, officer: Officer, preview: OrderPreview) {
  const stats = effectiveStats(state, officer.id)
  const city = state.cities[order.cityId]
  const effect = preview.effect ?? 0
  let primary: Stat | undefined
  let result = ''
  let score = [effect]
  switch (order.type) {
    case 'farm':
    case 'commerce':
    case 'repair': {
      primary = 'politics'
      const label = { farm: '农业', commerce: '商业', repair: '城防' }[order.type]
      const output = preview.production ? preview.production.after - preview.production.before : 0
      result = preview.expectedCancel ? '前序月令已填满' : `${label} +${effect}${output ? ` · 月产 +${num(output)} ${order.type === 'farm' ? '粮' : '钱'}` : ''}`
      score = [output, effect]
      break
    }
    case 'recruit': {
      primary = 'politics'
      const capacity = preview.capacity ?? recruitCapacity(stats.politics, city.morale, officer.id)
      result = `本将最多可征 ${num(capacity)} 人`
      score = [effect, capacity]
      break
    }
    case 'visit':
      primary = 'charisma'
      result = `民心 +${effect} · 魅力影响发现线索后的进度`
      break
    case 'recruitLocal':
      result = '征辟一名普通守将 · 下月可用'
      break
    case 'pursue':
    case 'recruitPrisoner':
      primary = 'charisma'
      result = `${order.type === 'pursue' ? '追访' : '招降'}进度 +${effect}`
      break
    case 'march': {
      primary = 'leadership'
      const capacity = preview.capacity ?? marchCapacity(stats.leadership)
      const battle = preview.battle
      if (battle) {
        const victory = battle.winner === 'attacker'
        result = battle.reinforcement ? '友军进驻' : !battle.defender ? '预计进驻' : victory ? '预计夺城' : '预计守方占优'
        result += ` · 我方余 ${num(battle.attackerRemaining)} 人`
        score = [Number(victory), victory ? battle.attackerRemaining : -battle.defenderRemaining,
          victory ? -battle.defenderRemaining : battle.attackerRemaining, capacity]
      } else {
        score = [0, 0, 0, capacity]
      }
      result += `${result ? ' · ' : ''}可带 ${num(capacity)} 人`
      break
    }
    case 'train': {
      primary = 'leadership'
      const morale = preview.training?.moraleBefore ?? city.troopMorale ?? BASE_TROOP_MORALE
      const after = preview.training?.moraleAfter ?? trainedMorale(morale, stats.leadership, officer.id)
      result = `军心 +${after - morale} · ${morale} → ${after}`
      break
    }
    case 'transfer':
      result = effect ? `随将调动 ${num(effect)} 人 · 军心 ${city.troopMorale}` : '武将独行'
      break
    case 'transport':
      result = `运输 ${num(order.gold ?? 0)} 钱、${num(order.food ?? 0)} 粮`
      break
    case 'release':
      result = '释放俘虏'
      break
  }
  return { result, stats, primary, trait: orderTrait(officer.id, order.type) || traitBadge(officer.id), score: [...score, primary ? stats[primary] : 0] }
}

export function orderCandidateCard(
  officer: Officer, metric: ReturnType<typeof orderOfficerMetric>, selected: boolean, reason?: string, recommended = false,
) {
  const { primary, result, stats } = metric
  return btn('select-order-officer',
    `<span class="candidate-identity">${portrait(officer.id, true)}<strong>${escape(officer.id)}</strong></span>
    <span class="candidate-stats">${statKeys.map(stat => `<span data-stat="${stat}" ${stat === primary ? 'data-relevant' : ''}>${statNames[stat]} <b>${stats[stat]}</b></span>`).join('')}</span>
    <span class="candidate-result${reason ? ' attention' : ''}">${recommended ? '<small class="candidate-recommended">推荐</small> ' : ''}<span data-candidate-effect>${escape(reason ?? result)}</span>${metric.trait}</span>`, 'candidate-card',
    `data-order-candidate="${escape(officer.id)}" aria-pressed="${selected}"${reason ? ' disabled' : ''}`)
}

export function recruitCostLabel(amount: number, preview: OrderPreview) {
  return `征 ${num(amount)} 人 · ${num(preview.cost.gold)} 钱、${num(preview.cost.food)} 粮`
}

export function recruitSlider(officerId: string, max: number, amount: number, preview: OrderPreview) {
  const id = escape(officerId)
  return `<div class="recruit-control" id="recruit-control">
    <div class="recruit-scale"><span>${num(RECRUIT_STEP)}</span><input data-recruit-officer="${id}" type="range" min="${RECRUIT_STEP}" max="${max}" step="${RECRUIT_STEP}" value="${amount}" aria-label="${id}征兵人数" aria-description="方向键调整人数，回车移至确认征兵。" aria-valuetext="${num(amount)} 人"${max === RECRUIT_STEP ? ' disabled' : ''}><span>${num(max)}</span></div>
    <small class="recruit-forecast">${recruitForecast(preview)}</small>
    ${btn('confirm-recruit', '确认征兵', 'gold', `aria-label="确认征兵 · ${id}"`)}
    <small class="recruit-shortage"${preview.recruitment?.nextDeserted ? '' : ' hidden'}>${recruitShortage(preview)}</small>
  </div>`
}

export function recruitForecast(preview: OrderPreview) {
  const next = preview.recruitment
  return next ? `下月预计可用 ${num(next.nextAvailable)} 人 · 月供 ${num(next.maintenanceAfter)} 粮 · 驻军军心 ${next.moraleBefore} → ${next.moraleAfter}` : ''
}

export function recruitShortage(preview: OrderPreview) {
  const lost = preview.recruitment?.nextDeserted
  return lost ? `下月预计缺粮，逃兵 ${num(lost)} 人` : ''
}

export function cityStage(rank: CityRank, interactive: boolean, active: CityPlace | undefined, actions: string) {
  const art = new URL(`./art/city-interior/rank-${rank}.webp`, document.baseURI).href
  const exterior = new URL(`./art/cities/rank-${rank}.webp`, document.baseURI).href
  return `<div class="city-interior-stage" aria-label="城内风景" style="--interior-art:url('${escape(art)}');--interior-fallback:url('${escape(exterior)}')">
    ${interactive ? `<nav class="city-place-nav" aria-label="城内事务"><div class="city-place-tabs">${(Object.keys(cityPlaces) as CityPlace[]).map(place =>
      btn('city-place', `<strong>${cityPlaces[place].name}</strong>`, 'city-place',
        `data-place="${place}" aria-expanded="${place === active}" aria-controls="city-place-actions"`)
    ).join('')}</div><div class="city-action-list" id="city-place-actions" ${active ? `role="group" aria-label="${cityPlaces[active].name}事务"` : 'hidden'}>${actions}</div></nav>` : ''}
    <div class="city-interior-art" aria-hidden="true"></div>
  </div>`
}
