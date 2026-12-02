import bondShapes from './data/ocr/bond-shapes.json'

type Point = { x: number; y: number }
type Frame = { width: number; height: number; data: Uint8ClampedArray }
export type ScreenshotCard = {
  slot: number
  origin: Point
  tier?: number
  elite?: boolean
  match?: { id: string; index: number }
}
export type ScreenshotBond = { id: string | null; stacks: number | null; icon: string }
export type ScreenshotReport = { cards: ScreenshotCard[]; bonds: ScreenshotBond[]; frame: CanvasRenderingContext2D; rings: Point[] }

// 森空岛战绩图以同一组横向间距排版。纵向位置由盟约圆环定位。
const layoutWidth = 610
const columns = [77, 168, 259, 351, 442, 533]
const angles = Array.from({ length: 32 }, (_, i) => [Math.cos(i * Math.PI / 16), Math.sin(i * Math.PI / 16)])
const circleSamples = angles.map(([x, y]) => ({
  ring: [32, 33, 34, 35, 36, 37].map(radius => [Math.round(radius * x), Math.round(radius * y)]),
  outside: [Math.round(42 * x), Math.round(42 * y)],
}))
const shapeSize = 28
const shapes = Object.entries(bondShapes).map(([id, shape]) => ({
  id, alpha: Float32Array.from(shape, char => Number.parseInt(char, 16) / 15),
}))

function canvas(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas.getContext('2d', { willReadFrequently: true })!
}

function locateRings({ data, width, height }: Frame): Point[] {
  const teal = new Uint8Array(width * height)
  for (let i = 0; i < teal.length; i++) {
    const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2]
    teal[i] = Number(g >= 110 && g - r >= 38 && b - r >= 24)
  }
  const rows: { y: number; score: number; rings: Point[] }[] = []
  for (let y = 44; y < height - 47; y += 2) {
    const rings: Point[] = []
    let score = 0
    for (const x of columns) {
      const base = y * width + x
      if (!teal[base - 33] && !teal[base + 33] && !teal[base - 35] && !teal[base + 35]) continue
      const sectors = [0, 0, 0, 0]
      let beyond = 0
      circleSamples.forEach(({ ring, outside: [dx, dy] }, index) => {
        if (ring.some(([rx, ry]) => teal[base + ry * width + rx])) sectors[Math.floor(index / 8)]++
        beyond += teal[base + dy * width + dx]
      })
      const strength = (sectors.reduce((a, b) => a + b, 0) - .52 * beyond) / angles.length
      if (strength > .43 && sectors.every(count => count >= 2)) {
        rings.push({ x, y })
        score += strength
      }
    }
    if (rings.length) rows.push({ y, score, rings })
  }
  const peak = rows.reduce<(typeof rows)[number] | null>((best, row) => !best || row.score > best.score ? row : best, null)
  if (!peak || peak.score < .66) return []
  const adjacent = (y: number) => rows.filter(row => Math.abs(row.y - y) <= 7 && row.score >= .63)
    .sort((a, b) => b.score - a.score)[0]
  const previous = adjacent(peak.y - 104)
  const result = [...previous?.rings ?? [], ...peak.rings]
  for (let y = peak.y + 104; y < height; y += 104) {
    const next = adjacent(y)
    if (!next) break
    result.push(...next.rings)
  }
  return result
}

function matchBond({ data, width }: Frame, { x, y }: Point) {
  const best = new Float32Array(shapes.length)
  for (const span of [54, 60, 66]) {
    for (const dx of [-2, 0, 2]) {
      for (const dy of [-2, 0, 2]) {
        const mask = new Int8Array(shapeSize * shapeSize)
        let ink = 0
        for (let i = 0; i < mask.length; i++) {
          const sx = Math.round((i % shapeSize + .5 - shapeSize / 2) * span / shapeSize + dx)
          const sy = Math.round((Math.floor(i / shapeSize) + .5 - shapeSize / 2) * span / shapeSize + dy)
          if (sx * sx + sy * sy > 29 * 29) { mask[i] = -1; continue }
          const p = ((y + sy) * width + x + sx) * 4
          mask[i] = Number(Math.max(data[p], data[p + 1], data[p + 2]) < 79)
          ink += mask[i]
        }
        if (!ink) continue
        for (let k = 0; k < shapes.length; k++) {
          const template = shapes[k].alpha
          let area = 0, shared = 0
          for (let i = 0; i < template.length; i++) {
            if (mask[i] < 0) continue
            area += template[i]
            shared += template[i] * mask[i]
          }
          best[k] = Math.max(best[k], 2 * shared / (area + ink))
        }
      }
    }
  }
  const ranked = shapes.map(({ id }, i) => ({ id, score: best[i] })).sort((a, b) => b.score - a.score)
  return ranked[0].score >= .62 && ranked[0].score - ranked[1].score >= .07 ? ranked[0].id : null
}

