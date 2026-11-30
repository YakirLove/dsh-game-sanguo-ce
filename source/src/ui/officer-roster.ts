import { traitBadge } from './trait-label'
import { effectiveStats, previewSummon } from '../core'
import type { GameState, Officer, Order } from '../core'
import { btn, date, escape, num, option, orderTitle, portrait, roleNames, statKeys, statNames } from './view'
import { guardsAfterSummon, rosterStations, type RosterStation } from './roster-stations'

export interface RosterView {
  current: string
  cityFilter: string
  query: string
  incomingFirst: boolean
}

const awayGroup = '@away'
const officerData = (id: string) => `data-officer="${escape(id)}"`

export function rosterHeader(state: GameState, view: RosterView, total: number) {
  const cities = Object.values(state.cities).filter(city => city.faction === state.player)
  const receiver = !view.incomingFirst && state.cities[view.cityFilter]?.faction === state.player ? view.cityFilter : view.current
  const transferTools = (cities.length > 1 || view.incomingFirst) && state.phase === 'planning'
    ? btn('toggle-roster-summon', view.incomingFirst ? '返回全部驻将' : `从他城调入${escape(receiver)}`, 'wood roster-reinforce',
      `data-to="${escape(receiver)}" aria-pressed="${view.incomingFirst}"`) : ''
  return `<div class="roster-toolbar"><div class="roster-overview"><b>${cities.length}</b> 座己城 <span>·</span> <b>${total}</b> 名武将</div>
    <label class="roster-search"><span>查找武将</span><input name="roster-filter" type="search" placeholder="姓名或驻城" value="${escape(view.query)}"></label>${transferTools}</div>`
}

function stationedStatus(person: Officer, order?: Order) {
  if (person.status === 'captive') return '被俘'
  if (person.status === 'travel') return '在途'
  if (!order) return '待命'
  if (order.advisorId === person.id) return '留城献策'
  return `${order.source === 'autonomy' ? '自治' : '已签'} · ${orderTitle(order)}`
}

function cityMovements(station: RosterStation) {
  const inbound = station.incoming.map(order => `${escape(order.officerId)}（${escape(order.cityId)}）`)
  const outbound = station.outgoing.map(order => `${escape(order.officerId)}去${escape(order.targetCityId ?? '')}${order.type === 'march' ? '出征' : ''}`)
  const arrivals = station.arrivals.map(arrival => `${escape(arrival.officer)}（${escape(arrival.from)}）`)
  return `${inbound.length ? `<p class="roster-movement" data-roster-incoming><b>待调入 ${inbound.length}</b> ${inbound.join('、')}</p>` : ''}
    ${outbound.length ? `<p class="roster-movement" data-roster-outgoing><b>将离城 ${outbound.length}</b> ${outbound.join('、')}</p>` : ''}
    ${arrivals.length ? `<p class="roster-movement" data-roster-arrived><b>上月到任</b> ${arrivals.join('、')}</p>` : ''}`
}

function officerRow(state: GameState, person: Officer, order: Order | undefined, actions: string, canSummon: boolean) {
  const stats = effectiveStats(state, person.id)
  const best = [...statKeys].sort((a, b) => stats[b] - stats[a]).slice(0, 2)
  const abilities = best.map(stat => `<span class="roster-ability" data-stat="${stat}">${statNames[stat]} <b>${stats[stat]}</b></span>`).join('')
  const status = person.status === 'free' && person.availableMonth > state.month ? '下月可用' : stationedStatus(person, order)
  const record = btn('officer', `${portrait(person.id)}<span><strong>${escape(person.id)}</strong>${traitBadge(person.id)}<small>${roleNames[person.role]}</small></span>
    <span class="roster-stat">${abilities}</span><span class="roster-task">${status}</span>`, 'roster-row', officerData(person.id))
  return `<article class="roster-entry" data-roster-person="${escape(person.id)}" data-can-summon="${canSummon}">${record}${actions}</article>`
}

function cityIndex(groups: { id: string; label: string; count: number }[], active: string, current: string) {
  return `<nav class="roster-index" aria-label="按驻城筛选"><h3>驻城</h3>${groups.map(group =>
    btn('roster-city', `<span>${escape(group.label)}</span><b>${group.count} 将</b>`, 'roster-index-city',
      `data-roster-city="${escape(group.id)}" aria-pressed="${active === group.id}"`)).join('')}</nav>
    <label class="roster-mobile-index">按驻城查看<select name="roster-city">${groups.map(group =>
      option(group.id, `${group.label}${group.id === current ? '（本城）' : ''} · ${group.count} 将`, active)).join('')}</select></label>`
}

