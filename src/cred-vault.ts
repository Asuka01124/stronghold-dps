/**
 * 本地凭证保险库
 *
 * 目标：一次扫码，30 天内不再需要授权。
 *
 * - 明文 cred 只存在于内存（当前标签页会话内），不写任何持久存储
 * - 落盘的只有 AES-GCM 密文，密钥由 PIN 经 PBKDF2-SHA256 派生
 * - 密文放在 IndexedDB；创建时间、到期时间是明文，只用于提示和滑动续期
 *
 * 安全边界：能执行同源脚本的代码在解锁之后依然能读到明文。PIN 防的是设备丢失、
 * 浏览器配置文件被复制或云同步、磁盘取证；它防不了站点被投毒，那种情况只能靠
 * 不把凭证交给页面（服务端托管或浏览器扩展）。
 */

export class VaultError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'VaultError'
  }
}

/** Web Crypto 只接受底层为 ArrayBuffer 的视图，TS 5.9 起 Uint8Array 是泛型的 */
type Bytes = Uint8Array<ArrayBuffer>

type StoredRecord = {
  v: 1
  salt: Bytes
  iv: Bytes
  cipher: Bytes
  createdAt: number
  expiresAt: number
}

export type VaultStatus = {
  exists: boolean
  expired: boolean
  createdAt: number
  expiresAt: number
}

export type VaultStore = {
  read(): Promise<StoredRecord | null>
  write(record: StoredRecord): Promise<void>
  clear(): Promise<void>
  extendIfCurrent(salt: Bytes, now: number, expiresAt: number): Promise<boolean>
}

const DB_NAME = 'stronghold-dps'
const STORE_NAME = 'cred-vault'
const RECORD_KEY = 'cred'

const DAY_MS = 24 * 60 * 60 * 1000
export const VAULT_TTL_MS = 30 * DAY_MS
const ITERATIONS = 600_000
export const VAULT_PIN_MIN = 6

function sameSalt(left: Bytes, right: Bytes) {
  return left.length === right.length && left.every((byte, index) => byte === right[index])
}

async function deriveKey(subtle: SubtleCrypto, pin: string, salt: Bytes, iterations: number) {
  const material = await subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveKey'])
  return subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  )
}

export type VaultOptions = {
  subtle: SubtleCrypto
  store: VaultStore
  random: (bytes: Bytes) => Bytes
  now?: () => number
  iterations?: number
  ttl?: number
}

