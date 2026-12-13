import type { BondSetting, Scenario } from './calculator'
import { shareIds } from './scenario-share-ids'

class Writer {
  readonly data: number[] = []

  byte(value: number) { this.data.push(value) }

  uint(value: number) {
    if (!Number.isSafeInteger(value) || value < 0) throw new Error('方案整数无效')
    while (value >= 128) {
      this.byte(value % 128 + 128)
      value = Math.floor(value / 128)
    }
    this.byte(value)
  }

  text(value: string) {
    const bytes = new TextEncoder().encode(value)
    this.uint(bytes.length)
    for (const byte of bytes) this.byte(byte)
  }
}

class Reader {
  private offset = 0

  constructor(private readonly data: Uint8Array) {}

  get remaining() { return this.data.length - this.offset }

  bytes(length: number) {
    if (length > this.remaining) throw new Error('方案码不完整')
    const start = this.offset
    this.offset += length
    return this.data.subarray(start, this.offset)
  }

  byte() { return this.bytes(1)[0] }

  uint() {
    let value = 0
    for (let weight = 1; weight <= Number.MAX_SAFE_INTEGER; weight *= 128) {
      const byte = this.byte()
      value += (byte % 128) * weight
      if (!Number.isSafeInteger(value)) break
      if (byte < 128) return value
    }
    throw new Error('方案整数无效')
  }

  length() {
    const size = this.uint()
    if (size > this.remaining) throw new Error('方案码不完整')
    return size
  }

  text() {
    return new TextDecoder('utf-8', { fatal: true }).decode(this.bytes(this.length()))
  }
}

type Codec<T> = { write(writer: Writer, value: T): void; read(reader: Reader): T }

const number: Codec<number> = {
  write(writer, value) {
    if (!Number.isFinite(value)) throw new Error('方案数值无效')
    if (Number.isInteger(value) && Math.abs(value) < 2 ** 52) {
      writer.uint(value >= 0 ? 2 * value + 1 : -2 * value)
      return
    }
    writer.byte(0)
    const buffer = new ArrayBuffer(8)
    new DataView(buffer).setFloat64(0, value, true)
    for (const byte of new Uint8Array(buffer)) writer.byte(byte)
  },
  read(reader) {
    const encoded = reader.uint()
    if (encoded) return encoded % 2 ? (encoded - 1) / 2 : -encoded / 2
    const bytes = reader.bytes(8)
    const value = new DataView(bytes.buffer, bytes.byteOffset, 8).getFloat64(0, true)
    if (!Number.isFinite(value)) throw new Error('方案数值无效')
    return value
  },
}

const boolean: Codec<boolean> = {
  write: (writer, value) => writer.byte(Number(value)),
  read(reader) {
    const value = reader.byte()
    if (value > 1) throw new Error('方案开关无效')
    return value === 1
  },
}

const text: Codec<string> = {
  write: (writer, value) => writer.text(value),
  read: reader => reader.text(),
}

function optional<T>(codec: Codec<T>): Codec<T | null> {
  return {
    write(writer, value) {
      writer.byte(value === null ? 0 : 1)
      if (value !== null) codec.write(writer, value)
    },
    read(reader) { return boolean.read(reader) ? codec.read(reader) : null },
  }
}

function catalogId<T extends string = string>(ids: readonly string[]): Codec<T> {
  const indexes = new Map(ids.map((id, index) => [id, index + 1]))
  return {
    write(writer, value) {
      const index = indexes.get(value) ?? 0
      writer.uint(index)
      if (!index) writer.text(value)
    },
    read(reader) {
      const index = reader.uint()
      const id = index ? ids[index - 1] : reader.text()
      if (id === undefined) throw new Error('方案编号无效')
      return id as T
    },
  }
}

function list<T>(item: Codec<T>): Codec<T[]> {
  return {
    write(writer, values) {
      writer.uint(values.length)
      for (const value of values) item.write(writer, value)
    },
    read(reader) { return Array.from({ length: reader.length() }, () => item.read(reader)) },
  }
}

function byId<Key extends string, Value>(id: Codec<Key>, value: Codec<Value>): Codec<Partial<Record<Key, Value>>> {
  return {
    write(writer, entries) {
      const pairs = Object.entries(entries) as [Key, Value][]
      writer.uint(pairs.length)
      for (const [key, item] of pairs) {
        id.write(writer, key)
        value.write(writer, item)
      }
    },
    read(reader) {
      const entries = Array.from({ length: reader.length() }, () => [id.read(reader), value.read(reader)] as const)
      return Object.fromEntries(entries) as Partial<Record<Key, Value>>
    },
  }
}

function scalar<T>(sample: T): Codec<T> {
  const codec = sample === null ? optional(number) : typeof sample === 'boolean' ? boolean
    : typeof sample === 'string' ? text : number
  return codec as Codec<T>
}

function record<T extends object>(defaults: T, custom: { [K in keyof T]?: Codec<T[K]> } = {}): Codec<T> {
  const fields = (Object.keys(defaults) as (keyof T)[]).map(key => {
    const codec = custom[key] ?? scalar(defaults[key])
    return { key, codec, serialized: JSON.stringify(defaults[key]) }
  })
  return {
    write(writer, value) {
      for (const [index, { key, codec, serialized }] of fields.entries()) {
        const item = value[key]
        if (item === undefined || JSON.stringify(item) === serialized) continue
        writer.uint(index + 1)
        codec.write(writer, item)
      }
      writer.byte(0)
    },
    read(reader) {
      const value = { ...defaults }
      let previous = 0
      for (let index = reader.uint(); index; index = reader.uint()) {
        const field = fields[index - 1]
        if (!field || index <= previous) throw new Error('方案字段无效')
        previous = index
        value[field.key] = field.codec.read(reader)
      }
      return value
    },
  }
}

