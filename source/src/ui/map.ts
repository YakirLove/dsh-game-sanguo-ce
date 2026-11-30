import { CITY_DEFS, FACTION_DEFS, ROADS, type ScenarioDef } from '../content'
import { cityRank, type CityRank } from '../content/city-ranks'
import { totalTroops } from '../core/model'
import type { City, GameState } from '../core/types'
import { HEIGHT, line, loadTerrainIllustrations, MAP_DENSITY, overviewTerrain, path, random, rect, roadRoute, surroundTerrain, terrainLayers, WIDTH, xy } from './cartography'
export { paintBattlefield } from './battlefield'

export { HEIGHT, WIDTH } from './cartography'

const locations = new Map(CITY_DEFS.map(city => [city.id, city]))
const colors = new Map(FACTION_DEFS.map(faction => [faction.id, faction.color]))
const neutral = '#928363'
const outlines: Record<CityRank, { width: number; walls: number; flagRise: number; seal: string }> = {
  1: { width: 42, walls: 12, flagRise: 27, seal: '#ebc778' },
  2: { width: 32, walls: 10, flagRise: 19, seal: '#d8bc85' },
  3: { width: 22, walls: 7, flagRise: 14, seal: '#c4ae80' },
}
export const citySizes = { 1: { size: 51, baseline: .879 }, 2: { size: 43, baseline: .829 }, 3: { size: 33, baseline: .821 } } as const
const cityArt = new Map<CityRank, HTMLImageElement>()
const citySprites = new Map<CityRank, HTMLCanvasElement>()
const pendingCanvases = new WeakMap<HTMLCanvasElement, () => void>()
let artworkLoading: Promise<void> | undefined
let loadedArtwork = false

function cityIllustration(rank: CityRank) {
  const existing = cityArt.get(rank)
  if (existing) return existing
  const image = new Image()
  image.src = new URL(`./art/cities/rank-${rank}.webp`, document.baseURI).href
  cityArt.set(rank, image)
  return image
}

function finishWithArtwork(canvas: HTMLCanvasElement, redraw: () => void) {
  if (loadedArtwork) return
  artworkLoading ??= Promise.all([
    loadTerrainIllustrations(),
    ...([1, 2, 3] as const).map(rank => cityIllustration(rank).decode().catch(() => undefined)),
  ]).then(() => { loadedArtwork = true })
  if (!pendingCanvases.has(canvas)) {
    void artworkLoading.then(() => {
      const pending = pendingCanvases.get(canvas)
      pendingCanvases.delete(canvas)
      if (canvas.isConnected) pending?.()
    })
  }
  pendingCanvases.set(canvas, redraw)
}

function citySprite(rank: CityRank) {
  const existing = citySprites.get(rank)
  if (existing) return existing
  const art = cityIllustration(rank)
  if (!art.complete || !art.naturalWidth) return undefined
  const { size } = citySizes[rank]
  const sprite = document.createElement('canvas')
  sprite.width = Math.round(size * MAP_DENSITY)
  sprite.height = sprite.width
  const ctx = sprite.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(art, 0, 0, sprite.width, sprite.height)
  citySprites.set(rank, sprite)
  return sprite
}

function roof(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, color: string, style: 'timber' | 'tiles') {
  const high = style === 'tiles' ? 6 : 4
  path(ctx, [[x - 4, y], [x, y - 2], [x + 4, y - high - 2], [x + width - 4, y - high - 2], [x + width, y - 2], [x + width + 4, y]], '#3d3c32')
  rect(ctx, color, x + 1, y - high + 1, width - 2, high - 1)
  rect(ctx, style === 'tiles' ? '#d6bd82' : '#c4a679', x + 4, y - high - 1, width - 8, 1)
  rect(ctx, '#77644a', x - 1, y - 1, width + 2, 1)
}

function wall(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, wood: boolean) {
  rect(ctx, '#514837', x - 1, y - 1, width + 2, height + 2)
  rect(ctx, wood ? '#a28761' : '#b7b59b', x, y, width, height)
  rect(ctx, wood ? '#c4a675' : '#ddd1ae', x, y, width, 2)
  if (wood) {
    for (let i = 1; i < width; i += 3) rect(ctx, '#76664a', x + i, y + 3, 1, height - 3)
  } else {
    rect(ctx, '#92927b', x, y + height - 3, width, 1)
    for (let i = 2; i < width; i += 6) rect(ctx, '#92927b', x + i, y + height - 6, 1, 2)
  }
}

