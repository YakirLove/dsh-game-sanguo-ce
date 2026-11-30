import { LOCAL_RECRUIT_COST, localRecruitId } from '../content/local-officers'
import { available, localGuardDonors, localRecruitReason } from '../core'
import type { CityId, GameState } from '../core'
import { btn, date, escape, num } from './view'

export function localRecruitTerms(game: GameState, cityId: CityId) {
  const wraps = game.monthOfYear === 12
  const nextMonth = date({ year: game.year + Number(wraps), monthOfYear: wraps ? 1 : game.monthOfYear + 1 })
  return `<p class="muted">用本城 ${num(LOCAL_RECRUIT_COST)} 钱和执行武将一道月令。${escape(localRecruitId(cityId))}月底入册，最早 ${nextMonth} 可用。</p>`
}

export function localRecruitOpportunity(game: GameState, cityId: CityId) {
  if (game.phase !== 'planning' || cityId !== game.homeCityId) return ''
  const pending = game.orders.find(order => order.type === 'recruitLocal' && order.cityId === cityId)
  if (pending) return `<section class="scroll-card" aria-label="征辟守将"><h3>征辟守将</h3><p>${escape(pending.officerId)}已领令，待月底入册。</p><div class="row-tools">${btn('city-orders', '查看本城月令', 'small wood')}</div></section>`
  const unavailable = localRecruitReason(game, cityId)
  if (unavailable === '尚有外城武将可调入') {
    return `<section class="scroll-card"><h3>月初可调外援</h3><p>${localGuardDonors(game, cityId).map(person =>
      `${escape(person.cityId)} · ${escape(person.officerId)}（路费 ${num(person.fare)} 钱）`).join('、')}</p>
      <p>已领调令的武将，可先在武将册撤令，再调入本城。</p>
      ${btn('roster-deployable', '查看调令', 'wood', `data-to="${escape(cityId)}"`)}</section>`
  }
  if (unavailable) return ''
  const { gold, officerIds } = available(game, cityId)
  const reason = !officerIds.length ? '本月无人待命，可先改令或撤令。'
    : gold < LOCAL_RECRUIT_COST ? `本城还缺 ${num(LOCAL_RECRUIT_COST - gold)} 钱。` : ''
  return `<section class="scroll-card" aria-label="征辟守将"><h3>征辟守将</h3>
    <p>本城只有一名驻将，外城暂无可调武将。可征辟一名普通守将，本城每局一次。</p>
    ${localRecruitTerms(game, cityId)}${reason ? `<p class="attention">${reason}</p>` : ''}
    <div class="row-tools">${btn('recruit-local', '征辟本地守将', 'gold', reason ? 'disabled' : '')}</div></section>`
}
