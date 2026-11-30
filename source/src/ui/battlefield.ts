import { FACTION_DEFS } from '../content'
import { cityRank } from '../content/city-ranks'
import { totalTroops } from '../core/model'
import type { BattleReport, FactionId, TroopType } from '../core/types'
import { random } from './cartography'
import { impactMoment, type BattleMotion } from './battle-presentation'
import { battleUnitSprite, type UnitPose } from './battlefield-units'

const factions = new Map(FACTION_DEFS.map(faction => [faction.id, faction]))
const art = new Map<string, HTMLImageElement>()
const backdrops = new Map<string, HTMLCanvasElement>()
const waiting = new WeakSet<HTMLCanvasElement>()
const bounds = new WeakMap<HTMLCanvasElement, { width: number; height: number; scale: number }>()
const neutral = '#9b9a83'
const fullCircle = Math.PI * 2

function clamp(progress: number) {
  return Math.min(1, Math.max(0, progress))
}

function ease(progress: number) {
  const t = clamp(progress)
  return t * t * (3 - 2 * t)
}

function image(file: string) {
  const cached = art.get(file)
  if (cached) return cached
  const loaded = new Image()
  loaded.src = new URL('./art/' + file, document.baseURI).href
  art.set(file, loaded)
  return loaded
}

function backdrop(width: number, height: number, rank: number) {
  const city = image(`cities/rank-${rank}.webp`)
  const country = image(`city-interior/rank-${rank}.webp`)
  const ready = (artwork: HTMLImageElement) => artwork.complete && artwork.naturalWidth > 0
  const key = `${width}/${height}/${rank}/${ready(city)}/${ready(country)}`
  const existing = backdrops.get(key)
  if (existing) return existing
  const cache = document.createElement('canvas')
  cache.width = width
  cache.height = height
  const ctx = cache.getContext('2d')!
  const horizon = height * .42
  const narrow = width < 590
  const size = Math.min(width * (narrow ? .60 : .27), height * (rank === 3 ? .72 : .76))
  const wallFoot = height * (rank === 1 ? .55 : .51)
  const castleX = width * (narrow ? .50 : .52) - size / 2
  // Align the worn road with the front step in each transparent city illustration.
  const castleY = wallFoot - size * (rank === 1 ? .87 : rank === 2 ? .82 : .81)
  const gateX = castleX + size * (rank === 1 ? .365 : rank === 2 ? .395 : .400)
  const sky = ctx.createLinearGradient(0, 0, 0, height)
  sky.addColorStop(0, '#2c4143')
  sky.addColorStop(.42, '#9c9370')
  sky.addColorStop(.71, '#796d50')
  sky.addColorStop(1, '#514135')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, width, height)
  if (ready(country)) {
    const far = document.createElement('canvas')
    far.width = width
    far.height = Math.ceil(height * .66)
    const distance = far.getContext('2d')!
    distance.drawImage(country, 0, 0, country.naturalWidth, country.naturalHeight * .34, 0, 0, width, far.height)
    const mask = distance.createLinearGradient(0, 0, 0, far.height)
    mask.addColorStop(0, '#000c')
    mask.addColorStop(.39, '#000a')
    mask.addColorStop(.90, '#0000')
    distance.globalCompositeOperation = 'destination-in'
    distance.fillStyle = mask
    distance.fillRect(0, 0, far.width, far.height)
    distance.globalCompositeOperation = 'destination-out'
    const apron = distance.createRadialGradient(gateX, wallFoot, size * .22, gateX, wallFoot, size * .66)
    apron.addColorStop(0, '#000')
    apron.addColorStop(1, '#0000')
    distance.fillStyle = apron
    distance.fillRect(0, 0, far.width, far.height)
    ctx.drawImage(far, 0, 0)
  }

  const rng = random(rank * 723)
  for (let i = 0; i < 80; i++) {
    const base = rng()
    const x = width * base
    const y = height * (.42 + rng() * .6)
    const rx = width * (.025 + rng() * .15)
    const ry = height * (.008 + rng() * .055)
    const drift = ctx.createRadialGradient(x, 0, 0, x, 0, rx)
    const shade = i % 3 === 0 ? '#b4a375' : i % 3 === 1 ? '#4f533b' : '#866745'
    drift.addColorStop(0, shade + '63')
    drift.addColorStop(1, shade + '00')
    ctx.save()
    ctx.translate(0, y)
    ctx.scale(1, ry / rx)
    ctx.fillStyle = drift
    ctx.fillRect(x - rx, -rx, rx * 2, rx * 2)
    ctx.restore()
  }

  function roadAt(depth: number) {
    return {
      x: gateX + width * (.135 * Math.sin(depth * 2) - .11 * depth * depth),
      y: wallFoot + depth * height * .55,
      edge: width * (.008 + depth * .038),
    }
  }

  const track = ctx.createLinearGradient(0, wallFoot, 0, height)
  track.addColorStop(0, '#cbb48c80')
  track.addColorStop(.53, '#b9a17754')
  track.addColorStop(1, '#9a775021')
  ctx.strokeStyle = track
  ctx.lineCap = 'round'
  for (let step = 0; step < 37; step++) {
    const current = roadAt(step / 36)
    const prior = roadAt(Math.max(0, (step - 1) / 36))
    ctx.lineWidth = current.edge * (1.3 + rng() * .52)
    ctx.beginPath()
    ctx.moveTo(prior.x + (rng() - .5) * current.edge * .34, prior.y)
    ctx.lineTo(current.x + (rng() - .5) * current.edge * .34, current.y)
    ctx.stroke()
  }

  for (let n = 0; n < 2100; n++) {
    const depth = rng()
    const x = rng() * width
    const y = horizon + depth * (height - horizon)
    const weight = (.27 + depth * .78) * (1 + rng() * 3)
    ctx.fillStyle = n % 3 ? '#412f2333' : '#eed7a446'
    ctx.fillRect(x, y, weight * 2.5, .38 + depth)
    if (n % 14 === 0 && (x < width * .24 || x > width * .78 || (depth < .42 && Math.abs(x - gateX) > width * .15))) {
      ctx.strokeStyle = n % 4 ? '#343d2d9c' : '#c1aa7475'
      ctx.lineWidth = .6 + depth * .43
      ctx.beginPath()
      ctx.moveTo(x, y + weight * .7)
      ctx.quadraticCurveTo(x - weight * .6, y - weight * 1.1, x - weight * 1.3, y - weight * 2.1)
      ctx.moveTo(x, y + weight * .7)
      ctx.quadraticCurveTo(x + weight * .5, y - weight * 2, x + weight * 1.25, y - weight * 2.6)
      ctx.stroke()
    }
  }

  for (let n = 0; n < 230; n++) {
    const depth = rng()
    const { x, y, edge } = roadAt(depth)
    const stoneX = x + (rng() - .5) * edge * 2.1
    const stoneY = y + (rng() - .5) * depth * 5
    ctx.fillStyle = n % 3 ? '#e8cba369' : '#4736266d'
    ctx.beginPath()
    ctx.ellipse(stoneX, stoneY, .62 + rng() * depth * 2.7, .4 + depth * rng() * .7, -.13, 0, fullCircle)
    ctx.fill()
  }

  if (ready(city)) {
    ctx.save()
    ctx.translate(castleX + size * .50, wallFoot - size * .066)
    ctx.scale(1, .20)
    const shadow = ctx.createRadialGradient(0, 0, size * .20, 0, 0, size * .49)
    shadow.addColorStop(0, '#211911a6')
    shadow.addColorStop(.70, '#281e1754')
    shadow.addColorStop(1, '#271e1700')
    ctx.fillStyle = shadow
    ctx.fillRect(-size * .6, -size * .6, size * 1.2, size * 1.2)
    ctx.restore()
    ctx.drawImage(city, castleX, castleY, size, size)
  }

  const haze = ctx.createLinearGradient(0, 0, 0, height)
  haze.addColorStop(0, '#131b21ae')
  haze.addColorStop(.39, '#4a4b3a05')
  haze.addColorStop(.56, '#e2ba8b13')
  haze.addColorStop(1, '#201b1648')
  ctx.fillStyle = haze
  ctx.fillRect(0, 0, width, height)
  if (backdrops.size >= 12) backdrops.clear()
  backdrops.set(key, cache)
  return cache
}

