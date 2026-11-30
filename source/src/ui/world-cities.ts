import { cityRank } from '../content/city-ranks'
import { stationedOfficers } from '../core/model'
import type { City, FactionId, GameState, PlayerFaction } from '../core/types'
import { citySizes, HEIGHT, WIDTH } from './map'
import { colorOf, escape, factionDefs, nameOf, num } from './view'
import './world-cities.css'

const rankNames = { 1: '一级都会', 2: '二级郡城', 3: '三级县城' } as const

export function mapAllegiance(faction: FactionId | null, player: PlayerFaction) {
  const mine = faction === player
  const name = nameOf(faction)
  const localLord = faction && !['wei','shu','wu'].includes(faction) ? factionDefs.get(faction)?.lordId : undefined
  return {
    mine,
    label: mine ? `我·${name}` : localLord ?? name,
    seal: mine ? '我' : name[0],
    description: mine ? `我方·${name}` : localLord ? `${name}·${localLord}` : name,
  }
}

export function mapFactionLegend(player: PlayerFaction) {
  const factions = [player, ...[...factionDefs.keys()].filter(id => id !== player), null]
  return factions.map(id => {
    const { mine, label, seal, description } = mapAllegiance(id, player)
    const key = mine ? description : !id ? '无主' : label === seal ? '' : label
    return `<span class="faction-key${mine ? ' own-city' : ''}" data-owner="${id ?? 'neutral'}" style="--flag:${colorOf(id)}" title="${escape(description)}"><b class="map-key-seal">${escape(seal)}</b>${escape(key)}</span>`
  }).join('')
}

function cityFigures(state: GameState, city: City) {
  return { troops: city.troops, troopMorale: city.troopMorale, grain: city.food, officers: stationedOfficers(state, city).length }
}

function figureDescription({ troops, troopMorale, grain, officers }: ReturnType<typeof cityFigures>) {
  return `驻兵 ${num(troops)} 人${troops ? `，军心 ${troopMorale}` : ''}，粮草 ${num(grain)}，驻将 ${num(officers)} 位`
}

function figureLabels({ troops, grain, officers }: ReturnType<typeof cityFigures>) {
  return `<span><small>兵</small>${num(troops)}</span><span><small>粮</small>${num(grain)}</span><span><small>将</small>${num(officers)}</span>`
}

export function worldCityFigures(state: GameState, city: City): string {
  const figures = cityFigures(state, city)
  return `<span class="world-city-marker-figures" aria-hidden="true" data-map-hidden>${figureLabels(figures)}</span><span id="city-figures-${city.index}" class="world-city-figure-description">${figureDescription(figures)}</span>`
}

function worldCityRow(state: GameState, city: City, selectedId: string): string {
  const figures = cityFigures(state, city)
  const rank = rankNames[cityRank(city.id)]
  const faction = mapAllegiance(city.faction, state.player)
  return `<button type="button" class="world-city-row world-city-columns" data-action="enter-city" data-to="${escape(city.id)}"${faction.mine ? ' data-own-row' : ''}
    ${city.id === selectedId ? 'aria-current="true"' : ''}
    aria-label="进入${escape(city.id)}，${escape(faction.description)}，${rank}，${figureDescription(figures)}">
    <span class="world-city-identity">
      <strong>${escape(city.id)}</strong>
      <small><span><i style="--city-allegiance:${colorOf(city.faction)}" aria-hidden="true"></i>${escape(faction.description)} ·</span> <span>${rank}</span></small>
    </span>
    <span data-world-figure="troops"><small>驻兵</small>${num(figures.troops)}${figures.troops ? `<small class="world-city-morale">军心 ${figures.troopMorale}</small>` : ''}</span>
    <span data-world-figure="grain"><small>粮草</small>${num(figures.grain)}</span>
    <span data-world-figure="officers"><small>驻将</small>${num(figures.officers)}</span>
    <span class="world-city-enter" aria-hidden="true">›</span>
  </button>`
}