export function rosterGroups(state: GameState, view: RosterView, officers: Officer[]) {
  const stations = rosterStations(state, view.current)
  const stationed = new Set([...stations.values()].flatMap(group => group.people.map(person => person.id)))
  const away = officers.filter(person => !stationed.has(person.id))
  const orders = new Map(state.orders.filter(order => order.faction === state.player).map(order => [order.officerId, order]))
  for (const order of state.orders) if (order.faction === state.player && order.advisorId) orders.set(order.advisorId, order)
  const query = view.query.trim().toLowerCase()
  const matches = (person: Officer) => [person.id, person.cityId, roleNames[person.role]].some(value => value.toLowerCase().includes(query))
  const groups = [...stations.values()].filter(group => !view.incomingFirst || group.city.id !== view.current)
  const index = [
    { id: '', label: view.incomingFirst ? '全部来源城' : '全部城池', count: view.incomingFirst ? groups.reduce((n, g) => n + g.people.length, 0) : officers.length },
    ...groups.map(g => ({ id: g.city.id, label: g.city.id, count: g.people.length })),
  ]
  if (away.length && !view.incomingFirst) index.push({ id: awayGroup, label: '未驻城', count: away.length })
  const visible = groups.filter(g => !view.cityFilter || view.cityFilter === g.city.id)
  const sections = visible.map(group => {
    const origin = group.city.id
    const alternate = group.city.neighbors.find(id => stations.has(id)) ?? [...stations.keys()].find(id => id !== origin)
    const people = group.people.filter(matches).map(person => {
      const order = orders.get(person.id)
      const incoming = origin !== view.current && stations.has(view.current) ? previewSummon(state, person.id, view.current) : undefined
      let actions = ''
      if (state.phase === 'planning' && order?.source === 'manual' && order.type === 'summon') {
        actions = `<div class="roster-move-tools">${btn('revoke-summon', '撤回调令', 'wood', `${officerData(person.id)} data-order="${escape(order.id)}"`)}</div>`
      } else if (state.phase === 'planning' && alternate) {
        const outbound = incoming && (incoming.ok || alternate === view.current) ? incoming : previewSummon(state, person.id, alternate)
        const sourceSelected = !view.incomingFirst && !!view.cityFilter && !!incoming
        const direct = incoming ? btn('summon-preview', `${sourceSelected ? '调回本城·' : '调入'}${escape(view.current)}`, 'wood', `${officerData(person.id)}${incoming.ok ? '' : ' disabled'}`) : ''
        const choose = (!incoming || stations.size > 2) ? btn('summon-away', sourceSelected ? '另选去处' : '调往他城', 'wood', `${officerData(person.id)}${outbound.ok ? '' : ' disabled'}`) : ''
        const reason = incoming && !incoming.ok ? incoming.reason : outbound.reason
        actions = `<div class="roster-move-tools">${direct}${choose}${reason ? `<small>${escape(reason)}</small>` : ''}</div>`
      }
      return { canSummon: !!incoming?.ok, row: officerRow(state, person, order, actions, !!incoming?.ok) }
    })
    if (view.incomingFirst) people.sort((a, b) => Number(b.canSummon) - Number(a.canSummon))
    const canSummon = people.filter(person => person.canSummon).length
    if (query && !people.length && !origin.toLowerCase().includes(query)) return { html: '', canSummon }
    return { canSummon, html: `<section class="roster-city-group" data-roster-group="${escape(origin)}" data-stationed="${group.people.length}">
      <header><h3>${escape(origin)}</h3><strong>驻将 ${group.people.length} 人</strong>${origin === view.current ? '<span class="roster-current">本城</span>' : ''}</header>
      ${cityMovements(group)}${people.length ? people.map(person => person.row).join('') : '<p class="roster-empty">暂无驻将</p>'}</section>` }
  })
  if (view.incomingFirst) sections.sort((a, b) => Number(b.canSummon > 0) - Number(a.canSummon > 0))
  const others = !view.incomingFirst && (!view.cityFilter || view.cityFilter === awayGroup) ? away.filter(matches) : []
  const offsite = others.length ? `<section class="roster-city-group" data-roster-group="${awayGroup}"><header><h3>未驻城</h3><strong>${away.length} 人</strong></header>
    ${others.map(person => officerRow(state, person, orders.get(person.id),
      `<span class="roster-location">${escape(person.cityId)} · ${person.status === 'captive' ? '被俘' : '待到任'}</span>`, false)).join('')}</section>` : ''
  const rows = sections.map(s => s.html).join('') + offsite
  const candidates = sections.reduce((n, section) => n + section.canSummon, 0)
  const signed = view.incomingFirst ? stations.get(view.current)?.incoming.filter(order => order.type === 'summon' && order.source === 'manual') ?? [] : []
  const signedList = signed.length ? `<section class="roster-signed" aria-label="已签调入"><h3>已签调入${escape(view.current)} · ${signed.length} 将</h3>
    ${signed.map(order => `<div><span><strong>${escape(order.officerId)}</strong> · ${escape(order.cityId)} → ${escape(view.current)}</span>
      ${btn('revoke-incoming', '撤回调令', 'wood', `${officerData(order.officerId)} data-order="${escape(order.id)}"`)}</div>`).join('')}</section>` : ''
  const notice = view.incomingFirst
    ? `<div class="roster-mode-note"><b>调入${escape(view.current)}</b><span>${query || view.cityFilter ? '当前范围' : '本月'}可调 ${candidates} 将</span>${!candidates ? btn('campaign-talent', '查看本城人才', 'small wood', `data-to="${escape(view.current)}"`) : ''}</div>`
    : stations.size === 1 ? `<p class="roster-single">目前仅有${escape(view.current)}一城，取得第二座己城后即可调将。</p>` : ''
  return `${cityIndex(index, view.cityFilter, view.current)}<div class="roster-groups">${notice}${signedList}${rows || '<p class="empty">没有符合条件的武将。</p>'}</div>`
}

