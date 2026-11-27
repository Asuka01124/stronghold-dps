export const operators = {
  acrbot: {
    name: '暴躁铁皮', alias: '大丑', family: 'Ⅴ 阶 · 特殊干员', skill: '大丑的愤怒', code: 'S1',
    window: 20, interval: 1.6, reduction: [0.6, 0.6], attack: [691, 821],
    boost: [1.6, 1.9], trait: [0.6, 1.2], slots: [4, 6], overload: [0, 0],
    source: 'https://prts.wiki/w/“暴躁铁皮”',
  },
  wisdel: {
    name: '维什戴尔', alias: '维神 W', family: 'Ⅴ 阶 · 自选配置', skill: '饱和复仇', code: 'S2',
    window: 25, interval: 2.1, reduction: [0.5, 0.7], attack: [583, 652],
    boost: [0.16, 0.25], trait: [0, 0], slots: [2, 2], overload: [0.65, 0.7],
    source: 'https://prts.wiki/w/维什戴尔',
  },
} as const

export const bosses = {
  armor: { name: '假想敌：胄', phase: '普通领袖', hp: 3940000, defense: 1000, resistance: 25, lowHp: true },
  armorCore: { name: '假想敌：胄', phase: '隐秘核心', hp: 6840000, defense: 1200, resistance: 30, lowHp: true },
  quntus: { name: '盐风主教昆图斯', phase: '普通领袖', hp: 4370000, defense: 500, resistance: 40, lowHp: false },
  dummy: { name: '零防抗木桩', phase: '测试目标', hp: 0, defense: 0, resistance: 0, lowHp: false },
} as const

export const equipment = {
  none: { name: '未装备', detail: '', attack: 0, speed: 0, distanceBonus: 0 },
  morph: { name: '变形同构体', detail: '转职配件', attack: 0, speed: 0, distanceBonus: 0 },
  arcane: { name: '奥术法阵', detail: '奥术转职', attack: 0, speed: 0, distanceBonus: 0 },
  hammer: { name: '加速维式重锤', detail: '攻击 +25%，攻速 +30', attack: 0.25, speed: 30, distanceBonus: 0 },
  hammerElite: { name: '加速维式重锤 · 进阶', detail: '攻击 +45%，攻速 +30', attack: 0.45, speed: 30, distanceBonus: 0 },
  scope: { name: '精准狙击镜', detail: '超过 3 格时伤害 +30%', attack: 0, speed: 0, distanceBonus: 0.3 },
  scopeElite: { name: '精准狙击镜 · 进阶', detail: '超过 3 格时伤害 +50%', attack: 0, speed: 0, distanceBonus: 0.5 },
} as const

export type OperatorId = keyof typeof operators
export type BossId = keyof typeof bosses
export type EquipmentId = keyof typeof equipment
export type Scenario = {
  operator: OperatorId
  elite: boolean
  boss: BossId
  gear: EquipmentId[]
  agile: number
  arcane: number
  agileOn: boolean
  arcaneOn: boolean
  arcaneMember: boolean
  owned: boolean
  module: boolean
  command: boolean
  eliteCount: number
  extraSpeed: number
  hp: number
  distance: number
  overloadHits: number
  trackHp: boolean
}

export const sourceLinks = [
  ['PRTS 盟约、策略与装备', 'https://prts.wiki/w/卫戍协议·规程/PRTS盟约记录'],
  ['PRTS 领袖回合机制', 'https://prts.wiki/w/卫戍协议/作战机制/Sandbox'],
  ['国服 11 月 16 日数据快照', 'https://github.com/Kengxxiao/ArknightsGameData/commit/7e56005'],
] as const

