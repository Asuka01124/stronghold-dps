import { env, InferenceSession, Tensor } from 'onnxruntime-web/wasm'
import modelUrl from './data/ocr/pp-ocrv6-tiny-rec.onnx?url'

env.wasm.numThreads = 1

const context = self as unknown as {
  onmessage: (event: MessageEvent<{ job: number; inputs: Float32Array[] }>) => void
  postMessage: (data: { job: number; values?: (number | null)[]; error?: string }) => void
}

let session: Promise<InferenceSession> | undefined
let queue = Promise.resolve()

function readDigits(data: Float32Array, start: number, steps: number, classes: number) {
  let text = ''
  let previous = 0
  for (let step = 0; step < steps; step++) {
    const offset = start + step * classes
    let best = 0
    for (let cls = 1; cls < classes; cls++) {
      if (data[offset + cls] > data[offset + best]) best = cls
    }
    // 飞桨模型的 CTC 字典中，0–9 位于 33–42，0 号类别是空白。
    if (best && best !== previous) {
      if (best < 33 || best > 42 || data[offset + best] < .8) return null
      text += String(best - 33)
    }
    previous = best
  }
  return /^\d{1,3}$/.test(text) ? Number(text) : null
}

context.onmessage = ({ data: { job, inputs } }) => {
  queue = queue.then(async () => {
    session ??= InferenceSession.create(modelUrl, { executionProviders: ['wasm'] }).catch(error => {
      session = undefined
      throw error
    })
    const model = await session
    const batch = new Float32Array(inputs.length * 3 * 48 * 320)
    inputs.forEach((input, i) => batch.set(input, i * 3 * 48 * 320))
    const outputs = await model.run({ [model.inputNames[0]]: new Tensor('float32', batch, [inputs.length, 3, 48, 320]) })
    const output = outputs[model.outputNames[0]]
    const [, steps, classes] = output.dims
    const values = inputs.map((_, i) => readDigits(output.data as Float32Array, i * steps * classes, steps, classes))
    context.postMessage({ job, values })
  }).catch(error => context.postMessage({ job, error: error instanceof Error ? error.message : String(error) }))
}
