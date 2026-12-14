/**
 * 森空岛账号接入
 *
 * 链路：
 *   ① POST /hg/general/v1/gen_scan/login        → scanId / scanUrl
 *   ② GET  /hg/general/v1/scan_status?scanId=…  → 手机确认后得到 scanCode
 *   ③ POST /hg/user/auth/v1/token_by_scan_code  → token
 *   ④ POST /hg/user/oauth2/v2/grant             → code
 *   ⑤ POST /zonai/web/v1/user/auth/generate_cred_by_code → cred
 *   ⑥ GET  /zonai/api/v1/game/player/binding    → 游戏角色 UID
 *   ⑦ GET  /zonai/api/ms/game/arknights/garrison/info → 逐局战绩
 *
 * 跨域边界（实测 2026-12-03）：
 *   - as.hypergryph.com  任何来源都不返回 access-control-*，①~④ 必须经反代
 *   - zonai.skland.com   ACAO 为 *，白名单头只有 cred/sign/platform/vname/timestamp，
 *                        所以 ⑥⑦ 可以直连，但绝不能带 content-type / x-transformed /
 *                        x-requested-with，否则预检被拒
 *
 * 因此：
 *   - VITE_HG_BASE 配置了反代 → 扫码可用，两条链路都走反代
 *   - 没配置（如 GitHub Pages 纯静态）→ 扫码不可用，改用 cred 读取，zonai 直连
 *
 * 同步请求会携带 cred 发往战绩接口或所配置的代理。Worker 不持久化凭证。
 * 用户选择记住设备时，浏览器凭证库只保存经 PIN 加密的凭证。
 */

const env = import.meta.env
const trimBase = (value: unknown) => (typeof value === 'string' ? value.trim().replace(/\/+$/, '') : '')
function originOf(base: string) {
  try {
    return base ? new URL(base).origin : ''
  } catch {
    return ''
  }
}

const HG_BASE = trimBase(env.VITE_HG_BASE)
const HG_ORIGIN = originOf(HG_BASE)
const ZONAI_BASE = trimBase(env.VITE_ZONAI_BASE)

/** 扫码链路需要 as.hypergryph.com 的反代；纯静态部署时没有反代，只能贴 cred */
export const scanAvailable = Boolean(HG_BASE) || Boolean(env.DEV)
const AS = HG_BASE || '/hg'
const ZONAI = ZONAI_BASE || (HG_ORIGIN ? `${HG_ORIGIN}/zonai` : env.DEV ? '/zonai' : 'https://zonai.skland.com')
const APP_CODE = '4ca99fa6b56cc2ba'
const ACTIVITY_ID = 'act3autochess'

export class SklandError extends Error {}

/* ---------------- MD5（Web Crypto 不提供） ---------------- */

const SHIFT = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
  5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
  6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
]
const SINE = new Uint32Array(64)
for (let i = 0; i < 64; i++) SINE[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000)

export function md5(input: string): string {
  const bytes = new TextEncoder().encode(input)
  const size = (((bytes.length + 8) >>> 6) + 1) * 64
  const buffer = new Uint8Array(size)
  buffer.set(bytes)
  buffer[bytes.length] = 0x80
  const view = new DataView(buffer.buffer)
  const bits = bytes.length * 8
  view.setUint32(size - 8, bits >>> 0, true)
  view.setUint32(size - 4, Math.floor(bits / 0x100000000), true)

  let a0 = 0x67452301
  let b0 = 0xefcdab89
  let c0 = 0x98badcfe
  let d0 = 0x10325476
  const words = new Uint32Array(16)

  for (let offset = 0; offset < size; offset += 64) {
    for (let i = 0; i < 16; i++) words[i] = view.getUint32(offset + i * 4, true)
    let a = a0
    let b = b0
    let c = c0
    let d = d0
    for (let i = 0; i < 64; i++) {
      let f: number
      let g: number
      if (i < 16) {
        f = (b & c) | (~b & d)
        g = i
      } else if (i < 32) {
        f = (d & b) | (~d & c)
        g = (5 * i + 1) % 16
      } else if (i < 48) {
        f = b ^ c ^ d
        g = (3 * i + 5) % 16
      } else {
        f = c ^ (b | ~d)
        g = (7 * i) % 16
      }
      const sum = (f + a + SINE[i] + words[g]) >>> 0
      a = d
      d = c
      c = b
      b = (b + ((sum << SHIFT[i]) | (sum >>> (32 - SHIFT[i])))) >>> 0
    }
    a0 = (a0 + a) >>> 0
    b0 = (b0 + b) >>> 0
    c0 = (c0 + c) >>> 0
    d0 = (d0 + d) >>> 0
  }

  const out = new Uint8Array(16)
  const outView = new DataView(out.buffer)
  outView.setUint32(0, a0, true)
  outView.setUint32(4, b0, true)
  outView.setUint32(8, c0, true)
  outView.setUint32(12, d0, true)
  return Array.from(out, byte => byte.toString(16).padStart(2, '0')).join('')
}

