export type MapDetail = 'atlas' | 'region' | 'near'
type Point = readonly [number, number]
type Grid = (x: number, y: number) => Point
type Mask = (x: number, y: number) => boolean
type Land = 'plain' | 'valley' | 'delta'

interface TerrainSpace {
  project(point: Point): Point
  water: Mask
  available: Mask
}

interface FarmBelt {
  at: Point
  land: Land
  angle: number
  rows: number
  plots: number
}

const farmBelts: readonly FarmBelt[] = [
  { at: [53.9, 43.5], land: 'plain', angle: -.26, rows: 3, plots: 4 },
  { at: [56.1, 47.8], land: 'plain', angle: -.16, rows: 3, plots: 4 },
  { at: [59.6, 43.8], land: 'plain', angle: -.18, rows: 3, plots: 5 },
  { at: [61.5, 47.2], land: 'plain', angle: .22, rows: 4, plots: 5 },
  { at: [65.1, 45.2], land: 'plain', angle: -.16, rows: 4, plots: 5 },
  { at: [64.3, 54.1], land: 'plain', angle: .2, rows: 3, plots: 5 },
  { at: [69.2, 48.3], land: 'plain', angle: .11, rows: 3, plots: 5 },
  { at: [71.9, 41.6], land: 'plain', angle: -.12, rows: 3, plots: 4 },
  { at: [45.6, 59.8], land: 'valley', angle: .33, rows: 3, plots: 4 },
  { at: [48.7, 61.8], land: 'valley', angle: .27, rows: 3, plots: 4 },
  { at: [49.4, 69.2], land: 'valley', angle: -.29, rows: 3, plots: 5 },
  { at: [51.8, 70.2], land: 'valley', angle: .17, rows: 2, plots: 4 },
  { at: [44.5, 69.3], land: 'valley', angle: -.19, rows: 3, plots: 3 },
  { at: [56.1, 76.8], land: 'valley', angle: -.28, rows: 3, plots: 3 },
  { at: [88.3, 67.7], land: 'delta', angle: -.21, rows: 3, plots: 3 },
  { at: [91, 65.6], land: 'delta', angle: .18, rows: 3, plots: 3 },
  { at: [95.1, 65.3], land: 'delta', angle: .33, rows: 3, plots: 3 },
  { at: [95.4, 69.2], land: 'delta', angle: -.13, rows: 3, plots: 4 },
  { at: [93, 73.4], land: 'delta', angle: .20, rows: 3, plots: 3 },
  { at: [84.7, 69.6], land: 'delta', angle: -.31, rows: 3, plots: 4 },
  { at: [87.3, 73.8], land: 'delta', angle: .27, rows: 3, plots: 4 },
  { at: [16.8, 68.8], land: 'valley', angle: -.22, rows: 3, plots: 4 },
  { at: [20.6, 71.6], land: 'valley', angle: .12, rows: 3, plots: 4 },
  { at: [36.5, 31.4], land: 'plain', angle: -.1, rows: 3, plots: 4 },
  { at: [62.9, 23.6], land: 'plain', angle: -.22, rows: 3, plots: 4 },
  { at: [72.7, 21.7], land: 'plain', angle: .22, rows: 2, plots: 3 },
]

const cropColors = {
  plain: { crops: ['#c2a36e', '#cbb178', '#bea36a', '#b7ad72'], edge: '#a48657', light: '#d9bf87', furrow: '#997c5070' },
  valley: { crops: ['#a2a772', '#adb079', '#9ca06d', '#b1b27c'], edge: '#7d8b59', light: '#c1c18c', furrow: '#637b528b' },
  delta: { crops: ['#99aa7d', '#a7b488', '#8e9f7b', '#a8ae80'], edge: '#759781', light: '#b8c597', furrow: '#64876b93' },
} as const

const foothills: readonly [at: Point, width: number, height: number, angle: number][] = [
  [[38.3, 59.9], 37, 12, .34],
  [[41.4, 65.9], 31, 12, .23],
  [[40.2, 71.2], 33, 10, -.23],
  [[48.8, 59.1], 42, 12, .50],
  [[52.1, 62.1], 30, 13, .46],
  [[51.9, 72.3], 34, 9, -.26],
  [[57.5, 74.7], 31, 9, -.34],
  [[75.9, 74.9], 28, 12, .51],
  [[86.8, 78], 48, 13, -.46],
  [[88.8, 81.4], 32, 10, -.24],
  [[33, 46.6], 35, 9, -.16],
  [[25.9, 61.9], 38, 13, .32],
  [[19.2, 67.3], 31, 11, .19],
  [[12.2, 74.7], 29, 10, .08],
  [[57.7, 29.1], 31, 11, .55],
]

