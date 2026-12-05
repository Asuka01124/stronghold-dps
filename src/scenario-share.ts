import { readScenario, type BondSetting, type Scenario } from './calculator'
import { defaultMorphs, morphsLimits } from './morphs'
import { defaultLappland } from './lappland'
import { defaultCoreBonds } from './core-bonds'
import { defaultThorn2Conditions } from './thorn2'
import { defaultDirectAttackConditions } from './basic-attacks'
import { defaultLemuenConditions } from './lemuen'
import { defaultTierSixConditions } from './tier-six'
import { defaultGearConditions } from './gear-model'
import { defaultCivilightAttack } from './support'

// 分享格式使用固定的字段顺序、默认值和盟约编号，与网站的示例配置分开。
const defaults: Partial<Scenario> = {
  operator: 'acrbot', tier: 5, elite: true, skill: 'skchr_acrbot_1', moduleId: 'uniequip_002_acrbot',
  boss: 'mode_multi_abyss:boss_1', gear: ['chess_item_6_03_e_a', 'chess_item_3_07_e_a', 'chess_item_3_09_e_a'], strategy: '',
  bondSettings: { skillfulShip: { count: 2, stacks: 270 }, arcaneShip: { count: 2, stacks: 200 } },
  arcaneMember: false, owned: false, eliteCount: 4, extraSpeed: 0, hp: 100,
  overloadHits: 4, heyakHitGapFrames: 0, trackHp: false,
  talulahWaveHits: 1, talulahFlightFrames: 0, talulahTrail: false, surtrBlocked: false, degenbrecherBlocked: false,
  supports: [], supportAttack: null,
  carrionStacks: 0, targetDistance: null, activeBondKinds: null, sameBondAllies: 0,
  pallasHp: 100, pallasBlocked: false, pallasFrontAlly: false,
  nearlBlocker: 'none', nearlDeploymentHits: 1, nearlSunHits: true,
  morphs: defaultMorphs,
  lappland: defaultLappland,
  coreBonds: defaultCoreBonds,
  ...defaultThorn2Conditions,
  ...defaultDirectAttackConditions,
  ...defaultLemuenConditions,
  ...defaultTierSixConditions,
  ...defaultGearConditions,
  civilightAttack: defaultCivilightAttack,
  civilightLoadout: null,
  gearDrumDefeatTimes: [],
  skadiAttack: null,
  supportStartTimes: {},
}
const fields = Object.keys(defaults) as (keyof Scenario)[]
const bondIds = ['skillfulShip', 'arcaneShip', 'preciShip', 'steadShip', 'raidShip', 'emptyShip', 'suntShip', 'lethaniaShip', 'victoriaShip', 'visiShip']
const gearPrefix = 'chess_item_'
const morphsFields = Object.keys(morphsLimits) as (keyof typeof morphsLimits)[]

function packGear(gear: string[]) {
  const items = gear.map(id => id.startsWith(gearPrefix) ? id.slice(gearPrefix.length) : '!' + id)
  // 装备栏中每件装备相同时，只写一次编号和件数。
  return items.length > 1 && items.every(id => id === items[0]) ? [items[0], items.length] : items
}

function unpackGear(value: unknown) {
  if (!Array.isArray(value)) throw new Error('装备格式无效')
  const [id, count] = value
  const repeating = value.length === 2 && typeof id === 'string' && typeof count === 'number'
  if (repeating && (!Number.isInteger(count) || count < 2 || count > 6)) throw new Error('装备件数无效')
  const items: unknown[] = repeating ? Array(count).fill(id) : value
  return items.map(item => {
    if (typeof item !== 'string') throw new Error('装备编号无效')
    return item.startsWith('!') ? item.slice(1) : gearPrefix + item
  })
}

function packBonds(settings: Record<string, BondSetting>) {
  return Object.entries(settings).map(([id, { count, stacks }]) => {
    const index = bondIds.indexOf(id)
    return [index === -1 ? id : index, count, stacks]
  })
}

function unpackBonds(value: unknown) {
  if (!Array.isArray(value)) throw new Error('盟约格式无效')
  return Object.fromEntries(value.map(row => {
    if (!Array.isArray(row) || row.length !== 3) throw new Error('盟约数据无效')
    const [key, count, stacks] = row
    const id = typeof key === 'number' ? bondIds[key] : key
    if (typeof id !== 'string' || typeof count !== 'number' || typeof stacks !== 'number') throw new Error('盟约数据无效')
    return [id, { count, stacks }]
  }))
}

// 压缩时用点分隔字段。整数用 36 进制，标准技能和模组省略重复的干员编号。
function compactText(value: string) {
  return encodeURIComponent(value).replace(/\./g, '%2E').replace(/~/g, '%7E')
}