function flagpole(ctx: CanvasRenderingContext2D, x: number, y: number, color: string, size: number, seal: string, world = false) {
  const width = world ? size + 6 : size
  const height = world ? 10 : 6
  const mid = height / 2
  rect(ctx, '#493825', x, y, world ? 2 : 1, 17)
  path(ctx, [[x + 1, y], [x + width, y], [x + width - 3, y + mid], [x + width, y + height], [x + 1, y + height]], '#373329')
  path(ctx, [[x + 1, y + 1], [x + width - 2, y + 1], [x + width - 4, y + mid], [x + width - 2, y + height - 1], [x + 1, y + height - 1]], color)
  if (world) rect(ctx, '#fae8b7', x + 2, y + 1, width - 5, 1)
  rect(ctx, seal, x + 3, y + mid, world ? 2 : size - 6, world ? 2 : 1)
}

function keep(ctx: CanvasRenderingContext2D, cx: number, cy: number, color: string, rank: CityRank, world = false) {
  const { width, walls, flagRise, seal } = outlines[rank]
  const x = Math.round(cx - width / 2)
  const y = Math.round(cy - walls + 3)
  const wood = rank === 3
  const gate = rank === 1 ? 14 : rank === 2 ? 11 : 8
  const g = Math.round(cx - gate / 2)
  rect(ctx, '#46543e8d', x - 4, cy + 1, width + 9, 6)
  rect(ctx, '#c4b28a', x - 3, cy + 2, width + 5, 3)
  rect(ctx, '#8c7b54', x + 2, cy + 4, width - 4, 2)
  if (rank === 1) {
    wall(ctx, x + 5, y - 10, width - 10, 13, false)
    roof(ctx, x + 9, y - 8, width - 18, '#776d5a', 'tiles')
    roof(ctx, cx - 6, y - 15, 12, color, 'tiles')
  }
  wall(ctx, x, y, width, walls, wood)
  if (rank <= 2) {
    const tower = rank === 1 ? 9 : 7
    const high = rank === 1 ? 9 : 5
    for (const tx of [x, x + width - tower]) {
      wall(ctx, tx, y - high, tower, walls + high, false)
      rect(ctx, '#625941', tx + Math.floor(tower / 2) - 1, y - high + 3, 2, 3)
      roof(ctx, tx, y - high, tower, color, 'tiles')
    }
  }
  wall(ctx, g, y - 5, gate, walls + 5, wood)
  roof(ctx, g, y - 5, gate, color, wood ? 'timber' : 'tiles')
  const opening = rank === 1 ? 7 : rank === 2 ? 6 : 4
  rect(ctx, '#463b2e', cx - opening / 2, cy - 4, opening, 7)
  rect(ctx, '#73563b', cx - opening / 2 + 1, cy - 2, opening - 2, 4)
  if (rank === 1) {
    rect(ctx, '#e4ce98', cx - 2, cy - 6, 4, 1)
    flagpole(ctx, x + width - 5, y - flagRise, color, 13, seal, world)
  } else {
    flagpole(ctx, x + width - 3, y - flagRise, color, rank === 2 ? 10 : 8, seal, world)
  }
}

