import { CITY_DEFS, ROADS } from '../content'
import { paintAtlasDetails, type MapDetail } from './atlas-details'

export const WIDTH = 960
export const HEIGHT = 680
export const MAP_DENSITY = 2.5
type Point = readonly [number, number]
type Bounds = readonly [left: number, top: number, right: number, bottom: number]
type RGB = readonly [number, number, number]
const toMap = ([x, y]: Point): Point => [x * WIDTH / 100, y * HEIGHT / 100]
export const xy = ({ x, y }: { x: number; y: number }) => toMap([x, y])
const inner: Bounds = [0, 0, WIDTH, HEIGHT]
const outer: Bounds = [-WIDTH / 2, -HEIGHT / 2, WIDTH * 1.5, HEIGHT * 1.5]

const coastline: Point[] = [
  [109, -50], [107, -42], [102, -35], [104, -29], [100, -23], [99, -18], [94, -14], [94.7, -9], [89.5, -5],
  [87, 0], [85.5, 5], [86.7, 9], [86.3, 13], [88.2, 16], [87.4, 19.5], [84.2, 22], [84.7, 25.5], [88.7, 27.3], [89.6, 30.3], [92.3, 31.3], [93.4, 37], [95.2, 40.5], [94.5, 45], [96.8, 48.1], [95.7, 52.5], [97.4, 54.7], [98.5, 57.4], [97, 58.9], [96.3, 59.8], [96.1, 60.5], [96.5, 61.4], [97.8, 62.1], [97.7, 66.3], [96.7, 70.5], [98.2, 74], [96.8, 77.7], [96.5, 79.6], [92.6, 81.8], [90.5, 84.7], [87.8, 85], [84.9, 87.9], [84.8, 90.6], [82.4, 91.8], [81.8, 94.1], [78.2, 95.8], [77.7, 98.3], [75.6, 100],
  [73, 104], [72, 108], [64, 111], [60, 117], [59, 121], [55.5, 125], [55, 131], [49, 137], [48, 143], [44, 150],
]
const islands: Point[][] = [
  [[96.9, 81.2], [97.9, 80.8], [98.2, 81.3], [97.8, 82.2], [96.9, 82]],
  [[92.6, 85.4], [93.8, 84.6], [94.5, 85.2], [94.4, 86.1], [93.3, 86.6], [92.6, 86.1]],
  [[88.4, 92.3], [89, 91.3], [90, 91.5], [90.2, 92.2], [89.4, 93], [88.6, 93]],
  [[86.2, 94.6], [86.6, 93.9], [87.3, 94], [87.3, 94.9], [86.5, 95.2]],
  [[96.2, 28.5], [97.1, 27.9], [98.2, 28.2], [98.6, 29], [97.3, 29.4], [96.1, 29.1]],
  [[101.6, 78.7], [102.2, 77.7], [103.4, 77.4], [104.2, 78], [104.5, 78.9], [103.3, 79.7], [102.2, 79.8]],
  [[104.8, 80.5], [105.9, 79.9], [106.5, 80.4], [106.1, 81.1], [105, 81.3]],
  [[71.5, 106], [72.6, 105], [73.4, 105.4], [73.8, 106.1], [72.6, 106.8]],
  [[53, 123.9], [55.4, 123.1], [56.6, 124.6], [55.8, 126.4], [53.7, 127], [52.5, 126]],
]
const rivers: { width: number; course: Point[] }[] = [
  { width: 11, course: [[-50, 31], [-43, 29.5], [-37, 31], [-31, 34], [-24, 32.5], [-18, 30], [-12, 30.5], [-6, 28.2], [0, 27], [6, 25.7], [12, 26], [17, 29.7], [21.5, 30], [26, 27.4], [31.5, 26.8], [35.5, 24], [37.7, 20.5], [37.5, 16], [41.2, 13.8], [45.6, 15.2], [46.5, 19.4], [44.6, 24.5], [45.4, 29.8], [45, 35.2], [49, 33.7], [52.8, 35.5], [58.5, 33.7], [63.5, 35.2], [67.7, 33.2], [71.6, 30], [77.2, 28.8], [80.1, 25.1], [85.8, 24.2]] },
  { width: 17, course: [[-50, 65], [-42, 69], [-36, 68.1], [-30, 72.2], [-24, 72.5], [-17, 74.7], [-13, 74], [-8, 76.3], [0, 77], [6.5, 76.6], [11.5, 78.3], [16.6, 80], [20, 79], [25.2, 78.3], [28.1, 76.8], [31.5, 76.7], [34.4, 74.6], [38, 74.4], [40, 75.8], [44.3, 76.1], [48.3, 75.8], [52.4, 72.9], [56.5, 73.7], [59.5, 71.5], [63.4, 70.2], [66.8, 70.7], [70.5, 68], [76.9, 66], [80.8, 66.1], [85, 67.5], [88.8, 64.4], [92, 61.9], [95.8, 60.8], [99.3, 60.2], [100.2, 60]] },
  { width: 6, course: [[19, 54.3], [24, 53.8], [28, 51.8], [32.4, 53.1], [35.5, 54.5], [40.1, 57.6], [41.6, 61.8], [45.4, 65.5], [49.8, 66.8], [52.5, 67.1], [55.7, 69.7], [59.5, 71.5]] },
  { width: 4, course: [[8, 64.3], [12, 66.5], [14, 68.5], [16.2, 71], [18.5, 75.2], [20, 79]] },
  { width: 5, course: [[56, 98.5], [57.4, 94], [61.3, 90], [60.7, 86.8], [61.5, 83.3], [58.5, 79.5], [55, 76.8], [52.4, 72.9]] },
  { width: 4, course: [[77.6, 92], [75.5, 89], [77.9, 85.6], [77, 81.5], [76.2, 77.7], [74.1, 73.3], [72.8, 70.2], [76.9, 66]] },
  { width: 4, course: [[70, 44], [74.4, 49.7], [79.9, 50.5], [85.7, 54.1], [89.2, 53.5], [92.2, 55.5], [96.7, 55.6], [99, 55.4]] },
  { width: 3, course: [[65, 92], [67.7, 96.1], [71, 97.7], [74, 96.9], [77, 97]] },
  { width: 3.3, course: [[50.5, 43.6], [52, 45.5], [52.8, 48.3], [55.4, 49.1], [57, 50.8], [59.4, 50.9], [62.2, 52.1], [65.7, 51.3], [68.7, 53], [72.5, 51.7], [76.7, 50]] },
  { width: 3.5, course: [[43.6, 51.9], [43.2, 55], [44.5, 57.3], [44.7, 59.2], [43.7, 61], [44.3, 63.7], [45.4, 65.5]] },
  { width: 3.7, course: [[91.4, 69.5], [92.7, 68.7], [93.7, 68.6], [94.7, 66.6], [93.9, 64.9], [93.1, 63.9], [93.9, 62.3], [95.4, 61]] },
  { width: 3.1, course: [[91.9, 69.6], [92.8, 70.9], [94.3, 71.2], [95, 72], [97.5, 72.8]] },
  { width: 3.4, course: [[88.7, 75.8], [89.1, 74], [90.2, 72.7], [89.4, 71.2], [90.4, 70.2]] },
  { width: 3, course: [[92.9, 77.8], [93.2, 79.5], [94.6, 80.6]] },
]
const lakes = [
  { name: '洞庭', shore: [[51.4, 76.7], [53, 74.9], [54.7, 75.8], [55.3, 76.7], [54.6, 77.7], [56, 79], [54.8, 80.3], [53.4, 79.9], [52.8, 78.9], [51.6, 79.7], [51.2, 78.1]] as Point[] },
  { name: '彭蠡', shore: [[73.1, 71.9], [74.1, 70.8], [75, 72.1], [75.1, 73.1], [76.5, 73.7], [76.5, 75.1], [75.7, 76.9], [75, 76.7], [74.4, 74.8], [73.2, 74.5], [72.7, 73.4]] as Point[] },
  { name: '巢湖', shore: [[79.2, 62.5], [80.5, 62], [81.5, 62.1], [81.4, 62.7], [80, 63], [79.2, 63.1]] as Point[] },
  { name: '太湖', shore: [[89.7, 69.8], [90.2, 68.9], [90.7, 69], [91, 68.3], [91.7, 68.4], [92.4, 68.9], [92.6, 69.6], [92, 70.2], [91.6, 69.9], [91.2, 70.9], [90.5, 71], [90.3, 70.4]] as Point[] },
]
const ridges: { kind: 'stone' | 'pine' | 'south'; spine: Point[]; depth: number }[] = [
  { kind: 'stone', spine: [[-48, 15], [-39, 11], [-30, 14], [-19, 21.9], [-11, 16.8], [-5, 12], [0, 10], [5, 14.2], [11, 17], [16, 14.6], [22, 15.1], [30, 19.7], [32.8, 22.7]], depth: 1.25 },
  { kind: 'stone', spine: [[-46, 48], [-37, 47.1], [-28, 42], [-18, 40.5], [-10, 36.2], [-5, 35], [0, 36.8], [6, 34.5], [11.3, 37.7], [15.2, 41.5], [19.9, 43.7], [25.5, 43.4], [31.7, 41.8], [37.2, 42.7], [42.8, 42.7], [46.9, 40.5]], depth: 1.15 },
  { kind: 'pine', spine: [[9.5, 44], [7.4, 49.2], [10.5, 55.5], [10.2, 61.5], [6.8, 68.1], [7.4, 73.4]], depth: 1.14 },
  { kind: 'pine', spine: [[22.4, 47.2], [24.6, 51.6], [24.3, 56.5], [28.7, 61.3], [33.5, 63.2], [37, 65.3], [39.8, 69.1]], depth: .99 },
  { kind: 'pine', spine: [[44.7, 4.6], [49.1, 5.8], [53, 7.9], [57.4, 13.6], [59, 19.8], [60, 25.8], [56.4, 30.3]], depth: .91 },
  { kind: 'stone', spine: [[62.8, 7.3], [68, 5.9], [72.4, 8.3], [76.4, 5.8], [81, 3.4]], depth: .81 },
  { kind: 'south', spine: [[-34, 81], [-26, 84], [-19, 87], [-11, 85.9], [-4, 86], [1, 86.8], [8.1, 89.4], [15.4, 87.7], [19.2, 84], [26.5, 84.8], [32, 87.6], [38.7, 86.9], [43.5, 90.7], [47.5, 96.3], [48.6, 101.9], [52, 105], [54, 111]], depth: 1.05 },
  { kind: 'south', spine: [[63.1, 80.9], [68, 84.3], [72.2, 87.4], [77.8, 89.9], [82.1, 85.6], [84.6, 79.6], [88.3, 75]], depth: .86 },
  { kind: 'south', spine: [[63.4, 55.5], [67.1, 57.9], [71.4, 59]], depth: .63 },
  { kind: 'stone', spine: [[38, -18], [47, -15], [54, -16.8], [61, -13], [67, -7.6], [72, -5.2], [78, -5.1], [82, -9.4]], depth: .82 },
  { kind: 'south', spine: [[3, 109], [10, 106], [16, 106.7], [22, 103.8], [28, 105.8], [33, 111], [42, 113], [47, 116]], depth: .95 },
]
type ReliefImage = 'ridge' | 'hills' | 'woodland'
interface ReliefStamp {
  image: ReliefImage
  center: Point
  width: number
  height?: number
  tilt?: number
  reverse?: boolean
}
const reliefStamps: ReliefStamp[] = [
  { image: 'ridge', center: [8, 13], width: 24, height: .94, tilt: -.11 },
  { image: 'ridge', center: [23, 16.5], width: 17, height: .92, tilt: .19, reverse: true },
  { image: 'woodland', center: [35.8, 12.3], width: 11.3, height: .7, tilt: -.28 },
  { image: 'ridge', center: [71, 6], width: 21, height: .73, tilt: -.17, reverse: true },
  { image: 'hills', center: [54.3, 6.5], width: 15.5, height: .8, tilt: .17 },
  { image: 'hills', center: [57.8, 21], width: 11.7, tilt: .6, reverse: true },
  { image: 'ridge', center: [5.4, 36.9], width: 21.3, tilt: .03, reverse: true },
  { image: 'ridge', center: [21.7, 42], width: 21.3, height: .88, tilt: .15 },
  { image: 'ridge', center: [43.3, 43.6], width: 17.4, height: .88, tilt: -.23, reverse: true },
  { image: 'hills', center: [10.8, 53], width: 14.2, height: .98, tilt: -.17 },
  { image: 'hills', center: [6.6, 67], width: 13.4, height: 1.08, tilt: .44, reverse: true },
  { image: 'woodland', center: [26.4, 60.8], width: 11.7, height: .8, tilt: .37 },
  { image: 'hills', center: [33.8, 65.8], width: 15.1, height: .83, tilt: .23, reverse: true },
  { image: 'hills', center: [38.3, 64.6], width: 9.2, height: .82, tilt: .42 },
  { image: 'woodland', center: [40.2, 70], width: 7.2, height: .74, tilt: -.27 },
  { image: 'woodland', center: [49, 62.8], width: 8.5, height: .68, tilt: .08 },
  { image: 'woodland', center: [63, 58.3], width: 11.7, height: .84, tilt: -.08, reverse: true },
  { image: 'woodland', center: [68, 64.6], width: 7.9, height: .64, tilt: .12 },
  { image: 'woodland', center: [89.6, 71.4], width: 8.2, height: .73, tilt: .23, reverse: true },
  { image: 'hills', center: [17.4, 86.7], width: 19.5, height: .78, tilt: -.15, reverse: true },
  { image: 'hills', center: [3, 90.5], width: 13.5, height: .85, tilt: .12 },
  { image: 'woodland', center: [30.6, 85.5], width: 10.9, height: .78, tilt: -.13 },
  { image: 'hills', center: [43.1, 91.9], width: 17.7, height: .81, tilt: .34 },
  { image: 'hills', center: [69.7, 86.7], width: 18.6, height: .82, tilt: .22, reverse: true },
  { image: 'hills', center: [83.1, 83.9], width: 13.2, height: .72, tilt: -.48 },
  { image: 'ridge', center: [-8, 15.5], width: 22, height: .9, tilt: -.13 },
  { image: 'ridge', center: [-23, 21], width: 27, height: .75, tilt: -.3, reverse: true },
  { image: 'ridge', center: [-9, 37.7], width: 27, height: .9, tilt: .1 },
  { image: 'ridge', center: [-33, 47], width: 25, height: .85, tilt: -.28 },
  { image: 'hills', center: [-14, 58], width: 26, height: .9, tilt: .08 },
  { image: 'hills', center: [-8, 86.5], width: 22, height: .88, tilt: .1 },
  { image: 'hills', center: [31, 105], width: 26, height: .87, tilt: -.21 },
  { image: 'ridge', center: [68, -5], width: 26, height: .74, tilt: -.29 },
]
const geographicNames: readonly [number, number, string, 'land' | 'sea' | 'water'][] = [
  [13, 8, '陇　右', 'land'], [28, 33, '关　中', 'land'], [53, 12, '并　州', 'land'], [69.2, 16.3, '河　北', 'land'],
  [68, 45, '中　原', 'land'], [16, 49, '蜀　道', 'land'], [17, 84, '巴　蜀', 'land'], [37, 84.5, '荆　州', 'land'],
  [83.9, 74.2, '江　东', 'land'], [64, 93, '岭　南', 'land'], [94.2, 18.2, '渤　海', 'sea'], [92.6, 91.5, '东　海', 'sea'],
  [65.2, 30.1, '黄河', 'water'], [66, 68.5, '长江', 'water'], [54.6, 81.8, '洞庭', 'water'], [74, 77.8, '彭蠡', 'water'],
  [51.6, 65.2, '汉水', 'water'], [90.8, 73, '太湖', 'water'],
]

