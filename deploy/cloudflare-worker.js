/**
 * 森空岛接口反代（Cloudflare Worker）
 *
 * 为什么需要：as.hypergryph.com 对任何第三方来源都不返回 CORS 头，
 * 浏览器从 GitHub Pages 直接发扫码请求会被拦。zonai.skland.com 虽然允许跨域，
 * 但 generate_cred_by_code 要用 content-type 触发预检，同样过不去。
 * 这个 Worker 只做转发和补 CORS，不存任何凭证。
 *
 * 部署：
 *   1. Cloudflare Dashboard → Workers & Pages → Create Worker，粘贴本文件
 *   2. 记下分配的域名，例如 https://skland-proxy.xxx.workers.dev
 *   3. 在 GitHub 仓库 Settings → Secrets and variables → Actions → Variables
 *      新建变量 HG_PROXY_BASE = https://skland-proxy.xxx.workers.dev/hg
 *   4. 重新运行 deploy 工作流
 *
 * 前端会自动把 /hg 与 /zonai 都指到同一个 origin（见 src/skland-sync.ts）。
 */

const TARGETS = [
  { prefix: '/hg', base: 'https://as.hypergryph.com', origin: 'https://www.skland.com' },
  { prefix: '/zonai', base: 'https://zonai.skland.com', origin: 'https://act.skland.com' },
]

function corsFor(request) {
  const requested = request.headers.get('Access-Control-Request-Headers')
  return {
    'access-control-allow-origin': request.headers.get('Origin') || '*',
    'access-control-allow-methods': 'GET,POST,OPTIONS',
    'access-control-allow-headers':
      requested || 'cred,sign,platform,vname,timestamp,content-type',
    'access-control-max-age': '86400',
    'access-control-expose-headers': 'x-trace-id',
    vary: 'Origin',
  }
}

export default {
  async fetch(request) {
    const url = new URL(request.url)
    const target = TARGETS.find(item => url.pathname === item.prefix || url.pathname.startsWith(`${item.prefix}/`))
    if (!target) return new Response('not found', { status: 404 })

    const cors = corsFor(request)
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })

    const upstreamUrl = target.base + url.pathname.slice(target.prefix.length) + url.search
    const headers = new Headers(request.headers)
    headers.delete('host')
    headers.delete('origin')
    headers.delete('referer')
    headers.set('origin', target.origin)
    headers.set('referer', `${target.origin}/`)

    const hasBody = request.method !== 'GET' && request.method !== 'HEAD'
    const upstream = await fetch(upstreamUrl, {
      method: request.method,
      headers,
      body: hasBody ? request.body : undefined,
      redirect: 'follow',
    })

    const out = new Headers(upstream.headers)
    for (const [key, value] of Object.entries(cors)) out.set(key, value)
    return new Response(upstream.body, { status: upstream.status, headers: out })
  },
}
