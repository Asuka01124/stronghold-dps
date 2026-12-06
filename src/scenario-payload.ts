import type { Scenario } from './calculator'
import { packScenario, unpackScenario } from './scenario-share-v5'
import { shareAlphabet } from './share-protocol'

const prefix = 'SD5'
const alphabetSize = BigInt(shareAlphabet.length)
const byteRadix = 256n

export function encodeScenarioPayload(scenario: Scenario) {
  let value = 1n // 前导 1 保留原始数据开头的零。
  for (const byte of packScenario(scenario)) value = value * byteRadix + BigInt(byte)

  let encoded = ''
  while (value > 0n) {
    encoded = shareAlphabet[Number(value % alphabetSize)] + encoded
    value /= alphabetSize
  }
  return prefix + encoded
}

export function decodeScenarioPayload(payload: string) {
  if (!/^SD5[1-9A-Za-z][0-9A-Za-z]*$/.test(payload)) throw new Error('方案数据无效')
  let value = 0n
  for (const digit of payload.slice(prefix.length)) value = value * alphabetSize + BigInt(shareAlphabet.indexOf(digit))

  const bytes: number[] = []
  while (value > 1n) {
    bytes.push(Number(value % byteRadix))
    value /= byteRadix
  }
  if (value !== 1n) throw new Error('方案数据无效')
  return unpackScenario(Uint8Array.from(bytes.reverse()))
}
