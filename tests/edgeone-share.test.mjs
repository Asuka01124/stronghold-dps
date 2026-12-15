import assert from 'node:assert/strict'
import { test } from 'node:test'
import { build } from 'vite'
import { edgeFunctionConfig } from '../scripts/edgeone-functions.mjs'
import { readBody } from '../edge-functions/_lib/read-body.mjs'

const site = 'https://site.example'
const worker = 'https://worker.example'
const code = 'AaBbcC0123456789'
const path = '/api/shares'
async function loadFunction(route) {
  const config = edgeFunctionConfig(route, worker, 'dist-edgeone')
  config.build.write = false
  config.logLevel = 'silent'
  const result = await build(config)
  const source = result[0].output[0].code
  const module = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'))
  return module.default
}
const handle = await loadFunction('api')
test('打包后的三组腾讯云边缘函数均保留 onRequest 入口名', async () => {
  for (const handler of [handle, await loadFunction('hg'), await loadFunction('zonai')]) {
    assert.equal(handler.name, 'onRequest')
  }
})
const send = (url, init) => handle({ request: new Request(site + url, init) })
const post = {
  method: 'POST',
  headers: { 'content-type': 'application/json', origin: site, cookie: 'unused', authorization: 'unused' },
  body: JSON.stringify({ payload: 'SD5abc', cred: 'unused' }),
}

test('边缘函数按字节合并原始缓冲区、偏移视图和文本分块，并限制正文长度', async () => {
  const data = new TextEncoder().encode('x方案y')
  const request = () => ({
    headers: new Headers(),
    body: new ReadableStream({
      start(controller) {
        controller.enqueue(data.slice(1, 3).buffer)
        controller.enqueue(new DataView(data.buffer, 3, 4))
        controller.enqueue('码')
        controller.close()
      },
    }),
  })
  assert.equal(await readBody(request(), 9), '方案码')
  assert.equal(await readBody(request(), 8), null)
})

test('腾讯云分享接口仅转发方案和编号，保留大小写、错误状态并禁止缓存', async t => {
  const upstream = t.mock.method(globalThis, 'fetch', async (_, { method }) => method === 'POST'
    ? Response.json({ code }, { headers: { 'set-cookie': 'unused' } })
    : Response.json({ error: '找不到方案' }, { status: 404 }))
  const res = await send(path, post)
  assert.deepEqual(await res.json(), { code })
  assert.equal(res.headers.get('cache-control'), 'no-store')
  assert.equal(res.headers.has('set-cookie'), false)
  const [url, init] = upstream.mock.calls[0].arguments
  assert.equal(url, worker + path)
  assert.deepEqual(init.headers, { 'content-type': 'application/json' })
  assert.deepEqual(JSON.parse(init.body), { payload: 'SD5abc' })
  assert.equal(init.redirect, 'manual')
  assert.equal((await send(path + '/' + code)).status, 404)
  assert.equal(upstream.mock.calls[1].arguments[0], worker + path + '/' + code)
})

test('腾讯云拒绝跨站、异常路径及超限数据，不跟随分享服务重定向', async t => {
  const upstream = t.mock.method(globalThis, 'fetch', async () => Response.redirect('https://elsewhere.example'))
  assert.equal((await send(path, { ...post, headers: { origin: site + '.invalid' } })).status, 403)
  assert.equal((await send(path, { ...post, body: '大'.repeat(1500) })).status, 413)
  assert.equal((await send(path, { ...post, body: '{}' })).status, 400)
  assert.equal((await send(path, { ...post, headers: {} })).status, 415)
  assert.equal((await send(path)).status, 405)
  assert.equal((await send(path + '/' + code, post)).status, 405)
  for (const invalid of ['/api/other', path + '?x=1', path + '/short', path + '/' + code + '/more']) {
    assert.equal((await send(invalid)).status, 404)
  }
  assert.equal(upstream.mock.callCount(), 0)
  assert.equal((await send(path, post)).status, 502)
})
