import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createContext, SourceTextModule } from 'node:vm'
import ts from 'typescript'

const source = readFileSync(new URL('../src/skland-sync.ts', import.meta.url), 'utf8')
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
})

async function loadPolling(globals) {
  const module = new SourceTextModule(outputText, {
    context: createContext({ TextEncoder, URL, clearTimeout, ...globals }),
    initializeImportMeta(meta) { meta.env = {} },
  })
  await module.link(() => { throw new Error('轮询模块引入了额外依赖') })
  await module.evaluate()
  return module.namespace.pollScanCode
}

test('取消轮询等待时清除计时器，不发出请求', { timeout: 2000 }, async () => {
  let cleared = false
  let requested = false
  const pollScanCode = await loadPolling({
    setTimeout: () => 1,
    clearTimeout: id => { cleared = id === 1 },
    fetch: async () => { requested = true },
  })
  const controller = new AbortController()
  const pending = pollScanCode('mock', controller.signal)
  controller.abort()
  await assert.rejects(pending, { name: 'AbortError' })
  assert.equal(cleared, true)
  assert.equal(requested, false)
})

test('请求期间取消时直接退出轮询', { timeout: 2000 }, async () => {
  let schedules = 0
  let requestStarted
  const started = new Promise(resolve => { requestStarted = resolve })
  const pollScanCode = await loadPolling({
    setTimeout: callback => { schedules++; queueMicrotask(callback) },
    fetch: (_url, { signal }) => new Promise((_, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true })
      requestStarted()
    }),
  })
  const controller = new AbortController()
  const pending = pollScanCode('mock', controller.signal)
  await started
  controller.abort()
  await assert.rejects(pending, { name: 'AbortError' })
  assert.equal(schedules, 1)
})

test('轮询遇到 HTML 响应时显示可操作的错误提示', { timeout: 2000 }, async () => {
  let status = 502
  const pollScanCode = await loadPolling({
    setTimeout: callback => { queueMicrotask(callback) },
    fetch: async () => new Response('<html>示例响应</html>', { status }),
  })
  await assert.rejects(pollScanCode('mock'), /同步服务暂时不可用.+HTTP 502/)
  status = 404
  await assert.rejects(pollScanCode('mock'), /找不到同步接口.+HTTP 404/)
  status = 200
  await assert.rejects(pollScanCode('mock'), /无法识别的内容.+HTTP 200/)
})
