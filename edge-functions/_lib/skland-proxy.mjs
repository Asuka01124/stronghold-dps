const hg = 'https://as.hypergryph.com'
const zonai = 'https://zonai.skland.com'
const routes = new Map([
  ['/hg/general/v1/gen_scan/login', 'POST'],
  ['/hg/general/v1/scan_status', 'GET'],
  ['/hg/user/auth/v1/token_by_scan_code', 'POST'],
  ['/hg/user/oauth2/v2/grant', 'POST'],
  ['/zonai/web/v1/user/auth/generate_cred_by_code', 'POST'],
  ['/zonai/web/v1/auth/refresh', 'GET'],
  ['/zonai/api/v1/game/player/binding', 'GET'],
  ['/zonai/api/ms/game/arknights/garrison/info', 'GET'],
])
const zonaiHeaders = ['cred', 'sign', 'platform', 'vname', 'timestamp', 'did']
const maxBodyBytes = 8192
const responseHeaders = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  vary: 'Origin',
}

async function readBody(request) {
  if (Number(request.headers.get('content-length')) > maxBodyBytes) return null
  if (!request.body) return ''
  const reader = request.body.getReader()
  const bytes = new Uint8Array(maxBodyBytes)
  let length = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return new TextDecoder().decode(bytes.subarray(0, length))
      if (length + value.byteLength > maxBodyBytes) {
        await reader.cancel()
        return null
      }
      bytes.set(value, length)
      length += value.byteLength
    }
  } finally {
    reader.releaseLock()
  }
}

// EdgeOne 原有入口仅用于同源请求。Pages 的跨域请求由 Worker 显式传入允许的站点。
export function onRequest({ request }) {
  return forwardSklandRequest(request)
}

export async function forwardSklandRequest(request, allowedOrigins = null) {
  const incoming = new URL(request.url)
  const outgoing = new Headers(responseHeaders)
  const reject = (status, message) => Response.json({ code: status, message }, { status, headers: outgoing })
  const origin = request.headers.get('origin')
  if (allowedOrigins) {
    if (!origin || !allowedOrigins.includes(origin)) return reject(403, '此站点未获准同步战绩')
    outgoing.set('access-control-allow-origin', origin)
  } else if (origin && origin !== incoming.origin) {
    return reject(403, '请求来源与站点不一致')
  }

  const method = routes.get(incoming.pathname)
  if (!method) return reject(404, '未知的森空岛接口')
  const isHg = incoming.pathname.startsWith('/hg/')
  const upstreamOrigin = isHg ? hg : zonai
  const webOrigin = isHg ? 'https://www.skland.com' : 'https://act.skland.com'
  const path = incoming.pathname.slice(isHg ? '/hg'.length : '/zonai'.length)
  const forwardedHeaders = isHg ? ['content-type'] : ['content-type', ...zonaiHeaders]
  if (request.method === 'OPTIONS' && allowedOrigins) {
    outgoing.set('access-control-allow-methods', method)
    outgoing.set('access-control-allow-headers', forwardedHeaders.join(', '))
    outgoing.set('access-control-max-age', '600')
    return new Response(null, { status: 204, headers: outgoing })
  }
  if (request.method !== method) {
    outgoing.set('allow', method)
    return reject(405, '此接口不支持该请求方法')
  }

  const headers = new Headers({ origin: webOrigin, referer: `${webOrigin}/` })
  for (const name of forwardedHeaders) {
    const value = request.headers.get(name)
    if (value !== null) headers.set(name, value)
  }

  try {
    const body = method === 'POST' ? await readBody(request) : undefined
    if (body === null) return reject(413, '请求内容过大')

    const upstream = await fetch(`${upstreamOrigin}${path}${incoming.search}`, {
      method,
      headers,
      body,
      redirect: 'manual',
      cache: 'no-store',
    })
    if (upstream.status >= 300 && upstream.status < 400) {
      return reject(502, '森空岛接口返回了意外的重定向')
    }
    return new Response(upstream.body, {
      status: upstream.status,
      headers: outgoing,
    })
  } catch {
    return reject(502, '暂时无法连接森空岛接口')
  }
}