const hollows: readonly [at: Point, angle: number, size: number][] = [
  [[42, 61.2], .88, 10], [[46.1, 65.7], .24, 10], [[48.6, 66.4], .11, 11],
  [[52.4, 67.2], .1, 13], [[53.6, 74.5], .04, 11], [[54.7, 79.2], .54, 14],
  [[73.7, 73.4], .85, 12], [[89.1, 64.1], -.47, 12], [[93.7, 61.2], -.19, 12],
  [[95.7, 60.3], -.25, 13], [[97.1, 61.4], .03, 15], [[98.2, 64.7], 1.37, 12],
  [[97.2, 68.1], 1.43, 14], [[91.9, 69.3], .42, 13], [[90.3, 70.4], -.56, 12],
  [[95.8, 71.8], .47, 11], [[96.8, 75.2], 1.36, 13], [[94.8, 80.2], -.38, 16],
]

const hamlets: readonly [Point, Land, number][] = [
  [[54.4, 45.8], 'plain', .48], [[62.7, 46.3], 'plain', .78],
  [[61.9, 53.9], 'plain', .62], [[66.7, 45.9], 'plain', .71],
  [[71.2, 46.9], 'plain', .53], [[68.8, 53.2], 'plain', .66],
  [[45.7, 57.8], 'valley', .72], [[47.1, 62.4], 'valley', .61],
  [[49, 69.7], 'valley', .66], [[50.8, 65.8], 'valley', .48],
  [[53.7, 71.3], 'valley', .65], [[56.2, 77.3], 'valley', .63],
  [[90.2, 66], 'delta', .57], [[95.7, 67.8], 'delta', .69],
  [[93.5, 72.1], 'delta', .68], [[89, 72.8], 'delta', .64],
  [[15.1, 68.1], 'valley', .62], [[25.2, 74.6], 'valley', .62],
]

const landings: readonly [Point, number][] = [
  [[43.1, 63.5], .9], [[47.4, 66], .4], [[55.7, 69.9], .63],
  [[51.6, 75.3], -.58], [[62.8, 70.3], -.15], [[72.1, 67.6], -.3],
  [[87.7, 65.7], -.42], [[96.3, 61.3], -.22], [[92, 69.9], .3], [[95.7, 79.6], -.4],
]

function polygon(ctx: CanvasRenderingContext2D, points: readonly Point[], fill: string) {
  ctx.beginPath()
  ctx.moveTo(...points[0])
  for (const point of points.slice(1)) ctx.lineTo(...point)
  ctx.closePath()
  ctx.fillStyle = fill
  ctx.fill()
}

function stroke(ctx: CanvasRenderingContext2D, points: readonly Point[], color: string, width: number) {
  ctx.beginPath()
  ctx.moveTo(...points[0])
  for (const point of points.slice(1)) ctx.lineTo(...point)
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.stroke()
}

function local([cx, cy]: Point, angle: number): Grid {
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  return (x, y) => [cx + x * cos - y * sin, cy + x * sin + y * cos]
}

