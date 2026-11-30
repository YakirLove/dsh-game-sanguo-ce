import { HEIGHT, WIDTH } from './cartography'
import { mapSurround, paintMapOverview } from './map'
import type { GameState } from '../core'

export const mapScales = [
  { name: '全图', scale: 1, detail: 'atlas' },
  { name: '州域', scale: 1.26, detail: 'atlas' },
  { name: '郡域', scale: 1.85, detail: 'region' },
  { name: '城郊', scale: 2.65, detail: 'near' },
] as const
export const regionalLevel = 2
type Point = { x: number; y: number }
export type WorldView = { level: number; center: Point }
export const cityViewpoint = (city: Point, level = regionalLevel): WorldView =>
  ({ level, center: { x: city.x / 100, y: city.y / 100 } })

const clamp = (n: number) => Math.max(0, Math.min(1, n))

export function connectWorldCamera(viewport: HTMLElement, view: WorldView, game: GameState, changeView: (next: WorldView) => void) {
  const frame = viewport.closest<HTMLElement>('.map-frame')!
  const plane = viewport.querySelector<HTMLElement>('.map-plane')!
  const navigator = frame.querySelector<HTMLButtonElement>('.atlas-overview-map')!
  const miniMap = navigator.querySelector('canvas')!
  const outline = navigator.querySelector<HTMLElement>('.atlas-view-window')!
  const fit = view.level === 0
  const events = new AbortController()
  let viewportWidth = 0, viewportHeight = 0
  let worldWidth = 0, worldHeight = 0
  let padX = 0, padY = 0
  let pinch: { startDistance: number; anchor: Point; start: Point; midpoint: Point; ratio: number } | undefined
  const aspect = WIDTH / HEIGHT
  const widthFor = (level: number) => Math.round(level === 0 ? Math.min(viewportWidth, viewportHeight * aspect) :
    Math.max(viewportWidth, viewportHeight * aspect, 455) * mapScales[level].scale)

  const surround = mapSurround()
  surround.classList.add('map-borderlands')
  surround.setAttribute('aria-hidden', 'true')
  plane.prepend(surround)
  paintMapOverview(miniMap, game)

  function markVisible(x: number, y: number, width: number, height: number) {
    const left = clamp(x), top = clamp(y)
    outline.style.left = left * 100 + '%'
    outline.style.top = top * 100 + '%'
    outline.style.width = (clamp(x + width) - left) * 100 + '%'
    outline.style.height = (clamp(y + height) - top) * 100 + '%'
  }
  function updateOutline() {
    markVisible((viewport.scrollLeft - padX) / worldWidth, (viewport.scrollTop - padY) / worldHeight,
      viewportWidth / worldWidth, viewportHeight / worldHeight)
  }
  function remember() {
    if (!worldWidth || !worldHeight || pinch) return
    if (!fit) view.center = {
      x: clamp((viewport.scrollLeft + viewportWidth / 2 - padX) / worldWidth),
      y: clamp((viewport.scrollTop + viewportHeight / 2 - padY) / worldHeight),
    }
    updateOutline()
  }
  function panTo(point: Point) {
    viewport.scrollTo(padX + point.x * worldWidth - viewportWidth / 2, padY + point.y * worldHeight - viewportHeight / 2)
    remember()
  }
  function resizeMap() {
    const width = viewport.clientWidth, height = viewport.clientHeight
    if (!width || !height || viewportWidth === width && viewportHeight === height) return
    viewportWidth = width
    viewportHeight = height
    worldWidth = widthFor(view.level)
    worldHeight = Math.round(worldWidth / aspect)
    // The extra painted terrain lets even a coastal or border city sit at the centre.
    padX = fit ? (width - worldWidth) / 2 : width / 2
    padY = fit ? (height - worldHeight) / 2 : height / 2
    plane.style.setProperty('--world-width', worldWidth + 'px')
    plane.style.setProperty('--world-height', worldHeight + 'px')
    plane.style.setProperty('--pad-x', padX + 'px')
    plane.style.setProperty('--pad-y', padY + 'px')
    if (fit) updateOutline()
    else panTo(view.center)
  }
  function pointAt(e: MouseEvent): Point {
    const bounds = miniMap.getBoundingClientRect()
    return { x: clamp((e.clientX - bounds.left) / bounds.width), y: clamp((e.clientY - bounds.top) / bounds.height) }
  }
  function navigate(point: Point) {
    if (fit) changeView({level: regionalLevel, center: point})
    else panTo(point)
  }
  navigator.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0) return
    navigator.setPointerCapture(e.pointerId)
    if (!fit) panTo(pointAt(e))
  }, { signal: events.signal })
  navigator.addEventListener('pointermove', e => {
    if (!fit && navigator.hasPointerCapture(e.pointerId)) panTo(pointAt(e))
  }, { signal: events.signal })
  navigator.addEventListener('pointerup', e => {
    if (!navigator.hasPointerCapture(e.pointerId)) return
    navigator.releasePointerCapture(e.pointerId)
    if (!fit) panTo(pointAt(e))
  }, { signal: events.signal })
  navigator.addEventListener('click', e => {
    // On touch screens the native click follows pointerup. Keep the overview mounted
    // until that click, or it can land on a city underneath the resized map.
    if (fit) navigate(e.detail ? pointAt(e) : view.center)
  }, { signal: events.signal })
  navigator.addEventListener('keydown', e => {
    const moves: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
    const direction = moves[e.key]
    if (!direction) return
    e.preventDefault()
    navigate({ x: clamp(view.center.x + direction[0] * .08), y: clamp(view.center.y + direction[1] * .08) })
  }, { signal: events.signal })

  function fingers(touches: TouchList) {
    const [a, b] = touches
    const bounds = viewport.getBoundingClientRect()
    return { distance: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
      midpoint: { x: (a.clientX + b.clientX) / 2 - bounds.left, y: (a.clientY + b.clientY) / 2 - bounds.top } }
  }
  const touchOptions = { passive: false, signal: events.signal }
  viewport.addEventListener('touchstart', e => {
    if (pinch || e.touches.length !== 2 || ![...e.touches].every(touch => viewport.contains(touch.target as Node))) return
    const { midpoint, distance } = fingers(e.touches)
    if (!distance) return
    e.preventDefault()
    const anchor = { x: (viewport.scrollLeft - padX + midpoint.x) / worldWidth,
      y: (viewport.scrollTop - padY + midpoint.y) / worldHeight }
    pinch = { startDistance: distance, anchor, start: midpoint, midpoint, ratio: 1 }
    plane.style.transformOrigin = `${padX + anchor.x * worldWidth}px ${padY + anchor.y * worldHeight}px`
  }, touchOptions)
  viewport.addEventListener('touchmove', e => {
    if (!pinch) return
    e.preventDefault()
    if (e.touches.length !== 2) return
    const { midpoint, distance } = fingers(e.touches)
    pinch.ratio = distance / pinch.startDistance
    pinch.midpoint = midpoint
    const preview = Math.max(fit ? 1 : .72, Math.min(view.level === mapScales.length - 1 ? 1 : 1.65, pinch.ratio))
    plane.style.transform = `translate(${midpoint.x - pinch.start.x}px, ${midpoint.y - pinch.start.y}px) scale(${preview})`
    const width = worldWidth * preview, height = worldHeight * preview
    markVisible(pinch.anchor.x - midpoint.x / width, pinch.anchor.y - midpoint.y / height, viewportWidth / width, viewportHeight / height)
  }, touchOptions)
  function finishPinch(e: TouchEvent) {
    if (!pinch) return
    if (e.cancelable) e.preventDefault()
    if (e.touches.length && e.type !== 'touchcancel') return
    const { ratio, anchor, midpoint } = pinch
    pinch = undefined
    plane.style.removeProperty('transform')
    plane.style.removeProperty('transform-origin')
    const steps = Math.round(Math.log(Math.max(.1, ratio)) / Math.log(1.5))
    const level = Math.max(0, Math.min(mapScales.length - 1, view.level + steps))
    if (e.type === 'touchcancel' || level === view.level) { updateOutline(); return }
    const width = widthFor(level)
    changeView({ level, center: { x: clamp(anchor.x + (viewportWidth / 2 - midpoint.x) / width),
      y: clamp(anchor.y + (viewportHeight / 2 - midpoint.y) / (width / aspect)) } })
  }
  viewport.addEventListener('touchend', finishPinch, touchOptions)
  viewport.addEventListener('touchcancel', finishPinch, touchOptions)

  resizeMap()
  viewport.addEventListener('scroll', remember, { passive: true, signal: events.signal })
  const resize = new ResizeObserver(resizeMap)
  resize.observe(viewport)
  return {
    remember,
    disconnect() {
      resize.disconnect()
      events.abort()
    },
  }
}