/* ---------------- 签名 ---------------- */

const encoder = new TextEncoder()

function toHex(bytes: ArrayBuffer | Uint8Array) {
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('')
}

async function hmacSha256Hex(key: string, message: string) {
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    encoder.encode(key),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  )
  return toHex(await crypto.subtle.sign('HMAC', cryptoKey, encoder.encode(message)))
}

/** sign = md5( hmac_sha256( path + query + ts + json, token ) ) */
export async function buildSign(path: string, query: string, timestamp: string, token: string) {
  const payload = JSON.stringify({ platform: '3', timestamp, dId: '', vName: '1.0.0' })
  return md5(await hmacSha256Hex(token, path + query + timestamp + payload))
}

/* ---------------- HTTP ---------------- */

type Json = Record<string, unknown>

async function readJson(response: Response): Promise<Json> {
  const text = await response.text()
  try {
    return JSON.parse(text) as Json
  } catch {
    const { status } = response
    let hint = '同步服务返回了无法识别的内容'
    if (status === 404) hint = '找不到同步接口，请检查同步服务地址'
    else if (status >= 500) hint = '同步服务暂时不可用，请稍后重试'
    throw new SklandError(`${hint}（HTTP ${status}）`)
  }
}

function dataOf(json: Json): Json {
  const data = json.data
  return data && typeof data === 'object' && !Array.isArray(data) ? (data as Json) : {}
}

/* ---------------- ① 生成二维码 ---------------- */

export async function createScan(signal?: AbortSignal) {
  const response = await fetch(`${AS}/general/v1/gen_scan/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ appCode: APP_CODE }),
    signal,
  })
  const json = await readJson(response)
  const data = dataOf(json)
  const scanId = typeof data.scanId === 'string' ? data.scanId : ''
  if (!scanId) throw new SklandError('生成二维码失败，请稍后重试')
  const scanUrl =
    typeof data.scanUrl === 'string' && data.scanUrl ? data.scanUrl : `hypergryph://scan_login?scanId=${scanId}`
  return { scanId, scanUrl }
}

/* ---------------- ② 轮询扫码 ---------------- */

function waitForNextPoll(signal?: AbortSignal): Promise<void> {
  signal?.throwIfAborted()
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', cancel)
      resolve()
    }, 2000)
    function cancel() {
      clearTimeout(timer)
      reject(signal?.reason)
    }
    signal?.addEventListener('abort', cancel, { once: true })
  })
}

export async function pollScanCode(scanId: string, signal?: AbortSignal) {
  const startedAt = Date.now()
  while (Date.now() - startedAt < 300_000) {
    await waitForNextPoll(signal)
    let response: Response
    try {
      response = await fetch(`${AS}/general/v1/scan_status?scanId=${encodeURIComponent(scanId)}`, { signal })
    } catch {
      signal?.throwIfAborted()
      continue
    }
    const data = dataOf(await readJson(response))
    if (typeof data.scanCode === 'string' && data.scanCode) return data.scanCode
    if (data.status === 2 || data.status === -1) throw new SklandError('二维码已失效，请重新生成')
  }
  throw new SklandError('二维码已过期，请重新生成')
}

/* ---------------- ③④⑤ scanCode → cred ---------------- */

export async function scanCodeToCred(scanCode: string, signal?: AbortSignal) {
  const tokenResponse = await fetch(`${AS}/user/auth/v1/token_by_scan_code`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ scanCode }),
    signal,
  })
  const token = dataOf(await readJson(tokenResponse)).token
  if (typeof token !== 'string' || !token) throw new SklandError('换取登录凭证失败，请重试')

  const grantResponse = await fetch(`${AS}/user/oauth2/v2/grant`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ appCode: APP_CODE, type: 0, token }),
    signal,
  })
  const code = dataOf(await readJson(grantResponse)).code
  if (typeof code !== 'string' || !code) throw new SklandError('授权被拒绝，请重新扫码')

  const timestamp = String(Math.floor(Date.now() / 1000))
  const credResponse = await fetch(`${ZONAI}/web/v1/user/auth/generate_cred_by_code`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      dId: '',
      platform: '3',
      timestamp,
      vName: '1.0.0',
    },
    body: JSON.stringify({ kind: 1, code }),
    signal,
  })
  const cred = dataOf(await readJson(credResponse)).cred
  if (typeof cred !== 'string' || !cred) {
    throw new SklandError(
      credResponse.status === 405
        ? '当前网络被森空岛限制换取凭证，请换网络后重试'
        : '换取账号凭证失败，请重试'
    )
  }
  return cred
}

