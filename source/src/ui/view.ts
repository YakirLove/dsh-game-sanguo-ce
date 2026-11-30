import { TACTICS } from '../content/tactics'
import { FACTION_DEFS } from '../content'
import { isLocalRecruit } from '../content/local-officers'
import { ORDER_NAMES, totalTroops } from '../core'
import type { Autonomy, FactionId, Order, TroopType, Stat, GameState } from '../core'

export const factionDefs = new Map(FACTION_DEFS.map(faction => [faction.id, faction]))
export const troopNames: Record<TroopType, string> = { infantry: '步兵', cavalry: '骑兵', archer: '弓兵' }
export const statNames: Record<Stat, string> = { leadership: '统率', might: '武力', intelligence: '智力', politics: '政治', charisma: '魅力' }
export const modes: Record<Autonomy, string> = { balanced: '均衡', economy: '内政', military: '军事' }
export const roleNames = { lord: '主公', core: '核心武将', ordinary: '武将' }
export const statKeys = Object.keys(statNames) as Stat[]
export const reportCategories = { battle: '战事', economy: '收支', order: '派令', personnel: '人事', item: '国库', politics: '局势', ai: '军情' }
export const num = (amount: number) => amount.toLocaleString('zh-CN')
export const escape = (content: string | number) => String(content).replace(/[&<>"']/g, key => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[key]!)
export const btn = (action: string, label: string, style = '', attributes = '') => `<button type="button" data-action="${action}" class="${style}" ${attributes}>${label}</button>`
export const option = (value: string, label: string, selected?: string) => `<option value="${escape(value)}" ${selected === value ? 'selected' : ''}>${escape(label)}</option>`
export const nameOf = (id: FactionId | null) => id ? factionDefs.get(id)?.name ?? id : '无主'
export const colorOf = (id: FactionId | null) => id ? factionDefs.get(id)?.color ?? '#897652' : '#998d78'
export const portraitUrl = (person: string) => new URL(
  `./art/portraits/${encodeURIComponent(isLocalRecruit(person) ? '赵端' : person)}.webp`, document.baseURI,
).href

export function portrait(person: string, priority = false) {
  const image = `<img class="portrait" src="${escape(portraitUrl(person))}" alt="" width="256" height="256" ${priority ? 'decoding="sync" loading="eager" fetchpriority="high"' : 'decoding="async" loading="lazy"'}>`
  if (!priority) return image
  const surname = /^(诸葛|司马|夏侯|毌丘)/.exec(person)?.[0] ?? person[0]
  return `<span class="portrait-slot" aria-hidden="true"><span class="portrait-seal">${escape(surname)}</span>${image}</span>`
}

let warmedPortraits = new Map<string, HTMLImageElement>()

export function warmPortraits(people: readonly string[]) {
  const next = new Map<string, HTMLImageElement>()
  for (const person of people) {
    const current = warmedPortraits.get(person)
    if (current) { next.set(person, current); continue }
    const image = new Image()
    image.fetchPriority = 'high'
    image.src = portraitUrl(person)
    void image.decode().catch(() => undefined)
    next.set(person, image)
  }
  warmedPortraits = next
}

export function orderTitle(order: Order) {
  const target = order.targetCityId ?? order.targetOfficerId
  const troops = order.troops ? totalTroops(order.troops) : 0
  const detail = order.type === 'transport'
    ? [order.gold ? `${num(order.gold)} 钱` : '', order.food ? `${num(order.food)} 粮` : ''].filter(Boolean).join('、')
    : troops ? `${num(troops)} ${order.troopType ? troopNames[order.troopType] : '人'}` : order.amount ? `${num(order.amount)} 人` : ''
  return [ORDER_NAMES[order.type], target ? `→ ${escape(target)}` : '', detail ? `· ${detail}` : '',
    order.type === 'march' && order.tactic && order.tactic !== 'standard' ? `· ${TACTICS[order.tactic].name}` : '',
    order.type === 'march' && order.advisorId ? `· 军师 ${escape(order.advisorId)}` : ''].filter(Boolean).join(' ')
}

export const flag = (faction: FactionId | null) => {
  const light = faction === 'biao' || faction === null
  return `<span class="flag${light ? ' flag-light' : ''}" style="--flag:${colorOf(faction)}">${nameOf(faction)}</span>`
}
export const date = (game: { year: number; monthOfYear: number }) => `${game.year} 年 ${game.monthOfYear} 月`
export const monthNumber = (game: Pick<GameState, 'month'>) => game.month + 1