function integer36(value: string) {
  const parsed = /^-?[a-z0-9]+$/.test(value) ? Number.parseInt(value, 36) : NaN
  if (!Number.isSafeInteger(parsed)) throw new Error('方案数值无效')
  return parsed
}

function packCompactValue(scenario: Scenario, field: keyof Scenario) {
  const value = scenario[field]
  if (field === 'gear') {
    return packGear(scenario.gear).map(item => typeof item === 'number' ? '~' + item : compactText(item)).join(',')
  }
  if (field === 'bondSettings') {
    return packBonds(scenario.bondSettings).map(([key, count, stacks]) => {
      const id = typeof key === 'number' ? key.toString(36) : '!' + compactText(String(key))
      return id + '~' + (Number(stacks) * 9 + Number(count)).toString(36)
    }).join(',')
  }
  if (field === 'supports') return scenario.supports.map(compactText).join(',')
  if (field === 'morphs') return morphsFields.map(key => scenario.morphs[key].toString(36)).join('') + Number(scenario.morphs.blocked)
  if (field === 'lappland') {
    const { fieldSeconds, travelSeconds, bodyHits } = scenario.lappland
    return [fieldSeconds?.toString(36) ?? '!', Math.round(travelSeconds * 10).toString(36), Number(bodyHits)].join(',')
  }
  if (field === 'hp' || field === 'targetDistance') return compactText(String(value))
  if (typeof value === 'number') return value.toString(36)
  if (typeof value === 'boolean') return value ? '1' : '0'
  if (typeof value !== 'string') throw new Error('方案字段无效')

  const skillPrefix = 'skchr_' + scenario.operator + '_'
  const moduleSuffix = '_' + scenario.operator
  if (field === 'skill' && value.startsWith(skillPrefix)) return '~' + compactText(value.slice(skillPrefix.length))
  if (field === 'moduleId' && value.startsWith('uniequip_') && value.endsWith(moduleSuffix)) {
    return '~' + compactText(value.slice('uniequip_'.length, -moduleSuffix.length))
  }
  return compactText(value)
}

function unpackCompactValue(field: keyof Scenario, value: string, operator: string) {
  if (field === 'gear') {
    return unpackGear(value ? value.split(',').map(item =>
      item.startsWith('~') ? integer36(item.slice(1)) : decodeURIComponent(item)) : [])
  }
  if (field === 'bondSettings') {
    return unpackBonds(value ? value.split(',').map(item => {
      const [key, packed, extra] = item.split('~')
      if (!key || !packed || extra !== undefined) throw new Error('盟约格式无效')
      const id = key.startsWith('!') ? decodeURIComponent(key.slice(1)) : integer36(key)
      const total = integer36(packed)
      if (total < 0) throw new Error('盟约层数无效')
      return [id, total % 9, Math.floor(total / 9)]
    }) : [])
  }
  if (field === 'supports') return value ? value.split(',').map(decodeURIComponent) : []
  if (field === 'morphs') {
    if (!/^[0-9a-z]{4}[01]$/.test(value)) throw new Error('莫菲丝参数无效')
    return { ...Object.fromEntries(morphsFields.map((key, index) => [key, integer36(value[index])])), blocked: value[4] === '1' }
  }
  if (field === 'lappland') {
    const [age, travel, body, extra] = value.split(',')
    if (extra !== undefined || (body !== '0' && body !== '1')) throw new Error('荒芜拉普兰德参数无效')
    return { fieldSeconds: age === '!' ? null : integer36(age), travelSeconds: integer36(travel) / 10, bodyHits: body === '1' }
  }
  if (field === 'hp' || field === 'targetDistance') {
    const number = Number(decodeURIComponent(value))
    if (!value || !Number.isFinite(number)) throw new Error('方案数值无效')
    return number
  }
  if (field === 'supportAttack' || field === 'activeBondKinds' || typeof defaults[field] === 'number') return integer36(value)
  if (typeof defaults[field] === 'boolean') {
    if (value !== '0' && value !== '1') throw new Error('方案开关无效')
    return value === '1'
  }
  if (field === 'skill' && value.startsWith('~')) return 'skchr_' + operator + '_' + decodeURIComponent(value.slice(1))
  if (field === 'moduleId' && value.startsWith('~')) return 'uniequip_' + decodeURIComponent(value.slice(1)) + '_' + operator
  return decodeURIComponent(value)
}