/* ---------------- 带签名的 zonai 请求 ---------------- */

/**
 * 只发送跨域白名单内的请求头（cred / sign / platform / vname / timestamp）。
 * content-type、x-requested-with、x-transformed 都会让预检被拒，纯静态部署时必挂。
 */
async function signedGet(path: string, query: string, cred: string, signal?: AbortSignal) {
  const timestamp = String(Math.floor(Date.now() / 1000))
  const refresh = await fetch(`${ZONAI}/web/v1/auth/refresh`, {
    headers: { cred, platform: '3', vname: '1.0.0', timestamp },
    signal,
  })
  const apiToken = dataOf(await readJson(refresh)).token
  if (typeof apiToken !== 'string' || !apiToken) throw new SklandError('登录状态已失效，请重新获取凭证')

  const sign = await buildSign(path, query, timestamp, apiToken)
  const response = await fetch(`${ZONAI}${path}${query ? `?${query}` : ''}`, {
    headers: { cred, platform: '3', vname: '1.0.0', timestamp, sign },
    signal,
  })
  return readJson(response)
}

/* ---------------- ⑥ 游戏角色 ---------------- */

export type Binding = { uid: string; nickname: string; channel: string }

export async function listBindings(cred: string, signal?: AbortSignal): Promise<Binding[]> {
  const json = await signedGet('/api/v1/game/player/binding', '', cred, signal)
  if (json.code !== 0) throw new SklandError(`读取角色列表失败：${String(json.message ?? '未知错误')}`)
  const list = dataOf(json).list
  if (!Array.isArray(list)) return []
  const bindings: Binding[] = []
  for (const app of list) {
    if (!app || typeof app !== 'object') continue
    const entry = app as Json
    if (entry.appCode !== 'arknights') continue
    const children = Array.isArray(entry.bindingList) ? entry.bindingList : []
    const fallback = typeof entry.defaultUid === 'string' ? entry.defaultUid : ''
    for (const child of children) {
      if (!child || typeof child !== 'object') continue
      const item = child as Json
      const uid = typeof item.uid === 'string' ? item.uid : fallback
      if (!uid) continue
      bindings.push({
        uid,
        nickname: typeof item.nickName === 'string' ? item.nickName : '',
        channel: typeof item.channelName === 'string' ? item.channelName : '',
      })
    }
  }
  return bindings
}

/* ---------------- ⑦ 战绩 ---------------- */

function decodeBase64Utf8(value: string) {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return new TextDecoder().decode(bytes)
}

export async function fetchGarrison(cred: string, uid: string, signal?: AbortSignal) {
  const path = '/api/ms/game/arknights/garrison/info'
  const query = `uid=${encodeURIComponent(uid)}&activityId=${ACTIVITY_ID}`
  const json = await signedGet(path, query, cred, signal)
  if (json.code !== 0) throw new SklandError(`读取战绩失败：${String(json.message ?? '未知错误')}`)
  const data = dataOf(json)
  // 带 x-transformed 时是 base64 字符串；不带时 data 本身就是战绩体
  const content = data.content
  if (typeof content === 'string' && content) return JSON.parse(decodeBase64Utf8(content)) as Json
  if (content && typeof content === 'object') return content as Json
  if (data.history) return data
  throw new SklandError('战绩响应为空')
}

/* ---------------- 归一化：原始响应 → import 模块认识的格式 ---------------- */

type LoadoutSource = { charId: string; name: string; chessLevel: number | null; charLevel: number | null; evolvePhase: unknown;
  moduleId: string; skillId: string; potentialRank?: number; equips?: Array<string | null> }

function pick(value: unknown, key: string) {
  return value && typeof value === 'object' ? (value as Json)[key] : undefined
}

function toNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isSafeInteger(value)) return value
  if (typeof value === 'string' && /^\d+$/.test(value)) return Number(value)
  return null
}

