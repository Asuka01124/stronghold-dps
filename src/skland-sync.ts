/**
 * 森空岛扫码同步：真实账号接入
 *
 * 链路（全部经 dev server 同源代理，见 vite.config.ts）：
 *   ① POST /hg/general/v1/gen_scan/login        → scanId / scanUrl
 *   ② GET  /hg/general/v1/scan_status?scanId=…  → 手机确认后得到 scanCode
 *   ③ POST /hg/user/auth/v1/token_by_scan_code  → token
 *   ④ POST /hg/user/oauth2/v2/grant             → code
 *   ⑤ POST /zonai/web/v1/user/auth/generate_cred_by_code → cred
 *   ⑥ GET  /zonai/api/v1/game/player/binding    → 游戏角色 UID
 *   ⑦ GET  /zonai/api/ms/game/arknights/garrison/info → 逐局战绩
 *
 * cred 只保存在内存变量里，不写 localStorage、不上传。
 */

const AS = '/hg'
const ZONAI = '/zonai'
const APP_CODE = '4ca99fa6b56cc2ba'
const ACTIVITY_ID = 'act3autochess'
const UA_DESKTOP =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36'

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
    throw new SklandError(`服务返回了非 JSON 内容（HTTP ${response.status}）`)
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

export async function pollScanCode(scanId: string, signal?: AbortSignal) {
  const startedAt = Date.now()
  while (Date.now() - startedAt < 300_000) {
    await new Promise(resolve => setTimeout(resolve, 2000))
    if (signal?.aborted) throw new SklandError('已取消')
    let json: Json
    try {
      const response = await fetch(`${AS}/general/v1/scan_status?scanId=${encodeURIComponent(scanId)}`, { signal })
      json = await readJson(response)
    } catch {
      continue
    }
    const data = dataOf(json)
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
      'user-agent': UA_DESKTOP,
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

async function signedGet(path: string, query: string, cred: string, extraHeaders: Record<string, string>, signal?: AbortSignal) {
  const timestamp = String(Math.floor(Date.now() / 1000))
  const refresh = await fetch(`${ZONAI}/web/v1/auth/refresh`, {
    headers: {
      cred,
      platform: '3',
      vname: '1.0.0',
      timestamp,
      'content-type': 'application/json',
      'x-requested-with': 'com.hypergryph.skland',
    },
    signal,
  })
  const apiToken = dataOf(await readJson(refresh)).token
  if (typeof apiToken !== 'string' || !apiToken) throw new SklandError('登录状态已失效，请重新扫码')

  const sign = await buildSign(path, query, timestamp, apiToken)
  const response = await fetch(`${ZONAI}${path}${query ? `?${query}` : ''}`, {
    headers: {
      cred,
      platform: '3',
      vname: '1.0.0',
      timestamp,
      sign,
      'content-type': 'application/json',
      'x-requested-with': 'com.hypergryph.skland',
      ...extraHeaders,
    },
    signal,
  })
  return readJson(response)
}

/* ---------------- ⑥ 游戏角色 ---------------- */

export type Binding = { uid: string; nickname: string; channel: string }

export async function listBindings(cred: string, signal?: AbortSignal): Promise<Binding[]> {
  const json = await signedGet('/api/v1/game/player/binding', '', cred, {}, signal)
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
  const json = await signedGet(path, query, cred, { 'x-transformed': 'base64' }, signal)
  if (json.code !== 0) throw new SklandError(`读取战绩失败：${String(json.message ?? '未知错误')}`)
  const content = dataOf(json).content
  if (typeof content !== 'string' || !content) throw new SklandError('战绩响应为空')
  return JSON.parse(decodeBase64Utf8(content)) as Json
}

/* ---------------- 归一化：原始响应 → import 模块认识的格式 ---------------- */

type LoadoutSource = { charId: string; name: string; chessLevel: number | null; charLevel: number | null; evolvePhase: unknown; moduleId: string; skillId: string; equips: string[] }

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
    const equips = Array.isArray(pick(entry, 'equips'))
      ? (pick(entry, 'equips') as unknown[]).flatMap(item => {
          const id = pick(item, 'equipId')
          return typeof id === 'string' ? [id] : []
        })
      : []
    return [
      {
        charId: typeof charIdValue === 'string' ? charIdValue : '',
        name: typeof nameValue === 'string' ? nameValue : '',
        chessLevel: toNumber(pick(chess, 'chessLevel')),
        charLevel: toNumber(pick(chess, 'charLevel')),
        evolvePhase: pick(chess, 'evolvePhase'),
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
  | { kind: 'cred' }
  | { kind: 'records'; count: number }

export type SyncResult = {
  normalized: ReturnType<typeof normalizeGarrison>
  nickname: string
  uid: string
}

export async function syncGarrison(
  options: { onEvent: (event: SyncEvent) => void; signal?: AbortSignal; preferredUid?: string }
): Promise<SyncResult> {
  const { onEvent, signal, preferredUid } = options
  const { scanId, scanUrl } = await createScan(signal)
  onEvent({ kind: 'qr', scanUrl })

  const scanCode = await pollScanCode(scanId, signal)
  onEvent({ kind: 'scanned' })

  const cred = await scanCodeToCred(scanCode, signal)
  onEvent({ kind: 'cred' })

  const bindings = await listBindings(cred, signal)
  if (!bindings.length) throw new SklandError('这个账号下没有绑定《明日方舟》角色')
  const binding = bindings.find(item => item.uid === preferredUid) ?? bindings[0]

  const payload = await fetchGarrison(cred, binding.uid, signal)
  const normalized = normalizeGarrison(payload)
  onEvent({ kind: 'records', count: normalized.records.length })
  return { normalized, nickname: binding.nickname, uid: binding.uid }
}