const gearId = catalogId(shareIds.gear)
const moduleId = catalogId(shareIds.moduleId)
const supportId = catalogId<Scenario['supports'][number]>(shareIds.support)
const bond: Codec<BondSetting> = {
  write: (writer, { count, stacks }) => writer.uint(stacks * 9 + count),
  read(reader) {
    const packed = reader.uint()
    return { count: packed % 9, stacks: Math.floor(packed / 9) }
  },
}

const morphs = { attackers: 0, penetrationStacks: 0, defeats: 0, firstCastStacks: 0, blocked: false, splash: false }
const lappland = { fieldSeconds: null, travelSeconds: 0, bodyHits: true }
const coreBonds = {
  sargonCasts: 1, kjeragCold: false, egirAttack: 0, kazimierzDeployments: 1,
  ursusBlock: false, lethaniaBands: 0, lethaniaBandSeconds: 7,
}
const civilightAttack = { egirAttack: 0, normalEquipment: 0, advancedEquipment: 0 }
const civilightLoadout = record<NonNullable<Scenario['civilightLoadout']>>({
  elite: true, moduleId: '', gear: [], hammerMask: undefined, potentialRank: undefined,
}, { moduleId, gear: list(optional(gearId)) })

// SD5 按这里的顺序编号，解码时也使用这里的默认值。新增字段放在末尾。
const scenario = record<Scenario>({
  operator: '', tier: 0, elite: true, skill: '', moduleId: '', potentialRank: 0,
  boss: 'mode_multi_abyss:boss_1', gear: [], strategy: '', bondSettings: {},
  supports: [], supportStartTimes: {}, skadiAttack: null, supportAttack: null, civilightAttack, civilightLoadout: null,
  arcaneMember: false, owned: false, eliteCount: 4, extraSpeed: 0, hp: 100, trackHp: false,
  overloadHits: 4, heyakHitGapFrames: 0, talulahWaveHits: 0, talulahFlightFrames: 0, talulahTrail: false,
  surtrBlocked: false, degenbrecherBlocked: false, carrionStacks: 0, targetDistance: null,
  activeBondKinds: null, sameBondAllies: 0,
  pallasHp: 100, pallasBlocked: false, pallasFrontAlly: false, nearlBlocker: 'none', nearlDeploymentHits: 1, nearlSunHits: true,
  morphs, lappland, coreBonds, thorn2NearbyAlly: false, thorn2DoubledSpeed: false, thorn2AlchemyHits: true,
  silverashMelee: false, huangBlocked: false, huangAboveHalf: true, sharpBlocked: false,
  lemuenFieldSeconds: null, lemuenSwiftStacks: 0, lemuenWanted: true,
  sixBlocked: false, sixCompanion: false, sixIncomingInterval: 0, sixContacts: 0, sixSelfHp: 100, sixSpecial: false,
  sixFlowAttack: 0, sixFlowInterval: 1.6, sixFlowArts: false,
  gearPriorCasts: 0, gearRedeploys: 0, gearKineticStacks: 0, gearHammerMask: 0, gearPalsy: false,
  gearBossAttackInterval: 0, gearFlagFieldSeconds: null, gearDrumDefeatTimes: [],
  wisdelFullSplash: true, rosmontisSplash: false, tockaElite: true,
}, {
  operator: catalogId(shareIds.operator), skill: catalogId(shareIds.skill), moduleId, boss: catalogId(shareIds.boss),
  strategy: catalogId(shareIds.strategy), gear: list(gearId),
  bondSettings: byId(catalogId(shareIds.bond), bond) as Codec<Scenario['bondSettings']>,
  supports: list(supportId), supportStartTimes: byId(supportId, number),
  civilightAttack: record(civilightAttack), civilightLoadout: optional(civilightLoadout),
  morphs: record(morphs), lappland: record<Scenario['lappland']>(lappland), coreBonds: record(coreBonds),
  gearDrumDefeatTimes: list(number),
})

function checksum(bytes: Iterable<number>) {
  let crc = 0xffff
  for (const byte of bytes) {
    crc ^= byte << 8
    for (let bit = 0; bit < 8; bit++) crc = ((crc << 1) ^ (crc & 0x8000 ? 0x1021 : 0)) & 0xffff
  }
  return crc
}

export function packScenario(value: Scenario) {
  const writer = new Writer()
  scenario.write(writer, value)
  const crc = checksum(writer.data)
  writer.byte(crc & 0xff)
  writer.byte(crc >> 8)
  return writer.data
}

export function unpackScenario(bytes: Uint8Array) {
  if (bytes.length < 3) throw new Error('方案码不完整')
  const payload = bytes.subarray(0, -2)
  if (checksum(payload) !== bytes[bytes.length - 2] + 256 * bytes[bytes.length - 1]) throw new Error('方案码校验失败')
  const reader = new Reader(payload)
  const value = scenario.read(reader)
  if (reader.remaining) throw new Error('方案码存在多余数据')
  return value
}
