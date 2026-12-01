import { bosses, bonds, carrionStrategy, catalog, commandStrategy, equipment, modeledBonds, modeledSkills, modeledStrategies, modules, operators, strategies } from './catalog'
import { degenbrecherAttackBonus, degenbrecherTimeline } from './degenbrecher'
import { ireneTimeline } from './irene'
import { surtrTimeline } from './surtr'
import type { TimelineHit } from './skill-timeline'
import { defaultSupportAttack, isSupportId, supportAttackRange, supports, type SupportId } from './support'

export type BondSetting = { count: number; stacks: number }

export type Scenario = {
  operator: string; tier: number; elite: boolean; skill: string; moduleId: string
  boss: string; gear: string[]; strategy: string
  bondSettings: Record<string, BondSetting>; arcaneMember: boolean
  owned: boolean; eliteCount: number; extraSpeed: number; hp: number
  overloadHits: number; heyakHitGapFrames: number; trackHp: boolean
  talulahWaveHits: number; talulahFlightFrames: number; talulahTrail: boolean
  surtrBlocked: boolean; degenbrecherBlocked: boolean
  support: SupportId | ''; supportAttack: number | null
  carrionStacks: number
}

export const sourceLinks = [
  ['PRTS 盟约、策略与装备', 'https://prts.wiki/w/卫戍协议·规程/PRTS盟约记录'],
  ['PRTS 卫戍协议规则', 'https://prts.wiki/w/卫戍协议'],
  ['国服数据快照', `https://github.com/Kengxxiao/ArknightsGameData/commit/${catalog.version.revision}`],
] as const

export const defaultBoss = 'mode_multi_abyss:boss_1'
export const bossFps = 20
// 维什戴尔攻击与弹体预制体的固定延迟（秒）。
const wisdelTiming = { shotGap: 0.1, s2ProjectileDelay: 0.1, aftershockDelay: 0.15, s1ExtraAftershocks: [0.5, 0.65] }
// 技能预制体的触发间隔为原始战斗帧 80 / 60 帧（30 帧/秒），每波单独映射到页面时间轴。
const talulahWaveIntervals = [80 / 30, 60 / 30] as const
const burn = { threshold: 1000, bossThreshold: 2000, damage: 7000, duration: 10, resistanceLoss: 20, trailRefresh: 5 }
const initialGear = ['chess_item_6_03_e_a', 'chess_item_3_07_e_a', 'chess_item_3_09_e_a']
const emptyBondExamples = new Set(['wisdel', 'chess_char_6_16_a', 'chess_char_5_03_a', 'chess_char_6_13_a', 'chess_char_6_14_a'])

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
    bondSettings: emptyBondExamples.has(operator) ? {} : { skillfulShip: defaultBond('skillfulShip'), arcaneShip: defaultBond('arcaneShip') },
    arcaneMember: false,
    owned: false, eliteCount: 4, extraSpeed: 0, hp: 100,
    overloadHits: 4, heyakHitGapFrames: 0, trackHp: false,
    talulahWaveHits: 1, talulahFlightFrames: 0, talulahTrail: false, surtrBlocked: false, degenbrecherBlocked: false,
    support: '', supportAttack: null,
    carrionStacks: 0,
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
  hp: [0, 100], eliteCount: [0, 8], extraSpeed: [-80, 600], overloadHits: [0, 4],
  heyakHitGapFrames: [0, 16 * bossFps],
  talulahWaveHits: [0, 13], talulahFlightFrames: [0, 25 * bossFps],
  carrionStacks: [0, carrionStrategy.maxStacks],
} as const

export const bondNumberFields = { count: [0, 8], stacks: [0, 999] } as const

export function defaultBond(id: string): BondSetting {
  const model = modeledBonds.get(id)!
  return { count: model.count ?? bonds[id].count, stacks: model.stacks ?? 0 }
}

