import { cityLimits } from '../content/city-ranks'
import { available, effectiveStats, quoteRecruitmentGoal, RECRUIT_STEP, totalTroops } from '../core'
import { recruitmentProjection } from '../core/orders'
import type { City, GameState, RecruitmentGoal } from '../core'
import { btn, escape, num } from './view'
import { quantitySlider } from './quantity-slider'
import './recruitment-goal.css'

export function recruitmentGoalCard(state: GameState, city: City) {
  const goal = state.recruitmentGoal
  if (!goal) return ''
  const quote = quoteRecruitmentGoal(state, goal)
  const stopped = quote.status === 'stopped'
  const ids = goal.officerIds ?? [goal.officerId]
  const signed = state.orders.filter(o => o.cityId === goal.cityId && o.type === 'recruit' && ids.includes(o.officerId))
  const labels = quote.order && quote.preview
    ? `${quote.orders.map(o => escape(o.officerId)).join("、")} · ${num(quote.totalCost.gold)} 钱、${num(quote.totalCost.food)} 粮 · 下月可用`
    : quote.status === 'pending' && signed.length > 1 ? `本月已签 ${signed.length} 道征兵令，共 ${num(signed.reduce((sum, o) => sum + o.amount!, 0))} 人，月底到营`
    : quote.reason ? `${quote.status === 'paused' ? '暂停 · ' : ''}${escape(quote.reason)}` : ''
  const ready = quote.status === 'reached' && quote.current >= goal.target || quote.status === 'short' && quote.current >= quote.projected
  const free = ready ? available(state, city.id) : undefined
  return `<section class="recruitment-goal" data-recruitment-goal data-goal-status="${quote.status}" aria-label="备兵目标">
    <div class="recruitment-goal-copy">
      <b>备兵目标 · ${escape(goal.cityId)}${stopped ? '' : ` ${num(quote.current)}／${num(goal.target)} 人`}</b>
      ${!stopped && quote.projected !== quote.current ? `<span>预计下月可用 ${num(quote.projected)} 人</span>` : ''}
      <span>${labels}</span>
    </div>
    <div class="recruitment-goal-actions">
      ${quote.order ? btn('recruit-to-goal', `本月共补 ${num(quote.totalAmount)} 人（${quote.orders.length} 将）`, 'small gold') : ''}
      ${ready ? btn('city-command', '训练', 'small wood', `data-type="train" ${free?.officerIds.length && totalTroops(free.troops) ? '' : 'disabled'}`)
        + btn('city-command', '出征', 'small wood', `data-type="march" ${free && free.officerIds.length && free.defenderIds.length > 1 ? '' : 'disabled'}`) : ''}
      ${btn('edit-recruitment-goal', stopped ? '重新设置本城目标' : '改目标', 'small wood')}
      ${btn('end-recruitment-goal', '结束计划', 'small wood')}
    </div>
  </section>`
}

export function recruitmentGoalRange(state: GameState, city: City, updating: boolean) {
  const maximum = cityLimits(city.id).troops
  const minimum = updating ? 1 : recruitmentProjection(state, city).troops + RECRUIT_STEP
  return { min: Math.min(minimum, maximum), max: maximum, full: minimum > maximum }
}

export function recruitmentGoalFields(state: GameState, city: City, target: number, updating: boolean, officerIds: string[]) {
  const range = recruitmentGoalRange(state, city, updating)
  const idle = new Set(available(state, city.id).officerIds)
  const officers = Object.values(state.officers)
    .filter(o => o.cityId === city.id && o.faction === state.player && o.status === 'free' && o.availableMonth <= state.month)
    .map(o => ({ officer: o, politics: effectiveStats(state, o.id).politics }))
    .sort((a, b) => b.politics - a.politics || a.officer.index - b.officer.index)
  return `<section class="recruitment-goal-settings">
    ${quantitySlider('recruitmentTarget', '目标总兵数', target, range, '人', 100)}
    <fieldset><legend>负责备兵的武将</legend>${btn('select-all-goal', '全选可用将', 'small wood')}
    <div class="goal-officers">${officers.map(({ officer: o, politics }) =>
      `<label><input type="checkbox" name="goalOfficer" value="${escape(o.id)}" ${officerIds.includes(o.id) ? 'checked' : ''}><span>${escape(o.id)} <small>政${politics} · ${idle.has(o.id) ? '待命' : '已领令'}</small></span></label>`).join('')}</div></fieldset>
    <div data-group-quote>${groupQuote(state, { cityId: city.id, officerId: officerIds[0], officerIds, target })}</div>
    <p class="muted">本城现有 ${num(totalTroops(city.troops))} 人</p>
    <p class="muted">${updating ? '调整目标或负责武将，已签月令可在本城月令撤回。'
      : '首月按所选武将签发征兵令。以后每月可在军事区确认补兵，兵员下月可用。'}</p>
  </section>`
}

export function groupQuote(state: GameState, goal: RecruitmentGoal) {
  const q = quoteRecruitmentGoal(state, goal)
  return `<p>本月共补 <b>${num(q.totalAmount)} 人</b>（${q.orders.length} 将） · ${num(q.totalCost.gold)} 钱、${num(q.totalCost.food)} 粮 · 余 ${q.remainingIdleOfficers} 将待命 · 下月预计可用 ${num(q.nextAvailable)} 人</p>
    <div class="goal-breakdown">${q.officerQuotes.map(o => `<small>${escape(o.officerId)} · ${o.order ? num(o.order.amount!) + ' 人' : escape(o.reason ?? '')}</small>`).join('')}</div>`
}