export function random(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

export function rect(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, w: number, h: number) {
  ctx.fillStyle = color
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h))
}

export function path(ctx: CanvasRenderingContext2D, points: readonly Point[], color: string, close = true) {
  ctx.beginPath()
  points.forEach(([x, y], index) => index ? ctx.lineTo(Math.round(x), Math.round(y)) : ctx.moveTo(Math.round(x), Math.round(y)))
  if (!close) return
  ctx.closePath()
  ctx.fillStyle = color
  ctx.fill()
}

export function line(ctx: CanvasRenderingContext2D, points: readonly Point[], color: string, width: number) {
  if (points.length < 2) return
  path(ctx, points, color, false)
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.stroke()
}

const blend = (a: RGB, b: RGB, f: number): RGB => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]
const shade = (rgb: RGB, offset = 0) => `rgb(${Math.round(rgb[0] + offset)} ${Math.round(rgb[1] + offset)} ${Math.round(rgb[2] + offset)})`
const gaussian = (x: number, y: number, center: Point, rx: number, ry: number) => Math.exp(-(((x - center[0]) / rx) ** 2 + ((y - center[1]) / ry) ** 2))

function noiseAt(x: number, y: number, scale: number) {
  const gridX = Math.floor(x / scale)
  const gridY = Math.floor(y / scale)
  const sample = (x: number, y: number) => ((Math.imul((x + 139) ^ (y + 269) * 4789, 17627) ^ Math.imul((x + 41) * 719, (y + 31) * 221)) >>> 0) % 1021 / 1020
  const s = (x: number) => x * x * (3 - 2 * x)
  const fx = s(x / scale - gridX)
  const fy = s(y / scale - gridY)
  const a = sample(gridX, gridY) * (1 - fx) + sample(gridX + 1, gridY) * fx
  const b = sample(gridX, gridY + 1) * (1 - fx) + sample(gridX + 1, gridY + 1) * fx
  return a * (1 - fy) + b * fy
}

