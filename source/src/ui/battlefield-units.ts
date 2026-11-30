import type { TroopType } from '../core/types'

export type UnitPose = 'ready' | 'step' | 'stride' | 'attack' | 'recoil'
const sprites = new Map<string, HTMLCanvasElement>()
const ink = '#252220'
const steel = '#efe3bf'
const leather = '#705040'
const skin = '#d2a06e'
const trim = '#d4c5a1'

export function battleUnitSprite(type: TroopType, color: string, pose: UnitPose) {
  const key = [type, color, pose].join('/')
  const existing = sprites.get(key)
  if (existing) return existing
  const canvas = document.createElement('canvas')
  canvas.width = 48
  canvas.height = 48
  const ctx = canvas.getContext('2d')!
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  const horse = type === 'cavalry'
  const stride = pose === 'step' ? -3 : pose === 'stride' ? 4 : 0
  const recoil = pose === 'recoil' ? -3 : 0
  const attack = pose === 'attack'
  const head = (horse ? 17 : 18) + recoil
  const shoulder = (horse ? 14 : 18) + recoil + (attack && type !== 'archer' ? 3 : 0)
  const y = horse ? 13 + (stride ? -2 : 0) : 22 + (stride < 0 ? 2 : 0)
  function stroke(points: number[][], shade: string, width: number) {
    ctx.beginPath()
    for (const [x, y] of points) ctx.lineTo(x, y)
    ctx.strokeStyle = shade
    ctx.lineWidth = width
    ctx.stroke()
  }
  function shape(points: number[][], shade: string) {
    ctx.beginPath()
    for (const [x, y] of points) ctx.lineTo(x, y)
    ctx.closePath()
    ctx.fillStyle = shade
    ctx.fill()
    ctx.strokeStyle = ink
    ctx.lineWidth = 1.45
    ctx.stroke()
  }
  function oval(x: number, y: number, rx: number, ry: number, shade: string) {
    ctx.beginPath()
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
    ctx.fillStyle = shade
    ctx.fill()
  }

  if (horse) {
    stroke([[10, 28], [5, 31], [3, 37]], '#46322b', 3.5)
    for (const [hip, step] of [[12, stride], [18, -stride], [28, -stride], [32, stride]]) {
      stroke([[hip, 32], [hip + step * .54, 37], [hip + step, 43]], ink, 3.2)
      stroke([[hip, 33], [hip + step * .54, 38], [hip + step, 41]], '#a67a5c', 1.4)
    }
    shape([[8, 26], [18, 23], [27, 25], [32, 18], [35, 17], [36, 13], [39, 15], [41, 20], [45, 24], [41, 27], [36, 25], [32, 33], [23, 36], [12, 34], [8, 31]], '#91604a')
    stroke([[10, 27], [19, 25], [28, 27], [33, 20]], '#cc9570', 1.8)
    stroke([[35, 20], [35, 25], [41, 24]], '#3f3028', 1.45)
    oval(38, 19, 1, .8, '#f0dcb3')
    shape([[13, 24], [24, 23], [27, 30], [24, 33], [15, 31]], color)
    stroke([[15, 29], [24, 30]], trim, 1.65)
    stroke([[17, 22], [22, 28], [21, 33]], ink, 4)
  } else {
    for (const [hip, step] of [[16, stride], [22, -stride]]) {
      stroke([[hip, y + 11], [hip + step * .55, 38], [hip + step, 43], [hip + step + 2, 43]], ink, 4)
      stroke([[hip, y + 13], [hip + step * .55, 38]], leather, 1.8)
    }
  }

  shape([[shoulder - 5, y - 3], [shoulder + 4, y - 5], [shoulder + 8, y], [shoulder + 6, y + 9], [shoulder + 5, y + 13], [shoulder - 7, y + 12], [shoulder - 5, y + 5]], color)
  stroke([[shoulder - 4, y], [shoulder + 4, y - 1]], trim, 2.2)
  stroke([[shoulder - 5, y + 8], [shoulder + 5, y + 7]], leather, 1.9)
  oval(head + 1, y - 7, 4.2, 4.7, skin)
  shape([[head - 5, y - 7], [head - 4, y - 13], [head + 2, y - 15], [head + 5, y - 10], [head + 8, y - 9], [head + 1, y - 8], [head - 1, y - 4]], trim)

  if (type === 'archer') {
    stroke([[shoulder - 6, y + 8], [shoulder - 9, y - 8]], leather, 3.9)
    const grip = attack ? 32 : 29
    stroke([[shoulder + 1, y], [grip, y + 1]], skin, 3)
    stroke([[shoulder + 1, y], [shoulder + 5, y + 6], [attack ? 21 : grip - 2, y + 2]], trim, 2.5)
    ctx.beginPath()
    ctx.moveTo(grip - 2, y - 11)
    ctx.quadraticCurveTo(grip + 11, y + 1, grip - 2, y + 12)
    ctx.strokeStyle = '#dfb76e'
    ctx.lineWidth = 2.35
    ctx.stroke()
    stroke([[grip - 2, y - 11], [attack ? 21 : grip - 3, y + 1], [grip - 2, y + 12]], steel, .85)
    if (attack) stroke([[21, y + 1], [43, y + 1]], steel, 1)
  } else {
    const reach = attack ? 8 : 0
    const tip = y - (attack ? 1 : horse ? 5 : 9)
    stroke([[12 + reach, y + 7], [38 + reach, tip]], ink, 2.8)
    stroke([[12 + reach, y + 7], [38 + reach, tip]], '#bb9560', 1.25)
    shape([[35 + reach, tip - 2], [42 + reach * .6, tip - 1], [36 + reach, tip + 2]], steel)
    stroke([[shoulder + 2, y], [shoulder + 7 + reach * .4, y + 2]], skin, 2.8)
    if (!horse) {
      const shield = shoulder + 7 + reach * .28
      shape([[shield - 5, y], [shield + 4, y - 2], [shield + 8, y + 2], [shield + 6, y + 11], [shield, y + 15], [shield - 5, y + 11]], '#524537')
      shape([[shield - 3, y + 2], [shield + 4, y], [shield + 6, y + 3], [shield + 4, y + 10], [shield, y + 12], [shield - 3, y + 10]], color)
      oval(shield + 1, y + 6, 2, 2, trim)
    }
  }
  sprites.set(key, canvas)
  return canvas
}