export function worldCityOverview(state: GameState, selectedId: string): string {
  const cities = Object.values(state.cities).sort((a, b) => a.index - b.index)
  const selected = state.cities[selectedId]
  const neighbors = new Set(selected?.neighbors ?? [])
  const nearby = selected ? [selected, ...cities.filter(city => neighbors.has(city.id))] : []
  const elsewhere = cities.filter(city => city.id !== selectedId && !neighbors.has(city.id))
  const rows = (items: City[]) => items.map(city => worldCityRow(state, city, selectedId)).join('')
  return `<section class="world-city-overview" aria-labelledby="world-city-heading">
    <header class="world-city-heading"><div><h2 id="world-city-heading">天下城簿</h2><span>${cities.length} 城</span></div>
      <p id="world-city-scope">本月实驻与存粮，驻将只计已到任。</p>
    </header>
    <div class="world-city-list" aria-label="全国城池" aria-describedby="world-city-scope">
      <div class="world-city-columns world-city-column-head" aria-hidden="true"><span>城池</span><span>驻兵</span><span>粮草</span><span>驻将</span><span></span></div>
      ${nearby.length ? `<div class="world-city-group"><h3>${escape(selected.id)}与邻城</h3>${rows(nearby)}</div>` : ''}
      <div class="world-city-group"><h3>${nearby.length ? '其余城池' : '全国城池'}</h3>${rows(elsewhere)}</div>
    </div>
  </section>`
}

type MapRect = { x: number; y: number; width: number; height: number }
const labelGap = 2
type MapMarker = {
  button: HTMLButtonElement
  caption: HTMLElement
  seal: HTMLElement
  figures: HTMLElement | null
  status: HTMLElement | null
  x: number
  y: number
  left: number
  top: number
}

function fitsMapLabel(rect: MapRect, bounds: MapRect, occupied: MapRect[]) {
  const right = rect.x + rect.width
  const bottom = rect.y + rect.height
  return rect.x >= bounds.x && rect.y >= bounds.y &&
    right <= bounds.x + bounds.width && bottom <= bounds.y + bounds.height &&
    occupied.every(other => right + labelGap <= other.x || rect.x >= other.x + other.width + labelGap ||
      bottom + labelGap <= other.y || rect.y >= other.y + other.height + labelGap)
}

function setMapLabel(element: HTMLElement, marker: MapMarker, rect?: MapRect) {
  element.toggleAttribute('data-map-hidden', !rect)
  if (!rect) return
  element.style.setProperty('--label-x', `${rect.x - marker.left}px`)
  element.style.setProperty('--label-y', `${rect.y - marker.top}px`)
}

// Reserve a readable emblem at each city gate before placing the longer names.
// Even a city whose name cannot fit has its own unobstructed, clickable mark.
function placeMapSeal(marker: MapMarker, bounds: MapRect, occupied: MapRect[]) {
  const width = marker.seal.offsetWidth
  const height = marker.seal.offsetHeight
  const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max))
  const rectAt = (dx: number, dy: number) => ({
    x: clamp(marker.x - width / 2 + dx, bounds.x, bounds.x + bounds.width - width),
    y: clamp(marker.y - height * .7 + dy, bounds.y, bounds.y + bounds.height - height), width, height,
  })
  const anchor = rectAt(0, 0)
  if (fitsMapLabel(anchor, bounds, occupied)) return anchor
  for (let step = 3; step <= 24; step += 3) {
    for (const [dx, dy] of [[step, 0], [-step, 0], [0, step], [0, -step], [step, step], [-step, step], [step, -step], [-step, -step]]) {
      const rect = rectAt(dx, dy)
      if (fitsMapLabel(rect, bounds, occupied)) return rect
    }
  }
  return anchor
}