function standard(ctx: CanvasRenderingContext2D, x: number, y: number, faction: FactionId | null, size: number, direction: number, sway: number, lowered = 0) {
  const known = faction && factions.get(faction)
  const dye = known ? known.color : neutral
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(direction * size, size)
  ctx.rotate(-lowered * .82)
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.lineTo(0, -62)
  ctx.strokeStyle = '#272725'
  ctx.lineWidth = 4
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.lineTo(0, -62)
  ctx.strokeStyle = '#bc995e'
  ctx.lineWidth = 1.25
  ctx.stroke()
  const high = -59 + lowered * 11
  ctx.beginPath()
  ctx.moveTo(0, high)
  ctx.quadraticCurveTo(19, high - 4 + sway, 40, high + sway)
  ctx.lineTo(33, high + 10 + sway)
  ctx.lineTo(42, high + 24 + sway)
  ctx.quadraticCurveTo(20, high + 19 + sway, 0, high + 23)
  ctx.closePath()
  ctx.fillStyle = dye
  ctx.fill()
  ctx.lineWidth = 1.35
  ctx.strokeStyle = '#f0d49bcc'
  ctx.stroke()
  ctx.scale(direction, 1)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = 'bold 18px "Songti SC","Noto Serif CJK SC",serif'
  ctx.lineWidth = 2.35
  ctx.strokeStyle = '#231a13'
  ctx.fillStyle = '#ffebbb'
  ctx.strokeText(known ? known.name[0] : '白', 17 * direction, high + 12 + sway * .37)
  ctx.fillText(known ? known.name[0] : '白', 17 * direction, high + 12 + sway * .37)
  ctx.restore()
}

