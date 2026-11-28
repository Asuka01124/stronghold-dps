import { bosses, bonds, catalog, equipment, modeledSkills, modeledStrategy, modules, operators, strategies } from './catalog'

export type Scenario = {
  operator: string; tier: number; elite: boolean; skill: string; moduleId: string
  boss: string; gear: string[]; strategy: string
  agile: number; arcane: number; precise: number; agileOn: boolean; arcaneOn: boolean; arcaneMember: boolean
  owned: boolean; eliteCount: number; extraSpeed: number; hp: number; distance: number
  overloadHits: number; trackHp: boolean; arcaneCount: number; preciseCount: number
}

export const sourceLinks = [
  ['PRTS 盟约、策略与装备', 'https://prts.wiki/w/卫戍协议·规程/PRTS盟约记录'],
  ['PRTS 卫戍协议规则', 'https://prts.wiki/w/卫戍协议'],
  ['国服数据快照', `https://github.com/Kengxxiao/ArknightsGameData/commit/${catalog.version.revision}`],
] as const

export const defaultBoss = 'mode_multi_abyss:boss_1'
const initialGear = ['chess_item_6_03_e_a', 'chess_item_3_07_e_a', 'chess_item_3_09_e_a']
const gearAlias: Record<string, string> = {
  morph: 'chess_item_6_03_e_a', arcane: 'chess_item_3_07_e_b',
  hammer: 'chess_item_3_09_e_a', hammerElite: 'chess_item_3_09_e_b',
  scope: 'chess_item_3_02_e_a', scopeElite: 'chess_item_3_02_e_b',
}

export function profile(scenario: Scenario) {
  return operators[scenario.operator].tiers[scenario.tier][Number(scenario.elite)]
}

export function selectedSkill(scenario: Scenario) {
  return profile(scenario).skillOptions.find(skill => skill.id === scenario.skill)
}

export function updateProfile(scenario: Scenario, defaultModule = false) {
  const data = profile(scenario)
  if (!selectedSkill(scenario)) {
    scenario.skill = (data.skillOptions.find(skill => skill.id === data.defaultSkill) ?? data.skillOptions[0])?.id ?? ''
  }
  if (!data.moduleIds.includes(scenario.moduleId)) scenario.moduleId = ''
  if (defaultModule && data.moduleIds.includes(data.defaultModule)) scenario.moduleId = data.defaultModule
}

export function selectOperator(scenario: Scenario, id: string) {
  scenario.operator = id
  scenario.tier = operators[id].defaultTier
  scenario.skill = ''
  scenario.moduleId = ''
  scenario.arcaneMember = false
  updateProfile(scenario, true)
}