function nearestCaptionSpace(marker: MapMarker, bounds: MapRect, occupied: MapRect[], width: number, height: number) {
  const idealX = marker.x - width / 2
  const idealY = marker.y - height / 2
  // In a tight cluster the nearest free rectangle touches a reserved mark or the map edge.
  const positions = (ideal: number, start: number, end: number, edges: number[]) =>
    [...new Set([Math.max(start, Math.min(ideal, end)), start, end, ...edges])]
      .filter(value => value >= start && value <= end)
      .sort((a, b) => Math.abs(a - ideal) - Math.abs(b - ideal))
  const xs = positions(idealX, bounds.x, bounds.x + bounds.width - width,
    occupied.flatMap(r => [r.x - width - labelGap, r.x + r.width + labelGap]))
  const ys = positions(idealY, bounds.y, bounds.y + bounds.height - height,
    occupied.flatMap(r => [r.y - height - labelGap, r.y + r.height + labelGap]))
  let best: MapRect | undefined
  let distance = Infinity
  for (const y of ys) {
    const dy = (y - idealY) ** 2
    if (dy >= distance) break
    for (const x of xs) {
      const candidate = (x - idealX) ** 2 + dy
      if (candidate >= distance) break
      const rect = { x, y, width, height }
      if (fitsMapLabel(rect, bounds, occupied)) {
        best = rect
        distance = candidate
        break
      }
    }
  }
  return best
}

function placeMapCaption(marker: MapMarker, bounds: MapRect, occupied: MapRect[], seal: MapRect) {
  const { x, y, caption } = marker
  const width = caption.offsetWidth
  const height = caption.offsetHeight
  const below = seal.y + seal.height + 2
  const above = seal.y - height - 2
  const tryCaption = (offset: number, top: number) => {
    const left = Math.max(bounds.x, Math.min(x + offset - width / 2, bounds.x + bounds.width - width))
    const rect = { x: left, y: top, width, height }
    return fitsMapLabel(rect, bounds, occupied) ? rect : undefined
  }
  const choices = [
    [0, below], [-width * .26, below], [width * .26, below],
    [0, above], [-width * .26, above], [width * .26, above],
    [-(seal.width + width) / 2 - 2, y - height / 2],
    [(seal.width + width) / 2 + 2, y - height / 2],
    [0, below + 9], [0, above - 9], [-width * .38, below + 5], [width * .38, below + 5],
  ]
  for (const [offset, top] of choices) {
    const rect = tryCaption(offset, top)
    if (rect) return rect
  }
  if (marker.button.classList.contains('active')) {
    return nearestCaptionSpace(marker, bounds, occupied.filter(other => other !== seal), width, height)
  }
}

function setMapLeader(marker: MapMarker, caption?: MapRect) {
  if (!caption) {
    marker.button.removeAttribute('data-map-leader')
    return
  }
  const dx = Math.max(caption.x, Math.min(marker.x, caption.x + caption.width)) - marker.x
  const dy = Math.max(caption.y, Math.min(marker.y, caption.y + caption.height)) - marker.y
  const length = Math.hypot(dx, dy)
  marker.button.toggleAttribute('data-map-leader', length > 12)
  if (length > 12) {
    marker.button.style.setProperty('--map-leader-length', `${length}px`)
    marker.button.style.setProperty('--map-leader-angle', `${Math.atan2(dy, dx)}rad`)
  }
}

function placeMapDetail(element: HTMLElement, marker: MapMarker, caption: MapRect, bounds: MapRect, occupied: MapRect[]) {
  const width = element.offsetWidth
  const height = element.offsetHeight
  const centered = marker.x - width / 2
  const choices = [
    [centered, caption.y + caption.height + 3],
    [centered, Math.min(caption.y - 3, marker.y - 15) - height],
    [caption.x + caption.width + 3, caption.y + (caption.height - height) / 2],
    [caption.x - width - 3, caption.y + (caption.height - height) / 2],
  ]
  const rect = choices.map(([x, y]) => ({
    x: Math.max(bounds.x, Math.min(x, bounds.x + bounds.width - width)), y, width, height,
  })).find(candidate => fitsMapLabel(candidate, bounds, occupied))
  if (rect) occupied.push(rect)
  return rect
}