function makeCanvas(bounds: Bounds = inner, density = 1) {
  const canvas = document.createElement('canvas')
  canvas.width = (bounds[2] - bounds[0]) * density
  canvas.height = (bounds[3] - bounds[1]) * density
  return canvas
}

const mappedCoast = coastline.map(toMap)
const landOutline: Point[] = [[outer[0], outer[1]], ...mappedCoast, [outer[0], outer[3]]]
const seaOutline: Point[] = [[outer[2], outer[1]], ...mappedCoast, [outer[2], outer[3]]]

function pixelRoute(points: readonly Point[], spacing = 4): Point[] {
  const route: Point[] = [points[0]]
  for (let i = 1; i < points.length; i++) {
    const [x, y] = points[i - 1]
    const [toX, toY] = points[i]
    const steps = Math.max(1, Math.ceil(Math.hypot(toX - x, toY - y) / spacing))
    for (let j = 1; j <= steps; j++) {
      const t = j / steps
      route.push([Math.round(x + (toX - x) * t), Math.round(y + (toY - y) * t)])
    }
  }
  return route
}

function waterMask() {
  const layer = makeCanvas()
  const ctx = layer.getContext('2d', { willReadFrequently: true })!
  rect(ctx, '#fff', 0, 0, WIDTH, HEIGHT)
  path(ctx, landOutline, '#000')
  for (const island of islands) path(ctx, island.map(toMap), '#000')
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const river of rivers) line(ctx, pixelRoute(river.course.map(toMap), 2), '#fff', Math.max(1.5, river.width - 3))
  for (const lake of lakes) path(ctx, lake.shore.map(toMap), '#fff')
  const pixels = ctx.getImageData(0, 0, WIDTH, HEIGHT).data
  return (x: number, y: number) => x >= 0 && y >= 0 && x < WIDTH && y < HEIGHT && pixels[(Math.floor(y) * WIDTH + Math.floor(x)) * 4] > 128
}