function readBond(id: string, count: unknown, stacks: unknown): BondSetting {
  const defaults = defaultBond(id)
  return {
    count: typeof count === 'number' && Number.isFinite(count) ? Math.round(clamp(count, ...bondNumberFields.count)) : defaults.count,
    stacks: typeof stacks === 'number' && Number.isFinite(stacks) ? Math.round(clamp(stacks, ...bondNumberFields.stacks)) : defaults.stacks,
  }
}

export function readScenario(input: unknown): Scenario | null {
  if (!input || typeof input !== 'object') return null
  const raw = input as Record<string, unknown>
  if (typeof raw.operator !== 'string' || !Object.hasOwn(operators, raw.operator)) return null
  const result = example(raw.operator)
  if (typeof raw.tier === 'number' && Object.hasOwn(operators[result.operator].tiers, raw.tier)) result.tier = raw.tier
  if (typeof raw.boss === 'string' && Object.hasOwn(bosses, raw.boss)) result.boss = raw.boss
  if (Array.isArray(raw.gear)) {
    result.gear = raw.gear.slice(0, 6).map((id: unknown) => {
      if (typeof id !== 'string') return 'none'
      return Object.hasOwn(equipment, id) && ['EQUIP', 'none'].includes(equipment[id].kind) ? id : 'none'
    })
  }
  if (typeof raw.skill === 'string') result.skill = raw.skill
  if (typeof raw.moduleId === 'string') result.moduleId = raw.moduleId
  if (typeof raw.strategy === 'string' && Object.hasOwn(strategies, raw.strategy)) result.strategy = raw.strategy
  if (isSupportId(raw.support)) result.support = raw.support
  if (result.support === 'civilight' && typeof raw.supportAttack === 'number' && Number.isFinite(raw.supportAttack)) {
    result.supportAttack = Math.round(clamp(raw.supportAttack, ...supportAttackRange))
  }
  for (const key of ['elite', 'arcaneMember', 'owned', 'trackHp', 'talulahTrail', 'surtrBlocked', 'degenbrecherBlocked'] as const) {
    if (typeof raw[key] === 'boolean') result[key] = raw[key]
  }
  if (raw.bondSettings && typeof raw.bondSettings === 'object' && !Array.isArray(raw.bondSettings)) {
    result.bondSettings = {}
    for (const [id, setting] of Object.entries(raw.bondSettings)) {
      const model = modeledBonds.get(id)
      if (!model || !setting || typeof setting !== 'object') continue
      if (model.stacks !== undefined && typeof setting.stacks === 'number' &&
          setting.stacks > bondNumberFields.stacks[1]) return null
      const bond = readBond(id, setting.count, setting.stacks)
      if (model.toggle) {
        const enabled = defaultBond(id)
        if (bond.count < enabled.count || bond.stacks < enabled.stacks) continue
        result.bondSettings[id] = enabled
      } else if (!model.tiers || bond.count >= bonds[id].count) {
        result.bondSettings[id] = bond
      }
    }
  }
  for (const key of Object.keys(numberFields) as (keyof typeof numberFields)[]) {
    const value = raw[key]
    if (typeof value !== 'number' || !Number.isFinite(value)) continue
    const [min, max] = numberFields[key]
    const bounded = clamp(value, min, max)
    result[key] = key === 'hp' ? bounded : Math.round(bounded)
  }
  updateProfile(result)
  return result
}

export type DamageRow = { label: string; type: '物理' | '法术' | '元素'; hits: number; total: number }
type HitModifiers = Pick<TimelineHit, 'defenseIgnore' | 'defenseIgnoreChance' | 'fixedDefenseIgnore' | 'damageMultiplier'>
type DamageHit = Pick<DamageRow, 'label' | 'type'> & HitModifiers & {
  raw: number; wisdelEvent?: 'mark' | 'aftershock'; convertsDuringBurn?: boolean
}
export type Point = { time: number; total: number }
export type Result = {
  dps: number; total: number; window: number; shots: number; frames: number; speed: number
  attack: number; phaseReduction: boolean; arcaneActive: boolean; nextSpeed: number | null
  waveIntervals?: readonly [number, number]
  fixedTiming?: boolean
  rows: DamageRow[]; points: Point[]
}