function patch(ctx: CanvasRenderingContext2D, center: Point, belt: FarmBelt, canDraw: Mask, detail: MapDetail) {
  const warm = belt.land === 'plain'
  const wet = belt.land === 'delta'
  const fill = cropColors[belt.land]
  const project = local(center, belt.angle)
  const rowHeight = warm ? 6.3 : wet ? 5.6 : 5.9
  const baseWidth = warm ? 10.8 : wet ? 7.6 : 8.9
  const lx = -belt.plots * baseWidth / 2
  const ly = -belt.rows * rowHeight / 2
  const plots = new Map<number, { x: number; y: number; w: number; h: number; corners: Point[] }>()
  for (let row = 0; row < belt.rows; row++) {
    const stagger = row % 2 ? 1.5 + row * .4 : row * .7
    for (let col = 0; col < belt.plots; col++) {
      const x = lx + col * baseWidth + stagger
      const y = ly + row * rowHeight + Math.sin(col * 1.3) * .35
      const w = baseWidth - .45 - (row * 2 + col) % 3 * .18
      const h = rowHeight - .32 - col % 2 * .28
      const corners = [project(x, y), project(x + w, y + .22), project(x + w - .25, y + h), project(x - .25, y + h - .31)]
      if (corners.every(([a, b]) => canDraw(a, b))) plots.set(row * belt.plots + col, { x, y, w, h, corners })
    }
  }
  for (let row = 0; row < belt.rows; row++) {
    for (let col = 0; col < belt.plots; col++) {
      const key = row * belt.plots + col
      const plot = plots.get(key)
      const neighboring = (col > 0 && plots.has(key - 1)) || (col < belt.plots - 1 && plots.has(key + 1)) ||
        plots.has(key - belt.plots) || plots.has(key + belt.plots)
      if (!plot || !neighboring) continue
      const { x, y, w, h, corners } = plot
      polygon(ctx, corners, fill.crops[(row * 5 + col * 7) % 4])
      stroke(ctx, [corners[1], corners[2], corners[3]], fill.edge, .68)
      stroke(ctx, [corners[0], corners[1]], fill.light, .6)
      if (detail === 'atlas') continue
      if (wet) {
        stroke(ctx, [project(x + 1.2, y + h * .57), project(x + w - .85, y + h * .57)], '#668a80a5', .6)
      } else {
        for (let j = 1.5; j <= h - .9; j += detail === 'near' ? 1 : 1.85) {
          stroke(ctx, [project(x + .7, y + j), project(x + w - 1, y + j + .28)], fill.furrow, .53)
        }
      }
      if (detail !== 'near') continue
      for (let j = 1.6; j < w - .8; j += 2.05) {
        const g = (col + row + Math.round(j)) % 3
        const drift = g * .54
        stroke(ctx, [project(x + j, y + 1.5 + drift), project(x + j, y + 2.14 + drift)], fill.light, .65)
        if (wet) stroke(ctx, [project(x + j, y + h - 1.6), project(x + j + .24, y + h - 2.25)], '#637a57', .68)
      }
    }
  }
}

function paintFoothill(ctx: CanvasRenderingContext2D, project: Grid, width: number, height: number, canDraw: Mask, detail: MapDetail) {
  const count = detail === 'near' ? 5 : 3
  for (let row = 0; row < count; row++) {
    const length = width * (1 - row * .105)
    const spread = height * (1 - row * .1)
    let segment: Point[] = []
    for (let col = 0; col <= 11; col++) {
      const t = col / 11
      const point = project(length * (t - .5), Math.sin(t * Math.PI) * -spread + row * 2.4 + Math.sin(col * 2 + row) * .75)
      const land = canDraw(...point)
      if (land) segment.push(point)
      if (land && col < 11) continue
      if (segment.length > 1) {
        stroke(ctx, segment, '#5b755877', detail === 'near' ? 1.22 : 1.5)
        stroke(ctx, segment.map(([x, y]) => [x, y + 1.15]), '#d4ca8c66', .7)
      }
      segment = []
    }
  }
}

function paintMarsh(ctx: CanvasRenderingContext2D, project: Grid, size: number, { water, available }: TerrainSpace, detail: MapDetail) {
  for (let step = -5; step <= 5; step++) {
    const x = step * size / 4.5
    const bend = Math.cos(step * 2) * 2
    for (const side of [-1, 1]) {
      const y = side * (3.6 + (step * 7 + 30) % 5) + bend
      const point = project(x, y)
      if (!available(...point)) continue
      const color = step % 3 ? '#70865ea0' : '#c6cb8cae'
      stroke(ctx, [project(x - 1.4, y), project(x + 1.6, y - .35)], color, 1.2)
      if (detail === 'near' && step % 2) {
        stroke(ctx, [project(x, y + .4), project(x - .8, y - 1.6)], '#657953', .7)
        stroke(ctx, [project(x + .35, y + .4), project(x + 1.35, y - 1.45)], '#b6ad75', .65)
      }
    }
    if (!water(...project(x, bend)) || step % 2 === 0) continue
    stroke(ctx, [project(x - 1.75, bend), project(x + 2.75, bend - .15)], '#c4d5bb88', .68)
  }
}