function terrainColor(x: number, y: number): RGB {
  const dryland = gaussian(x, y, [23, 18], 43, 29)
  const central = gaussian(x, y, [63, 43], 26, 22)
  const sichuan = gaussian(x, y, [16, 73], 15, 13)
  const jing = gaussian(x, y, [48, 68], 17, 16)
  const jiangdong = gaussian(x, y, [91, 70], 14, 14)
  const forest = gaussian(x, y, [23, 54], 21, 23) * .69 + gaussian(x, y, [72, 89], 24, 13) * .75 + gaussian(x, y, [26, 113], 49, 35) * .65
  let base: RGB = [153, 162, 109]
  base = blend(base, [191, 173, 123], dryland * .68)
  base = blend(base, [205, 181, 119], central * .85)
  base = blend(base, [147, 166, 112], sichuan * .73)
  base = blend(base, [143, 165, 120], jing * .8)
  base = blend(base, [141, 168, 128], jiangdong * .84)
  return blend(base, [104, 128, 91], Math.min(.66, forest))
}

function paintLand(ctx: CanvasRenderingContext2D, [left, top, right, bottom]: Bounds) {
  const sea = ctx.createLinearGradient(WIDTH * .83, -70, WIDTH * 1.46, HEIGHT * .44)
  sea.addColorStop(0, '#7ba49b')
  sea.addColorStop(.31, '#5b8e8c')
  sea.addColorStop(.71, '#42747b')
  sea.addColorStop(1, '#355e6b')
  ctx.fillStyle = sea
  ctx.fillRect(left, top, right - left, bottom - top)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (let width = 83; width >= 7; width -= 4) {
    line(ctx, mappedCoast, width > 35 ? '#8fb2a20b' : width > 15 ? '#a9c2a217' : '#b4c5a329', width)
  }
  ctx.save()
  path(ctx, seaOutline, '#0000')
  ctx.clip()
  paintSeaTexture(ctx, [left, top, right, bottom])
  ctx.restore()
  ctx.save()
  path(ctx, landOutline, '#b8b07b')
  ctx.clip()
  for (let y = Math.floor(top / 4) * 4; y < bottom; y += 4) {
    for (let x = Math.floor(left / 4) * 4; x < Math.min(right, WIDTH * 1.12); x += 4) {
      const base = terrainColor(x * 100 / WIDTH, y * 100 / HEIGHT)
      const grain = noiseAt(x, y, 4)
      const hue = (noiseAt(x, y, 81) - .5) * 25 + (noiseAt(x, y, 21) - .5) * 11 + (grain - .5) * 5
      rect(ctx, shade(base, hue), x, y, 4, 4)
      if (grain < .18 || grain > .82) rect(ctx, shade(base, hue + (grain < .18 ? -8 : 10)), x + 1, y + 2, 2, 1)
    }
  }
  ctx.restore()
  line(ctx, mappedCoast, '#8eaa8c', 3.1)
  line(ctx, mappedCoast, '#c8c69f', 1.25)
  for (const island of islands) {
    const shape = island.map(toMap)
    line(ctx, [...shape, shape[0]], '#93b9a5a6', 6)
    line(ctx, [...shape, shape[0]], '#adbd9a', 2.6)
    path(ctx, shape, '#94a077')
    line(ctx, shape.slice(0, 3), '#c2c299', 1.4)
  }
}

function paintSeaTexture(ctx: CanvasRenderingContext2D, [left, top, right, bottom]: Bounds) {
  const rng = random(823)
  for (let index = 0; index < 6700; index++) {
    const x = WIDTH * (.43 + rng() * 1.08)
    const y = HEIGHT * (rng() * 2 - .5)
    const width = 1 + rng() ** 2 * 27
    const tone = rng()
    if (x + width < left || x > right || y < top || y > bottom) continue
    rect(ctx, tone > .91 ? '#b7d3c557' : tone > .4 ? '#accbb52a' : '#375e7034', x, y, width, tone > .91 ? 1.25 : 1)
  }
  for (let index = 0; index < 94; index++) {
    const x = WIDTH * (.81 + rng() * .65)
    const y = HEIGHT * (rng() * 2 - .5)
    const length = 6 + rng() * 16
    const crest: Point[] = [[x - length, y], [x - length * .45, y], [x, y - 1], [x + length * .48, y - 1], [x + length, y - 2]]
    line(ctx, crest, '#bed9cc35', 1.15)
    rect(ctx, '#bbd9cc4a', x, y + 2, length / 2, 1)
  }
}

const seaMouths = new Set([0, 1, 6, 11, 13])
const sandbars: Point[][] = [
  [[97.45, 59.8], [98.2, 59.5], [99.13, 59.63], [98.69, 59.89], [97.86, 60.12]],
  [[98.15, 61.2], [98.88, 60.88], [99.69, 60.91], [99.28, 61.16], [98.56, 61.4]],
  [[96.55, 58.78], [97.1, 58.51], [97.42, 58.63], [97.04, 58.84]],
  [[85.02, 24.87], [85.64, 24.66], [86.19, 24.76], [85.7, 25.0]],
]

