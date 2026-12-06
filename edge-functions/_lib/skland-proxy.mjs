const forwardedHeaders = ['content-type', 'cred', 'sign', 'platform', 'vname', 'timestamp', 'did']
const responseHeaders = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
}

function rejectRequest(status, message, allow) {
  const headers = new Headers(responseHeaders)
  if (allow) headers.set('allow', allow)
  return new Response(JSON.stringify({ code: status, message }), { status, headers })
}

export async function forwardSklandRequest(request, prefix, routes, upstreamOrigin, webOrigin) {
  const incoming = new URL(request.url)
  const path = incoming.pathname.slice(prefix.length)
  const method = incoming.pathname.startsWith(`${prefix}/`) ? routes.get(path) : undefined
  if (!method) return rejectRequest(404, '未知的森空岛接口')
  if (request.method !== method) return rejectRequest(405, '此接口不支持该请求方法', method)

  const origin = request.headers.get('origin')
  if (origin && origin !== incoming.origin) return rejectRequest(403, '请求来源与站点不一致')

  const headers = new Headers({ origin: webOrigin, referer: `${webOrigin}/` })
  for (const name of forwardedHeaders) {
    const value = request.headers.get(name)
    if (value !== null) headers.set(name, value)
  }

  try {
    const body = method === 'POST' ? await request.text() : undefined
    if (body !== undefined && body.length > 8192) return rejectRequest(413, '请求内容过大')

    const upstream = await fetch(`${upstreamOrigin}${path}${incoming.search}`, {
      method,
      headers,
      body,
      redirect: 'manual',
    })
    if (upstream.status >= 300 && upstream.status < 400) {
      return rejectRequest(502, '森空岛接口返回了意外的重定向')
    }
    return new Response(upstream.body, {
      status: upstream.status,
      headers: responseHeaders,
    })
  } catch {
    return rejectRequest(502, '暂时无法连接森空岛接口')
  }
}