function squadOf(record: Json): LoadoutSource[] {
  const squad = record.chessSquad
  if (!Array.isArray(squad)) return []
  return squad.flatMap(entry => {
    if (!entry || typeof entry !== 'object') return []
    const chess = pick(entry, 'chessInfo')
    const charIdValue = pick(entry, 'charId') ?? pick(chess, 'charId')
    const nameValue = pick(chess, 'charName')
    const potentialRank = toNumber(pick(chess, 'potentialRank') ?? pick(entry, 'potentialRank'))
    const rawEquipment = pick(entry, 'equips')
    const equips = Array.isArray(rawEquipment)
      ? rawEquipment.map(item => {
          const id = pick(item, 'equipId')
          return typeof id === 'string' ? id : null
        })
      : undefined
    return [
      {
        charId: typeof charIdValue === 'string' ? charIdValue : '',
        name: typeof nameValue === 'string' ? nameValue : '',
        chessLevel: toNumber(pick(chess, 'chessLevel')),
        charLevel: toNumber(pick(chess, 'charLevel')),
        evolvePhase: pick(chess, 'evolvePhase'),
        ...(potentialRank !== null && potentialRank >= 0 && potentialRank <= 5 ? { potentialRank } : {}),
        moduleId: typeof pick(entry, 'moduleId') === 'string' ? (pick(entry, 'moduleId') as string) : '',
        skillId: typeof pick(entry, 'skillId') === 'string' ? (pick(entry, 'skillId') as string) : '',
        equips,
      },
    ]
  })
}

function bondsOf(record: Json) {
  const bondsRaw = record.bondInfo
  if (!Array.isArray(bondsRaw)) return []
  return bondsRaw.flatMap(entry => {
    if (!entry || typeof entry !== 'object') return []
    const id = pick(entry, 'bondId')
    if (typeof id !== 'string') return []
    return [
      {
        id,
        layer: toNumber(pick(entry, 'layer')) ?? 0,
        active: pick(entry, 'activate') === 1,
      },
    ]
  })
}

/** 把接口原始 payload 转成 readGarrisonRecords 认识的形状 */
export function normalizeGarrison(payload: Json) {
  const history = pick(payload, 'history')
  const rawRecords = pick(history, 'records')
  const records = Array.isArray(rawRecords)
    ? rawRecords.flatMap(entry => {
        if (!entry || typeof entry !== 'object') return []
        const record = entry as Json
        const startTs = toNumber(record.gameStartTs)
        return [
          {
            startedAt: startTs === null ? undefined : new Date(startTs * 1000).toISOString(),
            round: toNumber(record.passRound),
            cleared: record.completeState === 1,
            bonds: bondsOf(record),
            squad: squadOf(record),
          },
        ]
      })
    : []
  const career = pick(payload, 'career')
  const total = toNumber(pick(career, 'totalMultiBattleCnt'))
  return {
    activityId: ACTIVITY_ID,
    records,
    historyCoverage: { careerTotalBattles: total },
  }
}

/* ---------------- 编排 ---------------- */

export type SyncEvent =
  | { kind: 'qr'; scanUrl: string }
  | { kind: 'scanned' }
  | { kind: 'cred'; cred: string }
  | { kind: 'records'; count: number }

export type SyncResult = {
  normalized: ReturnType<typeof normalizeGarrison>
  nickname: string
  uid: string
}

/** cred → 角色 → 战绩，扫码与手动贴 cred 共用这一段 */
async function loadRecords(
  cred: string,
  options: { onEvent: (event: SyncEvent) => void; signal?: AbortSignal; preferredUid?: string }
): Promise<SyncResult> {
  const { onEvent, signal, preferredUid } = options
  const bindings = await listBindings(cred, signal)
  if (!bindings.length) throw new SklandError('这个账号下没有绑定《明日方舟》角色')
  const binding = bindings.find(item => item.uid === preferredUid) ?? bindings[0]

  const payload = await fetchGarrison(cred, binding.uid, signal)
  const normalized = normalizeGarrison(payload)
  onEvent({ kind: 'records', count: normalized.records.length })
  return { normalized, nickname: binding.nickname, uid: binding.uid }
}

export async function syncGarrison(
  options: { onEvent: (event: SyncEvent) => void; signal?: AbortSignal; preferredUid?: string }
): Promise<SyncResult> {
  const { onEvent, signal } = options
  if (!scanAvailable) throw new SklandError('当前部署没有配置扫码反代，请改用 cred 读取')
  const { scanId, scanUrl } = await createScan(signal)
  onEvent({ kind: 'qr', scanUrl })

  const scanCode = await pollScanCode(scanId, signal)
  onEvent({ kind: 'scanned' })

  const cred = await scanCodeToCred(scanCode, signal)
  onEvent({ kind: 'cred', cred })

  return loadRecords(cred, options)
}

/** 直接用手上的 cred 读取，不需要任何反代 */
export async function syncFromCred(
  credInput: string,
  options: { onEvent: (event: SyncEvent) => void; signal?: AbortSignal; preferredUid?: string }
): Promise<SyncResult> {
  const cred = credInput.trim()
  if (!cred) throw new SklandError('请先填入 cred')
  options.onEvent({ kind: 'cred', cred })
  return loadRecords(cred, options)
}
