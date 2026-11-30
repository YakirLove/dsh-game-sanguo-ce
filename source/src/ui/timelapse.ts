import { CITY_DEFS, FACTION_DEFS, ROADS } from '../content'
import { cityRank } from '../content/city-ranks'
import type { TerritorySnapshot } from '../core'
import { overviewTerrain, roadRoute, WIDTH, HEIGHT, xy } from './cartography'

const colors = new Map(FACTION_DEFS.map(f => [f.id, f.color]))
const groups = [['魏','#31539A'],['蜀','#9E3936'],['吴','#39735B'],['诸侯','#987141'],['白城','#ded5b9']] as const
function counts(frame: TerritorySnapshot) {
  const totals = [0,0,0,0,0]
  for (const owner of Object.values(frame.owners)) totals[owner === 'wei' ? 0 : owner === 'shu' ? 1 : owner === 'wu' ? 2 : owner ? 3 : 4]++
  return totals
}

const roads = new Path2D()
for (const [a, b] of ROADS) {
  const route = roadRoute(a, b)
  roads.moveTo(...route[0])
  for (let i = 1; i < route.length; i++) roads.lineTo(...route[i])
}

export function paintTimelapse(canvas: HTMLCanvasElement, frame: TerritorySnapshot, pulse: number) {
  const w = Math.round(canvas.clientWidth * devicePixelRatio), h = Math.round(canvas.clientHeight * devicePixelRatio)
  if (!w || !h) return
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h }
  const ctx = canvas.getContext('2d')!
  ctx.setTransform(w / WIDTH, 0, 0, h / HEIGHT, 0, 0)
  ctx.drawImage(overviewTerrain().canvas, 0, 0, WIDTH, HEIGHT)
  ctx.strokeStyle = '#58452b88'; ctx.lineWidth = 2; ctx.stroke(roads)
  for (const city of CITY_DEFS) {
    const [x,y] = xy(city), owner = frame.owners[city.id]
    const radius = 13 - cityRank(city.id) * 2
    const captured = frame.captures?.some(c => c.cityId === city.id)
    if (captured) {
      ctx.beginPath(); ctx.arc(x,y,radius + 6 + pulse * 22,0,Math.PI*2)
      ctx.strokeStyle = '#fff09a'; ctx.lineWidth = 4; ctx.globalAlpha = 1 - pulse * .8; ctx.stroke(); ctx.globalAlpha = 1
    }
    ctx.beginPath(); ctx.arc(x,y,radius,0,Math.PI*2)
    ctx.fillStyle = owner ? colors.get(owner)! : '#dfd5b8'; ctx.fill()
    ctx.lineWidth = captured ? 4 : 2; ctx.strokeStyle = captured ? '#ffeb87' : '#fff2ce'; ctx.stroke()
    if (captured || cityRank(city.id) === 1) {
      ctx.font = (captured ? 'bold 26px' : '20px') + ' serif'; ctx.textAlign = 'center'
      ctx.strokeStyle = '#403623'; ctx.lineWidth = 4; ctx.strokeText(city.id,x,y-15)
      ctx.fillStyle = captured ? '#ffe783' : '#fff0ce'; ctx.fillText(city.id,x,y-15)
    }
  }
  let x = 0
  const barHeight = 14
  counts(frame).forEach((count, i) => {
    if (!count) return
    const width = WIDTH * count / CITY_DEFS.length
    ctx.fillStyle = groups[i][1]
    ctx.fillRect(x, HEIGHT - barHeight, width, barHeight)
    if (x > 0) {
      ctx.fillStyle = '#30251a'
      ctx.fillRect(x, HEIGHT - barHeight, 1, barHeight)
    }
    x += width
  })
}

export function timelapseMarkup() {
  return `<section class="realm-replay"><h4>天下版图演变</h4><canvas aria-label="三十六城归属与当月易主城池"></canvas>
  <div class="realm-date"></div><p class="realm-event"></p><input type="range" aria-label="版图时间轴" min="0" value="0">
  <div class="realm-controls"><button data-step="-1">上月</button><button data-play>播放</button><button data-step="1">下月</button>
  <select aria-label="回放倍速"><option value="1">1×</option><option value="2">2×</option><option value="4">4×</option></select></div></section>`
}
export function connectTimelapse(el: HTMLElement, frames: TerritorySnapshot[]) {
  const canvas = el.querySelector('canvas')!, range = el.querySelector('input')!, play = el.querySelector<HTMLButtonElement>('[data-play]')!
  const speed = el.querySelector('select')!, steps = el.querySelectorAll<HTMLButtonElement>('[data-step]')
  const date = el.querySelector('.realm-date')!, event = el.querySelector('.realm-event')!
  let index = 0, raf = 0, elapsed = 0, previous = 0, playing = false
  range.max = String(frames.length-1)
  function refresh() {
    const frame = frames[index]
    date.textContent = `${frame.year} 年 ${frame.monthOfYear} 月 · ${index ? '第 '+frame.month+' 回合' : '开局'}`
    const territory = counts(frame).map((n,i) => n ? groups[i][0]+n+'城' : '').filter(Boolean).join(' ／ ')
    event.textContent = [territory, frame.milestone].filter(Boolean).join(' · ')
    range.value = String(index)
    steps[0].disabled = !index; steps[1].disabled = index === frames.length-1
    play.textContent = playing ? '暂停' : index === frames.length-1 ? '重播' : '播放'
    play.disabled = frames.length < 2
    paintTimelapse(canvas,frame,0)
  }
  function stop() { cancelAnimationFrame(raf); playing = false; previous = 0 }
  function tick(now: number) {
    if (!playing) return
    elapsed += previous ? (now-previous)*Number(speed.value) : 0
    previous = now
    if (elapsed >= 450) {
      index = Math.min(frames.length-1,index+Math.floor(elapsed/450)); elapsed %= 450
      if (index === frames.length-1) stop()
      refresh()
    } else if (frames[index].captures?.length) paintTimelapse(canvas,frames[index],elapsed/450)
    if (playing) raf = requestAnimationFrame(tick)
  }
  range.oninput = () => { stop(); index = Number(range.value); elapsed = 0; refresh() }
  steps.forEach(b => b.onclick = () => { stop(); index += Number(b.dataset.step); elapsed = 0; refresh() })
  play.onclick = () => {
    if (playing) stop()
    else { if (index === frames.length-1) { index = 0; elapsed = 0 }; playing = true; raf = requestAnimationFrame(tick) }
    refresh()
  }
  const observer = new ResizeObserver(refresh)
  observer.observe(canvas); refresh()
  return () => { stop(); observer.disconnect() }
}
