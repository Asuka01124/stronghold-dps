import assert from 'node:assert/strict'
import { test } from 'node:test'
import { forwardSklandRequest } from '../edge-functions/_lib/skland-proxy.mjs'
import edgeHg from '../edge-functions/hg/[[default]].js'

const site = 'https://asuka01124.github.io'
const base = 'https://worker.example'
const scanPath = '/hg/general/v1/gen_scan/login'
const recordPath = '/zonai/api/ms/game/arknights/garrison/info'

function send(path, options = {}) {
  return forwardSklandRequest(new Request(base + path, { headers: { origin: site }, ...options }), [site])
}

test('只为已配置的页面和固定接口响应预检，不向森空岛转发预检', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', () => { throw new Error('不应请求上游') })
  for (const [path, method] of [[scanPath, 'POST'], [recordPath, 'GET']]) {
    const res = await send(path, { method: 'OPTIONS' })
    assert.equal(res.status, 204)
    assert.equal(res.headers.get('access-control-allow-origin'), site)
    assert.equal(res.headers.get('access-control-allow-methods'), method)
    const headers = res.headers.get('access-control-allow-headers')
    assert.ok(headers.includes('content-type'))
    assert.equal(headers.includes('cred'), path === recordPath)
  }
  for (const headers of [{}, { origin: site + '.invalid' }, { origin: 'null' }]) {
    const res = await send(scanPath, { method: 'POST', headers })
    assert.equal(res.status, 403)
    assert.equal(res.headers.has('access-control-allow-origin'), false)
  }
  assert.equal((await send('/hg/other')).status, 404)
  assert.equal((await send(scanPath)).status, 405)
  assert.equal((await send(scanPath, { method: 'POST', body: '大'.repeat(3000) })).status, 413)
  assert.equal(fetch.mock.callCount(), 0)
})

test('战绩查询保留签名和查询串，忽略无关请求头，不缓存或回传上游 Cookie', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ code: 0 }, { headers: { 'set-cookie': 'unused', 'cache-control': 'public' } }))
  const query = '?uid=demo&activityId=act3autochess'
  const res = await send(recordPath + query, {
    headers: { origin: site, cred: 'test', sign: 'signature', authorization: 'unused', cookie: 'unused' },
  })
  const [url, init] = fetch.mock.calls[0].arguments
  assert.equal(url, 'https://zonai.skland.com/api/ms/game/arknights/garrison/info' + query)
  assert.equal(init.headers.get('cred'), 'test')
  assert.equal(init.headers.get('sign'), 'signature')
  assert.equal(init.headers.has('cookie'), false)
  assert.equal(init.headers.has('authorization'), false)
  assert.equal(init.redirect, 'manual')
  assert.equal(init.cache, 'no-store')
  assert.equal(res.headers.get('cache-control'), 'no-store')
  assert.equal(res.headers.has('set-cookie'), false)
  assert.equal(res.headers.get('access-control-allow-origin'), site)
  assert.deepEqual(await res.json(), { code: 0 })
})

test('扫码仅向鹰角发送请求体，不跟随重定向；旧 EdgeOne 入口仍限制同源', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.redirect('https://example.org'))
  const options = { method: 'POST', body: '{}', headers: { origin: site, cred: 'unused', 'content-type': 'application/json' } }
  const res = await send(scanPath, options)
  const [url, init] = fetch.mock.calls[0].arguments
  assert.equal(url, 'https://as.hypergryph.com/general/v1/gen_scan/login')
  assert.equal(init.headers.has('cred'), false)
  assert.equal(init.body, '{}')
  assert.equal(res.status, 502)
  assert.equal(res.headers.get('access-control-allow-origin'), site)
  assert.equal((await edgeHg({ request: new Request(base + scanPath, options) })).status, 403)
  assert.equal(fetch.mock.callCount(), 1)
})