export function example(operator: OperatorId = 'acrbot'): Scenario {
  return {
    operator, elite: true, boss: 'armor',
    gear: operator === 'acrbot' ? ['morph', 'arcane', 'hammer', 'none', 'none', 'none'] : ['hammerElite', 'scope'],
    agile: 270, arcane: 200, agileOn: true, arcaneOn: true,
    arcaneMember: operator === 'wisdel', owned: false, module: operator === 'wisdel',
    command: false, eliteCount: 4, extraSpeed: 0, hp: 100, distance: operator === 'wisdel' ? 4 : 2,
    overloadHits: 4, trackHp: false,
  }
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export function slotCount(scenario: Scenario): number {
  return operators[scenario.operator].slots[Number(scenario.elite)]
}

export function worn(scenario: Scenario): EquipmentId[] {
  return scenario.gear.slice(0, slotCount(scenario))
}

export function hasArcane(scenario: Scenario): boolean {
  const gear = worn(scenario)
  return scenario.arcaneMember || (gear.includes('morph') && gear.includes('arcane'))
}

export const numberFields = {
  agile: [0, 10000], arcane: [0, 10000], hp: [0, 100], distance: [0, 20],
  eliteCount: [0, 8], extraSpeed: [-80, 600], overloadHits: [0, 4],
} as const

export function readScenario(input: unknown): Scenario | null {
  if (!input || typeof input !== 'object') return null
  const raw = input as Record<string, unknown>
  if (typeof raw.operator !== 'string' || !Object.hasOwn(operators, raw.operator)) return null
  const result = example(raw.operator as OperatorId)
  if (typeof raw.boss === 'string' && Object.hasOwn(bosses, raw.boss)) result.boss = raw.boss as BossId
  if (Array.isArray(raw.gear)) {
    result.gear = raw.gear.slice(0, 6).map((id: unknown) =>
      typeof id === 'string' && Object.hasOwn(equipment, id) ? id as EquipmentId : 'none',
    )
  }
  for (const key of ['elite', 'agileOn', 'arcaneOn', 'arcaneMember', 'owned', 'module', 'command', 'trackHp'] as const) {
    if (typeof raw[key] === 'boolean') result[key] = raw[key]
  }
  for (const key of Object.keys(numberFields) as (keyof typeof numberFields)[]) {
    const value = raw[key]
    const [min, max] = numberFields[key]
    if (typeof value === 'number' && Number.isFinite(value)) {
      const bounded = clamp(value, min, max)
      result[key] = key === 'hp' || key === 'distance' ? bounded : Math.round(bounded)
    }
  }
  return result
}

export type DamageRow = { label: string; type: '物理' | '法术'; hits: number; total: number }
export type Point = { time: number; total: number }
export type Result = {
  dps: number; total: number; window: number; shots: number; frames: number; speed: number
  attack: number; phaseReduction: boolean; arcaneActive: boolean; nextSpeed: number | null
  rows: DamageRow[]; points: Point[]
}

export const bossFps = 20

function framesAt(interval: number, speed: number): number {
  return Math.max(1, Math.round(interval * bossFps * 100 / clamp(speed, 20, 600)))
}

export function calculate(scenario: Scenario): Result {
  const op = operators[scenario.operator]
  const boss = bosses[scenario.boss]
  const tier = Number(scenario.elite)
  const gear = worn(scenario).map(id => equipment[id])
  const wisdel = scenario.operator === 'wisdel'
  const hasModule = wisdel && scenario.elite && scenario.module
  const arcaneActive = scenario.arcaneOn && hasArcane(scenario)
  const bonusAttack = gear.reduce((sum, item) => sum + item.attack, 0)
    + (scenario.owned ? 0.1 : 0)
    + (scenario.elite && scenario.command ? scenario.eliteCount * 0.1 : 0)
  const attack = (op.attack[tier] + (hasModule ? 45 : 0)) * (1 + op.boost[tier] + op.trait[tier] + bonusAttack)
  const speed = clamp(100 + scenario.extraSpeed + (hasModule ? 5 : 0)
    + (scenario.agileOn ? 10 + scenario.agile : 0) + gear.reduce((sum, item) => sum + item.speed, 0), 20, 600)
  const interval = op.interval - op.reduction[tier]
  const frames = framesAt(interval, speed)
  let nextSpeed: number | null = null
  for (let candidate = Math.floor(speed) + 1; candidate <= 600; candidate += 1) {
    if (framesAt(interval, candidate) < frames) {
      nextSpeed = candidate
      break
    }
  }

  const damageMultiplier = scenario.distance > 3 ? gear.reduce((value, item) => value * (1 + item.distanceBonus), 1) : 1
  const points: Point[] = [{ time: 0, total: 0 }]
  const records = new Map<string, DamageRow>()
  let total = 0
  let shots = 0
  const initialHp = boss.hp * scenario.hp / 100
  const trackHp = scenario.trackHp && boss.hp > 0
  let remaining = initialHp
  let phaseReduction = false
  const add = (label: string, type: DamageRow['type'], raw: number) => {
    if (raw <= 0 || (trackHp && remaining <= 0)) return
    const basic = type === '物理' ? Math.max(raw * 0.05, raw - boss.defense)
      : raw * Math.max(0.05, 1 - boss.resistance / 100)
    const reduced = boss.lowHp && (trackHp ? remaining : initialHp) < boss.hp * 0.2
    phaseReduction ||= reduced
    const damage = basic * damageMultiplier * (reduced ? 0.5 : 1)
    const applied = trackHp ? Math.min(damage, remaining) : damage
    const row = records.get(label) ?? { label, type, hits: 0, total: 0 }
    row.hits += 1
    row.total += applied
    records.set(label, row)
    total += applied
    if (trackHp) remaining -= applied
  }
  const arcaneDamage = () => {
    if (arcaneActive) add('奥术附伤', '法术', attack * (0.2 + 0.004 * scenario.arcane))
  }

  for (let frame = frames; frame <= op.window * bossFps; frame += frames) {
    if (trackHp && remaining <= 0) break
    shots += 1
    const overload = wisdel && frame > op.window * bossFps / 2
    const burst = overload ? Math.round(scenario.overloadHits) : 1
    const raw = attack * (overload ? op.overload[tier] : 1) * (wisdel ? 1.15 : 1)
    for (let n = 0; n < burst; n += 1) {
      add(overload ? '过载弹体' : '主攻击', '物理', raw)
      arcaneDamage()
      if (wisdel) {
        for (let index = 0; index < (hasModule ? 2 : 1); index += 1) {
          add('余震', '物理', raw * 0.5)
          arcaneDamage()
        }
      }
    }
    points.push({ time: frame / bossFps, total })
  }
  if (points.at(-1)?.time !== op.window) points.push({ time: op.window, total })
  return {
    dps: total / op.window, total, window: op.window, shots, frames, speed, attack, phaseReduction,
    arcaneActive, nextSpeed, rows: Array.from(records.values()), points,
  }
}