function paintWater(ctx: CanvasRenderingContext2D, rng: () => number) {
  for (const [index, river] of rivers.entries()) {
    const course = pixelRoute(river.course.map(toMap), 2)
    const major = index < 3
    const estuary = seaMouths.has(index)
    const [x, y] = course[course.length - 1]
    const [startX, startY] = course[Math.max(0, course.length - (index === 1 ? 24 : 12))]
    const melt = (color: string) => {
      if (!estuary) return color
      const fade = ctx.createLinearGradient(startX, startY, x, y)
      fade.addColorStop(0, color)
      fade.addColorStop(1, color + '00')
      return fade
    }
    const source = index < 2 ? 0 : 10
    const ribbon = (color: string, width: number, offset = 0) => {
      const edges = [[], []] as [Point[], Point[]]
      for (let i = 0; i < course.length; i++) {
        const [x, y] = course[i]
        const [a, b] = course[Math.max(0, i - 2)]
        const [c, d] = course[Math.min(course.length - 1, i + 2)]
        const size = Math.hypot(c - a, d - b) || 1
        const spring = source ? Math.min(1, .14 + i / source) : 1
        const mouth = index === 1 ? 1 + .46 * Math.max(0, (i - course.length + 32) / 32) : 1
        const half = width * spring * mouth / 2
        const dx = (d - b) * half / size
        const dy = (c - a) * half / size
        edges[0].push([x + dx, y + offset - dy])
        edges[1].push([x - dx, y + offset + dy])
      }
      ctx.beginPath()
      const [first, ...side] = edges[0]
      ctx.moveTo(...first)
      for (const point of side) ctx.lineTo(...point)
      for (const point of edges[1].reverse()) ctx.lineTo(...point)
      ctx.closePath()
      ctx.fillStyle = melt(color)
      ctx.fill()
    }
    ribbon(major ? '#b5bb8c' : '#a4b58b', river.width + (major ? 6 : 2))
    ribbon(major ? '#91ad93' : '#8ea896', river.width + 1.5)
    ribbon(index === 0 ? '#5b8b86' : '#528181', Math.max(1.45, river.width - .85))
    ribbon(index === 0 ? '#7aa398' : '#7ea69b', Math.max(.75, river.width - 5.5), -.85)
    if (index > 1) continue
    for (let i = 3; i < course.length - 8; i += 8 + Math.floor(rng() * 13)) {
      const [x, y] = course[i]
      rect(ctx, '#b4ccbf9c', x, y - 3 + rng() * 4, 2 + rng() * 9, 1)
    }
  }
  for (const bar of sandbars) {
    const shape = bar.map(toMap)
    path(ctx, shape, '#b8bc916b')
    line(ctx, shape.slice(0, 3), '#c9caa69c', .8)
  }
  for (const lake of lakes) {
    const shore = lake.shore.map(toMap)
    line(ctx, [...shore, shore[0]], '#b6c297', 7)
    line(ctx, [...shore, shore[0]], '#a4bda1', 3)
    path(ctx, shore, '#69968a')
    ctx.save()
    ctx.clip()
    const [x, y] = shore[0]
    for (let i = 0; i < 48; i++) rect(ctx, '#b7cdbc85', x - 20 + rng() * 56, y - 17 + rng() * 49, 2 + rng() * 8, 1)
    ctx.restore()
  }
}

const mountainPalette = {
  stone: ['#566151', '#827d66', '#a69a7d', '#d1c29e', '#ece0b9', '#696b59'],
  pine: ['#465c4b', '#65745b', '#899078', '#a9aa89', '#d2c5a4', '#57725a'],
  south: ['#3f604a', '#5a7657', '#779174', '#9ca184', '#aab397', '#588060'],
} as const

function outcrop(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, kind: keyof typeof mountainPalette, bias: number) {
  const [dark, shadow, face, rock] = mountainPalette[kind]
  const project = ([a, b]: Point): Point => [x + a * size, y + b * size]
  const apply = (points: Point[], paint: string) => path(ctx, points.map(project), paint)
  apply([[-8, 1], [-6, -1], [-4, -3.3], [-.9, -3], [2 + bias / 3, -5], [5, -3.6], [6, -.8], [8, 1.6], [3, 3], [-6, 2.6]], dark + 'a5')
  apply([[-7, .75], [-4, -2.8], [-1, -2.65], [2 + bias / 3, -4.7], [4.5, -3.3], [2.8, -1.8], [-1.5, .2], [-3.6, 1]], face)
  apply([[4.4, -3.3], [6.1, -.45], [7.6, 1.5], [3.05, 2.13], [1.5, .5]], shadow)
  apply([[-3.7, -2.65], [-1, -2.65], [2.25, -4.6], [2.9, -3.5], [.2, -2.05], [-2, -1.74]], rock + 'bc')
}

function mountain(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, kind: keyof typeof mountainPalette, peak: number) {
  const p = ([dx, dy]: Point): Point => [x + dx * size, y + dy * size]
  const [outline, shade, light, rock, highlight, moss] = mountainPalette[kind]
  const polygon = (pts: Point[], color: string) => path(ctx, pts.map(p), color)
  polygon([[-17, 9], [-13, 2], [-10, 0], [-7, -8], [-4, -11], [peak, -19], [peak + 5, -17], [peak + 10, -7], [11, -4], [16, 4], [21, 8], [14, 12], [-12, 12]], outline)
  polygon([[-16, 8], [-11, 1], [-7, -8], [peak, -18], [peak + 2, -15], [peak, -10], [-3, -5], [-2, -2], [-6, 2], [-8, 7]], light)
  polygon([[peak + 2, -17], [peak + 7, -12], [peak + 10, -6], [11, -4], [16, 4], [19, 8], [10, 8], [6, 5], [2, 7], [4, 1], [1, -1]], shade)
  polygon([[peak, -18], [peak + 5, -16], [peak + 7, -12], [peak + 4, -12], [peak + 1, -14], [peak - 2, -11], [peak - 5, -8]], rock)
  if (kind === 'stone') polygon([[peak, -18], [peak + 2, -17], [peak - 1, -14], [peak - 4, -13]], highlight)
  polygon([[-15, 8], [-8, 6], [-2, 7], [4, 5], [11, 8], [16, 9], [10, 11], [-12, 11]], moss)
  rect(ctx, light, x - 9 * size, y + 1 * size, Math.max(1, 3 * size), 1)
}
function cedar(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, warm: boolean) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(size * .79, size * .79)
  ctx.fillStyle = '#38513942'
  ctx.beginPath()
  ctx.ellipse(1.4, 1.3, 4.5, 1.55, .12, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#6f6248'
  ctx.fillRect(-.42, -1.2, .9, 2.8)
  path(ctx, [[-4, -.6], [-4, -2.2], [-2.8, -3.6], [-2.4, -5], [-.5, -6.1], [1.4, -6.5], [2.6, -5.1], [3.4, -4.2], [4.4, -2.8], [4, -.8], [2.6, .2], [-1.1, .4]], warm ? '#687653' : '#4a6652')
  path(ctx, [[-3.3, -2.7], [-2.2, -3.7], [-2, -5.15], [.12, -5.6], [1.4, -5.3], [.7, -4.1], [-.5, -4], [-1.25, -2.65]], warm ? '#a2a16a' : '#7e9669')
  path(ctx, [[-.8, -2], [.85, -2.8], [2.45, -2.3], [2.85, -1.4], [1.4, -.85], [-.55, -.98]], warm ? '#89915c' : '#658763')
  ctx.restore()
}

