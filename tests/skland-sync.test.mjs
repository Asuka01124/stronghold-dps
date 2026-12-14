import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createContext, SourceTextModule } from 'node:vm'
import ts from 'typescript'
import { forwardSklandRequest } from '../edge-functions/_lib/skland-proxy.mjs'

const source = readFileSync(new URL('../src/skland-sync.ts', import.meta.url), 'utf8')
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
})

async function loadSync(globals, env = {}) {
  const module = new SourceTextModule(outputText, {
    context: createContext({ TextEncoder, URL, clearTimeout, crypto, ...globals }),
    initializeImportMeta(meta) { meta.env = env },
  })
  await module.link(() => { throw new Error('轮询模块引入了额外依赖') })
  await module.evaluate()
  return module.namespace
}

async function loadPolling(globals) {
  return (await loadSync(globals)).pollScanCode
}

test('模拟扫码确认后，浏览器通过同一个 Worker 完成授权、角色选择和战绩读取', async t => {
  const origin = 'https://asuka01124.github.io'
  const worker = 'https://worker.example'
  const upstream = [
    ['/general/v1/gen_scan/login', { scanId: 'demo' }],
    ['/general/v1/scan_status', { scanCode: 'demo' }],
    ['/user/auth/v1/token_by_scan_code', { token: 'demo' }],
    ['/user/oauth2/v2/grant', { code: 'demo' }],
    ['/web/v1/user/auth/generate_cred_by_code', { cred: 'test' }],
    ['/web/v1/auth/refresh', { token: 'demo' }],
    ['/api/v1/game/player/binding', { list: [{ appCode: 'arknights', bindingList: [{ uid: 'demo' }] }] }],
    ['/web/v1/auth/refresh', { token: 'demo' }],
    ['/api/ms/game/arknights/garrison/info', { history: [] }],
  ]
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const [path, data] = upstream.shift()
    assert.equal(new URL(url).pathname, path)
    if (path.startsWith('/api/')) {
      assert.equal(init.headers.get('cred'), 'test')
      assert.ok(init.headers.get('sign'))
    }
    return Response.json({ code: 0, data })
  })
  const { syncGarrison } = await loadSync({
    setTimeout: callback => { queueMicrotask(callback) },
    fetch: async (url, options) => {
      assert.equal(new URL(url).origin, worker)
      const req = new Request(url, options)
      req.headers.set('origin', origin)
      const res = await forwardSklandRequest(req, [origin])
      assert.equal(res.headers.get('access-control-allow-origin'), origin)
      return res
    },
  }, { VITE_HG_BASE: worker + '/hg' })
  const stages = []
  const result = await syncGarrison({ onEvent: event => stages.push(event.kind) })
  assert.deepEqual(stages, ['qr', 'scanned', 'cred', 'records'])
  assert.equal(result.uid, 'demo')
  assert.equal(upstream.length, 0)
})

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
