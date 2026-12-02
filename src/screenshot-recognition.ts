import { digitInput, type ScreenshotReport } from './screenshot-layout'

type Job = { resolve: (values: (number | null)[]) => void; reject: (error: Error) => void }
const jobs = new Map<number, Job>()
let worker: Worker | undefined
let sequence = 0

function infer(inputs: Float32Array[]) {
  if (!worker) {
    worker = new Worker(new URL('./screenshot-ocr.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }: MessageEvent<{ job: number; values?: (number | null)[]; error?: string }>) => {
      const pending = jobs.get(data.job)
      jobs.delete(data.job)
      if (data.values) pending?.resolve(data.values)
      else pending?.reject(new Error(data.error))
    }
    worker.onerror = event => {
      for (const pending of jobs.values()) pending.reject(new Error(event.message))
      jobs.clear()
      worker?.terminate()
      worker = undefined
    }
  }
  const job = ++sequence
  return new Promise<(number | null)[]>((resolve, reject) => {
    jobs.set(job, { resolve, reject })
    worker!.postMessage({ job, inputs }, inputs.map(input => input.buffer))
  })
}

export async function readBondDigits({ bonds, frame, rings }: ScreenshotReport) {
  for (const threshold of [145, 170]) {
    const inputs: Float32Array[] = []
    const positions: number[] = []
    rings.forEach((ring, position) => {
      if (bonds[position].stacks !== null) return
      const input = digitInput(frame, ring, threshold)
      if (input) {
        inputs.push(input)
        positions.push(position)
      }
    })
    if (!inputs.length) continue
    const values = await infer(inputs)
    positions.forEach((position, index) => { bonds[position].stacks = values[index] })
  }
}
