import seasonUrl from './data/season.json?url'
import { basicAttackSkills } from './basic-attacks'
import { periodicSkillIds } from './periodic-skills'
import { morphsSkillIds } from './morphs'
import { lapplandSkillIds } from './lappland'

export type Skill = {
  id: string; code: string; name: string; level: number; description: string; duration: number
  skillType: string | number; durationType: string | number; rangeId: string | null
  spCost?: number; initSp?: number; spType?: string | number; spIncrement?: number; maxCharges?: number
  params: Record<string, number>
}
type WisdelTalent = { mainScale: number; explosionChance: number; explosionScale: number }
export type SurtrModule = {
  attackSpeedUnblocked?: number; blockedMagicVulnerability?: number; resistanceIgnore?: number
  emberDuration?: number; emberSpeed?: number
}
export type Profile = {
  phase: number; level: number; bondIds: string[]; equipmentSlots: number
  position: string
  instructorAttackScale?: number
  morphsToken?: { attack: number; interval: number }
  lapplandDrones?: Record<string, number>
  attack: number; defense: number; hp: number; resistance: number; interval: number; speed: number
  attackMultiplier: number; trait: string
  talents: { id: string; name: string; description: string; params: Record<string, number | string> }[]
  skillOptions: Skill[]; defaultSkill: string
  moduleLevel: number; defaultModule: string; moduleIds: string[]
  wisdelTalent?: WisdelTalent
  volcano?: { talentAttack: number; bonds: string[]; stacksPerBonus: number; attackPerBonus: number }
  talulah?: {
    burnRatio: number; idleDelay: number; rageInterval: number; rageStep: number; maxRage: number
    trailInterval: number; trailDuration: number; trailScale: number
  }
}
export type Operator = {
  name: string; alias: string; source: string; defaultTier: number; tiers: Record<number, [Profile, Profile]>
}
export type Target = {
  name: string; label: string; kind: 'boss' | 'enemy' | 'dummy'; mode?: string
  hp: number; defense: number; resistance: number; lowHp: boolean
  airborne?: boolean; levitateImmune?: boolean; sleepImmune?: boolean; trembleImmune?: boolean; weight?: number; seaMonster?: boolean
  eliteEnemy?: boolean; epResistance?: number; epDamageResistance?: number
}
export type Gear = {
  name: string; label: string; description: string; kind: string; modeled: boolean
  advanced?: boolean
  model?: 'stats' | 'hammer' | 'arcane' | 'scope' | 'morph' | 'active-bonds' | 'sp-rate' | 'deployment-sp' | 'burn-hammer' | 'elemental-reaction'; bond?: string
  attack?: number; speed?: number; radius?: number; multiplier?: number
  attackPerActiveBond?: number; maxBondKinds?: number
  naturalSpRate?: number; deploymentSpEach?: number
  burnRatio?: number; burstMultiplier?: number
}
type ModEffect = { id: string | null; params: Record<string, number | string> }
export type ModulePhase = {
  stats: Record<string, number>; effects: string[]
  traitEffects?: ModEffect[]; talentEffects?: ModEffect[]
  wisdel?: { aftershockScale: number; extraAftershock: boolean; talent?: WisdelTalent }
  surtr?: SurtrModule
}
type Module = { name: string; type: string; phases: Record<number, ModulePhase> }
type Bond = { name: string; count: number; description: string; values?: Record<string, number> }
type Strategy = { name: string; description: string; effectId: string }
type DataVersion = { revision: string; clientVersion: string; dataVersion: string }
type Catalog = {
  version: DataVersion
  bossVersion?: DataVersion
  roman: string[]; operators: Record<string, Operator>; targets: Record<string, Target>
  targetGroups: Record<string, { name: string; targets: string[] }>
  gear: Record<string, Gear>; modules: Record<string, Module>; bonds: Record<string, Bond>
  strategies: Strategy[]; commands: Strategy[]; commandAttack: number
  solidarityTiers: { count: number; attack: number }[]
}

async function loadSeason(): Promise<Catalog> {
  try {
    const response = await fetch(seasonUrl)
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    return await response.json() as Catalog
  } catch (error) {
    const status = document.querySelector('#app')
    if (status) status.textContent = '赛季数据载入失败，请刷新页面重试。'
    throw error
  }
}

export const catalog = await loadSeason()
export const { operators, targets: bosses, gear: equipment, bonds, modules } = catalog
export const strategies = Object.fromEntries(
  [...catalog.strategies, ...catalog.commands].map(strategy => [strategy.effectId, strategy]),
)

export const modeledSkills = new Set([
  'skchr_acrbot_1', 'skchr_wisdel_1', 'skchr_wisdel_2', 'skchr_wisdel_3', 'skchr_heyak_2', 'skchr_amgoat_3', 'skchr_oxi_3',
  'skchr_irene_2', 'skchr_irene_3', 'skchr_surtr_2', 'skchr_surtr_3', 'skchr_blkkgt_2', 'skchr_blkkgt_3',
  ...basicAttackSkills, ...periodicSkillIds, ...morphsSkillIds, ...lapplandSkillIds,
])
export type BondTiers = { basicLabel: string; enhancedCount: number; enhancedLabel: string }

const stead = bonds.steadShip.values!
const raid = bonds.raidShip.values!

export const modeledBonds = new Map<string, {
  stacks?: number; count?: number; toggle?: { tooltip: string }; tiers?: BondTiers
}>([
  ['skillfulShip', { stacks: 270 }],
  ['arcaneShip', { stacks: 200 }],
  ['preciShip', { stacks: 0 }],
  ['victoriaShip', { stacks: 0 }],
  ['steadShip', {
    count: stead.power_bond_char_cnt,
    toggle: { tooltip: `选中按 ${stead.power_bond_char_cnt} 人档计算，目标持续受到 ${Math.round((stead.damage_scale - 1) * 100)}% 脆弱。` },
  }],
  ['raidShip', {
    stacks: raid.power_bond_stack_cnt,
    toggle: { tooltip: `选中按达到 ${raid.power_bond_stack_cnt} 层计算，所有干员攻速 +${raid.power_attack_speed}。` },
  }],
  ['emptyShip', { toggle: { tooltip: `${bonds.emptyShip.count} 人激活。\n${bonds.emptyShip.description}` } }],
  ['suntShip', {
    tiers: { basicLabel: '名精锐 · 攻击', enhancedCount: bonds.suntShip.values!.ex_char_cnt, enhancedLabel: '名精锐及以上 · 减耗' },
  }],
  ['lethaniaShip', { stacks: 0 }],
])
export const commandStrategy = 'aceffect_band_17'
export const solidarityStrategy = 'aceffect_band_22'
export const victoriaStrategy = 'aceffect_band_66'
export const carrionStrategy = { id: 'aceffect_band_11', attackPerStack: 0.2, maxStacks: 10 }
export const modeledStrategies = new Set([commandStrategy, carrionStrategy.id, solidarityStrategy, victoriaStrategy])