export function nearestMapCity(button: HTMLButtonElement, x: number, y: number): string {
  const surface = button.closest('.map-surface')!
  const buttons = Array.from(surface.querySelectorAll<HTMLButtonElement>('.map-city'))
  const hit = (box: DOMRect) => x >= box.left && x <= box.right && y >= box.top && y <= box.bottom
  // A named caption or seal is also a direct entrance, even outside its gate's square.
  const labels = buttons.find(candidate => Array.from(candidate.querySelectorAll<HTMLElement>('.map-caption, .map-seal'))
    .some(label => !label.hasAttribute('data-map-hidden') && hit(label.getBoundingClientRect())))
  if (labels) return labels.dataset.city!
  let closest = button
  let distance = Infinity
  for (const candidate of buttons) {
    const rect = candidate.getBoundingClientRect()
    if (!hit(rect)) continue
    const squared = (x - rect.left - rect.width / 2) ** 2 + (y - rect.top - rect.height * .75) ** 2
    if (squared < distance) { closest = candidate; distance = squared }
  }
  return closest.dataset.city!
}

export function connectWorldMap(viewport: HTMLElement) {
  const surface = viewport.querySelector<HTMLElement>('.map-surface')!
  const frame = viewport.closest<HTMLElement>('.map-frame')!
  const summary = frame.querySelector<HTMLElement>('.map-summary')!
  const markers = Array.from(surface.querySelectorAll<HTMLButtonElement>('.map-city')).map(button => ({
    button,
    caption: button.querySelector<HTMLElement>('.map-caption')!,
    seal: button.querySelector<HTMLElement>('.map-seal')!,
    figures: button.querySelector<HTMLElement>('.world-city-marker-figures'),
    status: button.querySelector<HTMLElement>('.map-city-status'),
  }))
  let hovered: HTMLButtonElement | undefined
  let animation = 0

  function layout() {
    const origin = surface.getBoundingClientRect()
    const frameBox = viewport.getBoundingClientRect()
    const viewLeft = frameBox.left + viewport.clientLeft - origin.left
    const viewTop = frameBox.top + viewport.clientTop - origin.top
    const left = Math.max(0, viewLeft) + 3, top = Math.max(0, viewTop) + 3
    const viewportBounds = { x: left, y: top,
      width: Math.max(0, Math.min(origin.width, viewLeft + viewport.clientWidth) - left - 3),
      height: Math.max(0, Math.min(origin.height, viewTop + viewport.clientHeight) - top - 3) }
    const surfaceBounds = { x: 3, y: 3, width: origin.width - 6, height: origin.height - 6 }
    const fit = surface.classList.contains('map-fit') && surface.clientWidth < 650
    const focus = surface.querySelector<HTMLButtonElement>('.map-city:focus-visible')
    const inspected = focus ?? hovered
    const layoutMarkers: MapMarker[] = markers.map(marker => {
      const box = marker.button.getBoundingClientRect()
      const left = box.left - origin.left
      const top = box.top - origin.top
      return { ...marker, left, top, x: left + box.width / 2, y: top + box.height * .75 }
    })
    const priority = (marker: MapMarker) => marker.button.matches('.active') ? 0 :
      marker.button.matches('.nearby') ? 1 : marker.button === inspected ? 2 :
      marker.button.dataset.cityRank === '1' ? 3 : 4
    const occupied: MapRect[] = []
    const seals = new Map<MapMarker, MapRect>()
    for (const marker of layoutMarkers) {
      const seal = placeMapSeal(marker, surfaceBounds, occupied)
      seals.set(marker, seal)
      occupied.push(seal)
    }
    layoutMarkers.sort((a, b) => priority(a) - priority(b))
    const captions = new Map<MapMarker, MapRect>()
    for (const marker of layoutMarkers) {
      if (fit && priority(marker) >= 4) continue
      const rect = placeMapCaption(marker, surfaceBounds, occupied, seals.get(marker)!)
      if (rect) {
        captions.set(marker, rect)
        occupied.push(rect)
      }
    }

    // Gates and roofs remain visible when a detailed view makes the buildings larger.
    const scaleX = origin.width / WIDTH, scaleY = origin.height / HEIGHT
    for (const marker of layoutMarkers) {
      const { size, baseline } = citySizes[cityRank(marker.button.dataset.city!)]
      occupied.push({ x: marker.x - size * .46 * scaleX, y: marker.y + (3.5 - size * baseline) * scaleY,
        width: size * .92 * scaleX, height: size * baseline * scaleY })
    }

    const showNearby = window.matchMedia('(min-width: 1440px) and (min-height: 860px)').matches && !fit
    const active = layoutMarkers.find(({ button }) => button.matches('.active'))
    const detailOrder = inspected ? [
      ...layoutMarkers.filter(marker => marker.button === inspected),
      ...layoutMarkers.filter(marker => marker.button !== inspected),
    ] : layoutMarkers
    const details = new Map<HTMLElement, MapRect>()
    let fallback: MapMarker | undefined
    for (const marker of detailOrder) {
      if (!marker.figures) continue
      const primary = marker.button === inspected || marker === active
      const show = primary || showNearby && marker.button.matches('.nearby')
      const caption = captions.get(marker)
      const visible = show && caption && fitsMapLabel(caption, viewportBounds, []) &&
        placeMapDetail(marker.figures, marker, caption, viewportBounds, occupied)
      if (visible) details.set(marker.figures, visible)
      else if (show && (marker.button === inspected || !fallback && marker === active)) fallback = marker
    }
    for (const marker of layoutMarkers) {
      const caption = captions.get(marker)
      if (!marker.status || !caption || fit) continue
      const rect = placeMapDetail(marker.status, marker, caption, surfaceBounds, occupied)
      if (rect) details.set(marker.status, rect)
    }
    for (const marker of layoutMarkers) {
      const caption = captions.get(marker)
      setMapLabel(marker.caption, marker, caption)
      setMapLabel(marker.seal, marker, caption ? undefined : seals.get(marker))
      setMapLeader(marker, caption)
      if (marker.figures) setMapLabel(marker.figures, marker, details.get(marker.figures))
      if (marker.status) setMapLabel(marker.status, marker, details.get(marker.status))
    }
    const summaryCity = fallback ?? active
    if (summaryCity?.figures && summary.dataset.city !== summaryCity.button.dataset.city) {
      summary.dataset.city = summaryCity.button.dataset.city
      summary.querySelector('strong')!.textContent = summaryCity.button.title
      summary.querySelector('.map-summary-figures')!.innerHTML = summaryCity.figures.innerHTML
    }
    frame.toggleAttribute('data-map-summary', Boolean(fallback))
  }

  function schedule() {
    if (animation) return
    animation = requestAnimationFrame(() => {
      animation = 0
      layout()
    })
  }

  function pointerOver(event: PointerEvent) {
    if (event.pointerType === 'touch' || !(event.target instanceof Element)) return
    const marker = event.target.closest<HTMLButtonElement>('.map-city') ?? undefined
    if (marker === hovered) return
    hovered = marker
    schedule()
  }

  function pointerLeave() {
    if (!hovered) return
    hovered = undefined
    schedule()
  }

  const resize = new ResizeObserver(schedule)
  resize.observe(viewport)
  resize.observe(surface)
  for (const { caption } of markers) resize.observe(caption)
  viewport.addEventListener('scroll', schedule, { passive: true })
  surface.addEventListener('focusin', schedule)
  surface.addEventListener('focusout', schedule)
  viewport.addEventListener('pointerover', pointerOver)
  viewport.addEventListener('pointerleave', pointerLeave)
  layout()
  return () => {
    resize.disconnect()
    cancelAnimationFrame(animation)
  }
}
