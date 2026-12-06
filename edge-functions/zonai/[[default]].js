import { forwardSklandRequest } from '../_lib/skland-proxy.mjs'

const routes = new Map([
  ['/web/v1/user/auth/generate_cred_by_code', 'POST'],
  ['/web/v1/auth/refresh', 'GET'],
  ['/api/v1/game/player/binding', 'GET'],
  ['/api/ms/game/arknights/garrison/info', 'GET'],
])

export default function onRequest({ request }) {
  return forwardSklandRequest(request, '/zonai', routes, 'https://zonai.skland.com', 'https://act.skland.com')
}