function paddy(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, wet: boolean, variant: number) {
  const crooked = variant === 0 ? -1 : 1
  const plot: Point[] = [[x - 1, y + 1], [x + 1, y - 1], [x + w + crooked, y], [x + w - 1, y + h - 1], [x + 3, y + h]]
  path(ctx, plot, wet ? ['#96af86', '#a4b787', '#a9b58c'][variant] : ['#c8ac75', '#d2b57a', '#bc9f6d'][variant])
  line(ctx, [plot[4], plot[3], plot[2]], wet ? '#78957b' : '#a08a5f', 1)
  for (let iy = 1; iy < h - 1; iy += 2) {
    rect(ctx, wet ? '#779977' : '#ac915d', x + 2 + (iy % 3 === 0 ? 1 : 0), y + iy, w - 3, 1)
  }
}

const locations = new Map(CITY_DEFS.map(city => [city.id, city]))
const cityPoints = CITY_DEFS.map(xy)
const nearCity = (x: number, y: number, max: number) => cityPoints.some(([cx, cy]) => Math.abs(cx - x) < max && Math.abs(cy - y) < max && Math.hypot(cx - x, cy - y) < max)
const guidedRoads: Record<string, Point[]> = {
  '长安/安定': [[31.5, 34.9], [30, 29.8], [27.7, 29.2]],
  '长安/汉中': [[35.7, 39.8], [34, 42.5], [34.1, 45.4], [31.9, 46.7]],
  '汉中/上庸': [[32.7, 50.6], [34.1, 53.4], [36.7, 54.8]],
  '梓潼/汉中': [[22, 55.8], [23.6, 55], [26.2, 51.8], [28, 50.7]],
  '成都/梓潼': [[16.2, 66.7], [18.1, 65.8], [18.3, 62.5]],
  '江州/鱼复': [[26, 75], [27.2, 73.8], [31, 74.1]],
  '江陵/鱼复': [[41.9, 73], [39.3, 72.4], [37.3, 73]],
  '江陵/江夏': [[48, 73.2], [52, 71.2], [55.7, 71.2]],
  '江夏/长沙': [[60.9, 71.9], [62.4, 76.2], [61.4, 79.5]],
  '江陵/武陵': [[46.7, 76.5], [47, 79.5]],
  '豫章/长沙': [[73.8, 79.5], [68.8, 79.3], [65.6, 81.1], [63, 81.2]],
  '丹阳/豫章': [[85.4, 69.1], [83, 71.5], [81.6, 73.5]],
  '柴桑/豫章': [[71, 73.2], [73, 76.2], [76, 77.8]],
  '合肥/丹阳': [[81.1, 61.1], [82.8, 64]],
  '合肥/庐江': [[77, 61.2], [74.9, 62.7]],
  '会稽/南海': [[91.6, 79.5], [86.8, 83.6], [83.3, 85.2], [80.9, 90], [77.2, 92.4], [74.1, 94.5]],
  '零陵/南海': [[62, 93.6], [66, 95], [69, 93.7]],
  '南皮/晋阳': [[69.3, 20.7], [64, 20], [59.2, 18.9], [54.1, 17.3]],
}
const roadPaths = new Map<string, readonly Point[]>()

function roadKey(from: string, to: string) { return `${from}/${to}` }

export function roadRoute(from: string, to: string): readonly Point[] {
  const key = roadKey(from, to)
  const existing = roadPaths.get(key)
  if (existing) return existing
  const a = locations.get(from)!
  const b = locations.get(to)!
  const [x1, y1] = xy(a)
  const [x2, y2] = xy(b)
  const guide = guidedRoads[key] ?? guidedRoads[roadKey(to, from)]?.slice().reverse()
  const bend = (a.index + b.index) % 5 - 2
  const points = guide ? [[x1, y1] as Point, ...guide.map(toMap), [x2, y2] as Point] : [
    [x1, y1], [x1 * .7 + x2 * .3 + (y2 - y1) * bend * .075, y1 * .69 + y2 * .31],
    [x1 * .32 + x2 * .68, y1 * .35 + y2 * .65 + (x2 - x1) * bend * .065], [x2, y2],
  ] as Point[]
  const route = pixelRoute(points, 3)
  roadPaths.set(key, route)
  roadPaths.set(roadKey(to, from), [...route].reverse())
  return route
}

const reliefArtwork: Partial<Record<ReliefImage, HTMLImageElement>> = {}
let reliefLoading: Promise<void> | undefined

export function loadTerrainIllustrations() {
  reliefLoading ??= Promise.all((['ridge', 'hills', 'woodland'] as const).map(async name => {
    const image = new Image()
    image.src = new URL(`./art/terrain/${name}.webp`, document.baseURI).href
    try {
      await image.decode()
      reliefArtwork[name] = image
    } catch {
      // The procedural relief remains available on browsers that cannot decode the image.
    }
  })).then(() => {
    cachedGround = undefined
    cachedOverview = undefined
    cachedMaps.clear()
    cachedSurroundIllustrated = false
  })
  return reliefLoading
}

function paintIllustratedRelief(ctx: CanvasRenderingContext2D, bounds: Bounds, density: number) {
  if (Object.keys(reliefArtwork).length === 0) return undefined
  const relief = makeCanvas(bounds, density)
  const [left, top, right, bottom] = bounds
  const layer = relief.getContext('2d')!
  layer.setTransform(density, 0, 0, density, -left * density, -top * density)
  layer.imageSmoothingQuality = 'high'
  for (const stamp of reliefStamps) {
    const image = reliefArtwork[stamp.image]
    if (!image) continue
    const [x, y] = toMap(stamp.center)
    const width = WIDTH * stamp.width / 100
    const height = width * image.naturalHeight / image.naturalWidth * (stamp.height ?? 1)
    if (x + width < left || x - width > right || y + width < top || y - width > bottom) continue
    layer.save()
    layer.translate(x, y)
    layer.rotate(stamp.tilt ?? 0)
    if (stamp.reverse) layer.scale(-1, 1)
    layer.filter = 'saturate(.78) contrast(.96)'
    layer.drawImage(image, -width / 2, -height / 2, width, height)
    layer.restore()
  }
  layer.globalCompositeOperation = 'destination-out'
  path(layer, seaOutline, '#000')
  layer.filter = `blur(${2 * density}px)`
  layer.lineCap = 'round'
  layer.lineJoin = 'round'
  for (const river of rivers) line(layer, pixelRoute(river.course.map(toMap), 2), '#000', river.width + 5)
  for (const lake of lakes) path(layer, lake.shore.map(toMap), '#000')
  for (const [from, to] of [['长安', '汉中'], ['梓潼', '汉中'], ['成都', '梓潼'], ['汉中', '上庸']]) {
    line(layer, roadRoute(from, to), '#000a', 7)
  }
  layer.filter = 'none'
  for (const [x, y] of cityPoints) {
    const clear = layer.createRadialGradient(x, y - 3, 12, x, y - 3, 29)
    clear.addColorStop(0, '#000')
    clear.addColorStop(1, '#0000')
    layer.fillStyle = clear
    layer.fillRect(x - 31, y - 34, 62, 62)
  }
  ctx.drawImage(relief, left, top, right - left, bottom - top)
  const mask = makeCanvas(bounds)
  const maskCtx = mask.getContext('2d', { willReadFrequently: true })!
  maskCtx.drawImage(relief, 0, 0, mask.width, mask.height)
  const pixels = maskCtx.getImageData(0, 0, mask.width, mask.height).data
  return (x: number, y: number) => {
    const col = Math.round(x - left)
    const row = Math.round(y - top)
    return col >= 0 && row >= 0 && col < mask.width && row < mask.height && pixels[(row * mask.width + col) * 4 + 3] > 72
  }
}

