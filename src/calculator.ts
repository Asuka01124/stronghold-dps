import { bosses, bonds, carrionStrategy, catalog, commandStrategy, coreBondIds, equipment, harmonyBond, hasOutputModel, modeledBonds, modeledStrategies, modules, operators, solidarityStrategy, strategies, victoriaStrategy, type Gear, type Skill } from './catalog'
import { createAttackRecovery } from './attack-recovery'
import { createBasicAttack, defaultDirectAttackConditions, talentParams, type BasicAttackConditions, type DirectAttackConditions } from './basic-attacks'
import { createCombatTimeline } from './combat-timeline'
import { createCoreBondModel, defaultCoreBonds, readCoreBonds, yanElements, type CoreBondHit } from './core-bonds'
import { createDamageLedger, type ConditionalPenetration, type DamageEvent, type DamageRow, type HitModifiers, type RawDamageOutcome } from './damage'
import { degenbrecherAttackBonus, degenbrecherTimeline } from './degenbrecher'
import { createElementalState, type ElementBurst, type ElementKind } from './elemental-state'
import { elementalSkill } from './elemental-skills'
import { createGuardTimeline } from './guard-timelines'
import { combineEquipment, createGearModel, defaultGearConditions, equipmentBondIds, scopeBonuses, type GearConditions } from './gear-model'
import { ireneTimeline } from './irene'
import { createLapplandModel, defaultLappland, lapplandTimeline, readLappland } from './lappland'
import { createLemuenModel, defaultLemuenConditions, lemuenLimits, lemuenSkillIds, type LemuenConditions } from './lemuen'
import { createLogosModel, logosTimeline } from './logos'
import { createMorphsModel, defaultMorphs, readMorphs, type MorphsHit, type MorphsSettings } from './morphs'
import { periodicSkillTimeline } from './periodic-skills'
import { readPotentialRank, withPotential } from './potential'
import { surtrModifiers, surtrTimeline } from './surtr'
import { sampleSwiftBattle, swiftSpOutcomes, type SwiftRoll } from './swift-recovery'
import { canUseSupport, civilightOperatorId, civilightTier, createCivilightLoadout, defaultCivilightAttack, defaultSkadiAttack, defaultSupportAttack, isSupportId, readCivilightAttack, readCivilightLoadout, supportAttackRange, supportIds, supports, tockaSupport, type CivilightLoadout, type SupportEffect, type SupportId, type SupportSkill } from './support'
import { createThorn2Model, defaultThorn2Conditions, type Thorn2Conditions } from './thorn2'
import { createTimelineModel, defaultTierSixConditions, type TierSixConditions } from './tier-six'
import type { TimelineDamage } from './skill-timeline'

export type BondSetting = { count: number; stacks: number }

export type Scenario = BasicAttackConditions & DirectAttackConditions & Thorn2Conditions & LemuenConditions & TierSixConditions & GearConditions & {
  operator: string; tier: number; elite: boolean; skill: string; moduleId: string; potentialRank: number
  boss: string; gear: string[]; strategy: string
  bondSettings: Record<string, BondSetting>; arcaneMember: boolean
  owned: boolean; eliteCount: number; extraSpeed: number; hp: number
  overloadHits: number; wisdelFullSplash: boolean; heyakHitGapFrames: number; trackHp: boolean
  talulahWaveHits: number; talulahFlightFrames: number; talulahTrail: boolean
  surtrBlocked: boolean; degenbrecherBlocked: boolean
  supports: SupportId[]; supportAttack: number | null; civilightAttack: typeof defaultCivilightAttack
  civilightLoadout: CivilightLoadout | null
  skadiAttack: number | null; tockaElite: boolean
  supportStartTimes: Partial<Record<SupportId, number>>
  gearDrumDefeatTimes: number[]
  carrionStacks: number
  targetDistance: number | null; activeBondKinds: number | null
  sameBondAllies: number
  morphs: MorphsSettings
  lappland: typeof defaultLappland
  coreBonds: typeof defaultCoreBonds
}

const sourceSnapshots = new Map<string, { clientVersion: string; labels: string[] }>()
const releaseNotices = new Map<string, string>()
for (const [label, data] of [
  ['领袖配置', catalog.bossVersion], ['主盟约', catalog.bondVersion], ['Ⅵ 阶干员', catalog.tierSixVersion],
  ['Ⅳ、Ⅴ 阶干员', catalog.tierFourFiveVersion],
  ['装备', catalog.equipmentVersion], ['赛季基础数据', catalog.version],
] as const) {
  if (!data) continue
  const snapshot = sourceSnapshots.get(data.revision) ?? { clientVersion: data.clientVersion, labels: [] }
  snapshot.labels.push(label)
  sourceSnapshots.set(data.revision, snapshot)
  if (data.releaseNotice) releaseNotices.set(data.releaseNotice, `国服 ${data.clientVersion} 官方更新公告`)
}

export const sourceLinks = [
  ...Array.from(sourceSnapshots, ([revision, data]) => [
    `国服 ${data.clientVersion} · ${data.labels.join('、')}`, `https://github.com/Kengxxiao/ArknightsGameData/commit/${revision}`,
  ] as const),
  ...Array.from(releaseNotices, ([href, label]) => [label, href] as const),
  [`元素词条 · ${catalog.version.clientVersion}`, `https://raw.githubusercontent.com/Kengxxiao/ArknightsGameData/${catalog.version.revision}/zh_CN/gamedata/excel/gamedata_const.json`],
  ['PRTS 卫戍协议规则', 'https://prts.wiki/w/卫戍协议'],
  ['PRTS 盟约、策略与装备', 'https://prts.wiki/w/卫戍协议·规程/PRTS盟约记录'],
] as const

export const defaultBoss = 'mode_multi_abyss:boss_1'
export const bossFps = 20
export const recoveryWindowSeconds = 30
// 维什戴尔攻击与弹体预制体的固定延迟（秒）。
const wisdelTiming = { shotGap: 0.1, s2ProjectileDelay: 0.1, aftershockDelay: 0.15, s1ExtraAftershocks: [0.5, 0.65] }
// 技能预制体的触发间隔为原始战斗帧 80 / 60 帧（30 帧/秒），每波单独映射到页面时间轴。
const talulahWaveIntervals = [80 / 30, 60 / 30] as const
const talulahTrailRefresh = 5
const initialGear = ['chess_item_6_03_e_a', 'chess_item_3_07_e_a', 'chess_item_3_09_e_a']
const emptyBondExamples = new Set(['wisdel', 'chess_char_6_16_a', 'chess_char_5_03_a', 'chess_char_6_13_a', 'chess_char_6_14_a'])

export function profile(scenario: Scenario) {
  const operator = operators[scenario.operator]
  const base = operator.tiers[scenario.tier][Number(scenario.elite)]
  return withPotential(base, readPotentialRank(operator, scenario.potentialRank))
}

export function selectedModule(scenario: Scenario, op = profile(scenario)) {
  const phase = modules[scenario.moduleId]?.phases[op.moduleLevel]
  return phase && withPotential(phase, readPotentialRank(operators[scenario.operator], scenario.potentialRank))
}

export function selectedSkill(scenario: Scenario) {
  return scenario.operator ? profile(scenario).skillOptions.find(skill => skill.id === scenario.skill) : undefined
}

export function updateProfile(scenario: Scenario, defaultModule = false) {
  scenario.potentialRank = readPotentialRank(operators[scenario.operator], scenario.potentialRank)
  const data = profile(scenario)
  if (!selectedSkill(scenario)) {
    scenario.skill = (data.skillOptions.find(skill => skill.id === data.defaultSkill) ?? data.skillOptions[0])?.id ?? ''
  }
  if (!data.moduleIds.includes(scenario.moduleId)) scenario.moduleId = ''
  if (defaultModule && data.moduleIds.includes(data.defaultModule)) scenario.moduleId = data.defaultModule
}

export function selectOperator(scenario: Scenario, id: string, tier = operators[id].defaultTier) {
  scenario.operator = id
  scenario.tier = tier
  scenario.skill = ''
  scenario.moduleId = ''
  scenario.potentialRank = readPotentialRank(operators[id])
  scenario.arcaneMember = false
  Object.assign(scenario, defaultTierSixConditions)
  updateProfile(scenario, true)
}

export function createScenario(operator = ''): Scenario {
  const scenario: Scenario = {
    operator, tier: operator ? operators[operator].defaultTier : 0, elite: true, skill: '', moduleId: '',
    potentialRank: readPotentialRank(operators[operator]),
    boss: defaultBoss, gear: [], strategy: '', bondSettings: {},
    arcaneMember: false,
    owned: false, eliteCount: 4, extraSpeed: 0, hp: 100,
    overloadHits: 4, wisdelFullSplash: true, heyakHitGapFrames: 0, trackHp: false,
    talulahWaveHits: 1, talulahFlightFrames: 0, talulahTrail: false, surtrBlocked: false, degenbrecherBlocked: false,
    supports: [], supportAttack: null, civilightAttack: { ...defaultCivilightAttack }, civilightLoadout: null,
    skadiAttack: null, tockaElite: true, supportStartTimes: {},
    carrionStacks: 0, targetDistance: null, activeBondKinds: null, sameBondAllies: 0,
    pallasHp: 100, pallasBlocked: false, pallasFrontAlly: false,
    nearlBlocker: 'none', nearlDeploymentHits: 1, nearlSunHits: true,
    morphs: { ...defaultMorphs },
    lappland: { ...defaultLappland },
    coreBonds: { ...defaultCoreBonds },
    ...defaultThorn2Conditions,
    ...defaultDirectAttackConditions,
    ...defaultLemuenConditions,
    ...defaultTierSixConditions,
    ...defaultGearConditions,
    gearDrumDefeatTimes: [],
  }
  if (operator) updateProfile(scenario, true)
  return scenario
}

