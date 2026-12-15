import type { Scenario } from './calculator'
import { readScenarioCode, writeScenarioCode } from './scenario-share'
import { isShareCode, maxSharePayloadLength, sharesPath } from './share-protocol'

const defaultBase = import.meta.env.DEV ? 'http://127.0.0.1:8787' : ''
const configuredBase = (import.meta.env.VITE_SHARE_API_BASE ?? defaultBase).trim()
const base = configuredBase.replace(/\/+$/, '')

async function requestShare(path: string, init: RequestInit = {}) {
  if (!base && configuredBase !== '/') throw new Error('分享服务尚未配置。')
  const timeout = AbortSignal.timeout(10_000)
  const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout
  try {
    const response = await fetch(`${base}${sharesPath}${path}`, { ...init, signal, credentials: 'omit' })
    if (response.status === 404 && path) return null
    if (response.ok) return await response.json()
  } catch {
    if (init.signal?.aborted) throw init.signal.reason
  }
  throw new Error('暂时无法连接分享服务，请稍后重试。')
}

export async function publishShare(scenario: Scenario) {
  const payload = writeScenarioCode(scenario)
  if (payload.length > maxSharePayloadLength) throw new Error('方案参数太多，无法生成分享码。')
  const data = await requestShare('', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ payload }),
  })
  if (!isShareCode(data?.code)) throw new Error('分享服务返回了无效的方案码。')
  return data.code
}

export async function fetchSharedScenario(code: string, signal?: AbortSignal) {
  if (!isShareCode(code)) throw new Error('请输入 16 位字母数字方案码。')
  const data = await requestShare(`/${code}`, { signal })
  if (!data) throw new Error('未找到这个方案码，请检查字母大小写。')
  const scenario = typeof data.payload === 'string' ? readScenarioCode(data.payload) : null
  if (!scenario) throw new Error('无法恢复这个方案，请重新生成方案码。')
  return scenario
}