function inspectCards(frame: CanvasRenderingContext2D, start: Point): ScreenshotCard[] {
  const cards: ScreenshotCard[] = []
  const base = start.y - 455
  if (base < 14) return cards
  for (let row = 0; row < 2; row++) {
    for (let column = 0; column < 5; column++) {
      const x = 35 + column * 112
      const y = base + row * 165
      const color = [0, 0, 0, 0]
      const badge = frame.getImageData((x - 8) * 2, (y - 6) * 2, 48, 42).data
      for (let i = 0; i < badge.length; i += 4) {
        const r = badge[i], g = badge[i + 1], b = badge[i + 2]
        if (r > 135 && b < 105 && r - g > 12) {
          if (g / r > .7) color[1]++
          else if (g / r < .65) color[0]++
        }
        // 用相对色差区分青蓝和青绿，减少缩放、JPEG 压缩对阶级判断的影响。
        const hueBoundary = .12 * (g - r)
        if (g > 87 && b > 80 && g - r > 35 && b - r > 35 && g - b < hueBoundary) color[2]++
        if (g > 92 && g - r > 47 && g - b >= hueBoundary) color[3]++
      }
      const portrait = frame.getImageData((x + 15) * 2, (y + 12) * 2, 132, 162).data
      let pixels = 0
      for (let i = 0; i < portrait.length; i += 4) {
        if (Math.max(portrait[i], portrait[i + 1], portrait[i + 2]) - Math.min(portrait[i], portrait[i + 1], portrait[i + 2]) >= 20) pixels++
      }
      const badgeStrength = Math.max(...color)
      if (pixels < 400 && badgeStrength < 100) continue
      const tier = badgeStrength >= 100 ? 6 - color.indexOf(badgeStrength) : undefined
      const mark = frame.getImageData((x - 9) * 2, (y + 28) * 2, 48, 60).data
      let gold = 0
      for (let i = 0; i < mark.length; i += 4) {
        if (mark[i] > 160 && mark[i + 1] > 140 && mark[i] - mark[i + 2] > 19 && mark[i] - mark[i + 1] > 3) gold++
      }
      cards.push({
        slot: row * 5 + column + 1, tier, elite: tier ? gold > 130 : undefined,
        origin: { x: x * 2, y: y * 2 },
      })
    }
  }
  return cards
}

async function decodeScreenshot(blob: Blob) {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(blob).catch(() => null)
    if (bitmap) return { source: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close() }
  }

  const url = URL.createObjectURL(blob)
  const image = new Image()
  try {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve()
      image.onerror = () => reject(new Error('文件已读取，但浏览器无法解码。请将图片另存为 JPG 或 PNG 后再试。'))
      image.src = url
    })
    return { source: image, width: image.naturalWidth, height: image.naturalHeight, release: () => URL.revokeObjectURL(url) }
  } catch (error) {
    URL.revokeObjectURL(url)
    throw error
  }
}

export async function readScreenshotLayout(blob: Blob): Promise<ScreenshotReport> {
  const image = await decodeScreenshot(blob)
  try {
    const height = Math.round(image.height * layoutWidth / image.width)
    if (height < 400 || height > 3200) throw new Error('请选择包含「通关干员」和「盟约数据」的森空岛战绩图。')
    const small = canvas(layoutWidth, height)
    small.drawImage(image.source, 0, 0, layoutWidth, height)
    const frame = small.getImageData(0, 0, layoutWidth, height)
    const rings = locateRings(frame)
    if (!rings.length) throw new Error('没有找到盟约数据区。请换一张保留该区块的森空岛战绩图。')
    const large = canvas(layoutWidth * 2, height * 2)
    large.drawImage(image.source, 0, 0, large.canvas.width, large.canvas.height)
    const icon = canvas(36, 36)
    const bonds = rings.map(ring => {
      icon.drawImage(small.canvas, ring.x - 36, ring.y - 36, 72, 72, 0, 0, 36, 36)
      return { id: matchBond(frame, ring), stacks: null, icon: icon.canvas.toDataURL() }
    })
    return { cards: inspectCards(large, rings[0]), bonds, frame: large, rings }
  } finally {
    image.release()
  }
}

export function digitInput(frame: CanvasRenderingContext2D, ring: Point, threshold: number) {
  const image = frame.getImageData(ring.x * 2 - 47, ring.y * 2 + 53, 94, 44)
  const { data, width, height } = image
  let left = width, right = -1, top = height, bottom = -1, count = 0
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      const min = Math.min(data[i], data[i + 1], data[i + 2])
      const isDigit = min >= threshold && Math.max(data[i], data[i + 1], data[i + 2]) - min < 55
      if (isDigit) {
        left = Math.min(left, x)
        right = Math.max(right, x)
        top = Math.min(top, y)
        bottom = Math.max(bottom, y)
        count++
      }
      data[i] = data[i + 1] = data[i + 2] = isDigit ? 0 : 255
    }
  }
  if (count < 26 || bottom - top < 10 || right - left < 4) return null
  const cropWidth = right - left + 9, cropHeight = bottom - top + 9
  const source = canvas(cropWidth, cropHeight)
  source.fillStyle = '#fff'
  source.fillRect(0, 0, cropWidth, cropHeight)
  source.putImageData(image, 4 - left, 4 - top, left, top, right - left + 1, bottom - top + 1)
  const targetHeight = 48, targetWidth = 320
  const resizedWidth = Math.min(targetWidth, Math.ceil(cropWidth * targetHeight / cropHeight))
  const ctx = canvas(resizedWidth, targetHeight)
  ctx.drawImage(source.canvas, 0, 0, resizedWidth, targetHeight)
  const pixels = ctx.getImageData(0, 0, resizedWidth, targetHeight).data
  const channelSize = targetHeight * targetWidth
  const input = new Float32Array(channelSize * 3)
  for (let y = 0; y < targetHeight; y++) {
    for (let x = 0; x < resizedWidth; x++) {
      input[y * targetWidth + x] = pixels[(y * resizedWidth + x) * 4] / 127.5 - 1
    }
  }
  input.copyWithin(channelSize, 0, channelSize)
  input.copyWithin(channelSize * 2, 0, channelSize)
  return input
}
