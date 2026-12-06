import { forwardSklandRequest } from '../_lib/skland-proxy.mjs'

const routes = new Map([
  ['/general/v1/gen_scan/login', 'POST'],
  ['/general/v1/scan_status', 'GET'],
  ['/user/auth/v1/token_by_scan_code', 'POST'],
  ['/user/oauth2/v2/grant', 'POST'],
])

export default function onRequest({ request }) {
  return forwardSklandRequest(request, '/hg', routes, 'https://as.hypergryph.com', 'https://www.skland.com')
}