function framesAt(interval: number, speed: number) {
  return Math.max(1, Math.round(interval * bossFps * 100 / clamp(speed, 20, 600)))
}

function physicalDamage(raw: number, defense: number, preciseIgnore: number, hit?: HitModifiers) {
  const reduced = defense - (hit?.fixedDefenseIgnore ?? 0)
  const damageAt = (ignore: number) => Math.max(raw * 0.05, raw - Math.max(0, reduced * Math.max(0, 1 - ignore)))
  const normal = damageAt(preciseIgnore)
  const skillIgnore = hit?.defenseIgnore ?? 0
  const chance = hit?.defenseIgnoreChance ?? 1
  return skillIgnore ? normal * (1 - chance) + damageAt(preciseIgnore + skillIgnore) * chance : normal
}

type BondEffect = {
  attack?: number; speed?: number; damage?: number; fragility?: number; pierce?: boolean; spRatio?: number
  arcaneScale?: number; resistanceLoss?: { step: number; cap: number }
}

function bondEffect(scenario: Scenario, id: string, { count, stacks }: BondSetting): BondEffect {
  const bond = bonds[id]
  const data = bond.values!
  if (count < bond.count) return {}

  switch (id) {
    case 'skillfulShip':
      return { speed: data.base_attack_speed + stacks * data.attack_speed_per_stack }
    case 'arcaneShip': {
      const member = hasArcane(scenario)
      const powered = count >= data.power_bond_char_cnt
      return {
        arcaneScale: member ? data.atk_base + stacks * data.atk_per_stack : 0,
        resistanceLoss: powered ? {
          step: -data.magic_res_add,
          cap: Math.min(-data.magic_res_max_min, -data.magic_res_max_base - data.magic_res_max_per_stack * stacks),
        } : undefined,
      }
    }
    case 'preciShip': {
      const pierce = count >= data.power_bond_char_cnt
      const ranged = ['RANGED', 'ALL'].includes(profile(scenario).position)
      if (!hasBond(scenario, id) && !(pierce && ranged)) return {}
      return { attack: data.base_atk + stacks * data.atk_per_stack, pierce }
    }
    case 'steadShip':
      return count >= data.power_bond_char_cnt
        ? { fragility: data.damage_scale - 1 }
        : {}
    case 'raidShip':
      return stacks >= data.power_bond_stack_cnt ? { speed: data.power_attack_speed } : {}
    case 'emptyShip':
      if (!hasBond(scenario, id)) return {}
      return { damage: scenario.elite ? data.damage_scale_extra : data.damage_scale_normal }
    case 'suntShip':
      return scenario.elite ? {
        attack: data.power_atk,
        spRatio: count >= data.ex_char_cnt ? data.sp_ratio : undefined,
      } : {}
    case 'lethaniaShip':
      return hasBond(scenario, id)
        ? { attack: data.atk_base + stacks * data.atk_per_stack }
        : {}
    default: return {}
  }
}

export function unavailable(scenario: Scenario): string[] {
  const skill = selectedSkill(scenario)
  const reasons = []
  if (!skill || !modeledSkills.has(skill.id)) reasons.push('所选技能')
  for (const item of worn(scenario)) if (!item.modeled) reasons.push(item.label)
  if (scenario.strategy && !modeledStrategies.has(scenario.strategy)) reasons.push(strategies[scenario.strategy].name)
  return [...new Set(reasons)]
}