function paintTerrainFeatures(ctx: CanvasRenderingContext2D, rng: () => number, water: (x: number, y: number) => boolean, relief?: (x: number, y: number) => boolean) {
  const peaks: { x: number; y: number; size: number; peak: number; kind: keyof typeof mountainPalette }[] = []
  for (const { kind, spine, depth } of ridges) {
    const course = pixelRoute(spine.map(toMap), relief ? 25 : 12)
    for (let i = 0; i < course.length; i++) {
      const [x, y] = course[i]
      for (const row of [0, 1, 2]) {
        if (row !== 1 && rng() < .24) continue
        const px = x + (rng() - .5) * 19 + (row - 1) * 4
        const py = y + (row - 1) * 13 + (rng() - .5) * 8
        const keep = rng() > .25
        const size = depth * (.62 + rng() * .86) * (row === 1 ? 1.16 : .78)
        const peak = Math.round((rng() - .5) * 5)
        if (water(px, py) || water(px, py - 9) || nearCity(px, py, 23)) continue
        if (relief && (!keep || relief(px, py - 3) || relief(px + 10, py - 6))) continue
        peaks.push({ x: px, y: py, size, peak, kind })
      }
    }
  }
  const peakPixels = peaks.map(({ x, y }) => [x, y] as Point)
  const paintPeak = relief ? outcrop : mountain
  for (const peak of peaks.sort((a, b) => a.y - b.y)) paintPeak(ctx, peak.x, peak.y, peak.size, peak.kind, peak.peak)
  const woods: { x: number; y: number; size: number }[] = []
  for (let i = 0; i < 340; i++) {
    const px = rng() * WIDTH
    const py = rng() * HEIGHT
    const x = px / WIDTH * 100
    const y = py / HEIGHT * 100
    const mountainWood = gaussian(x, y, [19, 56], 26, 21)
    const southWood = gaussian(x, y, [68, 85], 21, 12)
    const density = .14 + mountainWood * .5 + southWood * .58 + noiseAt(px, py, 81) * .21
    if (rng() > density || nearCity(px, py, 18)) continue
    const count = 3 + Math.floor(rng() * 9)
    for (let j = 0; j < count; j++) {
      const dx = px + (rng() - .5) * 36
      const dy = py + (rng() - .5) * 26
      const size = .67 + rng() * .57
      if (!isLand(dx, dy) || relief?.(dx, dy) || peakPixels.some(([x, y]) => Math.abs(x - dx) < 9 && Math.abs(y - dy - 5) < 8)) continue
      woods.push({ x: dx, y: dy, size })
    }
  }
  for (const wood of woods.sort((a, b) => a.y - b.y)) cedar(ctx, wood.x, wood.y, wood.size, wood.y < HEIGHT * .52)

  for (const city of CITY_DEFS) {
    const [cx, cy] = xy(city)
    const wet = city.y > 52 && (city.x > 41 || city.x < 23)
    const sectors = (city.x >= 43 && city.y >= 43 && city.y <= 78) ? 0 : 3
    for (let i = 0; i < sectors; i++) {
      const bx = cx + (i % 2 ? -1 : 1) * (18 + rng() * 14)
      const by = cy + (i % 3 === 0 ? -19 : 11 + rng() * 9)
      for (let f = 0; f < 3 + Math.floor(rng() * 5); f++) {
        const x = Math.round(bx) + f % 3 * (8 + rng() * 2) + (Math.floor(f / 3) ? rng() * 2 + 2 : 0)
        const y = Math.round(by) + Math.floor(f / 3) * (6 + rng()) + rng() * 3
        if (isLand(x, y) && isLand(x + 7, y + 5) && !nearCity(x + 4, y + 2, 21) && !relief?.(x + 4, y + 2) && !peakPixels.some(([px, py]) => Math.abs(px - x) < 12 && Math.abs(py - y) < 9)) {
          paddy(ctx, x, y, 6 + rng() * 4, 4 + rng() * 3, wet, (city.index + f) % 3)
        }
      }
    }
  }

  function isLand(x: number, y: number) {
    return x >= 0 && y >= 0 && x < WIDTH && y < HEIGHT && !water(x, y)
  }
}

function paintRegions(ctx: CanvasRenderingContext2D) {
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (const [x, y, title, type] of geographicNames) {
    const [tx, ty] = toMap([x, y])
    ctx.font = `700 ${type === 'land' ? 19 : type === 'sea' ? 20 : 11}px "Songti SC", "Noto Serif CJK SC", serif`
    ctx.lineWidth = type === 'water' ? 1.5 : 2.5
    ctx.strokeStyle = type === 'land' ? '#d9cca374' : type === 'sea' ? '#4b777667' : '#c1cbb089'
    ctx.fillStyle = type === 'land' ? '#4f563baf' : type === 'sea' ? '#bacfc2c4' : '#42695ddd'
    ctx.strokeText(title, tx, ty)
    ctx.fillText(title, tx, ty)
  }
}

type TerrainMask = (x: number, y: number) => boolean
interface Ground {
  canvas: HTMLCanvasElement
  water: TerrainMask
  relief: TerrainMask | undefined
}