function paintCityMarker(ctx: CanvasRenderingContext2D, x: number, y: number, color: string, rank: CityRank, world: boolean) {
  const sprite = citySprite(rank)
  if (!sprite) {
    keep(ctx, x, y, color, rank, world)
    return false
  }
  const { size, baseline } = citySizes[rank]
  ctx.fillStyle = '#3747354a'
  ctx.beginPath()
  ctx.ellipse(x, y + 2.5, size * .43, size * .125, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.drawImage(sprite, Math.round(x - size / 2), Math.round(y + 3.5 - size * baseline), size, size)
  flagpole(ctx, Math.round(x + size * .32), Math.round(y - size * .68), color, rank === 1 ? 12 : rank === 2 ? 10 : 8, outlines[rank].seal, world)
  return true
}
function paintUnit(ctx: CanvasRenderingContext2D, x: number, y: number, color: string, type = 'infantry') {
  rect(ctx, '#394139', x - 4, y + 4, 11, 2)
  if (type === 'cavalry') {
    rect(ctx, '#5b453c', x - 7, y, 15, 5)
    rect(ctx, '#9a6f58', x - 5, y - 1, 12, 4)
    rect(ctx, '#513c33', x - 4, y + 4, 2, 4)
    rect(ctx, '#513c33', x + 4, y + 4, 2, 4)
    rect(ctx, '#bd8e63', x + 6, y - 4, 3, 5)
  }
  rect(ctx, '#353836', x - 4, y - 6, 8, 10)
  rect(ctx, color, x - 3, y - 4, 6, 6)
  rect(ctx, '#d3a972', x - 2, y - 8, 4, 4)
  rect(ctx, '#373934', x - 3, y - 10, 6, 2)
  rect(ctx, '#403a34', x - 2, y + 2, 1, 3)
  rect(ctx, '#403a34', x + 1, y + 2, 1, 3)
  rect(ctx, type === 'archer' ? '#cca573' : '#dbd1aa', x + 5, y - 9, 1, 11)
}


function selectionHalo(ctx: CanvasRenderingContext2D, city: City | typeof CITY_DEFS[number]) {
  const [x, y] = xy(city)
  const radius = outlines[cityRank(city.id)].width / 2 + 7
  ctx.beginPath()
  ctx.ellipse(x, y + 1, radius, 11, 0, 0, Math.PI * 2)
  ctx.fillStyle = '#e8bb6361'
  ctx.fill()
  ctx.strokeStyle = '#664d2bad'
  ctx.lineWidth = 4
  ctx.stroke()
  ctx.strokeStyle = '#ffdd83'
  ctx.lineWidth = 1.8
  ctx.stroke()
}

export function paintMap(canvas: HTMLCanvasElement, game?: GameState, selected?: string, destinations: string[] = [], draftTarget?: string, preview?: ScenarioDef) {
  finishWithArtwork(canvas, () => paintMap(canvas, game, selected, destinations, draftTarget, preview))
  const detail = canvas.dataset.detail
  const terrain = terrainLayers(detail === 'region' || detail === 'near' ? detail : 'atlas')
  if (canvas.width !== terrain.atlas.width) canvas.width = terrain.atlas.width
  if (canvas.height !== terrain.atlas.height) canvas.height = terrain.atlas.height
  const ctx = canvas.getContext('2d')!
  ctx.resetTransform()
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(terrain.atlas, 0, 0)
  ctx.scale(MAP_DENSITY, MAP_DENSITY)
  const cities = game ? Object.values(game.cities) : CITY_DEFS.map(city => ({...city, ...preview?.cities[city.id]}))
  const selectedCity = selected ? (game?.cities[selected] ?? locations.get(selected)) : undefined
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  if (selectedCity) {
    const accessible = new Set(destinations)
    for (const [from, to] of ROADS) {
      if (!(selected === from && accessible.has(to) || selected === to && accessible.has(from))) continue
      const route = roadRoute(from, to)
      line(ctx, route, '#7b613a', 5)
      line(ctx, route, '#f5d788', 2.8)
    }
    selectionHalo(ctx, selectedCity)
  }

  for (const order of game?.orders ?? []) {
    if (order.faction !== game?.player || !order.targetCityId) continue
    const route = roadRoute(order.cityId, order.targetCityId)
    ctx.setLineDash([4, 5])
    line(ctx, route, '#ffe0a0', 2.7)
    ctx.setLineDash([])
    const [x, y] = route[Math.floor(route.length * .38)]
    paintUnit(ctx, x, y, colors.get(order.faction)!, order.troopType)
  }
  if (selectedCity && draftTarget && locations.has(draftTarget)) {
    ctx.setLineDash([4, 5])
    line(ctx, roadRoute(selectedCity.id, draftTarget), '#fff0b0', 3.4)
    ctx.setLineDash([])
  }
  let illustrated = 0
  for (const city of [...cities].sort((a, b) => a.y - b.y)) {
    const [x, y] = xy(city)
    const color = city.faction ? colors.get(city.faction)! : game ? '#dedecb' : neutral
    if (paintCityMarker(ctx, x, y, color, cityRank(city.id), !!game)) illustrated++
  }
  canvas.dataset.cityArtCount = String(illustrated)
  canvas.dataset.terrainArt = terrain.illustrated ? 'illustration' : 'canvas'
}

export function paintMapOverview(canvas: HTMLCanvasElement, game: GameState) {
  finishWithArtwork(canvas, () => paintMapOverview(canvas, game))
  canvas.width = 360
  canvas.height = 255
  const ctx = canvas.getContext('2d')!
  const terrain = overviewTerrain()
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(terrain.canvas, 0, 0)
  canvas.dataset.terrainArt = terrain.illustrated ? 'illustration' : 'canvas'
  const lord = game.officers[game.factions[game.player].lordId]
  const lordCity = (lord && game.cities[lord.cityId]) ?? game.cities[game.homeCityId]
  const cities = Object.values(game.cities)
  for (const city of cities) {
    const [x, y] = overviewPoint(city)
    const color = city.faction ? colors.get(city.faction)! : '#d7d2b3'
    const ours = city.faction === game.player
    const radius = ours ? 4.5 : city.faction ? 2.65 : 1.95
    ctx.beginPath()
    ctx.arc(x, y, radius, 0, Math.PI * 2)
    ctx.fillStyle = color
    ctx.fill()
    ctx.strokeStyle = ours ? '#ffe7a3' : '#f4deb1'
    ctx.lineWidth = ours ? 1.7 : .8
    ctx.stroke()
  }
  if (lordCity) {
    const [x, y] = overviewPoint(lordCity)
    const points = [[x, y - 9], [x + 9, y], [x, y + 9], [x - 9, y]] as const
    path(ctx, points, '#493d30')
    ctx.strokeStyle = '#ffdf89'
    ctx.lineWidth = 2.6
    ctx.stroke()
    ctx.fillStyle = colors.get(game.player)!
    ctx.fillRect(x - 3, y - 3, 6, 6)
    ctx.fillStyle = '#fff1ba'
    ctx.fillRect(x - 1.1, y - 1.1, 2.2, 2.2)
  }
  const [cx, cy] = [336, 30]
  path(ctx, [[cx, cy - 12], [cx + 3, cy - 2], [cx + 10, cy], [cx + 3, cy + 2], [cx, cy + 8], [cx - 3, cy + 2], [cx - 10, cy], [cx - 3, cy - 2]], '#d8d8a5a8')
  path(ctx, [[cx, cy - 12], [cx + 3, cy - 2], [cx, cy + 1]], '#f8e4aaa8')
  path(ctx, [[cx, cy - 12], [cx - 3, cy - 2], [cx, cy + 1]], '#3a625da8')

  function overviewPoint(city: City) {
    return [city.x / 100 * canvas.width, city.y / 100 * canvas.height] as const
  }
}

export function mapSurround() {
  const canvas = surroundTerrain()
  finishWithArtwork(canvas, mapSurround)
  return canvas
}

export function paintCity(canvas: HTMLCanvasElement, city: City) {
  finishWithArtwork(canvas, () => paintCity(canvas, city))
  const ctx = canvas.getContext('2d')!
  canvas.width = 600
  canvas.height = 248
  ctx.imageSmoothingEnabled = false
  const [centerX, centerY] = xy(city)
  const rx = Math.min(WIDTH - 158, Math.max(0, centerX - 79))
  const ry = Math.min(HEIGHT - 68, Math.max(0, centerY - 30))
  ctx.drawImage(terrainLayers().ground, rx * MAP_DENSITY, ry * MAP_DENSITY, 158 * MAP_DENSITY, 68 * MAP_DENSITY, 0, 0, 600, 248)
  const light = ctx.createLinearGradient(0, 0, 0, 248)
  light.addColorStop(0, '#fff2c12e')
  light.addColorStop(.68, '#f0d9a11a')
  light.addColorStop(1, '#3c352a56')
  ctx.fillStyle = light
  ctx.fillRect(0, 0, 600, 248)
  const rank = cityRank(city.id)
  const color = city.faction ? colors.get(city.faction)! : neutral
  const art = cityIllustration(rank)
  if (art.complete && art.naturalWidth) {
    const size = 251
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(art, (canvas.width - size) / 2, (canvas.height - size) / 2, size, size)
    canvas.dataset.art = 'illustration'
  } else {
    ctx.save()
    ctx.translate(295, 159)
    ctx.scale(4.2, 4.2)
    keep(ctx, 0, 0, color, rank)
    ctx.restore()
    canvas.dataset.art = 'canvas'
  }
  const rng = random(city.index)
  const garrisonSprites = Math.min(4, Math.ceil(totalTroops(city.troops) / 500))
  for (let i = 0; i < garrisonSprites; i++) {
    ctx.save()
    ctx.translate(108 + i * 38, 201 + rng() * 12)
    ctx.scale(2, 2)
    paintUnit(ctx, 0, 0, color, city.troopType)
    ctx.restore()
  }
}
