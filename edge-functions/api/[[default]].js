import { isShareCode, maxSharePayloadLength, sharesPath } from '../../src/share-protocol.ts'
import { readBody } from '../_lib/read-body.mjs'

const headers = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
}
const reject = (status, error) => new Response(JSON.stringify({ error }), { status, headers })

export default async function onRequest({ request }) {
  const { pathname, origin, search } = new URL(request.url)
  const source = request.headers.get('origin')
  if (source && source !== origin) return reject(403, '请求来源与站点不一致')
  const create = pathname === sharesPath
  const prefix = sharesPath + '/'
  if (search || (!create && !(pathname.startsWith(prefix) && isShareCode(pathname.slice(prefix.length))))) {
    return reject(404, '未知的分享接口')
  }
  if (request.method !== (create ? 'POST' : 'GET')) return reject(405, '请求方法无效')

  const options = { method: request.method, redirect: 'manual', cache: 'no-store' }
  if (create) {
    if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
      return reject(415, '仅接受 JSON')
    }
    const body = await readBody(request, maxSharePayloadLength + 64)
    if (body === null) return reject(413, '方案过大')
    let payload
    try { payload = JSON.parse(body)?.payload } catch { return reject(400, '方案格式无效') }
    if (typeof payload !== 'string' || payload.length > maxSharePayloadLength || !/^[a-zA-Z0-9]+$/.test(payload)) {
      return reject(400, '方案数据无效')
    }
    options.body = JSON.stringify({ payload })
    options.headers = { 'content-type': 'application/json' }
  }

  // 仅转发方案数据，不带浏览器的 Cookie、凭证、查询参数或其他请求头。
  try {
    const upstream = await fetch(import.meta.env.EDGEONE_SHARE_ORIGIN + pathname, options)
    if ((upstream.status >= 300 && upstream.status < 400) ||
        !upstream.headers.get('content-type')?.includes('application/json')) {
      return reject(502, '分享服务返回异常')
    }
    return new Response(upstream.body, { status: upstream.status, headers })
  } catch {
    return reject(502, '无法连接分享服务')
  }
}
