import { operators } from './catalog'
import atlas from './data/ocr/operator-portraits.json'
import atlasUrl from './data/ocr/operator-portraits.webp?url'
import type { ScreenshotReport } from './screenshot-layout'

const sampleSize = 14
const pixelCount = sampleSize ** 2
const { columns, size, ids } = atlas
const portraits = import.meta.glob<string>('./data/ocr/operator-images/*.webp', { eager: true, query: '?url&no-inline', import: 'default' })

export function portraitUrl(id: string) {
  return portraits[`./data/ocr/operator-images/${id}.webp`]
}

type Template = {
  id: string
  values: Float32Array
  mask: Uint8Array
  count: number
}

let templates: Promise<Template[]> | undefined

function luma(rgba: Uint8ClampedArray, offset: number) {
  return .299 * rgba[offset] + .587 * rgba[offset + 1] + .114 * rgba[offset + 2]
}

async function loadTemplates(ctx: CanvasRenderingContext2D) {
  const image = new Image()
  image.src = atlasUrl
  await image.decode()
  return ids.flatMap((id, index): Template[] => {
    if (!operators[id] || !portraitUrl(id)) return []
    const x = index % columns * size, y = Math.floor(index / columns) * size
    // 头像中间区域包含脸部，避免用透明边缘和游戏卡框作匹配。
    ctx.clearRect(0, 0, sampleSize, sampleSize)
    ctx.drawImage(image, x + size * 43 / 180, y + size * 47 / 180, size * 94 / 180, size * 97 / 180,
      0, 0, sampleSize, sampleSize)
    const pixels = ctx.getImageData(0, 0, sampleSize, sampleSize).data
    const values = new Float32Array(pixelCount)
    const mask = new Uint8Array(pixelCount)
    let count = 0, sum = 0
    for (let i = 0; i < pixelCount; i++) {
      if (pixels[4 * i + 3] <= 225) continue
      mask[i] = 1
      values[i] = luma(pixels, i * 4)
      sum += values[i]
      count++
    }
    if (count < .75 * pixelCount) return []
    let energy = 0
    for (let i = 0; i < pixelCount; i++) {
      values[i] = mask[i] * (values[i] - sum / count)
      energy += values[i] ** 2
    }
    if (energy < 1) return []
    const norm = Math.sqrt(energy)
    for (let i = 0; i < pixelCount; i++) values[i] /= norm
    return [{ id, values, mask, count }]
  })
}

function matchCard(ctx: CanvasRenderingContext2D, frame: HTMLCanvasElement, x: number, y: number, refs: Template[]) {
  const scores = new Float32Array(refs.length)
  const sample = new Float32Array(pixelCount)
  // 卡面尺寸已归一化，仅搜索头像裁剪位置和缩放的小幅偏移。
  for (let span = 86; span <= 122; span += 4) {
    for (let dx = 34; dx <= 54; dx += 5) {
      for (let dy = 57; dy <= 87; dy += 5) {
        ctx.drawImage(frame, x + dx, y + dy, span, span, 0, 0, sampleSize, sampleSize)
        const pixels = ctx.getImageData(0, 0, sampleSize, sampleSize).data
        let sum = 0, squares = 0
        for (let i = 0; i < pixelCount; i++) {
          sample[i] = luma(pixels, i * 4)
          sum += sample[i]
          squares += sample[i] ** 2
        }
        const norm = Math.sqrt(Math.max(1, squares - sum ** 2 / pixelCount))
        refs.forEach(({ values, mask, count }, index) => {
          let dot = 0
          let divisor = norm
          if (count === pixelCount) {
            for (let i = 0; i < pixelCount; i++) dot += sample[i] * values[i]
          } else {
            let partialSum = 0, partialSquares = 0
            for (let i = 0; i < pixelCount; i++) {
              dot += sample[i] * values[i]
              partialSum += sample[i] * mask[i]
              partialSquares += sample[i] ** 2 * mask[i]
            }
            divisor = Math.sqrt(Math.max(1, partialSquares - partialSum ** 2 / count))
          }
          scores[index] = Math.max(scores[index], dot / divisor)
        })
      }
    }
  }
  const [best, runnerUp] = refs.map((ref, index) => ({ ref, score: scores[index] })).sort((a, b) => b.score - a.score)
  if (!best || best.score < .87 || best.score - (runnerUp?.score ?? 0) < .09) return
  return best.ref.id
}

export async function matchScreenshotOperators(report: ScreenshotReport) {
  if (!report.cards.length) return
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = sampleSize
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingQuality = 'high'
  templates ??= loadTemplates(ctx).catch(error => {
    templates = undefined
    throw error
  })
  const refs = await templates
  for (const card of report.cards) {
    const id = matchCard(ctx, report.frame.canvas, card.origin.x, card.origin.y, refs)
    if (id && (!card.tier || operators[id].tiers[card.tier])) card.operatorId = id
  }
}
