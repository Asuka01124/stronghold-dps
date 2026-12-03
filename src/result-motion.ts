export function interpolate(from: number, to: number, progress: number): number {
  return from + (to - from) * progress
}

export function easeOutTransition(duration: number, render: (progress: number) => void): () => void {
  let started: number | undefined
  let frame = requestAnimationFrame(tick)

  function tick(now: number) {
    started ??= now
    const progress = Math.min(1, (now - started) / duration)
    render(1 - (1 - progress) ** 2)
    if (progress < 1) frame = requestAnimationFrame(tick)
  }

  return () => cancelAnimationFrame(frame)
}