export function example(operator = 'acrbot'): Scenario {
  const scenario = createScenario(operator)
  if (operator === 'acrbot') scenario.gear = [...initialGear]
  if (!emptyBondExamples.has(operator)) {
    scenario.bondSettings = { skillfulShip: defaultBond('skillfulShip'), arcaneShip: defaultBond('arcaneShip') }
  }
  return scenario
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export function slotCount(scenario: Scenario) {
  return scenario.operator ? profile(scenario).equipmentSlots : 0
}

export function worn(scenario: Scenario) {
  return combineEquipment(scenario.gear.slice(0, slotCount(scenario))).wornIds.map(id => equipment[id]).filter(Boolean)
}

function harmonyActive(scenario: Scenario) {
  return (scenario.bondSettings[harmonyBond]?.count ?? 0) >= bonds[harmonyBond].count
}

export function hasBond(scenario: Scenario, id: string) {
  if (!scenario.operator) return false
  const gear = worn(scenario)
  const { bondIds } = profile(scenario)
  return bondIds.includes(id)
    || (coreBondIds.has(id) && bondIds.includes(harmonyBond) && harmonyActive(scenario))
    || equipmentBondIds(gear).includes(id)
}

export function hasArcane(scenario: Scenario) {
  return scenario.arcaneMember || hasBond(scenario, 'arcaneShip')
}

export const numberFields = {
  hp: [0, 100], eliteCount: [0, 8], extraSpeed: [-80, 600], overloadHits: [0, 4],
  heyakHitGapFrames: [0, 16 * bossFps],
  talulahWaveHits: [0, 13], talulahFlightFrames: [0, 25 * bossFps],
  carrionStacks: [0, carrionStrategy.maxStacks], sameBondAllies: [0, 8], pallasHp: [0, 100], nearlDeploymentHits: [0, 2],
  lemuenSwiftStacks: [0, lemuenLimits.swiftStacks],
  sixContacts: [0, 60],
  sixSelfHp: [0, 100],
  sixFlowAttack: [0, 50000],
  gearPriorCasts: [0, 10], gearRedeploys: [0, 3], gearKineticStacks: [0, 60], gearHammerMask: [0, 31],
} as const

export const bondNumberFields = { count: [0, 8], stacks: [0, 999] } as const
export const maxActiveBondKinds = Object.keys(bonds).length

export function activeBondKinds(scenario: Scenario) {
  return scenario.activeBondKinds ?? Object.entries(scenario.bondSettings)
    .filter(([id, setting]) => setting.count >= (bonds[id]?.count ?? Infinity)).length
}

export function defaultBond(id: string): BondSetting {
  const model = modeledBonds.get(id)!
  return { count: model.toggle?.count ?? bonds[id].count, stacks: model.toggle?.stacks ?? model.stacks ?? 0 }
}

export function foresightRewards(stacks: number) {
  const values = bonds.visiShip.values!
  const priceDiscount = String(values.layer_list).split(',').map(Number)
    .filter(threshold => stacks >= threshold).length * values.discount
  return { funds: Math.floor(stacks / values.layer) * values.count, priceDiscount }
}

function readBond(defaults: BondSetting, count: unknown, stacks: unknown): BondSetting {
  return {
    count: typeof count === 'number' && Number.isFinite(count) ? Math.round(clamp(count, ...bondNumberFields.count)) : defaults.count,
    stacks: typeof stacks === 'number' && Number.isFinite(stacks) ? Math.round(clamp(stacks, ...bondNumberFields.stacks)) : defaults.stacks,
  }
}

export function normalizeBondSetting(id: string, count: unknown, stacks: unknown): BondSetting | undefined {
  const model = modeledBonds.get(id)
  if (!model) return
  const enabled = defaultBond(id)
  const bond = readBond(enabled, count, stacks)
  if (bond.count < enabled.count || bond.stacks < (model.toggle?.stacks ?? 0)) return
  if (model.stacks !== undefined) enabled.stacks = bond.stacks
  if (model.upgrade && bond.count >= model.upgrade.count) enabled.count = model.upgrade.count
  return enabled
}

export function readDrumDefeatTimes(value: unknown): number[] {
  if (!Array.isArray(value)) return []
  return value.filter((time): time is number =>
    typeof time === 'number' && time >= 0 && time <= recoveryWindowSeconds).sort((a, b) => a - b)
}

export function readScenario(input: unknown, allowUnselected = false): Scenario | null {
  if (!input || typeof input !== 'object') return null
  const raw = input as Record<string, unknown>
  const operator = raw.operator
  if (typeof operator !== 'string' || (!Object.hasOwn(operators, operator) && !(allowUnselected && operator === ''))) return null
  const result = operator ? example(operator) : createScenario()
  result.potentialRank = readPotentialRank(operators[operator], raw.potentialRank)
  if (operator && typeof raw.tier === 'number' && Object.hasOwn(operators[operator].tiers, raw.tier)) result.tier = raw.tier
  if (typeof raw.boss === 'string' && Object.hasOwn(bosses, raw.boss)) result.boss = raw.boss
  if (typeof raw.targetDistance === 'number' && Number.isFinite(raw.targetDistance) && raw.targetDistance >= 0) {
    result.targetDistance = raw.targetDistance
  }
  if (typeof raw.activeBondKinds === 'number' && Number.isFinite(raw.activeBondKinds)) {
    result.activeBondKinds = Math.round(clamp(raw.activeBondKinds, 0, maxActiveBondKinds))
  }
  if (Array.isArray(raw.gear)) {
    result.gear = raw.gear.slice(0, 6).map((id: unknown) => {
      if (typeof id !== 'string') return 'none'
      return Object.hasOwn(equipment, id) && ['EQUIP', 'none'].includes(equipment[id].kind) ? id : 'none'
    })
  }
  if (operator && typeof raw.skill === 'string') result.skill = raw.skill
  if (operator && typeof raw.moduleId === 'string') result.moduleId = raw.moduleId
  if (typeof raw.strategy === 'string' && modeledStrategies.has(raw.strategy)) result.strategy = raw.strategy
  const selectedSupports = isSupportId(raw.support) ? [raw.support] : raw.supports
  if (Array.isArray(selectedSupports)) {
    const unique = new Map<string, SupportId>()
    for (const id of selectedSupports.filter(isSupportId)) unique.set(supports[id].operatorId, id)
    result.supports = [...unique.values()]
  }
  if (typeof raw.skadiAttack === 'number' && Number.isFinite(raw.skadiAttack)) {
    result.skadiAttack = Math.round(clamp(raw.skadiAttack, ...supportAttackRange))
  }
  if (raw.supportStartTimes && typeof raw.supportStartTimes === 'object') {
    const times = raw.supportStartTimes as Record<string, unknown>
    for (const id of supportIds) {
      const value = times[id]
      if (typeof value === 'number' && Number.isFinite(value) && (value > 0 || id === 'tocka' && value === 0)) result.supportStartTimes[id] = value
    }
  }
  if (result.supports.includes('civilight') && typeof raw.supportAttack === 'number' && Number.isFinite(raw.supportAttack)) {
    result.supportAttack = Math.round(clamp(raw.supportAttack, ...supportAttackRange))
  }
  result.civilightAttack = readCivilightAttack(raw.civilightAttack)
  result.civilightLoadout = readCivilightLoadout(raw.civilightLoadout)
  result.gearDrumDefeatTimes = readDrumDefeatTimes(raw.gearDrumDefeatTimes)
  if (raw.nearlBlocker === 'self' || raw.nearlBlocker === 'sun' || raw.nearlBlocker === 'ally') result.nearlBlocker = raw.nearlBlocker
  result.morphs = readMorphs(raw.morphs)
  result.lappland = readLappland(raw.lappland)
  result.coreBonds = readCoreBonds(raw.coreBonds)
  if (typeof raw.lemuenFieldSeconds === 'number' && Number.isFinite(raw.lemuenFieldSeconds)) {
    result.lemuenFieldSeconds = clamp(raw.lemuenFieldSeconds, 0, lemuenLimits.fieldSeconds)
  }
  if (typeof raw.sixIncomingInterval === 'number' && Number.isFinite(raw.sixIncomingInterval) && raw.sixIncomingInterval > 0) {
    result.sixIncomingInterval = Math.round(clamp(raw.sixIncomingInterval, 0.1, 60) * 10) / 10
  }
  if (typeof raw.sixFlowInterval === 'number' && Number.isFinite(raw.sixFlowInterval)) {
    result.sixFlowInterval = Math.round(clamp(raw.sixFlowInterval, 0.1, 10) * 100) / 100
  }
  if (typeof raw.gearBossAttackInterval === 'number' && Number.isFinite(raw.gearBossAttackInterval)) {
    result.gearBossAttackInterval = Math.round(clamp(raw.gearBossAttackInterval, 0, 60) * 10) / 10
  }
  if (typeof raw.gearFlagFieldSeconds === 'number' && Number.isFinite(raw.gearFlagFieldSeconds) && raw.gearFlagFieldSeconds >= 0) {
    result.gearFlagFieldSeconds = raw.gearFlagFieldSeconds
  }
  for (const key of ['elite', 'arcaneMember', 'owned', 'trackHp', 'talulahTrail', 'surtrBlocked', 'degenbrecherBlocked',
    'pallasBlocked', 'pallasFrontAlly', 'nearlSunHits', 'thorn2NearbyAlly', 'thorn2DoubledSpeed', 'thorn2AlchemyHits',
    'silverashMelee', 'huangBlocked', 'huangAboveHalf', 'sharpBlocked', 'lemuenWanted', 'sixBlocked', 'sixCompanion', 'sixSpecial',
    'sixFlowArts', 'gearPalsy', 'wisdelFullSplash', 'rosmontisSplash', 'tockaElite'] as const) {
    if (typeof raw[key] === 'boolean') result[key] = raw[key]
  }
  if (raw.bondSettings && typeof raw.bondSettings === 'object' && !Array.isArray(raw.bondSettings)) {
    result.bondSettings = {}
    for (const [id, setting] of Object.entries(raw.bondSettings)) {
      const model = modeledBonds.get(id)
      if (!model || !setting || typeof setting !== 'object') continue
      if (model.stacks !== undefined && typeof setting.stacks === 'number' &&
          setting.stacks > bondNumberFields.stacks[1]) return null
      const bond = normalizeBondSetting(id, setting.count, setting.stacks)
      if (bond) result.bondSettings[id] = bond
    }
  }
  for (const key of Object.keys(numberFields) as (keyof typeof numberFields)[]) {
    const value = raw[key]
    if (typeof value !== 'number' || !Number.isFinite(value)) continue
    const [min, max] = numberFields[key]
    const bounded = clamp(value, min, key === 'sixContacts' && result.skill === 'skchr_leizi2_3' ? 24 : max)
    result[key] = key === 'hp' ? bounded : Math.round(bounded)
  }
  if (operator) updateProfile(result)
  return result
}

type DamageHit = Pick<DamageRow, 'label' | 'type'> & HitModifiers & TimelineDamage & {
  raw: number; rawOutcomes?: RawDamageOutcome[]; wisdelEvent?: 'mark' | 'aftershock'; convertsDuringBurn?: boolean; refillsOnDefeat?: boolean
  noSource?: boolean; morphsHit?: MorphsHit; independentAttack?: boolean; restoreSpOnSurvival?: number
}
type CombatImpact = DamageHit | { injuryKind: ElementKind; amount: number }
  | { bondHit: CoreBondHit } | { iberiaTick: true } | { logosEcho: true }
  | { lemuenAimStart: number } | { gearSplash: { label: string; weight: number; raw: number } }
export type Point = { time: number; total: number }
export type Result = {
  dps: number; total: number; window: number; shots: number; frames: number; speed: number
  windowStart: '部署起算' | '开技起算' | '瞄准窗口' | '观察窗口'
  attack: number; phaseReduction: boolean; overLimitHits: number; arcaneActive: boolean; nextSpeed: number | null
  waveIntervals?: readonly [number, number]
  fixedTiming?: boolean
  changingSpeed?: boolean
  observationWindow?: boolean
  firstReadySeconds?: number
  tockaStartSeconds?: number
  openingSeconds?: number
  skillUses?: number
  swiftChance?: number
  swiftSampled?: boolean
  rows: DamageRow[]; points: Point[]; damageEvents: DamageEvent[]; elementalBursts: ElementBurst[]
}

function framesAt(interval: number, speed: number) {
  return Math.max(1, Math.round(interval * bossFps * 100 / clamp(speed, 20, 600)))
}

type BondEffect = {
  attack?: number; speed?: number; damage?: number; fragility?: number; pierce?: boolean; spRatio?: number
  arcaneScale?: number; resistanceLoss?: { step: number; cap: number }
}

function hasVictoriaAttack(count: number, strategy: string) {
  return count >= bonds.victoriaShip.values!.power_bond_char_cnt && strategy !== victoriaStrategy
}

function equipmentBondAttack(gear: Gear[], activeKinds: number) {
  return gear.reduce((sum, item) => sum
    + (item.attackPerActiveBond ?? 0) * Math.min(activeKinds, item.maxBondKinds ?? 0), 0)
}

export function civilightSupportAttack(scenario: Scenario) {
  const loadout = scenario.civilightLoadout ?? createCivilightLoadout()
  const ally: Scenario = {
    ...scenario, ...loadout, operator: civilightOperatorId, tier: civilightTier,
    potentialRank: loadout.potentialRank ?? 0,
    skill: supports.civilight.skill.id, gear: loadout.gear.map(id => id ?? 'none'),
  }
  const op = profile(ally)
  const skill = op.skillOptions.find(option => option.id === ally.skill)!
  const inspiration = skill.params['attack@atk']
  const member = (id: string) => hasBond(ally, id)
  const egir = member('egirShip') && (scenario.bondSettings.egirShip?.count ?? 0) >= bonds.egirShip.count
  const victoria = member('victoriaShip') && hasVictoriaAttack(scenario.bondSettings.victoriaShip?.count ?? 0, scenario.strategy)
  const result = { egir, victoria, inspiration, duration: skill.duration }
  if (scenario.supportAttack !== null) return { ...result, attack: scenario.supportAttack }

  const { egirAttack, normalEquipment, advancedEquipment } = scenario.civilightAttack
  const core = createCoreBondModel({
    settings: scenario.bondSettings, conditions: { ...scenario.coreBonds, egirAttack }, member, age: 0, fps: bossFps,
  })
  const gear = worn(ally)
  const gearModel = createGearModel(gear, { ...defaultGearConditions, gearHammerMask: loadout.hammerMask ?? 0 }, bossFps)
  gearModel.cast(0)
  const { preciShip, victoriaShip, suntShip } = scenario.bondSettings
  const preciseAttack = preciShip ? bondEffect(ally, gear, 'preciShip', preciShip).attack ?? 0 : 0
  const eliteAttack = suntShip ? bondEffect(ally, gear, 'suntShip', suntShip).attack ?? 0 : 0
  const data = bonds.victoriaShip.values!
  const victoriaAttack = victoria && victoriaShip
    ? scenario.civilightLoadout ? bondEffect(ally, gear, 'victoriaShip', victoriaShip).attack ?? 0
      : (normalEquipment + advancedEquipment) * data.atk_normal_equip + advancedEquipment * data.atk_golden_equip
    : 0
  const moduleAttack = selectedModule(ally, op)?.stats.atk ?? 0
  const baseAttack = scenario.civilightLoadout ? (op.attack + moduleAttack) * op.attackMultiplier : defaultSupportAttack
  const bonus = core.attackBonus + preciseAttack + eliteAttack + victoriaAttack
    + gearModel.baseAttack + gearModel.attackAt(0, true) + equipmentBondAttack(gear, activeBondKinds(scenario))
  const panelAttack = (baseAttack + core.baseAttack) * (1 + bonus)
  // 避免百分比的浮点误差把恰好半点的面板攻击向下取整。
  return { ...result, attack: Math.round(panelAttack + panelAttack * Number.EPSILON) }
}

function bondEffect(scenario: Scenario, gear: Gear[], id: string, { count, stacks }: BondSetting): BondEffect {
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
    case 'victoriaShip': {
      if (!hasBond(scenario, id)) return {}
      const equipped = gear.filter(item => item.kind === 'EQUIP')
      if (!equipped.length) return {}
      const powered = hasVictoriaAttack(count, scenario.strategy)
      const attack = powered ? equipped.reduce((sum, item) =>
        sum + data.atk_normal_equip + (item.advanced ? data.atk_golden_equip : 0), 0) : 0
      return { attack, damage: data.base_damage_scale + stacks * data.damage_scale_per_stack }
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
    default: return {}
  }
}

export function unavailable(scenario: Scenario): string[] {
  const skill = selectedSkill(scenario)
  const reasons = []
  if (!skill || !hasOutputModel(scenario.operator, skill.id, scenario.tier)) reasons.push('所选技能')
  for (const item of worn(scenario)) if (!item.modeled) reasons.push(item.label)
  if (scenario.strategy && !modeledStrategies.has(scenario.strategy)) reasons.push(strategies[scenario.strategy].name)
  return [...new Set(reasons)]
}

export function calculate(scenario: Scenario, beforeSkillSeconds?: number): Result | null {
  return calculateBattle(scenario, beforeSkillSeconds)
}

function calculateBattle(scenario: Scenario, beforeSkillSeconds?: number, swiftRoll?: SwiftRoll): Result | null {
  const selected = selectedSkill(scenario)
  if (!selected?.params || unavailable(scenario).length) return null
  const preparing = beforeSkillSeconds !== undefined
  const skill: Skill = preparing ? { ...selected, params: {}, duration: beforeSkillSeconds, skillType: 'PASSIVE' } : selected
  const op = profile(scenario)
  const boss = bosses[scenario.boss]
  const gear = worn(scenario)
  const gearModel = createGearModel(gear, scenario, bossFps)
  const wisdel = scenario.operator === 'wisdel' ? skill.code : undefined
  const heyak = skill.id === 'skchr_heyak_2'
  const volcano = skill.id === 'skchr_amgoat_3'
  const talulah = skill.id === 'skchr_oxi_3' ? op.talulah : undefined
  const irene = skill.id === 'skchr_irene_2' || skill.id === 'skchr_irene_3'
  const surtrS1 = skill.id === 'skchr_surtr_1'
  const surtr = surtrS1 || skill.id === 'skchr_surtr_2' || skill.id === 'skchr_surtr_3'
  const degenbrecher = skill.id === 'skchr_blkkgt_2' || skill.id === 'skchr_blkkgt_3'
  const modulePhase = selectedModule(scenario, op)
  const moduleStats = modulePhase?.stats ?? {}
  const moduleId = modulePhase ? scenario.moduleId : ''
  const thorn2 = createThorn2Model(skill, op, modulePhase, boss, bossFps, scenario)
  const basicAttack = createBasicAttack(skill, op, boss, modulePhase, bossFps, scenario)
  const guard = createGuardTimeline(skill, op, modulePhase, boss, bossFps, scenario)
  const attackModifiers = basicAttack?.modifiers ?? guard?.traits
  const morphs = createMorphsModel(skill, op, boss, modulePhase, scenario.morphs, bossFps)
  const lappland = createLapplandModel(skill, op, modulePhase)
  const activeStacks = (id: string) => {
    const setting = scenario.bondSettings[id]
    return setting && setting.count >= bonds[id].count ? setting.stacks : 0
  }
  const bondGrowth = scenario.tier === 4 || scenario.tier === 5 ? (op.bondGrowth ?? []).map(growth => ({
    ...growth, units: Math.floor(growth.bonds.reduce((sum, id) => sum + activeStacks(id), 0) / growth.per),
  })) : []
  const logos = createLogosModel(skill, op, modulePhase, boss, activeStacks, bossFps)
  const elementSkill = elementalSkill(skill, op, boss, modulePhase)
  const surtrEffects = surtr ? surtrModifiers(op, modulePhase?.surtr, scenario.surtrBlocked) : undefined
  const wisdelModule = modulePhase?.wisdel
  const wisdelTalent = wisdelModule?.talent ?? op.wisdelTalent
  const explosionChance = wisdel === 'S3' ? skill.params['attack@prob'] : wisdelTalent?.explosionChance ?? 0
  const precise = bonds.preciShip.values!
  const effects = Object.entries(scenario.bondSettings).map(([id, setting]) => bondEffect(scenario, gear, id, setting))
  const costRatio = effects.find(effect => effect.spRatio)?.spRatio ?? 1
  const naturalBonus = gear.reduce((sum, item) => sum + (item.naturalSpRate ?? 0), 0)
    + bondGrowth.reduce((sum, growth) => sum + growth.units * growth.sp, 0)
  const initialBonus = gear.reduce((sum, item) => sum + (item.deploymentSpEach ?? 0), 0) * (1 + scenario.sameBondAllies)
  const drumAmount = gear.reduce((sum, item) => sum + (item.defeatSp ?? 0), 0)
  const defeatSp = drumAmount > 0 && scenario.gearDrumDefeatTimes.length > 0
    ? { frames: scenario.gearDrumDefeatTimes.map(seconds => Math.round(seconds * bossFps)), amount: drumAmount } : undefined
  const lemuenRecovery = skill.id === 'skchr_lemuen_1'
  const lemuenAiming = skill.id === 'skchr_lemuen_2'
  const deploymentWindow = wisdel === 'S1' || basicAttack?.mode === 'recovery' || morphs?.manualCycle || lemuenRecovery
  const naturalRate = (skill.spIncrement ?? 1) + naturalBonus
  const missingSp = Math.max(0, Math.ceil((skill.spCost ?? 0) * costRatio)
    - (skill.initSp ?? 0) - (lappland?.firstSp ?? 0) - initialBonus)
  const readyIn = skill.spType === 'INCREASE_WITH_TIME' ? missingSp / naturalRate : 0
  const fieldSeconds = lappland ? scenario.lappland.fieldSeconds ?? readyIn
    : lemuenSkillIds.includes(skill.id) ? scenario.lemuenFieldSeconds ?? readyIn : readyIn
  const preparationSpeed = op.speed + scenario.extraSpeed + (moduleStats.attack_speed ?? 0)
    + effects.reduce((sum, effect) => sum + (effect.speed ?? 0), 0) + gearModel.baseSpeed
  const model = createTimelineModel(scenario.operator, scenario.tier, {
    skill, profile: op, target: boss, module: modulePhase, fps: bossFps, conditions: scenario,
    distance: scenario.targetDistance, hp: scenario.hp, fieldSeconds,
    costRatio, initialBonus, naturalRate, preparationSpeed, tier: scenario.tier,
  }, preparing)
  if (preparing && !model) return null
  const fieldAge = preparing || deploymentWindow || model?.recovery ? 0 : model?.openingSeconds ?? fieldSeconds
  const growthAt = (frame: number, key: 'attack' | 'baseAttack' | 'speed') =>
    bondGrowth.reduce((sum, growth) => sum + (!growth.duration || fieldAge + frame / bossFps < growth.duration
      ? growth.units * growth[key] : 0), 0)
  const flagOpeningFrames = Math.round((scenario.gearFlagFieldSeconds ?? fieldAge) * bossFps)
  const lemuen = createLemuenModel(skill, op, modulePhase, boss, bossFps, fieldAge, scenario, activeStacks('preciShip'), scenario.targetDistance)
  const timedValue = (bonus: { seconds: number; value: number } | undefined, frame: number) =>
    bonus && fieldAge + frame / bossFps >= bonus.seconds ? bonus.value : 0
  const core = createCoreBondModel({ settings: scenario.bondSettings, conditions: scenario.coreBonds,
    member: id => hasBond(scenario, id), age: fieldAge, fps: bossFps })
  const arcaneScale = effects.find(effect => effect.arcaneScale !== undefined)?.arcaneScale ?? 0
  const arcanePower = effects.find(effect => effect.resistanceLoss)?.resistanceLoss
  const swiftSettings = scenario.bondSettings.swiftShip
  const swiftData = bonds.swiftShip.values!
  const swiftActive = model?.recoveryTimeline && swiftSettings && swiftSettings.count >= bonds.swiftShip.count
  const swiftChance = swiftActive ? clamp(swiftData.base_prob + swiftData.prob_per_stack * swiftSettings.stacks, 0, 1) : 0
  const swift = swiftActive ? swiftSpOutcomes(swiftChance, hasBond(scenario, 'swiftShip') ? swiftData.normal_sp : 0,
    swiftSettings.stacks >= swiftData.power_bond_stack_cnt ? swiftData.power_sp : 0) : []
  if (!swiftRoll && swift.length > 1 && (model?.sampleSwift || (scenario.trackHp && boss.hp > 0) || arcanePower || core.yanInjury || core.iberia
    || gearModel.burnRatio > 0 || gear.some(item => item.castAttack || item.paralysis))) {
    return sampleSwiftBattle(roll => calculateBattle(scenario, beforeSkillSeconds, roll)!, bossFps)
  }
  const arcaneActive = arcaneScale > 0
  const pierce = effects.some(effect => effect.pierce)
  const baseResistance = boss.resistance - (heyak && scenario.moduleId === 'uniequip_002_heyak' ? 10 : 0) - (model?.resistanceReduction ?? 0)
  const preciseDefenseIgnore = pierce ? precise.power_def_penetrate : 0
  const volcanoBonuses = volcano ? op.volcano : undefined
  const volcanoStacks = volcanoBonuses?.bonds.reduce((total, id) => total + activeStacks(id), 0) ?? 0
  const volcanoTraitAttack = volcanoBonuses && !bondGrowth.length
    ? Math.floor(volcanoStacks / volcanoBonuses.stacksPerBonus) * volcanoBonuses.attackPerBonus : 0
  const activeKinds = activeBondKinds(scenario)
  const solidarityAttack = scenario.strategy === solidarityStrategy
    ? catalog.solidarityTiers.reduce((attack, tier) => tier.count <= activeKinds ? tier.attack : attack, 0) : 0
  const bonusAttack = gearModel.baseAttack + equipmentBondAttack(gear, activeKinds)
    + (scenario.owned ? 0.1 : 0)
    + (scenario.elite && scenario.strategy === commandStrategy ? scenario.eliteCount * catalog.commandAttack : 0)
    + (scenario.strategy === carrionStrategy.id ? scenario.carrionStacks * carrionStrategy.attackPerStack : 0)
    + solidarityAttack
    + core.attackBonus
    + effects.reduce((sum, effect) => sum + (effect.attack ?? 0), 0)
    + (attackModifiers?.attackBonus ?? 0)
    + (lemuen?.bondAttack ?? 0)
    + (thorn2?.attackBonus ?? 0)
    + (model?.attackBonus ?? 0)
    + (volcanoBonuses?.talentAttack ?? 0) + volcanoTraitAttack
    + (degenbrecher ? degenbrecherAttackBonus(op, moduleId) : 0)
    + (irene ? Number(talentParams(op, modulePhase, '2')?.atk ?? 0) * (boss.seaMonster ? 2 : 1) : 0)
  const baseAttack = (op.attack + (moduleStats.atk ?? 0)) * op.attackMultiplier + core.baseAttack
  const baseAttackAt = (frame: number) => baseAttack + growthAt(frame, 'baseAttack')
  const attackScale = 1 + (thorn2 || model?.ignoreSkillAttack || skill.id === 'skchr_huang_3' ? 0 : skill.params.atk ?? 0) + bonusAttack
  const activeSupports = scenario.supports.filter(id => id !== 'tocka' && canUseSupport(id, scenario)).map(id => {
    const support: SupportSkill = supports[id]
    const civilight = id === 'civilight' ? civilightSupportAttack(scenario) : undefined
    const value = civilight?.inspiration ?? support.value
    const start = Math.round((scenario.supportStartTimes[id] ?? 0) * bossFps)
    const duration = civilight?.duration ?? support.skill.duration
    const frames = duration < 0 ? Infinity : Math.round(duration * bossFps)
    const interval = support.repeat ? Math.max(1, Math.round(support.repeat.interval * bossFps)) : 0
    const refresh = Math.round((support.repeat?.duration ?? 0) * bossFps)
    const inspirationAttack = support.effect === 'inspiration'
      ? (civilight?.attack ?? scenario.skadiAttack ?? defaultSkadiAttack) * value : 0
    const active = (frame: number) => {
      const elapsed = frame - start
      if (elapsed < 0) return false
      if (!interval) return elapsed < frames
      const lastHit = Math.floor(Math.min(elapsed, frames - 1) / interval) * interval
      return elapsed - lastHit < refresh
    }
    return { effect: support.effect, value, resistanceReduction: support.resistanceReduction ?? 0, inspirationAttack, active }
  })
  const supportEffect = (effect: SupportEffect) => {
    const matching = activeSupports.filter(item => item.effect === effect)
    return (frame: number) => matching.reduce((value, item) => item.active(frame) ? Math.max(value, item.value) : value, 0)
  }
  const inspiration = activeSupports.filter(item => item.effect === 'inspiration').sort((a, b) =>
    b.value - a.value || b.inspirationAttack - a.inspirationAttack)
  const inspirationAt = (frame: number) => inspiration.find(item => item.active(frame))?.inspirationAttack ?? 0
  const mitigation = activeSupports.find(item => item.effect === 'mitigation')
  const arts = supportEffect('arts')
  const artsFragility = supportEffect('artsFragility')
  const bondFragility = Math.max(effects.find(effect => effect.fragility !== undefined)?.fragility ?? 0, model?.enemyFragility ?? 0)
  const canActivateSkill = skill.skillType !== 'PASSIVE'
  const startsWithRecovery = deploymentWindow || model?.recovery
  const opensWithSkill = canActivateSkill && !startsWithRecovery
  const skillStartFrame = Math.round((model?.activationDelay ?? 0) * bossFps)
  // 冻河的技能本身没有结束时间，触发后的攻速只持续一次。手填时间表示实际触发时点。
  const tocka = canActivateSkill && scenario.supports.includes('tocka') && canUseSupport('tocka', scenario)
    ? tockaSupport(scenario.tockaElite) : undefined
  const openingDrumSp = defeatSp ? defeatSp.frames.filter(frame => frame === 0).length * defeatSp.amount : 0
  const readyAtDeployment = startsWithRecovery && missingSp <= (model?.initialSp ?? 0) + openingDrumSp
  const trigger = scenario.supportStartTimes.tocka
  let tockaStart = trigger !== undefined ? Math.round(trigger * bossFps)
    : opensWithSkill ? skillStartFrame : readyAtDeployment ? 0 : undefined
  const boostFrames = tocka ? Math.round(tocka.duration * bossFps) : 0
  const tockaActive = (frame: number) => tockaStart !== undefined && frame >= tockaStart && frame < tockaStart + boostFrames
  const onReady = tocka ? (frame: number) => {
    tockaStart ??= frame
    return tockaActive(frame)
  } : undefined
  if (opensWithSkill) gearModel.cast(skillStartFrame)
  const skillDuration = scenario.tier < 6 ? model?.duration ?? skill.duration : skill.duration
  const skillActiveAt = (frame: number) => opensWithSkill && frame >= skillStartFrame
    && (skillDuration <= 0 || frame - skillStartFrame < Math.round(skillDuration * bossFps))
  const preInspirationAttackAt = (frame: number, skillHit = false) => {
    const attackBase = baseAttackAt(frame)
    return attackBase * (attackScale + growthAt(frame, 'attack')) + attackBase
      * (timedValue(attackModifiers?.timedAttack, frame) + (lemuen?.attackBonusAt(frame) ?? 0) + (model?.attackBonusAt?.(frame) ?? 0)
        + gearModel.attackAt(frame, skillActiveAt(frame) || Boolean(canActivateSkill && startsWithRecovery && skillHit)))
      + (model?.flatAttackBonus ?? 0)
  }
  const attackAt = (frame: number, skillHit = false) => preInspirationAttackAt(frame, skillHit) + inspirationAt(frame)
  const attack = preInspirationAttackAt(skillStartFrame)
  const baseSpeed = preparationSpeed
    + (irene ? Number(talentParams(op, modulePhase, '2')?.attack_speed ?? 18) * (boss.seaMonster ? 2 : 1) : 0)
    + (surtrEffects?.attackSpeed ?? 0)
    + (basicAttack?.modifiers?.attackSpeed ?? 0)
    + (thorn2?.attackSpeed ?? 0)
    + (lappland?.attackSpeed ?? 0)
    + (logos?.attackSpeed ?? 0)
    + (model?.attackSpeed ?? 0)
    + ((basicAttack || morphs || lemuenAiming || model) && !model?.ignoreSkillAttackSpeed ? skill.params.attack_speed ?? 0 : 0)
  const speedAt = (frame: number, attacks = 0) => clamp(baseSpeed + core.speedAt(frame) + timedValue(attackModifiers?.timedSpeed, frame)
    + gearModel.speedAt(attacks, skillActiveAt(frame)) + growthAt(frame, 'speed')
    + (tocka && tockaActive(frame) ? tocka.value : 0), 20, 600)
  const speed = speedAt(skillStartFrame)
  const interval = op.interval + (model?.ignoreSkillInterval ? 0 : skill.params.base_attack_time ?? 0) + (model?.intervalBonus ?? 0)
  const nextFrames = (frame: number, additionalSpeed = 0, attacks = 0) => framesAt(interval, clamp(speedAt(frame, attacks) + additionalSpeed, 20, 600))
  const nextAttackFrames = (frame: number, attacks = 0) => nextFrames(frame, 0, attacks)
  const frames = talulah ? Math.round(talulahWaveIntervals[0] * bossFps) : nextFrames(skillStartFrame, model?.firstSpeed)
  const timelineInput = { skill, profile: op, target: boss, moduleId, fps: bossFps }
  const timeline = irene ? ireneTimeline(timelineInput)
    : degenbrecher ? degenbrecherTimeline({ ...timelineInput, module: modulePhase, blocked: scenario.degenbrecherBlocked })
    : surtr && !surtrS1 ? surtrTimeline({ ...timelineInput, nextFrames: nextAttackFrames, speedAt, module: modulePhase?.surtr })
    : lappland ? lapplandTimeline(skill, lappland, scenario.lappland, fieldSeconds, nextAttackFrames, bossFps)
    : logos ? logosTimeline(skill, nextAttackFrames, bossFps)
    : lemuen && skill.code === 'S3' ? lemuen.barrage()
    : guard ? guard.timeline
    : thorn2 ? thorn2.timeline(nextAttackFrames)
    : model ? model.timeline(nextFrames, costRatio, naturalBonus, initialBonus, defeatSp, swift, swiftRoll, onReady)
    : periodicSkillTimeline(skill, bossFps)
  if (timeline?.skillStarts) gearModel.setCasts(timeline.skillStarts)
  const fixedResPenetration = (moduleStats.magic_resist_penetrate_fixed ?? 0) + (surtrEffects?.resistanceIgnore ?? 0)
    + (attackModifiers?.resistanceIgnore ?? 0) + (model?.resistanceIgnore ?? 0)
  const aftershockFrames = Math.round(wisdelTiming.aftershockDelay * bossFps)
  const attackRecovery = deploymentWindow
    ? createAttackRecovery(skill, costRatio, { fps: bossFps, naturalBonus, initialBonus, periodicSp: attackModifiers?.periodicSp, defeatSp, onReady }) : undefined
  const wisdelRounds: number[] = []
  if (wisdel === 'S3') {
    let frame = 0
    for (let index = 0; index < skill.params['attack@trigger_time']; index += 1) {
      frame += nextAttackFrames(frame, index)
      wisdelRounds.push(frame)
    }
  }
  const lastAttackFrame = lemuenAiming && lemuen ? lemuen.aimedWindow
    : attackRecovery || skill.id === 'skchr_svrash_2' || (basicAttack?.mode === 'skill-window' && skill.duration < 0)
    ? recoveryWindowSeconds * bossFps
    : wisdel === 'S3' ? wisdelRounds.at(-1) ?? 0
    : Math.floor(skill.duration * bossFps)
  let lastFrame = timeline?.lastFrame ?? lastAttackFrame + (wisdel === 'S3' ? aftershockFrames : 0)
  const tockaChangesSpeed = tocka && (tockaStart === undefined || (tockaStart > 0 ? tockaStart < lastFrame : boostFrames < lastFrame))
  const changingSpeed = !talulah && !timeline?.fixedTiming && (core.speedChanges.some(frame => frame > 0 && frame < lastFrame)
    || Boolean(tockaChangesSpeed)
    || timedValue(attackModifiers?.timedSpeed, 0) !== timedValue(attackModifiers?.timedSpeed, lastFrame)
    || Boolean(model?.firstSpeed || model?.speedAt || model?.gapAfterAttack || model?.minInterval || model?.variableCadence) || gearModel.changingSpeed)
  let nextSpeed: number | null = null
  for (let candidate = Math.floor(speed) + 1; !talulah && !timeline?.fixedTiming && !changingSpeed && candidate <= 600; candidate += 1) {
    if (framesAt(interval, candidate) < frames) {
      nextSpeed = candidate
      break
    }
  }

  const scope = scopeBonuses(gear, op, modulePhase, selected)
  const damageMultiplier = effects.reduce((value, effect) => value * (effect.damage ?? 1), 1)
  const points: Point[] = [{ time: 0, total: 0 }]
  let shots = 0
  let skillUses = 0
  let lemuenAmmo = lemuenAiming ? lemuen?.ammoAt(0) ?? 0 : 0
  let lemuenEnd: number | undefined
  let markProbability = 0
  const elements = createElementalState(boss, bossFps, core.breakRecovery, model?.startingElement)
  const burnRatio = (talulah?.burnRatio ?? 0) + gearModel.burnRatio
  const reactionScale = gear.reduce((scale, item) => scale * (item.burstMultiplier ?? 1), elementSkill.burstDamageScale ?? 1)
  const ledger = createDamageLedger({
    target: boss, hp: scenario.hp, trackHp: scenario.trackHp && boss.hp > 0,
    baseResistance, fixedResPenetration, resistancePenetration: pierce ? precise.power_magic_resist_penetrate : 0,
    defenseIgnore: preciseDefenseIgnore, magicVulnerability: surtrEffects?.magicVulnerability ?? 1,
    bondFragility, supportFragilityAt: supportEffect('fragility'),
    supportArtsVulnerabilityAt: frame => arts(frame) + artsFragility(frame) * (1 + arts(frame)),
    supportDefenseReductionAt: mitigation ? frame => mitigation.active(frame) ? mitigation.value : 0 : undefined,
    supportResistanceReductionAt: mitigation ? frame => mitigation.active(frame) ? mitigation.resistanceReduction : 0 : undefined,
    stackingResistanceLoss: arcanePower,
  })
  const { scheduleAttack: scheduleAttackStart, scheduleHit, extendTo, run } = createCombatTimeline<CombatImpact>(lastFrame)
  const nymphS2 = skill.id === 'skchr_nymph_2'
  let burstActivations = 0

  const add = (frame: number, label: string, type: DamageRow['type'], raw: number, weight: number,
    multiplier: number, hit?: DamageHit, noSource = false, useGear = false, penetration?: ConditionalPenetration) => {
    const modifiers = basicAttack?.modifiers
    const independentAttack = hit?.independentAttack || hit?.morphsHit === 'token'
    const gearDamage = !noSource && !independentAttack ? gearModel.deploymentDamageAt(flagOpeningFrames + frame) : 1
    const extraPierce = type === '物理' && !independentAttack ? modifiers?.penetrationAt?.(frame) ?? 0 : 0
    const burst = elements.activeAt(frame)
    const vulnerability = type === '元素' ? Math.max(elementSkill.elementVulnerability ?? 1,
      burst === 'necrosis' ? elementSkill.necrosisVulnerability ?? 1 : 1) : 1
    const defenseProc = type === '物理' && !independentAttack ? elementSkill.defenseProc : undefined
    const proc = defenseProc ? { scale: defenseProc.scale,
      chance: boss.defense > 0 && elements.defenseLoss > 0 ? defenseProc.loweredDefenseChance : defenseProc.chance,
    } : hit?.proc
    const event = ledger.applyEvent({ frame, label, type, raw, weight, proc, penetration, gearProcs: useGear ? gearModel.procs : undefined,
      rawOutcomes: hit?.rawOutcomes, multiplierProc: hit?.multiplierProc,
      multiplier: multiplier * gearDamage * vulnerability * (burst && !noSource && !independentAttack ? reactionScale : 1),
      hit: extraPierce === 0 ? hit : { ...hit, fixedDefenseIgnore: (hit?.fixedDefenseIgnore ?? 0) + extraPierce },
      independentAttack, targetFragility: hit?.targetFragility, damageAtHp: hit?.damageAtHp,
      transfer: hit?.transfer,
      extraResPenetration: (hit?.fixedArtsIgnore ?? 0) + (noSource ? 0 : morphs?.penetration() ?? 0),
      flatArtsAttack: logos?.artsAddition(frame),
      additionalResistanceLoss: elements.resistanceLossAt(frame) + (logos?.resistanceLoss(frame) ?? 0) + (thorn2?.resistanceLoss(frame) ?? 0),
      additionalDefenseLoss: elements.defenseLoss + (thorn2?.defenseLoss(frame) ?? 0) })
    const applied = event?.applied ?? 0
    const validWeight = event && applied > 0 ? weight * (1 - event.overLimitChance) : 0
    if (validWeight && !noSource) modifiers?.didDealDamage?.(frame, validWeight)
    return { applied, validWeight }
  }

  const applyInjury = (frame: number, kind: ElementKind, amount: number) => {
    if (ledger.defeated) return
    const burst = elements.accumulate(frame, kind, amount)
    if (!burst) return
    const { label, rule, until } = burst
    if (nymphS2 && kind === 'necrosis' && until > lastFrame) {
      lastFrame = until
      extendTo(until)
    }
    const talent = model?.burstStart
    if (talent?.kind === kind && talent.scale > 0) {
      add(frame, talent.label, '元素', attackAt(frame) * talent.scale, 1, multiplierAt(frame))
    }
    const segments = model?.burstSegments
    if (segments?.kind === kind && !boss.airborne && burstActivations < segments.limit) {
      burstActivations++
      for (let index = 0; index < segments.count; index++) {
        const time = frame + Math.max(1, Math.round(index * segments.interval * bossFps))
        for (const hit of segments.segments) {
          scheduleHit(time, { ...hit, label: hit.label ?? skill.name, type: hit.type ?? '物理', raw: attackAt(frame) * hit.scale })
        }
      }
    }
    if ('damage' in rule) {
      add(frame, label, '元素', rule.damage, 1, 1, undefined, true)
    } else {
      const extra = elementSkill.necrosisExtraTick ?? 0
      add(frame, label, '元素', rule.damagePerSecond, 1, 1, undefined, true)
      if (extra > 0) add(frame, '凋亡爆发 · 模组附伤', '元素', extra, 1, 1, undefined, true)
      for (let tick = frame + bossFps; tick < until; tick += bossFps) {
        scheduleHit(tick, { label, type: '元素', raw: rule.damagePerSecond, noSource: true })
        if (extra > 0) scheduleHit(tick, { label: '凋亡爆发 · 模组附伤', type: '元素', raw: extra, noSource: true })
      }
    }
    if (kind !== 'burn' || !talulah || !scenario.talulahTrail) return
    const tickFrames = Math.round(talulah.trailInterval * bossFps)
    const trailEnd = Math.min(lastFrame, frame + (talulahTrailRefresh + talulah.trailDuration) * bossFps)
    for (let tick = frame + tickFrames; tick <= trailEnd; tick += tickFrames) {
      scheduleHit(tick, { label: '足迹', type: '法术', raw: attackAt(tick) * talulah.trailScale })
    }
  }

  const applyDamageInjuries = (frame: number, type: DamageHit['type'], applied: number, weight: number, skillHit?: boolean) => {
    if (applied <= 0) return
    const injury = elementSkill.injury
    if (injury && (skillHit || !elementSkill.onlySkillHit)) {
      const basis = injury.basis === 'dealt' ? applied : attackAt(frame) * weight
      applyInjury(frame, injury.kind, basis * injury.ratio * (elementSkill.injuryScale ?? 1))
    }
    if (type === '法术' && burnRatio > 0) applyInjury(frame, 'burn', applied * burnRatio)
    if (type === '法术' && logos?.injuryRatio) applyInjury(frame, 'necrosis', applied * logos.injuryRatio)
  }

  let iberiaLayers: { until: number; raw: number }[] = []
  let iberiaTickQueued = false
  const queueIberiaTick = (frame: number) => {
    if (!iberiaTickQueued) {
      iberiaTickQueued = true
      scheduleHit(frame + bossFps, { iberiaTick: true })
    }
  }
  const applyIberia = (frame: number, weight: number) => {
    if (!core.iberia || ledger.defeated) return
    iberiaLayers = iberiaLayers.filter(layer => layer.until >= frame).slice(1 - core.iberia.maxLayers)
    iberiaLayers.push({ until: frame + core.iberia.seconds * bossFps, raw: attackAt(frame) * core.iberia.ratio * weight })
    queueIberiaTick(frame)
  }

  const multiplierAt = (frame: number, skillHit = false) => {
    const rage = talulah ? Math.min(talulah.maxRage, Math.max(0,
      Math.floor((frame / bossFps - talulah.idleDelay) / talulah.rageInterval)) * talulah.rageStep) : 0
    // 开技窗口内的延迟命中沿用技能射程。部署起算时区分普攻和技能攻击。
    const skillRange = !preparing && (startsWithRecovery ? skillHit : frame >= skillStartFrame)
    const scopeScale = scope ? skillRange ? scope.skill : scope.normal : 1
    return damageMultiplier * scopeScale * core.damageAt(frame) * (1 + rage)
  }

  let burstDotUntil = 0
  const damageSegment = (frame: number, hit: DamageHit, weight = 1): number => {
    const { label } = hit
    const raw = Math.max(hit.raw, (hit.hpRawRatio ?? 0) * (ledger.remainingHp ?? boss.hp * scenario.hp / 100))
    const activeElement = elements.activeAt(frame)
    const useGear = !hit.noSource && !hit.independentAttack && hit.morphsHit !== 'token' && hit.morphsHit !== 'collision'
    const penetration = useGear ? gearModel.penetrationAt(frame) : undefined
    const weakness = hit.weakerDefense || (useGear && gearModel.weakness && (hit.type === '物理' || hit.type === '法术'))
    const type = hit.convertDuringBurst && hit.convertDuringBurst === activeElement ? '元素'
      : weakness ? ledger.weakerType(raw, elements.defenseLoss, elements.resistanceLossAt(frame), hit, penetration, frame) : hit.type
    if (raw <= 0 && hit.injury?.basis === 'flat') {
      applyInjury(frame, hit.injury.kind, hit.injury.ratio * weight)
      return 0
    }
    if (raw <= 0 && hit.injury?.basis === 'attack' && hit.flatInjury) {
      applyInjury(frame, hit.injury.kind, hit.injury.ratio * attackAt(frame) * weight)
      return 0
    }
    if (hit.noSource) return add(frame, label, type, raw, weight, hit.damageMultiplier ?? 1, hit, true).validWeight
    const burstBonus = hit.skillHit && elementSkill.burstBonus?.kind === activeElement ? elementSkill.burstBonus : undefined
    const multiplier = multiplierAt(frame, hit.skillHit)
    const { applied, validWeight } = add(frame, label, type, raw, weight, multiplier * (hit.damageMultiplier ?? 1), hit, false, useGear, penetration)
    if (!validWeight) return 0
    // 依赖造成伤害的效果只由未作废的分支触发。
    weight = validWeight
    if (hit.coldFrames) core.applyCold(frame, hit.coldFrames)
    if (useGear) {
      gearModel.applyPalsy(weight)
      for (const extra of gearModel.extraDamage) {
        const extraRaw = attackAt(frame, hit.skillHit) * extra.scale
        for (let count = 0; count < extra.count; count += 1) {
          const damage = add(frame, extra.label, extra.type, extraRaw, weight, multiplier, undefined, false, false,
            gearModel.penetrationAt(frame))
          applyDamageInjuries(frame, extra.type, damage.applied, damage.validWeight, hit.skillHit)
        }
      }
    }
    if (hit.refillsOnDefeat && ledger.defeated) attackRecovery?.refill()
    if (hit.restoreSpOnSurvival && !ledger.defeated) attackRecovery?.restore(hit.restoreSpOnSurvival)
    applyDamageInjuries(frame, type, applied, weight, hit.skillHit)
    if (hit.injury) applyInjury(frame, hit.injury.kind,
      hit.injury.ratio * (hit.injury.basis === 'dealt' ? applied : (hit.injury.basis === 'flat' ? 1 : attackAt(frame)) * weight))
    applyIberia(frame, weight)
    if (burstBonus) damageSegment(frame, { label: `${label} · 神经附伤`, type: '元素', raw: attackAt(frame) * burstBonus.ratio }, weight)
    if (hit.bonusDuringBurst?.kind === activeElement && hit.bonusDuringBurst?.scale) {
      damageSegment(frame, { label: `${label} · 元素附伤`, type: '元素', raw: attackAt(frame) * hit.bonusDuringBurst.scale }, weight)
    }
    const dot = hit.burstDot
    if (dot && dot.kind === (nymphS2 ? elements.activeAt(frame) : activeElement) && dot.scale > 0 && frame >= burstDotUntil) {
      burstDotUntil = elements.activeUntil(frame)
      const interval = Math.max(1, Math.round(dot.interval * bossFps))
      for (let tick = frame + interval; tick < burstDotUntil; tick += interval) {
        scheduleHit(tick, { label: '编织 · 元素持续伤害', type: '元素', raw: attackAt(tick) * dot.scale, noSource: true })
      }
    }
    if (arcaneActive) {
      const arcane = add(frame, '奥术附伤', '法术', attackAt(frame) * arcaneScale, weight, multiplier)
      applyDamageInjuries(frame, '法术', arcane.applied, arcane.validWeight)
      if (arcane.validWeight) applyIberia(frame, arcane.validWeight)
    }
    return weight
  }

  const schedulesNormalAttacks = !talulah && !timeline && !lemuenAiming && basicAttack?.canAttack !== false
  for (const frame of timeline?.attackFrames ?? []) scheduleAttackStart(frame)
  if (lemuenAiming && lemuen) scheduleAttackStart(lemuen.markedAt(0) ? 0 : nextFrames(0))
  if (schedulesNormalAttacks) {
    if (wisdel === 'S3') {
      for (const frame of wisdelRounds) scheduleAttackStart(frame)
    } else scheduleAttackStart(frames)
  }
  for (const { frame, scale, snapshotFrame = frame, attackBonus: extra = 0, flatRaw = 0, attackVariants, ...hit } of timeline?.hits ?? []) {
    const attack = attackAt(snapshotFrame, hit.skillHit)
    const base = baseAttackAt(snapshotFrame)
    const rawOutcomes = attackVariants?.map(variant => ({
      raw: (attack + base * (variant.attackBonus ?? extra)) * variant.scale + flatRaw, chance: variant.chance,
    }))
    const raw = rawOutcomes?.reduce((sum, variant) => sum + variant.raw * variant.chance, 0) ?? (attack + base * extra) * scale + flatRaw
    scheduleHit(frame, { ...hit, raw, rawOutcomes })
  }
  for (const { frame, ...bondHit } of core.periodicHits(lastFrame, attackAt, boss)) {
    scheduleHit(frame, { bondHit })
  }
  const opening = basicAttack?.modifiers?.opening
  if (basicAttack?.canAttack && opening) {
    for (let index = 0; index < opening.count; index += 1) {
      scheduleHit(0, { label: opening.label, type: opening.type ?? '真实', raw: attackAt(0) * opening.scale })
    }
  }
  if (morphs) {
    for (let frame = morphs.tokenFrames; morphs.tokenAttackers > 0 && frame <= lastFrame; frame += morphs.tokenFrames) {
      for (let index = 0; index < morphs.tokenAttackers; index += 1) {
        scheduleHit(frame, { label: '卡尔顿 · 攻击', type: '法术', raw: morphs.tokenAttack, morphsHit: 'token' })
      }
    }
    if (morphs.manualCycle && attackRecovery) {
      for (let frame = 0; frame <= lastFrame; frame += 1) {
        if (attackRecovery.startAttack(frame)) scheduleHit(frame, { label: skill.name, type: '法术', raw: 0, morphsHit: 'cast' })
      }
    }
  }
  if (elementSkill.auraRatio) {
    for (let frame = bossFps; frame <= lastFrame; frame += bossFps) {
      scheduleHit(frame, { injuryKind: 'necrosis', amount: attackAt(frame) * elementSkill.auraRatio * (elementSkill.injuryScale ?? 1) })
    }
  }
  if (talulah) {
    const half = skill.duration / 2
    for (const [phase, seconds] of talulahWaveIntervals.entries()) {
      const width = 2 * skill.params[phase === 0 ? 'normal_half_width' : 'overload_half_width'] + 1
      const count = Math.min(scenario.talulahWaveHits, width)
      for (let wave = 0; wave * seconds < half; wave += 1) {
        const frame = Math.round((phase * half + wave * seconds) * bossFps)
        scheduleAttackStart(frame)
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
    const hasSecondaryTargets = wisdel === 'S2' && !overload && scenario.wisdelFullSplash
    const charged = attackRecovery?.startAttack(frame) ?? false
    if (charged) gearModel.cast(frame)
    const count = overload ? scenario.overloadHits : hasSecondaryTargets ? 3 : 1
    const scale = wisdel === 'S3' ? skill.params['attack@atk_scale_3']
      : overload ? skill.params['attack@atk_scale_ol'] : 1
    const attack = attackAt(frame, charged) * scale
    const mainScale = wisdelTalent?.mainScale ?? 1
    const aftershockCount = wisdelModule?.extraAftershock ? 2 : 1
    const aftershockScale = charged ? skill.params.append_atk_scale : wisdelModule?.aftershockScale ?? 0.5
    const label = charged ? '定点清算 · 主弹' : overload ? '过载主弹' : '主弹'
    const aftershockLabel = charged ? '定点清算 · 余震' : overload ? '过载余震' : '余震'
    for (let index = 0; index < count; index += 1) {
      const splash = hasSecondaryTargets && index > 0
      const delay = wisdel === 'S2' ? wisdelTiming.s2ProjectileDelay + (overload ? index * wisdelTiming.shotGap : 0) : 0
      const hitFrame = frame + Math.round(delay * bossFps)
      const raw = attack * (splash ? 1 : mainScale)
      scheduleHit(hitFrame, { label: splash ? '溅射 · 主弹' : label, type: '物理', raw,
        wisdelEvent: splash ? undefined : 'mark', skillHit: charged })
      const aftershockHit: DamageHit = { label: splash ? '溅射 · 余震' : aftershockLabel, type: '物理',
        raw: raw * aftershockScale, wisdelEvent: 'aftershock', skillHit: charged }
      for (let aftershock = 0; aftershock < aftershockCount; aftershock += 1) {
        scheduleHit(hitFrame + aftershockFrames, aftershockHit)
      }
      if (charged) {
        for (const delay of wisdelTiming.s1ExtraAftershocks) scheduleHit(hitFrame + Math.round(delay * bossFps), aftershockHit)
      }
    }
  }

  function lemuenShot(frame: number, scale: number, skillHit: boolean, restoreSpOnSurvival = 0) {
    scheduleHit(frame, { label: skillHit ? skill!.name : '普通攻击', type: '物理', raw: attackAt(frame, skillHit) * scale,
      damageMultiplier: lemuen?.damageAt(frame), skillHit, restoreSpOnSurvival })
  }

  const scheduleAttack = (frame: number) => {
    if (wisdel) {
      scheduleWisdelAttack(frame)
      return true
    }
    if (morphs) {
      scheduleHit(frame, { label: morphs.manualCycle ? '普通攻击' : skill.name, type: '法术',
        raw: attackAt(frame) * morphs.attackScale, morphsHit: 'attack' })
      if (morphs.splashScale > 0) {
        scheduleHit(frame, { label: `${skill.name} · 溅射`, type: '法术', raw: attackAt(frame) * morphs.splashScale })
      }
      return true
    }
    if (lemuenRecovery && lemuen) {
      if (lemuenAmmo > 0) attackRecovery?.discardDefeatsThrough(frame)
      if (lemuenAmmo === 0 && attackRecovery?.startAttack(frame)) {
        gearModel.cast(frame)
        lemuenAmmo = lemuen.ammoAt(frame)
      }
      const boosted = lemuenAmmo > 0
      if (boosted) lemuenAmmo -= 1
      lemuenShot(frame, boosted ? skill.params['attack@atk_scale'] : 1, boosted, boosted ? 0 : lemuen.normalSpOnSurvival)
      return true
    }
    if (basicAttack) {
      if (elementSkill.onlyWhenCharged && elements.activeAt(frame)) return false
      const charged = attackRecovery?.startAttack(frame) ?? false
      if (elementSkill.onlyWhenCharged && !charged) return false
      if (charged) gearModel.cast(frame)
      const attack = basicAttack.attack(charged)
      const stacking = attackModifiers?.attackBonusPerShot
      const extraAttack = stacking ? baseAttack * Math.min(stacking.max, shots + 1) * stacking.value : 0
      const raw = (attackAt(frame, attack.skillHit) + extraAttack) * attack.scale
      const hit = { label: attack.label, type: basicAttack.type, raw,
        refillsOnDefeat: attack.refillsOnDefeat, proc: attackModifiers?.damageProc, skillHit: attack.skillHit,
        defenseIgnore: attackModifiers?.defenseIgnore, fixedDefenseIgnore: attackModifiers?.fixedDefenseIgnore,
        damageMultiplier: attack.skillHit ? attackModifiers?.skillMultiplier : undefined }
      // 多段按同一出手帧依次结算。连击弹体的独立飞行时间需要实测数据。
      for (let index = 0; index < attack.count; index += 1) scheduleHit(frame, hit)
      const extraHit = attackModifiers?.extraHitAboveHp
      if (extraHit && (ledger.remainingHp ?? boss.hp * scenario.hp / 100) > boss.hp * extraHit.ratio) {
        scheduleHit(frame, { ...hit, label: `${attack.label} · 高血量附击`, raw: raw * extraHit.scale })
      }
      if (attackModifiers?.artsScale) {
        scheduleHit(frame, { label: '模组法术附伤', type: '法术', raw: raw * attackModifiers.artsScale, skillHit: attack.skillHit })
      }
      return true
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
    return true
  }

  function resolveMorphsHit(frame: number, hit: DamageHit, action: MorphsHit) {
    if (!morphs) return
    if (action === 'wake') {
      damageSegment(frame, hit, hit.weight)
      return
    }
    if (action === 'cast') {
      shots += 1
      gearModel.cast(frame)
      hit = { ...hit, raw: attackAt(frame, true) * morphs.castScale(), skillHit: true }
    }
    const applied = action === 'token'
      ? add(frame, hit.label, hit.type, hit.raw, 1, 1, hit).validWeight : damageSegment(frame, hit)
    if (!applied) return
    if (action === 'token') morphs.tokenHit()
    if (action === 'cast' || action === 'attack') {
      for (const tick of morphs.collisionFrames(frame, action)) {
        scheduleHit(tick, { label: '卡尔顿 · 碰撞', type: '法术',
          raw: attackAt(frame) * morphs.collisionScale, morphsHit: 'collision' })
      }
    }
  }

  const execute = (frame: number) => {
    const remaining = ledger.remainingHp
    if (logos?.executeScale && remaining !== null && remaining > 0 && remaining < attackAt(frame) * logos.executeScale) {
      add(frame, '殁亡 · 斩杀', '真实', skill.params['attack@kill_damage'], 1, 1, undefined, true)
    }
  }
  if (logos?.executeScale) {
    execute(0)
    if (ledger.defeated) points.push({ time: 0, total: ledger.total })
  }

  function registerAttack(frame: number) {
    for (const splash of gearModel.splashAt(frame, shots)) {
      scheduleHit(frame, { gearSplash: { label: splash.label, raw: attackAt(frame) * splash.scale, weight: splash.chance } })
    }
    shots += 1
    skillUses += timeline?.skillUseWeights?.get(frame) ?? 0
    if (logos) {
      logos.applyHex(frame)
      for (let index = 0; index < logos.echoCount; index += 1) scheduleHit(frame, { logosEcho: true })
    }
    for (const bondHit of core.extraAttackHits(frame, attackAt(frame))) scheduleHit(frame, { bondHit })
    if (core.yanInjury) {
      const injuryKind = yanElements[(shots - 1) % yanElements.length]
      scheduleHit(frame, { injuryKind, amount: attackAt(frame) * core.yanInjury })
    }
  }

  const resolveImpact = (frame: number, hit: CombatImpact) => {
    if ('gearSplash' in hit) {
      const { label, raw, weight } = hit.gearSplash
      add(frame, label, '物理', raw, weight, multiplierAt(frame), undefined, false, false, gearModel.penetrationAt(frame))
      return
    }
    if ('lemuenAimStart' in hit) {
      if (!lemuen) return
      const threshold = (ledger.remainingHp ?? boss.hp * scenario.hp / 100) + boss.defense
      const aimed = lemuen.aim(frame, hit.lemuenAimStart, attackAt(frame), threshold)
      if (!aimed.fire) {
        scheduleHit(frame + lemuen.aimStep, hit)
        return
      }
      lemuenShot(frame, aimed.scale, true)
      registerAttack(frame)
      lemuenAmmo -= 1
      if (lemuenAmmo > 0) scheduleAttackStart(frame + lemuen.recoveryFrames)
      else lemuenEnd = frame
      return
    }
    if ('injuryKind' in hit) {
      applyInjury(frame, hit.injuryKind, hit.amount)
      return
    }
    if ('bondHit' in hit) {
      const { label, type, raw, weight = 1 } = hit.bondHit
      add(frame, label, type, raw, weight, multiplierAt(frame))
      return
    }
    if ('iberiaTick' in hit) {
      iberiaTickQueued = false
      iberiaLayers = iberiaLayers.filter(layer => layer.until >= frame)
      const raw = iberiaLayers.reduce((total, layer) => total + layer.raw, 0)
      add(frame, '伊比利亚 · 持续法伤', '法术', raw, 1, multiplierAt(frame))
      if (iberiaLayers.some(layer => layer.until > frame)) queueIberiaTick(frame)
      return
    }
    if ('logosEcho' in hit) {
      if (!logos) return
      const attack = attackAt(frame)
      const element = logos.echoElementScale && elements.activeAt(frame) === 'necrosis'
      const weight = damageSegment(frame, { label: '语汇演化 · 法术（期望）', type: '法术', raw: attack * logos.echoScale }, logos.echoChance)
      if (weight && element) {
        damageSegment(frame, { label: '语汇演化 · 元素（期望）', type: '元素', raw: attack * logos.echoElementScale }, weight)
      }
      return
    }
    if (hit.morphsHit) {
      resolveMorphsHit(frame, hit, hit.morphsHit)
      return
    }
    const { label, wisdelEvent, convertsDuringBurn } = hit
    const damage = convertsDuringBurn && elements.activeAt(frame) === 'burn' ? { ...hit, label: `${label} · 元素`, type: '元素' as const } : hit
    const weight = damageSegment(frame, damage, damage.weight)
    if (!weight || !wisdelTalent) return
    if (wisdelEvent === 'mark') markProbability += (1 - markProbability) * weight
    if (wisdelEvent === 'aftershock' && markProbability > 0) {
      const explosionProbability = markProbability * explosionChance * weight
      markProbability -= explosionProbability
      damageSegment(frame, {
        label: wisdel === 'S3' ? '残影爆炸' : '残影爆炸（期望）', type: '物理', raw: attackAt(frame) * wisdelTalent.explosionScale,
      }, explosionProbability)
    }
  }

  run({
    ended: () => ledger.defeated || lemuenEnd !== undefined,
    onAttack(frame) {
      if (lemuenAiming && lemuen) {
        if (lemuen.markedAt(frame)) {
          scheduleHit(frame, { lemuenAimStart: frame })
          return
        }
        lemuenShot(frame, 1, false)
        scheduleAttackStart(frame + nextAttackFrames(frame, shots + 1))
      } else {
        const attacked = Boolean(talulah || timeline || scheduleAttack(frame))
        if (schedulesNormalAttacks && wisdel !== 'S3') {
          const next = frame + nextAttackFrames(frame, shots + Number(attacked))
          if (next <= lastAttackFrame) scheduleAttackStart(next)
        }
        if (!attacked) return
      }
      registerAttack(frame)
    },
    onHit(frame, hit) {
      const before = ledger.total
      resolveImpact(frame, hit)
      if (!morphs?.nightmare || ledger.defeated || ledger.total <= before) return
      const action = 'morphsHit' in hit ? hit.morphsHit : undefined
      if (action === 'wake') return
      const applyingAttack = action === 'attack' || action === 'token' ? attackAt(frame) : undefined
      for (const wake of morphs.nightmare(frame, ledger.total - before, applyingAttack)) {
        scheduleHit(frame, { ...wake, label: '噩梦 · 惊醒', type: '法术', morphsHit: 'wake' })
      }
    },
    onFrame(frame) {
      execute(frame)
      points.push({ time: Math.min(frame, timeline?.expectedLastFrame ?? lastFrame) / bossFps, total: ledger.total })
    },
  })
  const { total, phaseReduction, rows, events: damageEvents } = ledger
  const finished = lemuenEnd ?? (lemuenAiming && ledger.defeated ? damageEvents.at(-1)?.frame : undefined)
  const window = (finished === undefined ? timeline?.expectedLastFrame ?? lastFrame : Math.max(1, finished)) / bossFps
  if (points.at(-1)?.time !== window) points.push({ time: window, total })
  return {
    dps: total / window, total, window, shots, frames, speed, attack, phaseReduction, overLimitHits: ledger.overLimitHits,
    ...(tocka && tockaStart !== undefined && tockaStart < lastFrame ? { tockaStartSeconds: tockaStart / bossFps } : {}),
    windowStart: startsWithRecovery ? '部署起算' : lemuenAiming ? '瞄准窗口' : opensWithSkill ? '开技起算' : '观察窗口',
    ...(talulah ? { waveIntervals: talulahWaveIntervals } : {}),
    ...(timeline?.fixedTiming || lemuenAiming ? { fixedTiming: true } : {}),
    ...(changingSpeed ? { changingSpeed: true } : {}),
    ...(timeline?.skillUseWeights ? { skillUses } : {}),
    ...(swift.length ? { swiftChance } : {}),
    ...(model && (model.observationWindow || model.recovery || skill.duration <= 0 && !model.ammo && !model.noAttacks) ? { observationWindow: true } : {}),
    ...(logos ? { firstReadySeconds: logos.firstReadySeconds(missingSp, naturalRate, nextFrames(0)) }
      : lemuen && !lemuenRecovery ? { firstReadySeconds: readyIn }
      : skill.id.startsWith('skchr_leizi2_') && model && !preparing
        ? { firstReadySeconds: fieldAge, openingSeconds: fieldAge }
      : scenario.tier < 6 && model
        ? { firstReadySeconds: model.firstReadySeconds ?? (model.recovery
          ? timeline?.skillStarts?.[0] === undefined ? undefined : timeline.skillStarts[0] / bossFps
          : skill.spType === 'INCREASE_WITH_TIME' ? readyIn : undefined),
          openingSeconds: model.recovery ? 0 : fieldAge } : {}),
    arcaneActive, nextSpeed, rows, points, damageEvents, elementalBursts: elements.bursts,
  }
}