export function calculate(scenario: Scenario): Result | null {
  const skill = selectedSkill(scenario)
  if (!skill?.params || unavailable(scenario).length) return null
  const op = profile(scenario)
  const boss = bosses[scenario.boss]
  const gear = worn(scenario)
  const wisdel = scenario.operator === 'wisdel' ? skill.code : undefined
  const heyak = skill.id === 'skchr_heyak_2'
  const volcano = skill.id === 'skchr_amgoat_3'
  const talulah = skill.id === 'skchr_oxi_3' ? op.talulah : undefined
  const irene = skill.id === 'skchr_irene_2' || skill.id === 'skchr_irene_3'
  const surtr = skill.id === 'skchr_surtr_2' || skill.id === 'skchr_surtr_3'
  const degenbrecher = skill.id === 'skchr_blkkgt_2' || skill.id === 'skchr_blkkgt_3'
  const modulePhase = modules[scenario.moduleId]?.phases[op.moduleLevel]
  const moduleStats = modulePhase?.stats ?? {}
  const moduleId = modulePhase ? scenario.moduleId : ''
  const wisdelModule = modulePhase?.wisdel
  const wisdelTalent = wisdelModule?.talent ?? op.wisdelTalent
  const explosionChance = wisdel === 'S3' ? skill.params['attack@prob'] : wisdelTalent?.explosionChance ?? 0
  const precise = bonds.preciShip.values!
  const effects = Object.entries(scenario.bondSettings).map(([id, setting]) => bondEffect(scenario, id, setting))
  const arcaneScale = effects.find(effect => effect.arcaneScale !== undefined)?.arcaneScale ?? 0
  const arcanePower = effects.find(effect => effect.resistanceLoss)?.resistanceLoss
  const arcaneActive = arcaneScale > 0
  const pierce = effects.some(effect => effect.pierce)
  const baseResistance = boss.resistance - (heyak && scenario.moduleId === 'uniequip_002_heyak' ? 10 : 0)
  const preciseDefenseIgnore = pierce ? precise.power_def_penetrate : 0
  const volcanoBonuses = volcano ? op.volcano : undefined
  const volcanoStacks = volcanoBonuses?.bonds.reduce((total, id) => {
    const setting = scenario.bondSettings[id]
    return total + (setting && setting.count >= bonds[id].count ? setting.stacks : 0)
  }, 0) ?? 0
  const volcanoTraitAttack = volcanoBonuses ? Math.floor(volcanoStacks / volcanoBonuses.stacksPerBonus) * volcanoBonuses.attackPerBonus : 0
  const bonusAttack = gear.reduce((sum, item) => sum + (item.attack ?? 0), 0)
    + (scenario.owned ? 0.1 : 0)
    + (scenario.elite && scenario.strategy === commandStrategy ? scenario.eliteCount * catalog.commandAttack : 0)
    + (scenario.strategy === carrionStrategy.id ? scenario.carrionStacks * carrionStrategy.attackPerStack : 0)
    + effects.reduce((sum, effect) => sum + (effect.attack ?? 0), 0)
    + (volcanoBonuses?.talentAttack ?? 0) + volcanoTraitAttack
    + (degenbrecher ? degenbrecherAttackBonus(op, moduleId) : 0)
    + (irene && moduleId === 'uniequip_002_irene' && op.moduleLevel >= 2 ? (op.moduleLevel >= 3 ? 0.05 : 0.03) * (boss.seaMonster ? 2 : 1) : 0)
  const attack = (op.attack + (moduleStats.atk ?? 0)) * op.attackMultiplier * (1 + (skill.params.atk ?? 0) + bonusAttack)
  const support = scenario.support ? supports[scenario.support] : undefined
  const supportEnd = support ? Math.round(support.skill.duration * bossFps) : 0
  const inspiration = support?.effect === 'inspiration' ? (scenario.supportAttack ?? defaultSupportAttack) * support.value : 0
  const supportFragility = support?.effect === 'fragility' ? support.value : 0
  const supportArtsVulnerability = support?.effect === 'arts' ? support.value : 0
  const bondFragility = effects.find(effect => effect.fragility !== undefined)?.fragility ?? 0
  const attackAt = (frame: number) => attack + (frame < supportEnd ? inspiration : 0)
  const speed = clamp(op.speed + scenario.extraSpeed + (moduleStats.attack_speed ?? 0)
    + (irene ? 18 * (boss.seaMonster ? 2 : 1) : 0)
    + (surtr && moduleId === 'uniequip_002_surtr' ? 8 : 0)
    + effects.reduce((sum, effect) => sum + (effect.speed ?? 0), 0)
    + gear.reduce((sum, item) => sum + (item.speed ?? 0), 0), 20, 600)
  const interval = op.interval + (skill.params.base_attack_time ?? 0)
  const frames = talulah ? Math.round(talulahWaveIntervals[0] * bossFps) : framesAt(interval, speed)
  const timelineInput = { skill, profile: op, target: boss, moduleId, fps: bossFps }
  const timeline = irene ? ireneTimeline(timelineInput)
    : degenbrecher ? degenbrecherTimeline({ ...timelineInput, blocked: scenario.degenbrecherBlocked })
    : surtr ? surtrTimeline({ ...timelineInput, frames, speed, blocked: scenario.surtrBlocked }) : undefined
  const fixedResPenetration = (moduleStats.magic_resist_penetrate_fixed ?? 0) + (timeline?.resistanceIgnore ?? 0)
  const aftershockFrames = Math.round(wisdelTiming.aftershockDelay * bossFps)
  const s1SpCost = Math.max(1, Math.ceil((skill.spCost ?? 1) * (effects.find(effect => effect.spRatio)?.spRatio ?? 1)))
  let s1Sp = skill.initSp ?? 0
  const lastAttackFrame = wisdel === 'S1' ? 30 * bossFps
    : wisdel === 'S3' ? frames * skill.params['attack@trigger_time']
    : Math.floor(skill.duration * bossFps)
  const lastFrame = timeline?.lastFrame ?? lastAttackFrame + (wisdel === 'S3' ? aftershockFrames : 0)
  const window = lastFrame / bossFps
  let nextSpeed: number | null = null
  for (let candidate = Math.floor(speed) + 1; !talulah && !timeline?.fixedTiming && candidate <= 600; candidate += 1) {
    if (framesAt(interval, candidate) < frames) {
      nextSpeed = candidate
      break
    }
  }

  const damageMultiplier = gear.reduce((value, item) =>
    value * (item.model === 'scope' ? item.multiplier ?? 1 : 1), 1)
    * effects.reduce((value, effect) => value * (effect.damage ?? 1), 1)
  const points: Point[] = [{ time: 0, total: 0 }]
  const records = new Map<string, DamageRow>()
  let total = 0
  let shots = 0
  let resistanceLoss = 0
  const initialHp = boss.hp * scenario.hp / 100
  const trackHp = scenario.trackHp && boss.hp > 0
  let remaining = initialHp
  let phaseReduction = false
  let markProbability = 0
  let burnGauge = 0
  let burnUntil = 0
  const add = (frame: number, label: string, type: DamageRow['type'], raw: number, weight = 1,
    multiplier = damageMultiplier, hit?: HitModifiers): number => {
    if (raw <= 0 || weight <= 0 || (trackHp && remaining <= 0)) return 0
    const rawResistance = baseResistance - resistanceLoss - (frame < burnUntil ? burn.resistanceLoss : 0)
    const resistance = rawResistance > 0 ? Math.max(0, rawResistance - fixedResPenetration) : rawResistance
    const effective = pierce && resistance > 0 ? resistance * (1 - precise.power_magic_resist_penetrate) : resistance
    const basic = type === '物理' ? physicalDamage(raw, boss.defense, preciseDefenseIgnore, hit)
      : type === '法术' ? raw * Math.max(0.05, 1 - effective / 100) * (timeline?.magicVulnerability ?? 1) : raw
    const fragility = type === '元素' ? 0 : Math.max(bondFragility, frame < supportEnd ? supportFragility : 0)
    const artsVulnerability = type === '法术' && frame < supportEnd ? supportArtsVulnerability : 0
    const reduced = boss.lowHp && (trackHp ? remaining : initialHp) < boss.hp * 0.2
    phaseReduction ||= reduced
    const damage = basic * multiplier * (1 + fragility) * (1 + artsVulnerability) * (reduced ? 0.5 : 1)
    const applied = (trackHp ? Math.min(damage, remaining) : damage) * weight
    const row = records.get(label) ?? { label, type, hits: 0, total: 0 }
    row.hits += weight
    row.total += applied
    records.set(label, row)
    total += applied
    if (trackHp) remaining -= applied
    if (arcanePower && type !== '元素') resistanceLoss = Math.min(arcanePower.cap, resistanceLoss + arcanePower.step * weight)
    return applied
  }

  const scheduledHits = new Map<number, DamageHit[]>()
  const scheduleHit = (frame: number, hit: DamageHit) => {
    if (frame > lastFrame) return
    const hits = scheduledHits.get(frame)
    if (hits) hits.push(hit)
    else scheduledHits.set(frame, [hit])
  }

  const accumulateBurn = (frame: number, damage: number) => {
    if (!talulah || frame < burnUntil || (trackHp && remaining <= 0)) return
    burnGauge += damage * talulah.burnRatio
    if (burnGauge < (boss.kind === 'boss' ? burn.bossThreshold : burn.threshold)) return
    burnGauge = 0
    burnUntil = frame + burn.duration * bossFps
    add(frame, '灼燃爆发', '元素', burn.damage, 1, 1)
    if (!scenario.talulahTrail) return
    const tickFrames = Math.round(talulah.trailInterval * bossFps)
    const trailEnd = Math.min(lastFrame, frame + (burn.trailRefresh + talulah.trailDuration) * bossFps)
    for (let tick = frame + tickFrames; tick <= trailEnd; tick += tickFrames) {
      scheduleHit(tick, { label: '足迹', type: '法术', raw: attackAt(tick) * talulah.trailScale })
    }
  }

  const damageSegment = (frame: number, hit: DamageHit, weight = 1): boolean => {
    const { label, type, raw } = hit
    const rage = talulah ? Math.min(talulah.maxRage, Math.max(0,
      Math.floor((frame / bossFps - talulah.idleDelay) / talulah.rageInterval)) * talulah.rageStep) : 0
    const multiplier = damageMultiplier * (1 + rage)
    const applied = add(frame, label, type, raw, weight, multiplier * (hit.damageMultiplier ?? 1), hit)
    if (!applied) return false
    if (type === '法术') accumulateBurn(frame, applied)
    if (arcaneActive) accumulateBurn(frame, add(frame, '奥术附伤', '法术', attackAt(frame) * arcaneScale, weight, multiplier))
    return true
  }

  const attackStarts = new Set(timeline?.attackFrames)
  for (const { frame, scale, ...hit } of timeline?.hits ?? []) {
    scheduleHit(frame, { ...hit, raw: attackAt(frame) * scale })
  }
  if (talulah) {
    const half = skill.duration / 2
    for (const [phase, seconds] of talulahWaveIntervals.entries()) {
      const width = 2 * skill.params[phase === 0 ? 'normal_half_width' : 'overload_half_width'] + 1
      const count = Math.min(scenario.talulahWaveHits, width)
      for (let wave = 0; wave * seconds < half; wave += 1) {
        const frame = Math.round((phase * half + wave * seconds) * bossFps)
        attackStarts.add(frame)
        const raw = attackAt(frame) * skill.params.heatwave_atk_scale
        for (let hit = 0; hit < count; hit += 1) {
          scheduleHit(frame + scenario.talulahFlightFrames, {
            label: hit === 0 ? '簇火' : '簇火 · 同波后续', type: '法术', convertsDuringBurn: true,
            raw: hit === 0 ? raw : raw * skill.params.same_wave_repeat_damage_scale,
          })
        }
      }
    }
  }

  const overloadStart = skill.duration * bossFps / 2
  const scheduleWisdelAttack = (frame: number) => {
    const overload = wisdel === 'S2' && frame >= overloadStart
    const charged = wisdel === 'S1' && s1Sp >= s1SpCost
    if (wisdel === 'S1') s1Sp = charged ? 0 : s1Sp + 1
    const count = overload ? scenario.overloadHits : 1
    const scale = wisdel === 'S3' ? skill.params['attack@atk_scale_3']
      : overload ? skill.params['attack@atk_scale_ol'] : 1
    const raw = attackAt(frame) * scale * (wisdelTalent?.mainScale ?? 1)
    const aftershockCount = wisdelModule?.extraAftershock ? 2 : 1
    const aftershockRaw = raw * (charged ? skill.params.append_atk_scale : wisdelModule?.aftershockScale ?? 0.5)
    const label = charged ? '定点清算 · 主弹' : overload ? '过载主弹' : '主弹'
    const aftershockLabel = charged ? '定点清算 · 余震' : overload ? '过载余震' : '余震'
    for (let index = 0; index < count; index += 1) {
      const hitFrame = frame + (wisdel === 'S2' ? Math.round((wisdelTiming.s2ProjectileDelay + index * wisdelTiming.shotGap) * bossFps) : 0)
      scheduleHit(hitFrame, { label, type: '物理', raw, wisdelEvent: 'mark' })
      const aftershockHit: DamageHit = { label: aftershockLabel, type: '物理', raw: aftershockRaw, wisdelEvent: 'aftershock' }
      for (let aftershock = 0; aftershock < aftershockCount; aftershock += 1) {
        scheduleHit(hitFrame + aftershockFrames, aftershockHit)
      }
      if (charged) {
        for (const delay of wisdelTiming.s1ExtraAftershocks) scheduleHit(hitFrame + Math.round(delay * bossFps), aftershockHit)
      }
    }
  }

  const scheduleAttack = (frame: number) => {
    if (wisdel) {
      scheduleWisdelAttack(frame)
      return
    }
    const segmentCount = heyak ? 9 : 1
    const hitGap = heyak ? scenario.heyakHitGapFrames : 0
    const raw = attackAt(frame) * (heyak ? skill.params['attack@atk_scale'] : 1)
    const label = heyak ? '群星逶迤 · 弹体' : volcano ? '火山 · 熔岩' : '主攻击'
    const type = heyak || volcano ? '法术' : '物理'
    for (let index = 0; index < segmentCount; index += 1) {
      const hitFrame = frame + index * hitGap
      scheduleHit(hitFrame, { label, type, raw })
    }
  }

  for (let frame = talulah || timeline ? 0 : frames; frame <= lastFrame; frame += 1) {
    if (trackHp && remaining <= 0) break
    const startsAttack = talulah || timeline ? attackStarts.has(frame) : frame <= lastAttackFrame && frame % frames === 0
    if (startsAttack) {
      shots += 1
      if (!talulah && !timeline) scheduleAttack(frame)
    }
    const hits = scheduledHits.get(frame)
    if (hits) {
      for (const hit of hits) {
        const { label, wisdelEvent, convertsDuringBurn } = hit
        const damage = convertsDuringBurn && frame < burnUntil ? { ...hit, label: `${label} · 元素`, type: '元素' as const } : hit
        if (!damageSegment(frame, damage) || !wisdelTalent) continue
        if (wisdelEvent === 'mark') markProbability = 1
        if (wisdelEvent === 'aftershock' && markProbability > 0) {
          const explosionProbability = markProbability * explosionChance
          markProbability -= explosionProbability
          damageSegment(frame, {
            label: wisdel === 'S3' ? '残影爆炸' : '残影爆炸（期望）', type: '物理', raw: attackAt(frame) * wisdelTalent.explosionScale,
          }, explosionProbability)
        }
      }
      scheduledHits.delete(frame)
    }
    if (hits || (startsAttack && frame > 0)) points.push({ time: frame / bossFps, total })
  }
  if (points.at(-1)?.time !== window) points.push({ time: window, total })
  return {
    dps: total / window, total, window, shots, frames, speed, attack, phaseReduction,
    ...(talulah ? { waveIntervals: talulahWaveIntervals } : {}),
    ...(timeline?.fixedTiming ? { fixedTiming: true } : {}),
    arcaneActive, nextSpeed, rows: Array.from(records.values()), points,
  }
}