export function createVault(options: VaultOptions) {
  const { subtle, store, random } = options
  const now = options.now ?? (() => Date.now())
  const iterations = options.iterations ?? ITERATIONS
  const ttl = options.ttl ?? VAULT_TTL_MS
  let session: { cred: string; salt: Bytes } | null = null
  let revision = 0

  async function status(): Promise<VaultStatus> {
    const unlocked = session
    const record = await store.read()
    const expired = record !== null && record.expiresAt <= now()
    if (unlocked && session === unlocked && (!record || expired || !sameSalt(record.salt, unlocked.salt))) session = null
    if (!record) return { exists: false, expired: false, createdAt: 0, expiresAt: 0 }
    return {
      exists: true,
      expired,
      createdAt: record.createdAt,
      expiresAt: record.expiresAt,
    }
  }

  async function save(cred: string, pin: string) {
    const value = cred.trim()
    if (!value) throw new VaultError('凭证为空，无法保存')
    if (pin.length < VAULT_PIN_MIN) throw new VaultError(`PIN 至少 ${VAULT_PIN_MIN} 位`)
    const currentRevision = ++revision
    const salt = random(new Uint8Array(16))
    const iv = random(new Uint8Array(12))
    const key = await deriveKey(subtle, pin, salt, iterations)
    const cipher = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(value)))
    const timestamp = now()
    if (currentRevision !== revision) throw new VaultError('保存已取消')
    await store.write({ v: 1, salt, iv, cipher, createdAt: timestamp, expiresAt: timestamp + ttl })
    if (currentRevision !== revision) throw new VaultError('保存已取消')
    session = { cred: value, salt }
  }

  async function unlock(pin: string): Promise<string> {
    const currentRevision = revision
    const record = await store.read()
    if (!record) throw new VaultError('这台设备还没有保存凭证')
    if (record.expiresAt <= now()) throw new VaultError('保存的凭证已过期，请重新扫码')
    let plain: ArrayBuffer
    try {
      const key = await deriveKey(subtle, pin, record.salt, iterations)
      plain = await subtle.decrypt({ name: 'AES-GCM', iv: record.iv }, key, record.cipher)
    } catch {
      throw new VaultError('PIN 不正确')
    }
    const current = await store.read()
    if (currentRevision !== revision || !current || !sameSalt(record.salt, current.salt)) {
      throw new VaultError('本地凭证已更改，请重新打开战绩面板')
    }
    if (current.expiresAt <= now()) throw new VaultError('保存的凭证已过期，请重新授权')
    const cred = new TextDecoder().decode(plain)
    session = { cred, salt: record.salt }
    return cred
  }

  /** 仅延长刚刚用于同步的凭证。 */
  async function extend(cred: string) {
    const unlocked = session
    if (!unlocked || unlocked.cred !== cred) return
    const timestamp = now()
    const updated = await store.extendIfCurrent(unlocked.salt, timestamp, timestamp + ttl)
    if (!updated && session === unlocked) session = null
  }

  async function forget() {
    revision++
    session = null
    await store.clear()
  }

  /** 当前标签页已解锁的明文凭证；刷新页面即失效 */
  function peek() {
    return session?.cred ?? null
  }

  return { status, save, unlock, extend, forget, peek }
}

export type Vault = ReturnType<typeof createVault>

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let request: IDBOpenDBRequest
    try {
      request = indexedDB.open(DB_NAME, 1)
    } catch {
      reject(new VaultError('当前浏览器禁用了本地数据库，无法记住此设备'))
      return
    }
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME)
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(new VaultError('无法打开本地数据库'))
  })
}

async function runTransaction<T>(mode: IDBTransactionMode,
  run: (store: IDBObjectStore, setResult: (value: T) => void) => void): Promise<T> {
  const db = await openDatabase()
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, mode)
      let result: T
      transaction.oncomplete = () => resolve(result)
      transaction.onabort = () => reject(new VaultError('本地凭证读写失败'))
      run(transaction.objectStore(STORE_NAME), value => { result = value })
    })
  } finally {
    db.close()
  }
}

function runRequest<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return runTransaction<T>(mode, (store, setResult) => {
    const request = run(store)
    request.onsuccess = () => setResult(request.result)
  })
}

const indexedDbStore: VaultStore = {
  read: () => runRequest<StoredRecord | undefined>('readonly', store => store.get(RECORD_KEY)).then(record => record ?? null),
  write: record => runRequest('readwrite', store => store.put(record, RECORD_KEY)).then(() => undefined),
  clear: () => runRequest('readwrite', store => store.delete(RECORD_KEY)).then(() => undefined),
  extendIfCurrent: (salt, now, expiresAt) => runTransaction<boolean>('readwrite', (store, setResult) => {
    const request = store.get(RECORD_KEY)
    request.onsuccess = () => {
      const record = request.result as StoredRecord | undefined
      if (!record || record.expiresAt <= now || !sameSalt(record.salt, salt)) {
        setResult(false)
        return
      }
      store.put({ ...record, expiresAt: Math.max(record.expiresAt, expiresAt) }, RECORD_KEY)
      setResult(true)
    }
  }),
}

let instance: Vault | null = null

/** 浏览器环境的单例；没有 Web Crypto 或 IndexedDB 时直接抛 VaultError */
export function credentialVault(): Vault {
  if (instance) return instance
  const api = globalThis.crypto
  if (!api?.subtle) throw new VaultError('当前环境不支持 Web Crypto，无法保存凭证')
  instance = createVault({
    subtle: api.subtle,
    random: bytes => api.getRandomValues(bytes),
    store: indexedDbStore,
  })
  return instance
}
