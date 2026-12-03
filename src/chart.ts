import { bossFps, type Point, type Result } from './calculator'
import { easeOutTransition, interpolate } from './result-motion'

type Layout = { left: number; right: number; bottom: number }
type Series = { window: number; points: Point[] }
const integer = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 0 })
const number = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 })

function compact(value: number): string {
  if (value >= 100000000) return `${+(value / 100000000).toFixed(1)}亿`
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

function alignPoints(from: Point[], to: Point[], stepped: boolean) {
  const times = [...new Set([...from.map(point => point.time), ...to.map(point => point.time)])].sort((a, b) => a - b)
  const points = times.map(time => {
    const total = atTime(from, time)
    return { time, total, from: total, to: atTime(to, time) }
  })
  // 累计伤害可能在 0 秒有垂直跳变，保留跳变前的起点。
  if (stepped && times[0] === 0) {
    points.unshift({ time: 0, total: from[0].total, from: from[0].total, to: to[0].total })
  }
  return points
}

function recentDps({ points, window }: Result): Point[] {
  const lastFrame = Math.round(window * bossFps)
  // 用帧序号计算一秒前的时间，确保恰好离开窗口的命中被扣除。
  const samples = Array.from({ length: lastFrame + 1 }, (_, frame) =>
    atTime(points, frame / bossFps) - atTime(points, (frame - bossFps) / bossFps))
  // 对最近一秒的 DPS 取短时平均，减小单次命中进出窗口造成的锯齿。
  const smoothingFrames = Math.max(1, Math.round(0.75 * bossFps))
  let sum = 0
  return samples.map((value, frame) => {
    sum += value - (samples[frame - smoothingFrames] ?? 0)
    return { time: frame / bossFps, total: sum / Math.min(frame + 1, smoothingFrames) }
  })
}

export function mountChart(canvas: HTMLCanvasElement, tooltip: HTMLElement, reading: HTMLElement, mode: 'damage' | 'dps') {
  let series: Series[] = []
  let displayedSeries: Series[] = []
  let layout: Layout | null = null
  let hover: number | null = null
  let duration = 1
  let ceiling = niceCeiling(0)
  let displayedCeiling = ceiling
  let cancelTransition: (() => void) | undefined

  function finishTransition() {
    cancelTransition?.()
    cancelTransition = undefined
    displayedSeries = series
    displayedCeiling = ceiling
  }

  function draw() {
    const ctx = canvas.getContext('2d')
    const width = canvas.clientWidth
    const height = canvas.clientHeight
    if (!ctx || width < 1 || height < 1) return
    const dpi = Math.min(devicePixelRatio || 1, 2)
    const bufferWidth = Math.round(width * dpi), bufferHeight = Math.round(height * dpi)
    if (canvas.width !== bufferWidth) canvas.width = bufferWidth
    if (canvas.height !== bufferHeight) canvas.height = bufferHeight
    ctx.setTransform(dpi, 0, 0, dpi, 0, 0)
    ctx.clearRect(0, 0, width, height)
    ctx.lineWidth = 1
    const { fontSize, fontFamily } = getComputedStyle(canvas)
    const labelSize = parseFloat(fontSize)
    ctx.font = `${fontSize} ${fontFamily}`
    const labels = Array.from({ length: 4 }, (_, index) => compact(displayedCeiling * index / 3))
    const left = Math.ceil(Math.max(56, ...labels.map(label => ctx.measureText(label).width + 16)))
    const top = Math.ceil(labelSize / 2) + 4, right = width - 12, bottom = height - labelSize - 15
    if (right <= left) return
    layout = { left, right, bottom }
    const x = (t: number) => left + (right - left) * t / duration
    const y = (v: number) => bottom - (bottom - top) * v / displayedCeiling

    ctx.fillStyle = '#737373'
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'right'
    labels.forEach((label, index) => {
      const py = y(displayedCeiling * index / 3)
      ctx.strokeStyle = '#e4e6e2'
      ctx.beginPath()
      ctx.moveTo(left, py)
      ctx.lineTo(right, py)
      if (index === 0 || mode === 'dps') ctx.stroke()
      ctx.fillText(label, left - 9, py)
    })
    const endLabel = `${number.format(duration)}s`
    const endLabelWidth = ctx.measureText(endLabel).width
    const labelY = bottom + labelSize + 3
    const minStep = duration / Math.max(1, Math.floor((right - left) / (labelSize * 3.5)))
    const tick = [1, 2, 5, 10, 15, 20, 30].find(step => step >= minStep) ?? Math.ceil(minStep)
    ctx.textAlign = 'left'
    ctx.fillText('0s', left, labelY)
    ctx.textAlign = 'center'
    for (let time = tick; time < duration; time += tick) {
      if (right - x(time) >= endLabelWidth + labelSize) ctx.fillText(`${time}s`, x(time), labelY)
    }
    ctx.textAlign = 'right'
    ctx.fillText(endLabel, right, labelY)

    const drawLine = (points: Point[]) => {
      let previous = points[0]
      ctx.moveTo(x(previous.time), y(previous.total))
      for (let index = 1; index < points.length; index++) {
        const point = points[index]
        if (mode === 'damage') ctx.lineTo(x(point.time), y(previous.total))
        ctx.lineTo(x(point.time), y(point.total))
        previous = point
      }
    }

    displayedSeries.forEach(({ points }, index) => {
      ctx.beginPath()
      drawLine(points)
      ctx.strokeStyle = index === 0 ? '#494949' : '#949494'
      ctx.lineWidth = index === 0 ? 2 : 1.6
      ctx.setLineDash(index === 0 ? [] : [4, 3])
      ctx.stroke()
      ctx.setLineDash([])
    })

    if (hover !== null) {
      const px = x(hover)
      tooltip.style.left = `${Math.max(6, Math.min(px + 10, width - tooltip.offsetWidth - 6))}px`
      ctx.beginPath()
      ctx.moveTo(px, top)
      ctx.lineTo(px, bottom)
      ctx.strokeStyle = '#aaa'
      ctx.lineWidth = 1
      ctx.stroke()
    }
  }

  function show(time: number) {
    if (!layout || !series.length || time === hover) return
    finishTransition()
    hover = time
    const values = series.map(({ points, window }, index) => {
      const prefix = series.length > 1 ? `${index === 0 ? 'A' : 'B'} ` : ''
      if (mode === 'dps' && time > window) return `${prefix}—`
      const value = atTime(points, time)
      return prefix + (mode === 'dps' ? `${number.format(value)} DPS` : integer.format(value))
    })
    tooltip.textContent = [`${time.toFixed(2)}s`, ...values].join(' · ')
    tooltip.hidden = false
    draw()
  }

  function clear() {
    if (hover === null) return
    hover = null
    tooltip.hidden = true
    reading.textContent = ''
    draw()
  }

  function pointAt(event: PointerEvent) {
    if (!layout || !series.length) return
    const ratio = (event.offsetX - layout.left) / (layout.right - layout.left)
    if (ratio < 0 || ratio > 1 || event.offsetY > layout.bottom + 4) return clear()
    show(Math.min(duration, Math.round(ratio * duration * bossFps) / bossFps))
  }

  new ResizeObserver(draw).observe(canvas)
  canvas.addEventListener('pointermove', pointAt)
  canvas.addEventListener('pointerdown', pointAt)
  canvas.addEventListener('pointerleave', event => {
    if (event.pointerType !== 'touch') clear()
  })
  canvas.addEventListener('blur', clear)
  canvas.addEventListener('keydown', event => {
    if (event.key === 'Escape') return clear()
    const time = hover ?? 0
    const times: Record<string, number> = { ArrowLeft: time - 1, ArrowRight: time + 1, Home: 0, End: duration }
    if (!Object.hasOwn(times, event.key)) return
    event.preventDefault()
    show(Math.min(duration, Math.max(0, times[event.key])))
    reading.textContent = tooltip.textContent
  })
  return (next: Result[], animate = false) => {
    cancelTransition?.()
    cancelTransition = undefined
    series = next.map(result => ({ window: result.window, points: mode === 'dps' ? recentDps(result) : result.points }))
    duration = Math.max(1, ...series.map(item => item.window))
    ceiling = niceCeiling(Math.max(0, ...series.flatMap(item => item.points.map(point => point.total))))
    hover = null
    tooltip.hidden = true
    reading.textContent = ''
    if (animate && series.length > 0 && series.length === displayedSeries.length &&
        series.every((item, index) => item.window === displayedSeries[index].window)) {
      const morph = series.map(({ window, points }, index) => ({
        window, points: alignPoints(displayedSeries[index].points, points, mode === 'damage'),
      }))
      const fromCeiling = displayedCeiling
      if (fromCeiling !== ceiling || morph.some(({ points }) => points.some(point => point.from !== point.to))) {
        cancelTransition = easeOutTransition(260, progress => {
          if (progress === 1) finishTransition()
          else {
            for (const { points } of morph) {
              for (const point of points) point.total = interpolate(point.from, point.to, progress)
            }
            displayedSeries = morph
            displayedCeiling = interpolate(fromCeiling, ceiling, progress)
          }
          draw()
        })
        return
      }
    }
    finishTransition()
    draw()
  }
}