function paintHamlet(ctx: CanvasRenderingContext2D, [x, y]: Point, land: Land, scale: number, canDraw: Mask) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(scale, scale)
  const roof = land === 'plain' ? '#a47951' : land === 'valley' ? '#887452' : '#686e59'
  const light = land === 'plain' ? '#c4a36f' : land === 'valley' ? '#ac9467' : '#96987a'
  const houses: readonly Point[] = [[-6, -3], [2, -1], [-2, 3], [6, 5]]
  for (const [a, b] of houses) {
    if (!canDraw(x + a * scale, y + b * scale)) continue
    polygon(ctx, [[a - 3.4, b + 2.6], [a + 3.7, b + 1.9], [a + 4.7, b + 3.8], [a - 2.6, b + 4.3]], '#4d5c3f5c')
    polygon(ctx, [[a - 2.4, b], [a + 2.9, b], [a + 2.7, b + 2.3], [a - 2.3, b + 2.6]], '#d0b58f')
    polygon(ctx, [[a - 3.7, b + .6], [a - 1.7, b - 2.8], [a + 2.4, b - 2.4], [a + 3.6, b + .7]], '#625446')
    polygon(ctx, [[a - 3, b + .2], [a - 1.4, b - 2.1], [a + 2.1, b - 1.85], [a + 3, b + .3]], roof)
    stroke(ctx, [[a - 1.5, b - 2.03], [a + 2, b - 1.8]], light, .73)
  }
  ctx.restore()
}

function paintLanding(ctx: CanvasRenderingContext2D, project: Grid, water: Mask, detail: MapDetail) {
  let boat: Point | undefined
  for (const offset of [0, -3.4, 3.4, -6, 6]) {
    if (!water(...project(0, offset))) continue
    boat = [1, offset]
    break
  }
  if (!boat) return
  const [x, y] = boat
  const boatPoint = (a: number, b: number) => project(x + a, y + b)
  stroke(ctx, [boatPoint(-7, .9), boatPoint(-4.5, 1.4), boatPoint(-2.2, 1.1)], '#c4d7c495', .62)
  polygon(ctx, [boatPoint(-3, -1), boatPoint(2.4, -1.1), boatPoint(4.9, -.2), boatPoint(2.85, 1.1), boatPoint(-2.8, .85)], '#554c37')
  stroke(ctx, [boatPoint(-2.5, -.6), boatPoint(2.6, -.65), boatPoint(3.8, -.25)], '#c2a26c', .65)
  if (detail !== 'near') return
  let bank: Point | undefined
  for (const offset of [-3, 3, -5.5, 5.5]) {
    if (water(...project(-2, y + offset))) continue
    bank = [-2, y + offset]
    break
  }
  if (!bank) return
  const [bx, by] = bank
  const dock = (a: number, b: number) => project(bx + a, by + b * Math.sign(y - by))
  stroke(ctx, [dock(0, 0), dock(0, 3.4), dock(2.2, 3.4)], '#5a5b45', 1.8)
  stroke(ctx, [dock(0, 0), dock(0, 3.4), dock(2.2, 3.4)], '#b39b70', 1)
  stroke(ctx, [dock(1.9, 2.85), dock(1.9, 3.85)], '#604f3b', .68)
}

export function paintAtlasDetails(ctx: CanvasRenderingContext2D, detail: MapDetail, space: TerrainSpace) {
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const belt of farmBelts) patch(ctx, space.project(belt.at), belt, space.available, detail)
  if (detail !== 'atlas') {
    for (const [at, width, height, angle] of foothills) paintFoothill(ctx, local(space.project(at), angle), width, height, space.available, detail)
    for (const [at, angle, size] of hollows) paintMarsh(ctx, local(space.project(at), angle), size, space, detail)
    for (const [at, angle] of landings) paintLanding(ctx, local(space.project(at), angle), space.water, detail)
  }
  if (detail === 'near') {
    for (const [at, land, scale] of hamlets) {
      const position = space.project(at)
      if (space.available(...position)) paintHamlet(ctx, position, land, scale, space.available)
    }
  }
  ctx.restore()
}