export function example(operator = 'acrbot'): Scenario {
  const scenario: Scenario = {
    operator, tier: operators[operator].defaultTier, elite: true, skill: '', moduleId: '',
    boss: defaultBoss, gear: operator === 'acrbot' ? [...initialGear] : [], strategy: '',
    agile: 270, arcane: 200, precise: 0, agileOn: true, arcaneOn: true, arcaneMember: false,
    owned: false, eliteCount: 4, extraSpeed: 0, hp: 100, distance: operator === 'wisdel' ? 4 : 2,
    overloadHits: 4, trackHp: false, arcaneCount: 2, preciseCount: 0,
  }
  updateProfile(scenario, true)
  return scenario
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export function slotCount(scenario: Scenario) {
  return profile(scenario).equipmentSlots
}

export function worn(scenario: Scenario) {
  return scenario.gear.slice(0, slotCount(scenario)).map(id => equipment[id]).filter(Boolean)
}

export function hasBond(scenario: Scenario, id: string) {
  const gear = worn(scenario)
  return profile(scenario).bondIds.includes(id)
    || (gear.some(item => item.model === 'morph') && gear.some(item => item.bond === id))
}

export function hasArcane(scenario: Scenario) {
  return scenario.arcaneMember || hasBond(scenario, 'arcaneShip')
}

export const numberFields = {
  agile: [0, 10000], arcane: [0, 10000], precise: [0, 10000], hp: [0, 100], distance: [0, 20],
  eliteCount: [0, 8], extraSpeed: [-80, 600], overloadHits: [0, 4], arcaneCount: [0, 8], preciseCount: [0, 8],
} as const

export function readScenario(input: unknown): Scenario | null {
  if (!input || typeof input !== 'object') return null
  const raw = input as Record<string, unknown>
  if (typeof raw.operator !== 'string' || !Object.hasOwn(operators, raw.operator)) return null
  const result = example(raw.operator)
  if (typeof raw.tier === 'number' && Object.hasOwn(operators[result.operator].tiers, raw.tier)) result.tier = raw.tier
  const legacyBoss: Record<string, string> = { armor: defaultBoss, armorCore: 'mode_multi_abyss:boss_8', quntus: 'mode_multi_abyss:boss_4', dummy: 'trainingDummy' }
  if (typeof raw.boss === 'string') {
    const id = legacyBoss[raw.boss] ?? raw.boss
    if (Object.hasOwn(bosses, id)) result.boss = id
  }
  if (Array.isArray(raw.gear)) {
    result.gear = raw.gear.slice(0, 6).map((id: unknown) => {
      if (typeof id !== 'string') return 'none'
      const current = raw.tier === undefined ? gearAlias[id] ?? id : id
      return Object.hasOwn(equipment, current) && ['EQUIP', 'none'].includes(equipment[current].kind) ? current : 'none'
    })
  }
  if (typeof raw.skill === 'string') result.skill = raw.skill
  if (typeof raw.moduleId === 'string') result.moduleId = raw.moduleId
  else if (raw.module === false) result.moduleId = ''
  if (typeof raw.strategy === 'string' && Object.hasOwn(strategies, raw.strategy)) result.strategy = raw.strategy
  else if (raw.command === true) result.strategy = modeledStrategy
  for (const key of ['elite', 'agileOn', 'arcaneOn', 'arcaneMember', 'owned', 'trackHp'] as const) {
    if (typeof raw[key] === 'boolean') result[key] = raw[key]
  }
  for (const key of Object.keys(numberFields) as (keyof typeof numberFields)[]) {
    const value = raw[key]
    if (typeof value !== 'number' || !Number.isFinite(value)) continue
    const [min, max] = numberFields[key]
    const bounded = clamp(value, min, max)
    result[key] = key === 'hp' || key === 'distance' ? bounded : Math.round(bounded)
  }
  updateProfile(result)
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

function framesAt(interval: number, speed: number) {
  return Math.max(1, Math.round(interval * bossFps * 100 / clamp(speed, 20, 600)))
}

export function arcaneEnabled(scenario: Scenario) {
  return scenario.arcaneOn && scenario.arcaneCount >= bonds.arcaneShip.count && hasArcane(scenario)
}

export function unavailable(scenario: Scenario): string[] {
  const skill = selectedSkill(scenario)
  const reasons = []
  if (!skill || !modeledSkills.has(skill.id)) reasons.push('所选技能')
  for (const item of worn(scenario)) if (!item.modeled) reasons.push(item.label)
  if (scenario.strategy && scenario.strategy !== modeledStrategy) reasons.push(strategies[scenario.strategy].name)
  return [...new Set(reasons)]
}

export function calculate(scenario: Scenario): Result | null {
  const skill = selectedSkill(scenario)
  if (!skill?.params || unavailable(scenario).length) return null
  const op = profile(scenario)
  const boss = bosses[scenario.boss]
  const gear = worn(scenario)
  const wisdel = skill.id === 'skchr_wisdel_2'
  const heyak = skill.id === 'skchr_heyak_2'
  const moduleStats = modules[scenario.moduleId]?.phases[op.moduleLevel]?.stats ?? {}
  const moduleWisdel = wisdel && scenario.moduleId === 'uniequip_002_wisdel'
  const agile = bonds.skillfulShip.values!
  const arcane = bonds.arcaneShip.values!
  const precise = bonds.preciShip.values!
  const arcaneActive = arcaneEnabled(scenario)
  const preciseActive = scenario.preciseCount >= bonds.preciShip.count && hasBond(scenario, 'preciShip')
  const pierce = preciseActive && scenario.preciseCount >= precise.power_bond_char_cnt
  const baseResistance = boss.resistance - (heyak && scenario.moduleId === 'uniequip_002_heyak' ? 10 : 0)
  const defense = boss.defense * (pierce ? 1 - precise.power_def_penetrate : 1)
  const bonusAttack = gear.reduce((sum, item) => sum + (item.attack ?? 0), 0)
    + (scenario.owned ? 0.1 : 0)
    + (scenario.elite && scenario.strategy === modeledStrategy ? scenario.eliteCount * catalog.commandAttack : 0)
    + (preciseActive ? precise.base_atk + scenario.precise * precise.atk_per_stack : 0)
  const attack = (op.attack + (moduleStats.atk ?? 0)) * op.attackMultiplier * (1 + (skill.params.atk ?? 0) + bonusAttack)
  const speed = clamp(op.speed + scenario.extraSpeed + (moduleStats.attack_speed ?? 0)
    + (scenario.agileOn ? agile.base_attack_speed + scenario.agile * agile.attack_speed_per_stack : 0)
    + gear.reduce((sum, item) => sum + (item.speed ?? 0), 0), 20, 600)
  const interval = op.interval + (skill.params.base_attack_time ?? 0)
  const frames = framesAt(interval, speed)
  let nextSpeed: number | null = null
  for (let candidate = Math.floor(speed) + 1; candidate <= 600; candidate += 1) {
    if (framesAt(interval, candidate) < frames) {
      nextSpeed = candidate
      break
    }
  }

  const damageMultiplier = gear.reduce((value, item) =>
    value * (item.radius !== undefined && scenario.distance > item.radius ? item.multiplier ?? 1 : 1), 1)
  const points: Point[] = [{ time: 0, total: 0 }]
  const records = new Map<string, DamageRow>()
  let total = 0
  let shots = 0
  let resistanceLoss = 0
  const maxLoss = Math.min(-arcane.magic_res_max_min, -arcane.magic_res_max_base - arcane.magic_res_max_per_stack * scenario.arcane)
  const initialHp = boss.hp * scenario.hp / 100
  const trackHp = scenario.trackHp && boss.hp > 0
  let remaining = initialHp
  let phaseReduction = false
  const add = (label: string, type: DamageRow['type'], raw: number): boolean => {
    if (raw <= 0 || (trackHp && remaining <= 0)) return false
    const resistance = baseResistance - resistanceLoss
    const effective = pierce && resistance > 0 ? resistance * (1 - precise.power_magic_resist_penetrate) : resistance
    const basic = type === '物理' ? Math.max(raw * 0.05, raw - defense)
      : raw * Math.max(0.05, 1 - effective / 100)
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
    return true
  }

  const damageSegment = (label: string, type: DamageRow['type'], raw: number) => {
    if (!add(label, type, raw) || !arcaneActive) return
    add('奥术附伤', '法术', attack * (arcane.atk_base + arcane.atk_per_stack * scenario.arcane))
    if (scenario.arcaneCount >= arcane.power_bond_char_cnt) {
      resistanceLoss = Math.min(maxLoss, resistanceLoss - arcane.magic_res_add)
    }
  }

  for (let frame = frames; frame <= skill.duration * bossFps; frame += frames) {
    if (trackHp && remaining <= 0) break
    shots += 1
    const overload = wisdel && frame > skill.duration * bossFps / 2
    const burst = heyak ? 9 : overload ? scenario.overloadHits : 1
    const scale = heyak ? skill.params['attack@atk_scale'] : overload ? skill.params['attack@atk_scale_ol'] : 1
    const raw = attack * scale * (wisdel ? moduleWisdel && op.moduleLevel > 1 ? 1.2 : 1.15 : 1)
    for (let index = 0; index < burst; index += 1) {
      damageSegment(heyak ? '群星逶迤 · 弹体' : overload ? '过载弹体' : '主攻击', heyak ? '法术' : '物理', raw)
      if (!wisdel) continue
      for (let aftershock = 0; aftershock < (moduleWisdel ? 2 : 1); aftershock += 1) {
        damageSegment('余震', '物理', raw * 0.5)
      }
    }
    points.push({ time: frame / bossFps, total })
  }
  if (points.at(-1)?.time !== skill.duration) points.push({ time: skill.duration, total })
  return {
    dps: total / skill.duration, total, window: skill.duration, shots, frames, speed, attack, phaseReduction,
    arcaneActive, nextSpeed, rows: Array.from(records.values()), points,
  }
}
