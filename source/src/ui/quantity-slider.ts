import { escape, num } from './view'

export interface QuantityRange {
  min: number
  max: number
}

export const withinRange = (value: number, range: QuantityRange) =>
  Math.max(range.min, Math.min(range.max, value))

export function quantitySlider(name: string, label: string, amount: number, range: QuantityRange, unit: string, dragStep: number) {
  const { min, max } = range
  const value = withinRange(amount, range)
  const id = 'quantity-' + name
  const fraction = max > min ? (value - min) / (max - min) : 0
  return `<div class="quantity-control">
    <div class="quantity-heading"><label for="${id}">${escape(label)}</label><output for="${id}" aria-live="off">${num(value)} ${unit}</output></div>
    <input id="${id}" name="${name}" type="range" min="${min}" max="${max}" step="1" value="${value}"
      data-quantity-unit="${unit}" data-drag-step="${dragStep}" aria-valuetext="${num(value)} ${unit}" style="--quantity-fill:${fraction * 100}%"${min === max ? ' disabled' : ''}>
    <div class="quantity-ends" aria-hidden="true"><span>${num(min)}</span><span>${num(max)}</span></div>
  </div>`
}

export function updateQuantitySlider(input: HTMLInputElement, amount: number, range?: QuantityRange) {
  const control = input.closest<HTMLElement>('.quantity-control')!
  if (range) {
    input.min = String(range.min)
    input.max = String(range.max)
    input.disabled = range.min === range.max
    control.querySelector('.quantity-ends span')!.textContent = num(range.min)
    control.querySelector('.quantity-ends span:last-child')!.textContent = num(range.max)
  }
  input.value = String(amount)
  const value = input.valueAsNumber, min = Number(input.min), max = Number(input.max)
  const text = `${num(value)} ${input.dataset.quantityUnit}`
  input.style.setProperty('--quantity-fill', (max > min ? 100 * (value - min) / (max - min) : 0) + '%')
  input.setAttribute('aria-valuetext', text)
  control.querySelector('output')!.textContent = text
}

export function chosenQuantity(input: HTMLInputElement, dragging: boolean) {
  const value = input.valueAsNumber
  const range = { min: Number(input.min), max: Number(input.max) }
  if (!dragging || value === range.min || value === range.max) return value
  const step = Math.min(Number(input.dataset.dragStep), 10 ** Math.max(0, Math.floor(Math.log10((range.max - range.min) / 8))))
  return withinRange(Math.round(value / step) * step, range)
}