let cachedGround: Ground | undefined
let cachedSurround: HTMLCanvasElement | undefined
let cachedSurroundIllustrated = false
let cachedOverview: { canvas: HTMLCanvasElement; illustrated: boolean } | undefined
const cachedMaps = new Map<MapDetail, HTMLCanvasElement>()
let cachedWaterMask: TerrainMask | undefined

function paintGround(canvas: HTMLCanvasElement, bounds: Bounds, density: number): Ground {
  const ctx = canvas.getContext('2d')!
  ctx.setTransform(density, 0, 0, density, -bounds[0] * density, -bounds[1] * density)
  const water = cachedWaterMask ??= waterMask()
  paintLand(ctx, bounds)
  paintWater(ctx, random(20807))
  const relief = paintIllustratedRelief(ctx, bounds, density)
  paintTerrainFeatures(ctx, random(10203), water, relief)
  return { canvas, water, relief }
}

export function surroundTerrain() {
  const illustrated = Object.keys(reliefArtwork).length > 0
  if (cachedSurround && cachedSurroundIllustrated === illustrated) return cachedSurround
  cachedSurround ??= makeCanvas(outer, 1.25)
  paintGround(cachedSurround, outer, 1.25)
  cachedSurroundIllustrated = illustrated
  return cachedSurround
}

export function overviewTerrain() {
  if (cachedOverview) return cachedOverview
  const density = .375
  const canvas = makeCanvas(inner, density)
  const ctx = canvas.getContext('2d')!
  ctx.scale(density, density)
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  const ocean = ctx.createLinearGradient(740, 0, 960, 680)
  ocean.addColorStop(0, '#739e98')
  ocean.addColorStop(1, '#47747c')
  ctx.fillStyle = ocean
  ctx.fillRect(0, 0, WIDTH, HEIGHT)
  ctx.save()
  path(ctx, landOutline, '#a1a87a')
  ctx.clip()
  const colorPatches = [
    [32, 17, 510, '#c4b07d'],
    [64, 42, 278, '#ceba83'],
    [41, 75, 345, '#98ac79'],
    [89, 70, 163, '#98b088'],
  ] as const
  for (const [x, y, radius, color] of colorPatches) {
    const [cx, cy] = toMap([x, y])
    const wash = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius)
    wash.addColorStop(0, color)
    wash.addColorStop(1, color + '00')
    ctx.fillStyle = wash
    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2)
  }
  for (const { kind, spine, depth } of ridges) {
    const route = spine.map(toMap)
    const slope = kind === 'stone' ? '#73806470' : '#506e5570'
    line(ctx, route.map(([x, y]) => [x, y + 5]), slope, 43 * depth)
    line(ctx, route.map(([x, y]) => [x, y - 8]), '#e4d9a349', 24 * depth)
    line(ctx, route, kind === 'stone' ? '#768168bc' : '#69865fbd', 14 * depth)
  }
  ctx.globalAlpha = .51
  ctx.imageSmoothingQuality = 'high'
  for (const stamp of reliefStamps) {
    const art = reliefArtwork[stamp.image]
    if (!art || stamp.width < 15 || stamp.center[0] < 0 || stamp.center[1] < 0 || stamp.center[1] > 100) continue
    const width = WIDTH * stamp.width / 100
    const height = width * art.naturalHeight / art.naturalWidth * (stamp.height ?? 1)
    ctx.save()
    ctx.translate(...toMap(stamp.center))
    ctx.rotate(stamp.tilt ?? 0)
    if (stamp.reverse) ctx.scale(-1, 1)
    ctx.drawImage(art, -width / 2, -height / 2, width, height)
    ctx.restore()
  }
  ctx.restore()
  line(ctx, mappedCoast, '#acc1a26b', 13)
  line(ctx, mappedCoast, '#c5c6a1', 3)
  for (const island of islands) {
    path(ctx, island.map(toMap), '#a1aa7d')
  }
  for (const [index, river] of rivers.entries()) {
    if (index > 6) continue
    const course = river.course.map(toMap)
    const width = index < 2 ? river.width + 1 : river.width
    line(ctx, course, '#a9c0a2', width + 2.8)
    line(ctx, course, index === 0 ? '#5f918b' : '#5a9291', width)
  }
  for (const lake of lakes) path(ctx, lake.shore.map(toMap), '#6e9e93')
  cachedOverview = { canvas, illustrated: Object.keys(reliefArtwork).length > 0 }
  return cachedOverview
}

function paintRoads(ctx: CanvasRenderingContext2D, water: TerrainMask) {
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  for (const [from, to] of ROADS) {
    const route = roadRoute(from, to)
    line(ctx, route, '#726343bb', 3.8)
    line(ctx, route, '#d0b77f', 1.9)
    for (let i = 1; i < route.length - 1;) {
      if (!water(...route[i])) { i++; continue }
      const first = i - 1
      while (i < route.length - 1 && water(...route[i])) i++
      const span = route.slice(first, i + 1)
      line(ctx, span, '#685d45', 5.2)
      line(ctx, span, '#ddc48d', 3)
      for (let j = 1; j < span.length - 1; j++) {
        const [x, y] = span[j]
        const [xa, ya] = span[j - 1]
        const [xb, yb] = span[j + 1]
        const d = Math.hypot(xb - xa, yb - ya) || 1
        line(ctx, [[x + (yb - ya) * 2 / d, y - (xb - xa) * 2 / d], [x - (yb - ya) * 2 / d, y + (xb - xa) * 2 / d]], '#897550', .75)
      }
    }
  }
}

export function terrainLayers(detail: MapDetail = 'atlas') {
  const terrain = cachedGround ??= paintGround(makeCanvas(inner, MAP_DENSITY), inner, MAP_DENSITY)
  const existing = cachedMaps.get(detail)
  if (existing) return { ground: terrain.canvas, atlas: existing, illustrated: !!terrain.relief }
  const atlas = makeCanvas(inner, MAP_DENSITY)
  const ctx = atlas.getContext('2d')!
  ctx.drawImage(terrain.canvas, 0, 0)
  ctx.scale(MAP_DENSITY, MAP_DENSITY)
  paintAtlasDetails(ctx, detail, {
    project: toMap,
    water: terrain.water,
    available: (x, y) => x >= 0 && y >= 0 && x < WIDTH && y < HEIGHT && !terrain.water(x, y) && !nearCity(x, y, 19) && !terrain.relief?.(x, y),
  })
  paintRoads(ctx, terrain.water)
  if (detail === 'atlas') paintRegions(ctx)
  cachedMaps.set(detail, atlas)
  return { ground: terrain.canvas, atlas, illustrated: !!terrain.relief }
}
