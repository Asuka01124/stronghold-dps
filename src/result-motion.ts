export type ResultTransition = ((progress: number) => void)[]
export const resultTransitionDuration = 240

export function interpolate(from: number, to: number, progress: number): number {
  return progress === 1 ? to : from + (to - from) * progress
}

const displayedNumbers = new WeakMap<HTMLElement, number>()

export function stageNumber(
  element: HTMLElement, value: number, format: (value: number) => string, transition?: ResultTransition, initial?: number,
) {
  const previous = displayedNumbers.get(element) ?? initial
  const show = (current: number) => {
    displayedNumbers.set(element, current)
    const text = format(current)
    if (element.textContent !== text) element.textContent = text
  }
  if (transition && previous !== undefined && previous !== value) {
    transition.push(progress => show(interpolate(previous, value, progress)))
  }
  show(value)
}

export function clearNumber(element: HTMLElement, text: string) {
  displayedNumbers.delete(element)
  element.textContent = text
}

export function easeOutTransition(duration: number, render: (progress: number) => void): () => void {
  const started = performance.now()
  let frame = requestAnimationFrame(tick)

  function tick(now: number) {
    const progress = Math.max(0, Math.min(1, (now - started) / duration))
    render(1 - (1 - progress) ** 2)
    if (progress < 1) frame = requestAnimationFrame(tick)
  }

  return () => cancelAnimationFrame(frame)
}
