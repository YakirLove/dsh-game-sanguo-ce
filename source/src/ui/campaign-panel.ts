import { totalTroops } from '../core/model.ts'
import type { City, GameState, OrderInput } from '../core/types.ts'
import { HEIGHT, roadRoute, WIDTH } from './cartography.ts'
import type { CampaignRoute, campaignReceipt } from './campaign-receipt.ts'
import { marchWaves, visibleMilitaryRoads } from './march.ts'
import { btn, colorOf, escape, nameOf, num, troopNames } from './view.ts'

type Receipt = NonNullable<ReturnType<typeof campaignReceipt>>
const ownerName = (owner: City['faction']) => owner ? nameOf(owner) : '无主白城'
const cityAction = (city: string) => btn('campaign-city', `查看${escape(city)}`, 'small wood', `data-city="${escape(city)}"`)
const battleAction = (id: string) => btn('campaign-battle', '看此战', 'small wood', `data-battle="${escape(id)}"`)

export function selectedReceipt(receipt: Receipt | undefined, selected: string, preferred: string) {
  return receipt?.groups.find(group => group.cityId === selected)
    ?? receipt?.groups.find(group => group.cityId === preferred)
    ?? receipt?.groups.find(group => group.lines.some(line => line.origin === preferred))
    ?? receipt?.groups[0]
}

export function receiptPanel(receipt: Receipt, selected: NonNullable<ReturnType<typeof selectedReceipt>>, expanded: boolean) {
  const { groups, retreatNotice } = receipt
  const primary = selected.lines[0]
  const summary = [selected.sequence, primary.result].filter(Boolean).join(' · ')
  return `<section class="campaign-receipt" data-campaign-receipt data-receipt-month="${receipt.month}" aria-label="本月战果">
    <div class="campaign-receipt-bar">
      <strong>本月战果</strong><div class="campaign-receipt-lead">
        <b>${escape(primary.label)} · ${escape(primary.origin)} → ${escape(primary.target)}</b>
        <span>${escape(summary)} · ${selected.owner ? '月末归' : '月末为'}${escape(ownerName(selected.owner))}${selected.lines.length > 1 ? ` · ${selected.lines.length} 路战况` : ''}</span>
      </div>
      <div class="campaign-receipt-actions">${primary.battleId && !expanded ? battleAction(primary.battleId) : ''}
        ${!expanded ? cityAction(selected.cityId) : ''}
        ${btn('toggle-campaign-receipt', expanded ? '收起' : groups.length > 1 ? `展开 ${groups.length} 城` : '展开', 'small wood', `aria-expanded="${expanded}" aria-controls="campaign-receipt-detail"`)}
      </div>
    </div>
    ${retreatNotice && !expanded ? `<p class="campaign-retreat">${escape(retreatNotice.text)} ${retreatNotice.battle.id !== primary.battleId ? battleAction(retreatNotice.battle.id) : ''}</p>` : ''}
    ${expanded ? `<div class="campaign-receipt-detail" id="campaign-receipt-detail">
      ${groups.length > 1 ? `<nav class="campaign-receipt-tabs" aria-label="选择战地">${groups.map(group =>
        btn('select-campaign-receipt', `${escape(group.cityId)} <small>${group.lines.length} 路</small>`, 'small wood',
          `data-target="${escape(group.cityId)}" aria-pressed="${group.cityId === selected.cityId}"`)).join('')}</nav>` : ''}
      <div class="campaign-receipt-lines" aria-label="${escape(selected.cityId)}各路战况">
        ${selected.lines.map(line => `<div class="campaign-receipt-line"><b>${escape(line.label)} <small>${escape(line.origin)} → ${escape(line.target)}</small></b>
          <span>${escape(line.result)}</span>${line.battleId ? battleAction(line.battleId) : ''}</div>`).join('')}
      </div>
      <div class="campaign-receipt-actions">${cityAction(selected.cityId)}${primary.origin !== selected.cityId ? cityAction(primary.origin) : ''}
        ${retreatNotice ? `<span class="campaign-retreat">${escape(retreatNotice.text)}</span>${selected.lines.some(line => line.battleId === retreatNotice.battle.id) ? '' : battleAction(retreatNotice.battle.id)}` : ''}
      </div>
    </div>` : ''}
  </section>`
}

