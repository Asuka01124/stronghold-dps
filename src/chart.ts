import type { Point, Result } from './calculator'

type Layout = { width: number; height: number; left: number; top: number; right: number; bottom: number }
const number = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 0 })

function compact(value: number): string {
  if (value >= 10000) return `${+(value / 10000).toFixed(1)}万`
  return number.format(value)
}

function niceCeiling(value: number): number {
  if (value <= 0) return 100
  const unit = 10 ** Math.floor(Math.log10(value / 3))
  const step = [1, 2, 2.5, 5, 10].find(n => n * unit * 3 >= value) ?? 10
  return step * unit * 3
}

function atTime(points: Point[], time: number): number {
  let low = 0
  let high = points.length - 1
  while (low < high) {
    const mid = Math.ceil((low + high) / 2)
    if (points[mid].time <= time) low = mid
    else high = mid - 1
  }
  return points[low].total
}

export function mountChart(canvas: HTMLCanvasElement, tooltip: HTMLElement) {
  let results: Result[] = []
  let layout: Layout | null = null
  let hover: number | null = null
  const duration = () => Math.max(1, ...results.map(result => result.window))

  function draw() {
    const ctx = canvas.getContext('2d')
    const width = canvas.clientWidth
    const height = canvas.clientHeight
    if (!ctx || width < 1 || height < 1) return
    const dpi = Math.min(devicePixelRatio || 1, 2)
    canvas.width = Math.round(width * dpi)
    canvas.height = Math.round(height * dpi)
    ctx.scale(dpi, dpi)
    const left = 45, top = 9, right = width - 9, bottom = height - 27
    layout = { width, height, left, top, right, bottom }
    const maxTime = duration()
    const ceiling = niceCeiling(Math.max(0, ...results.map(result => result.total)))
    const x = (t: number) => left + (right - left) * t / maxTime
    const y = (v: number) => bottom - (bottom - top) * v / ceiling

    ctx.font = '12px system-ui, sans-serif'
    ctx.fillStyle = '#646b74'
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'right'
    for (let n = 0; n <= 3; n += 1) {
      const value = ceiling * n / 3
      const py = y(value)
      ctx.strokeStyle = '#e4e6e2'
      ctx.beginPath()
      ctx.moveTo(left, py)
      ctx.lineTo(right, py)
      if (n === 0) ctx.stroke()
      ctx.fillText(compact(value), left - 9, py)
    }
    ctx.fillStyle = '#646b74'
    for (let t = 0; t <= maxTime; t += 5) {
      ctx.textAlign = t === 0 ? 'left' : t === maxTime ? 'right' : 'center'
      ctx.fillText(`${t}s`, x(t), bottom + 15)
    }

    const drawLine = (series: Point[]) => {
      ctx.moveTo(x(0), y(0))
      let previous = series[0]
      for (const point of series.slice(1)) {
        ctx.lineTo(x(point.time), y(previous.total))
        ctx.lineTo(x(point.time), y(point.total))
        previous = point
      }
    }

    results.forEach((result, index) => {
      if (index === 0) {
        const fill = ctx.createLinearGradient(0, top, 0, bottom)
        fill.addColorStop(0, 'rgba(56, 129, 197, .09)')
        fill.addColorStop(1, 'rgba(36, 112, 229, .015)')
        ctx.beginPath()
        drawLine(result.points)
        ctx.lineTo(x(result.window), y(0))
        ctx.closePath()
        ctx.fillStyle = fill
        ctx.fill()
      }
      ctx.beginPath()
      drawLine(result.points)
      ctx.strokeStyle = index === 0 ? '#3881c5' : '#292b30'
      ctx.lineWidth = index === 0 ? 2 : 1.6
      ctx.setLineDash(index === 0 ? [] : [4, 3])
      ctx.stroke()
      ctx.setLineDash([])
    })

    if (hover !== null) {
      const px = x(hover)
      ctx.beginPath()
      ctx.moveTo(px, top)
      ctx.lineTo(px, bottom)
      ctx.strokeStyle = '#a4b8d6'
      ctx.lineWidth = 1
      ctx.stroke()
    }
  }

  new ResizeObserver(draw).observe(canvas)
  canvas.addEventListener('pointermove', event => {
    if (!layout || !results.length) return
    const rect = canvas.getBoundingClientRect()
    const ratio = (event.clientX - rect.left - layout.left) / (layout.right - layout.left)
    if (ratio < 0 || ratio > 1 || event.offsetY > layout.bottom + 4) {
      clear()
      return
    }
    hover = Math.round(ratio * duration() * 20) / 20
    tooltip.textContent = [`${hover.toFixed(2)}s`, ...results.map((result, i) =>
      `${results.length > 1 ? (i === 0 ? 'A ' : 'B ') : ''}${number.format(atTime(result.points, hover ?? 0))}`,
    )].join(' · ')
    tooltip.hidden = false
    tooltip.style.left = `${Math.max(6, Math.min(event.offsetX + 10, layout.width - tooltip.offsetWidth - 6))}px`
    draw()
  })

  function clear() {
    if (hover === null) return
    hover = null
    tooltip.hidden = true
    draw()
  }

  canvas.addEventListener('pointerleave', clear)
  return (next: Result[]) => {
    results = next
    draw()
  }
}