function incomingEffect(ctx: CanvasRenderingContext2D, width: number, height: number, direction: number, type: TroopType, time: number) {
  const u = clamp(time)
  const rng = random(91 + direction)
  if (type === 'archer' && time < impactMoment + .07) {
    const flight = clamp((time - .24) / (impactMoment - .24))
    if (flight <= 0) return
    ctx.lineCap = 'round'
    for (let n = 0; n < 17; n++) {
      const flightAt = clamp(flight - (n % 5) * .033)
      const from = width * (.32 + rng() * .12)
      const to = width * (.55 + rng() * .14)
      const y = height * (.57 + rng() * .32)
      const x = (direction === 1 ? from : width - from) + (to - from) * direction * flightAt
      const arc = Math.sin(flightAt * Math.PI) * height * (.18 + rng() * .13)
      ctx.strokeStyle = n % 3 ? '#fef2c0e6' : '#e3bd77d6'
      ctx.lineWidth = n % 3 ? 1.5 : 2
      ctx.beginPath()
      ctx.moveTo(x - direction * 14, y - arc + Math.cos(flightAt * Math.PI) * 7)
      ctx.lineTo(x, y - arc)
      ctx.stroke()
    }
  }
  if (u < impactMoment || u > .92) return
  const after = clamp((u - impactMoment) / .43)
  ctx.globalAlpha = (1 - after) * .8
  const sparks = type === 'archer' ? 17 : type === 'cavalry' ? 31 : 25
  for (let n = 0; n < sparks; n++) {
    const base = width * (.49 + rng() * (type === 'archer' ? .19 : .10))
    const x = (direction === 1 ? base : width - base) + (rng() - .4) * after * 57
    const ground = height * (.57 + rng() * .29)
    const y = ground - after * (9 + rng() * 34)
    ctx.fillStyle = n % 3 ? '#f7d499' : '#fff2bf'
    if (type === 'cavalry') {
      ctx.beginPath()
      ctx.arc(x, y, 2 + after * 9, 0, fullCircle)
      ctx.fillStyle = n % 2 ? '#a97449' : '#e0bb80'
      ctx.fill()
    } else ctx.fillRect(x, y, 3 + (1 - after) * 5, n % 2 ? 1.3 : 2.3)
  }
  ctx.globalAlpha = 1
}