function readCompactScenario(value: string) {
  const overrides: Record<string, unknown> = {}
  let lastField = -1
  let operator = defaults.operator!
  for (const part of value.split('.')) {
    const index = integer36(part.slice(0, 1))
    const field = fields[index]
    if (!field || index <= lastField) throw new Error('方案字段无效')
    lastField = index
    const decoded = unpackCompactValue(field, part.slice(1), operator)
    overrides[field] = decoded
    if (field === 'operator' && typeof decoded === 'string') operator = decoded
  }
  return readScenario({ ...defaults, ...overrides })
}

const alphanumeric = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'
// 常见的配置字符直接编码，少见的 ASCII 字符用一个转义位加两个数位存入同一套进制。
const compactAlphabet = '0123456789abcdefghijklmnopqrstuvwxyz-_.~,!'
const escapeDigit = compactAlphabet.length
const compactRadix = escapeDigit + 1

function encodeAlphanumeric(digits: Iterable<number>, base: number) {
  const radix = BigInt(base)
  const target = BigInt(alphanumeric.length)
  let value = 1n // 前导 1 用来保留原始数据开头的零。
  for (const digit of digits) value = value * radix + BigInt(digit)

  let encoded = ''
  while (value > 0n) {
    encoded = alphanumeric[Number(value % target)] + encoded
    value /= target
  }
  return encoded
}

function decodeAlphanumeric(encoded: string, base: number) {
  if (!/^[1-9A-Za-z][0-9A-Za-z]*$/.test(encoded)) throw new Error('方案码无效')
  const source = BigInt(alphanumeric.length)
  const radix = BigInt(base)
  let value = 0n
  for (const digit of encoded) value = value * source + BigInt(alphanumeric.indexOf(digit))

  const digits: number[] = []
  while (value > 1n) {
    digits.push(Number(value % radix))
    value /= radix
  }
  if (value !== 1n) throw new Error('方案码无效')
  return digits.reverse()
}

function encodeCompact(payload: string) {
  const digits: number[] = []
  for (const char of payload) {
    const digit = compactAlphabet.indexOf(char)
    if (digit >= 0) digits.push(digit)
    else {
      const ascii = char.charCodeAt(0)
      digits.push(escapeDigit, Math.floor(ascii / compactRadix), ascii % compactRadix)
    }
  }
  return encodeAlphanumeric(digits, compactRadix)
}

function decodeCompact(encoded: string) {
  const digits = decodeAlphanumeric(encoded, compactRadix)
  let payload = ''
  for (let index = 0; index < digits.length; index += 1) {
    const digit = digits[index]
    if (digit === escapeDigit) {
      if (index + 2 >= digits.length) throw new Error('方案码不完整')
      const ascii = digits[index + 1] * compactRadix + digits[index + 2]
      if (ascii > 127) throw new Error('方案码无效')
      payload += String.fromCharCode(ascii)
      index += 2
    } else payload += compactAlphabet[digit]
  }
  return payload
}

function readSparseScenario(decoded: unknown) {
  if (!decoded || typeof decoded !== 'object' || Array.isArray(decoded)) return null
  const overrides = Object.fromEntries(Object.entries(decoded).map(([field, value]) =>
    [field, field === 'gear' ? unpackGear(value) : field === 'bondSettings' ? unpackBonds(value) : value]))
  return readScenario({ ...defaults, ...overrides })
}

export function writeScenarioCode(scenario: Scenario) {
  const changed = (Object.keys(scenario) as (keyof Scenario)[]).filter(field =>
    JSON.stringify(scenario[field]) !== JSON.stringify(defaults[field]))
  if (!changed.length) return 'SD4A'

  const indexes = changed.map(field => fields.indexOf(field))
  if (indexes.every(index => index >= 0 && index < 36)) {
    const payload = indexes.sort((a, b) => a - b).map(index =>
      index.toString(36) + packCompactValue(scenario, fields[index])).join('.')
    return 'SD4B' + encodeCompact(payload)
  }

  // 字段没有数字编号时直接存入字段名。
  const overrides = Object.fromEntries(changed.map(field => [
    field, field === 'gear' ? packGear(scenario.gear)
      : field === 'bondSettings' ? packBonds(scenario.bondSettings) : scenario[field],
  ]))
  return 'SD4C' + encodeAlphanumeric(new TextEncoder().encode(JSON.stringify(overrides)), 256)
}

export function readScenarioCode(value: string) {
  const code = value.replace(/\s/g, '')
  try {
    if (code === 'SD4A') return readScenario(defaults)
    if (code.startsWith('SD4B')) return readCompactScenario(decodeCompact(code.slice(4)))
    if (code.startsWith('SD4C')) {
      const bytes = Uint8Array.from(decodeAlphanumeric(code.slice(4), 256))
      return readSparseScenario(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)))
    }
    return null
  } catch {
    return null
  }
}