export function marchWavesPanel(waves: ReturnType<typeof marchWaves>, signed = false) {
  if (!waves.length) return ''
  return `<section class="campaign-waves" aria-label="出征队旗">${waves.map(wave => `<div class="campaign-wave" data-march-destination="${escape(wave.target)}">
    <strong>${escape(wave.target)} · ${num(wave.troops)} 人 / ${wave.routes.length} 路${signed ? ' 已签' : ''}</strong>
    <div>${wave.routes.map(({ order, planned, forecast }) => `<span>${escape(order.officerId || '待选将')} ${escape(order.cityId)} → ${escape(wave.target)} · ${num(totalTroops(order.troops!))} 人${planned ? '（本令）' : ''}${wave.routes.length > 1 && forecast ? forecast.reinforcement ? ' · 友军进驻' : ` · ${forecast.winner === 'attacker' ? '预计夺城' : '预计败退'}，我余 ${num(forecast.attackerRemaining)}，守余 ${num(forecast.defenderRemaining)}` : ''}</span>`).join('')}</div>
    <small>${wave.routes.length > 1 ? '按己方抵达顺序试算。敌方调动和第三方来军可能改变结果。' : signed ? '月底出发' : ''}</small></div>`).join('')}</section>`
}

export function marchIntelligence(game: GameState, order: OrderInput, origin: City, lastDefenders: number) {
  const target = game.cities[order.targetCityId ?? '']
  if (!target) return ''
  const lord = game.factions[game.player].lordId
  const friendlyRoads = target.neighbors.map(id => game.cities[id]).filter(city => city.faction === game.player)
  const fallback = [origin, ...friendlyRoads.filter(city => city.id !== origin.id).sort((a, b) => a.index - b.index)]
  const homeThreats = visibleMilitaryRoads(game, origin).filter(road => road.canMarch)
  const homeThreat = homeThreats[0]
  const atRisk = fallback.filter(city => visibleMilitaryRoads(game, city).some(road => road.canMarch))
  const risks = visibleMilitaryRoads(game, target)
    .filter(road => road.city.faction === target.faction ? road.canReinforce : road.canMarch)
  const reserve = Math.max(0, lastDefenders - 1)
  const command = order.officerId === lord
    ? fallback.length === 1 ? `主公${lord}亲征。若${origin.id}先失，败军无城可退，主公可能战死。`
      : `主公${lord}亲征。若可退城全部先失，主公败退时可能战死。`
    : order.officerId ? `${order.officerId}领军，本令不会调动主公。` : `若选主公${lord}出征，败战时须有一座己方相邻城可退。`
  return `<section class="campaign-intelligence" aria-label="出征路况">
    <div><h3>已知守备</h3><p>${escape(target.id)} · ${escape(ownerName(target.faction))} · ${target.faction && target.troops ? `${troopNames[target.troopType]} ${num(target.troops)} 人 · 军心 ${target.troopMorale}` : '无驻军'}${target.faction ? ` · 城防 ${target.defense}` : ''}。</p>
    <p>${reserve ? `本令后留 ${reserve} 将守${escape(origin.id)}。` : '至少须留一将，目前不能出征。'}${homeThreat ? `邻敌${escape(homeThreat.city.id)}现驻 ${num(homeThreat.troops)} 人、${homeThreat.officers} 将。` : ''}</p></div>
    <div><h3>可能增援与争城</h3>${risks.length ? `<ul>${risks.map(road => `<li>${escape(road.city.id)} → ${escape(target.id)} · ${escape(nameOf(road.city.faction))}驻 ${num(road.troops)} 人、${road.officers} 将可用 · ${road.city.faction === target.faction ? '可能驰援，援兵下月可用' : '可能争夺'}</li>`).join('')}</ul>` : '<p>按现有相邻道路、驻军与可用武将，暂未见具备出动条件的敌城。</p>'}</div>
    <div><h3>退路</h3><p>按当前归属，优先退回${escape(origin.id)}${friendlyRoads.length > 1 ? `，备选 ${fallback.slice(1).map(city => escape(city.id)).join('、')}` : '；只有这一城可退'}。${atRisk.length ? `${atRisk.map(city => escape(city.id)).join('、')}邻接具备出征条件的敌城。` : ''}</p>
    <p class="${order.officerId === lord && atRisk.length === fallback.length ? 'attention' : ''}">${escape(command)}</p></div>
  </section>`
}