export function paintBattlefield(canvas: HTMLCanvasElement, battle: BattleReport, motion: BattleMotion, reduced: boolean, redraw: () => void) {
  let size = bounds.get(canvas)
  if (!size || canvas.clientWidth !== size.width || canvas.clientHeight !== size.height) {
    size = { width: canvas.clientWidth, height: canvas.clientHeight, scale: Math.min(2, window.devicePixelRatio || 1) }
    if (size.width <= 0 || size.height <= 0) return
    canvas.width = Math.round(size.width * size.scale)
    canvas.height = Math.round(size.height * size.scale)
    bounds.set(canvas, size)
  }
  const { width, height, scale } = size
  const ctx = canvas.getContext('2d')!
  const rank = cityRank(battle.cityId)
  if (!waiting.has(canvas)) {
    waiting.add(canvas)
    void Promise.all([`cities/rank-${rank}.webp`, `city-interior/rank-${rank}.webp`].map(file => image(file).decode().catch(() => undefined))).then(() => {
      if (canvas.isConnected) redraw()
    })
  }
  ctx.setTransform(scale, 0, 0, scale, 0, 0)
  ctx.drawImage(backdrop(width, height, rank), 0, 0)
  const narrow = width < 590
  const completed = motion.phase === 'result'
  const round = motion.phase === 'round' ? battle.rounds[motion.roundIndex] : undefined
  const prior = round && battle.rounds[motion.roundIndex - 1]
  const t = reduced ? Number(completed || motion.fraction >= impactMoment) : motion.fraction
  const retreat = completed && battle.defender ? battle.winner === 'attacker' ? 'defender' : 'attacker' : undefined
  const gateOwner = completed ? battle.owner : battle.defenderFaction
  const countStep = Math.max(1250, Math.ceil(Math.max(totalTroops(battle.attacker.troops), battle.defender ? totalTroops(battle.defender.troops) : 0) / 42))
  const gateY = height * .41
  const gateX = width * (narrow ? .57 : .575)
  const gateSize = Math.min(narrow ? .82 : 1, height / 180)
  const flagWave = reduced ? 0 : Math.sin(t * 12) * 2.6
  if (completed && battle.defenderFaction !== battle.owner && t < .46) {
    ctx.globalAlpha = (1 - t / .46) * .72
    standard(ctx, gateX - 4, gateY + t * 29, battle.defenderFaction, gateSize, 1, flagWave, t)
    ctx.globalAlpha = 1
  }
  const flagRise = completed && battle.defenderFaction !== battle.owner ? 1 - ease(t / .62) : 0
  standard(ctx, gateX, gateY + flagRise * 31, gateOwner, gateSize, 1, flagWave)
  canvas.dataset.gateFaction = gateOwner ?? 'neutral'
  canvas.dataset.cityRank = String(rank)
  canvas.dataset.phase = motion.phase === 'round' ? t < impactMoment ? 'advance' : 'impact' : motion.phase
  if (retreat) canvas.dataset.retreat = retreat
  else delete canvas.dataset.retreat

  function army(side: 'attacker' | 'defender') {
    const force = battle[side]
    const attacker = side === 'attacker'
    const faction = attacker ? battle.attackerFaction : battle.defenderFaction
    const direction = attacker ? 1 : -1
    if (!force) {
      canvas.dataset.defenderSprites = '0'
      return
    }
    const initial = Math.ceil(totalTroops(force.troops) / countStep)
    const previous = (attacker ? prior?.attackerTroops : prior?.defenderTroops) ?? force.troops
    const troops = completed ? attacker ? battle.attackerTroops : battle.defenderTroops
      : (t >= impactMoment && round ? attacker ? round.attackerTroops : round.defenderTroops : previous)
    const count = Math.ceil(totalTroops(troops) / countStep)
    const previousCount = Math.ceil(totalTroops(previous) / countStep)
    canvas.dataset[attacker ? 'attackerSprites' : 'defenderSprites'] = String(count)
    const losing = retreat === side
    const type = force.troopType
    const dye = faction ? factions.get(faction)?.color ?? neutral : neutral
    const fileSize = Math.min(narrow ? 35 : 63, height * .32)
    const rankLimit = height < 166 ? 4 : narrow ? 6 : 5
    const ranks = Math.min(rankLimit, Math.ceil(Math.sqrt(initial)))
    const columns = Math.max(1, Math.ceil(initial / Math.max(1, ranks)))
    const gap = Math.min(fileSize * 1.04, width * .38 / Math.max(1, columns))
    const occupied = (columns - 1) * gap
    const front = width * .42 - Math.max(0, (width * .26 - occupied) * .2)
    const opposing = battle[attacker ? 'defender' : 'attacker']?.troopType
    const contact = width * (opposing === 'archer' ? .56 : .49)
    const reach = type === 'archer' ? width * .025 : contact - front
    let shift = completed ? (losing ? -width * .104 * ease(t) : width * .034 * ease(t))
      : -width * .025 * (1 - ease(t))
    if (!battle.defender && !completed) shift = width * (ease(t) * .19 - .09)
    if (round) {
      const phase = t < impactMoment ? ease(t / impactMoment) : 1 - ease((t - impactMoment) / .48)
      shift = phase * reach - (t >= impactMoment ? Math.sin(ease((t - impactMoment) / .24) * Math.PI) * fileSize * .2 : 0)
    }
    if (reduced && !completed) shift = 0

    if (count) {
      const base = front - occupied * .45 + shift
      const x = attacker ? base : width - base
      standard(ctx, x, height * .61, faction, narrow ? .66 : .87, direction, flagWave, losing ? ease(t) : 0)
    }
    const fade = round && t >= impactMoment ? (1 - ease((t - impactMoment) / .24)) * .64 : 0
    const drawnCount = fade > 0 ? Math.max(count, previousCount) : count
    for (let row = 0; row < ranks; row++) {
      const depth = ranks === 1 ? .56 : .08 + row / (ranks - 1) * .92
      for (let column = columns - 1; column >= 0; column--) {
        const index = column * ranks + row
        if (index >= drawnCount) continue
        const disappearing = index >= count
        const drawSize = fileSize * (.72 + depth * .34)
        const base = front - column * gap + (row % 2) * gap * .22 + shift
        const x = attacker ? base : width - base
        const gait = Math.floor(t * (type === 'cavalry' ? 21 : 12) + (row + column) % 2)
        let pose: UnitPose = 'ready'
        if (!reduced) {
          if (round && t >= .26 && t < (type === 'archer' ? impactMoment : .58)) pose = 'attack'
          else if (round && t >= .58 && t < .76) pose = 'recoil'
          else if (round || (completed && losing || !completed) && t < .76) pose = gait % 2 ? 'step' : 'stride'
        }
        const y = height * (.62 + depth * .28) + (pose === 'stride' && type === 'cavalry' ? -3 : 0)
        ctx.save()
        ctx.globalAlpha = disappearing ? fade : losing ? 1 - .37 * t : 1
        ctx.fillStyle = '#291e1866'
        ctx.beginPath()
        ctx.ellipse(x, y, drawSize * (type === 'cavalry' ? .39 : .23), drawSize * .09, 0, 0, fullCircle)
        ctx.fill()
        ctx.translate(x, y)
        ctx.scale(losing ? -direction : direction, 1)
        const sprite = battleUnitSprite(type, dye, disappearing ? 'recoil' : pose)
        ctx.drawImage(sprite, -drawSize * .46, -drawSize * .9 + (disappearing ? (1 - fade) * 7 : 0), drawSize, drawSize)
        ctx.restore()
      }
    }
  }
  army('attacker')
  army('defender')
  if (round && !reduced) {
    if (battle.attacker.tactic === 'fire' && round.round === 1) {
      ctx.save()
      ctx.globalAlpha = Math.sin(t * Math.PI) * .85
      for (let i = 0; i < 28; i++) {
        const rise = (t * 2 + i * .371) % 1
        ctx.fillStyle = i % 3 ? '#ffba54' : '#ea5830'
        ctx.fillRect(width * (.57 + (i % 9) * .027) + Math.sin(i + rise * 5) * 4,
          height * (.79 - rise * .23), 2, 2 + 3 * (1 - rise))
      }
      ctx.restore()
    }
    incomingEffect(ctx, width, height, 1, battle.attacker.troopType, t)
    if (battle.defender) incomingEffect(ctx, width, height, -1, battle.defender.troopType, t)
  }
}
