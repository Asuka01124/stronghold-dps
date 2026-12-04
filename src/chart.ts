import { bossFps, type Point, type Result } from './calculator'
import { interpolate, type ResultTransition } from './result-motion'

type Layout = { left: number; right: number; bottom: number }
export type ChartLine = { id: number; label: string; color: string; dash: number[]; highlighted: boolean; result: Result }
type Series = Omit<ChartLine, 'result'> & { window: number; fractions: Point[] }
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

function pointIndex(points: Point[], time: number): number {
  let low = 0
  let high = points.length - 1
  while (low < high) {
    const mid = Math.ceil((low + high) / 2)
    if (points[mid].time <= time) low = mid
    else high = mid - 1
  }
  return low
}

function atTime(points: Point[], time: number): number {
  return points[pointIndex(points, time)].total
}

function lineAt(points: Point[], fraction: number, stepped: boolean) {
  const index = pointIndex(points, fraction)
  const start = points[index], end = points[index + 1]
  return stepped || !end || fraction <= start.time ? start.total
    : interpolate(start.total, end.total, (fraction - start.time) / (end.time - start.time))
}

function alignPoints(from: Point[], to: Point[], stepped: boolean) {
  const times = [...new Set([...from.map(point => point.time), ...to.map(point => point.time)])].sort((a, b) => a - b)
  const points = times.map(time => {
    const total = lineAt(from, time, stepped)
    return { time, total, from: total, to: lineAt(to, time, stepped) }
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
  const stepped = mode === 'damage'
  let displayedSeries: Series[] = []
  let layout: Layout | null = null
  let hover: number | null = null
  let displayedDuration = 1
  let displayedCeiling = niceCeiling(0)
  let axisTransition: { fromLeft: number; ceiling: number; progress: number } | undefined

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
    if (!displayedSeries.length) {
      layout = null
      return
    }
    ctx.lineWidth = 1
    const { fontSize, fontFamily } = getComputedStyle(canvas)
    const labelSize = parseFloat(fontSize)
    ctx.font = `${fontSize} ${fontFamily}`
    const axisLabels = (maximum: number) => Array.from({ length: 4 }, (_, index) => compact(maximum * index / 3))
    const labels = axisLabels(displayedCeiling)
    const axisInset = (marks: string[]) => Math.ceil(Math.max(56, ...marks.map(label => ctx.measureText(label).width + 16)))
    const axis = axisTransition
    const left = axis ? interpolate(axis.fromLeft, axisInset(axisLabels(axis.ceiling)), axis.progress)
      : axisInset(labels)
    const top = Math.ceil(labelSize / 2) + 4, right = width - 12, bottom = height - labelSize - 15
    if (right <= left) return
    layout = { left, right, bottom }
    const x = (t: number) => left + (right - left) * t / displayedDuration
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
    const endLabel = `${number.format(displayedDuration)}s`
    const endLabelWidth = ctx.measureText(endLabel).width
    const labelY = bottom + labelSize + 3
    const minStep = displayedDuration / Math.max(1, Math.floor((right - left) / (labelSize * 3.5)))
    const tick = [1, 2, 5, 10, 15, 20, 30].find(step => step >= minStep) ?? Math.ceil(minStep)
    ctx.textAlign = 'left'
    ctx.fillText('0s', left, labelY)
    ctx.textAlign = 'center'
    for (let time = tick; time < displayedDuration; time += tick) {
      if (right - x(time) >= endLabelWidth + labelSize) ctx.fillText(`${time}s`, x(time), labelY)
    }
    ctx.textAlign = 'right'
    ctx.fillText(endLabel, right, labelY)

    const drawLine = (points: Point[], window: number) => {
      let previous = points[0]
      ctx.moveTo(x(previous.time * window), y(previous.total))
      for (let index = 1; index < points.length; index++) {
        const point = points[index]
        const px = x(point.time * window)
        if (stepped) ctx.lineTo(px, y(previous.total))
        ctx.lineTo(px, y(point.total))
        previous = point
      }
    }

    displayedSeries.forEach(({ fractions, window, color, dash, highlighted }) => {
      ctx.beginPath()
      drawLine(fractions, window)
      ctx.strokeStyle = color
      ctx.lineWidth = highlighted ? 2.5 : 1.7
      ctx.setLineDash(dash)
      ctx.stroke()
      ctx.setLineDash([])
    })

    if (hover !== null) {
      const time = Math.min(displayedDuration, hover)
      const values = displayedSeries.map(({ fractions, window, label }) => {
        const prefix = label ? `${label} ` : ''
        if (time > window) return `${prefix}—`
        const value = atTime(fractions, time / window)
        return prefix + (stepped ? integer.format(value) : `${number.format(value)} DPS`)
      })
      const content = [`${time.toFixed(2)}s`, ...values].join(' · ')
      if (tooltip.textContent !== content) tooltip.textContent = content
      const px = x(time)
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
    if (!layout || !displayedSeries.length || time === hover) return
    hover = time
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
    if (!layout || !displayedSeries.length) return
    const ratio = (event.offsetX - layout.left) / (layout.right - layout.left)
    if (ratio < 0 || ratio > 1 || event.offsetY > layout.bottom + 4) return clear()
    show(Math.min(displayedDuration, Math.round(ratio * displayedDuration * bossFps) / bossFps))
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
    const times: Record<string, number> = { ArrowLeft: time - 1, ArrowRight: time + 1, Home: 0, End: displayedDuration }
    if (!Object.hasOwn(times, event.key)) return
    event.preventDefault()
    show(Math.min(displayedDuration, Math.max(0, times[event.key])))
    reading.textContent = tooltip.textContent
  })
  return (next: ChartLine[], transition?: ResultTransition) => {
    const series = next.map(({ result, ...line }) => ({
      ...line,
      window: result.window,
      fractions: (stepped ? result.points : recentDps(result)).map(({ time, total }) => ({
        time: Math.min(1, time / result.window), total,
      })),
    }))
    const duration = Math.max(1, ...series.map(item => item.window))
    const ceiling = niceCeiling(Math.max(0, ...series.flatMap(item => item.fractions.map(point => point.total))))
    const finish = () => {
      displayedSeries = series
      displayedCeiling = ceiling
      displayedDuration = duration
      axisTransition = undefined
      if (hover !== null) hover = Math.min(hover, duration)
      draw()
    }
    if (!transition || !series.length || series.length !== displayedSeries.length
      || series.some((line, index) => line.id !== displayedSeries[index].id)) {
      hover = null
      tooltip.hidden = true
      reading.textContent = ''
      finish()
      return
    }

    const fromSeries = displayedSeries
    const fromCeiling = displayedCeiling, fromDuration = displayedDuration
    const fromLeft = layout?.left
    const morphs = series.map(({ fractions, ...line }, index) => ({
      ...line, fractions: alignPoints(fromSeries[index].fractions, fractions, stepped),
    }))
    if (fromCeiling === ceiling && morphs.every(({ window, fractions }, index) =>
      window === fromSeries[index].window && fractions.every(point => point.from === point.to))) {
      finish()
      return
    }
    transition.push(progress => {
      if (progress === 1) return finish()
      if (progress > 0) {
        displayedSeries = morphs.map(({ window, fractions, ...line }, index) => {
          for (const point of fractions) point.total = interpolate(point.from, point.to, progress)
          return { ...line, window: interpolate(fromSeries[index].window, window, progress), fractions }
        })
      }
      displayedCeiling = interpolate(fromCeiling, ceiling, progress)
      displayedDuration = interpolate(fromDuration, duration, progress)
      axisTransition = fromLeft === undefined ? undefined : { fromLeft, ceiling, progress }
      draw()
    })
  }
}