export function plannedRoutes(state: GameState, draft?: OrderInput, replacing?: string, selected?: string): CampaignRoute[] {
  return marchWaves(state, draft, replacing).filter(wave => !selected || wave.target === selected ||
    wave.routes.some(({ order }) => order.cityId === selected || 'source' in order && order.source === 'manual')).flatMap(wave => wave.routes.map(({ order, planned }) => ({
    origin: order.cityId, target: wave.target, faction: state.player,
    label: `${order.officerId || '拟派'} · ${num(totalTroops(order.troops!))}`, status: planned ? 'draft' : 'signed',
  })))
}

const routePoints = (route: CampaignRoute) => roadRoute(route.origin, route.target)

export function campaignMapMarkup(routes: CampaignRoute[]) {
  if (!routes.length) return ''
  const links = new Map<string, { route: CampaignRoute; labels: string[] }>()
  for (const route of routes) {
    const key = `${route.origin}/${route.target}`
    const link = links.get(key)
    if (link) link.labels.push(route.label)
    else links.set(key, { route, labels: [route.label] })
  }
  return `<div class="campaign-map" data-campaign-map aria-hidden="true"><canvas width="${WIDTH}" height="${HEIGHT}"></canvas>
    ${[...links.values()].map(({ route, labels }) => {
      const points = routePoints(route)
      const [x, y] = points[Math.floor(points.length * .5)]
      const label = labels.length === 1 ? labels[0] : `${labels.length} 路`
      return `<span class="campaign-map-flag" data-campaign-route data-route-status="${route.status}" data-flag-align="${x < 115 ? 'right' : 'left'}" style="--x:${x * 100 / WIDTH}%;--y:${y * 100 / HEIGHT}%;--army-color:${colorOf(route.faction)}"><i></i><span>${escape(label)}</span></span>`
    }).join('')}</div>`
}

export function paintCampaignMap(canvas: HTMLCanvasElement, routes: CampaignRoute[]) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const route of routes) {
    const points = routePoints(route)
    ctx.beginPath()
    points.forEach(([x, y], index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y))
    ctx.lineWidth = 5
    ctx.strokeStyle = '#31251a'
    ctx.setLineDash([])
    ctx.stroke()
    ctx.lineWidth = 2.75
    ctx.strokeStyle = route.status === 'signed' ? '#ffe39c' : route.status === 'draft' ? '#fff0bb' : colorOf(route.faction)
    ctx.setLineDash(route.status === 'loss' || route.status === 'draft' ? [3, 4] : [])
    ctx.stroke()
    const [x, y] = points[Math.floor(points.length * .72)]
    const [nx, ny] = points[Math.floor(points.length * .8)]
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(Math.atan2(ny - y, nx - x))
    ctx.fillStyle = ctx.strokeStyle
    ctx.beginPath()
    ctx.moveTo(6, 0)
    ctx.lineTo(-4, -4)
    ctx.lineTo(-2, 0)
    ctx.lineTo(-4, 4)
    ctx.closePath()
    ctx.fill()
    ctx.restore()
  }
}
