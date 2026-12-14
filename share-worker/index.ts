import { decodeScenarioPayload } from '../src/scenario-payload'
import { forwardSklandRequest } from '../edge-functions/_lib/skland-proxy.mjs'
import { isShareCode, maxSharePayloadLength, shareAlphabet, shareCodeLength, sharesPath } from '../src/share-protocol'

interface Statement {
  bind(...values: string[]): Statement
  first<T>(column: string): Promise<T | null>
}

interface Env {
  SHARES_DB: { prepare(query: string): Statement }
  SHARE_ALLOWED_ORIGINS: string
}

const maxRequestBytes = maxSharePayloadLength + 64

function newShareCode() {
  const unbiasedLimit = 256 - (256 % shareAlphabet.length)
  let code = ''
  while (code.length < shareCodeLength) {
    for (const byte of crypto.getRandomValues(new Uint8Array(shareCodeLength))) {
      if (byte < unbiasedLimit) code += shareAlphabet[byte % shareAlphabet.length]
      if (code.length === shareCodeLength) return code
    }
  }
  return code
}

async function requestPayload(request: Request): Promise<string | null> {
  if (!request.body || Number(request.headers.get('Content-Length')) > maxRequestBytes) return null
  const reader = request.body.getReader()
  const decoder = new TextDecoder()
  let size = 0
  let body = ''
  try {
    for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
      size += chunk.value.byteLength
      if (size > maxRequestBytes) {
        await reader.cancel()
        return null
      }
      body += decoder.decode(chunk.value, { stream: true })
    }
    const payload: unknown = JSON.parse(body + decoder.decode())?.payload
    if (typeof payload !== 'string' || payload.length > maxSharePayloadLength || /[^A-Za-z0-9]/.test(payload)) return null
    return decodeScenarioPayload(payload).operator ? payload : null
  } catch {
    return null
  } finally {
    reader.releaseLock()
  }
}

async function storeShare(db: Env['SHARES_DB'], payload: string) {
  const insert = db.prepare(`INSERT INTO shares (code, payload) VALUES (?, ?)
    ON CONFLICT DO NOTHING RETURNING code`)
  const existingShare = db.prepare('SELECT code FROM shares WHERE payload = ?')
  // 同一方案复用已有编号。仅编号碰撞时重新生成。
  for (let attempt = 0; attempt < 4; attempt++) {
    const inserted = await insert.bind(newShareCode(), payload).first<string>('code')
    if (inserted) return inserted
    const existing = await existingShare.bind(payload).first<string>('code')
    if (existing) return existing
  }
  throw new Error('生成分享码时发生重复编号')
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname: path, hostname } = new URL(request.url)
    const allowedOrigins = env.SHARE_ALLOWED_ORIGINS.split(',').map(value => value.trim())
    if (hostname === '127.0.0.1' || hostname === 'localhost') {
      allowedOrigins.push('http://127.0.0.1:5173', 'http://localhost:5173')
    }
    if (path.startsWith('/hg/') || path.startsWith('/zonai/')) {
      return forwardSklandRequest(request, allowedOrigins)
    }
    const origin = request.headers.get('Origin')
    const headers = new Headers({ 'Cache-Control': 'no-store', Vary: 'Origin' })
    const json = (body: object, status = 200) => Response.json(body, { status, headers })
    if (origin) {
      if (!allowedOrigins.includes(origin)) return json({ error: '此站点未获准使用分享服务' }, 403)
      headers.set('Access-Control-Allow-Origin', origin)
    }

    if (path !== sharesPath && !path.startsWith(`${sharesPath}/`)) return json({ error: '接口不存在' }, 404)
    if (request.method === 'OPTIONS') {
      headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
      headers.set('Access-Control-Allow-Headers', 'Content-Type')
      return new Response(null, { status: 204, headers })
    }

    try {
      if (request.method === 'POST' && path === sharesPath) {
        const payload = await requestPayload(request)
        if (!payload) return json({ error: '方案数据无效' }, 400)
        return json({ code: await storeShare(env.SHARES_DB, payload) })
      }
      if (request.method === 'GET' && path.startsWith(`${sharesPath}/`)) {
        const code = path.slice(sharesPath.length + 1)
        if (!isShareCode(code)) return json({ error: '方案码格式无效' }, 400)
        const payload = await env.SHARES_DB.prepare('SELECT payload FROM shares WHERE code = ?')
          .bind(code).first<string>('payload')
        return payload === null ? json({ error: '找不到方案' }, 404) : json({ payload })
      }
      return json({ error: '接口不支持此请求方式' }, 405)
    } catch {
      return json({ error: '分享服务暂时不可用' }, 503)
    }
  },
}