export function summonSheet(state: GameState, officerId: string, destination: string, current: string) {
  const person = state.officers[officerId]
  const stations = rosterStations(state, current)
  const choices = [...stations.values()].filter(g => g.city.id !== person.cityId)
    .map(group => ({ group, quote: previewSummon(state, officerId, group.city.id) }))
  const selected = choices.find(choice => choice.group.city.id === destination)
  const quote = selected?.quote
  const guards = quote?.ok ? guardsAfterSummon(state, person, destination) : undefined
  const nextMonth = { year: state.year + Number(state.monthOfYear === 12), monthOfYear: state.monthOfYear % 12 + 1 }
  const ownOrder = state.orders.find(order => order.officerId === officerId && order.source === 'autonomy')
  return `<section class="summon-review" aria-label="调将预览">
    <div class="order-intro">${portrait(officerId, true)}<div><h3>调任${escape(officerId)}</h3><p>现驻${escape(person.cityId)} · 驻将 ${stations.get(person.cityId)?.people.length ?? 0} 人</p></div></div>
    <fieldset class="summon-targets"><legend>选择目的城</legend><div class="summon-target-list">${choices.map(({ group, quote: candidate }) =>
      btn('summon-destination', `<strong>${escape(group.city.id)}</strong><small>驻将 ${group.people.length} 人</small>${!candidate.ok ? `<small>${escape(candidate.reason ?? '暂不可达')}</small>` : ''}`,
        'summon-target', `data-to="${escape(group.city.id)}" aria-pressed="${group.city.id === destination}"${candidate.ok ? '' : ' disabled'}`)).join('')}</div></fieldset>
    <div class="summon-result" aria-live="polite">${quote?.ok && selected ? `<p class="summon-route">${quote.route!.map(escape).join(' → ')}</p>
      <dl class="summon-ledger"><div><dt>原城留守</dt><dd>${escape(person.cityId)} · ${num(guards ?? quote.remainingDefenders ?? 0)} 将</dd></div>
      <div><dt>接收城现驻</dt><dd>${escape(destination)} · ${selected.group.people.length} 将</dd></div>
      <div><dt>原城路费</dt><dd>${num(quote.cost.gold)} 钱</dd></div><div><dt>到任可用</dt><dd>${date(nextMonth)}</dd></div></dl>
      <p class="muted">${person.role === 'lord' ? `主公月底移驻，${escape(destination)}将成为亲管城。` : '武将独行，月底到任。'}${ownOrder ? `签令后重排原自治月令「${orderTitle(ownOrder)}」。` : ''}</p>` :
      `<p class="roster-empty">${escape(quote?.reason ?? '点选目的城，查看路线、留守人数和路费。')}</p>`}</div>
    <div class="dialog-actions">${btn('cancel-summon', '返回武将册', 'wood')}${btn('confirm-summon', '确认调将', 'gold', quote?.ok ? '' : 'disabled')}</div>
    </section>`
}
