import { equipment, modules, operators } from './catalog'
import type { Scenario } from './calculator'
import { readPotentialRank, withPotential } from './potential'

function supportSkill(operatorId: string, skillId: string, elite = true) {
  const operator = operators[operatorId]
  const profile = operator.tiers[operator.defaultTier][Number(elite)]
  const skill = profile.skillOptions.find(option => option.id === skillId)!
  return { operatorId, name: operator.name, operator, profile, skill }
}

const saria = supportSkill('chess_char_5_17_a', 'skchr_demkni_3')
const suzuran = supportSkill('chess_char_5_12_a', 'skchr_lisa_3')
export const civilightOperatorId = 'chess_char_6_12_a'
const civilight = supportSkill(civilightOperatorId, 'skchr_cetsyr_2')
export const civilightTier = civilight.operator.defaultTier
export const civilightProfile = (elite: boolean, rank = 0) =>
  withPotential(civilight.operator.tiers[civilightTier][Number(elite)], readPotentialRank(civilight.operator, rank))

export type CivilightLoadout = {
  elite: boolean
  moduleId: string
  gear: (string | null)[]
  hammerMask?: number
  potentialRank?: number
}

export function createCivilightLoadout(elite = true): CivilightLoadout {
  const profile = civilightProfile(elite)
  return { elite, moduleId: profile.moduleIds.includes(profile.defaultModule) ? profile.defaultModule : '', gear: [] }
}

export function readCivilightLoadout(value: unknown): CivilightLoadout | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  if (typeof raw.elite !== 'boolean' || !Array.isArray(raw.gear)) return null
  const profile = civilightProfile(raw.elite)
  return {
    elite: raw.elite,
    ...(typeof raw.potentialRank === 'number' ? { potentialRank: readPotentialRank(civilight.operator, raw.potentialRank) } : {}),
    moduleId: typeof raw.moduleId === 'string' && profile.moduleIds.includes(raw.moduleId) ? raw.moduleId : '',
    ...(Number.isInteger(raw.hammerMask) && Number(raw.hammerMask) > 0 && Number(raw.hammerMask) <= 31
      ? { hammerMask: Number(raw.hammerMask) } : {}),
    gear: raw.gear.slice(0, profile.equipmentSlots).map((id: unknown) =>
      typeof id === 'string' && Object.hasOwn(equipment, id) && ['EQUIP', 'none'].includes(equipment[id].kind) ? id : null),
  }
}
const civilightModule = modules[civilight.profile.defaultModule]?.phases[civilight.profile.moduleLevel]

export const supportAttackRange = [0, 1_000_000] as const
export const defaultSupportAttack = Math.round(
  (civilight.profile.attack + (civilightModule?.stats.atk ?? 0)) * civilight.profile.attackMultiplier,
)

export const civilightAttackFields = {
  egirAttack: { label: '魔王吞噬获得的基础攻击力', max: supportAttackRange[1] },
  normalEquipment: { label: '魔王普通装备数', max: civilight.profile.equipmentSlots },
  advancedEquipment: { label: '魔王进阶装备数', max: civilight.profile.equipmentSlots },
} as const

export type CivilightAttackField = keyof typeof civilightAttackFields
export const defaultCivilightAttack = { egirAttack: 0, normalEquipment: 0, advancedEquipment: 0 }

export function readCivilightAttack(value: unknown): typeof defaultCivilightAttack {
  if (!value || typeof value !== 'object') return { ...defaultCivilightAttack }
  const raw = value as Record<string, unknown>
  const read = (key: CivilightAttackField) => {
    const amount = raw[key]
    return typeof amount === 'number' && Number.isFinite(amount)
      ? Math.round(Math.max(0, Math.min(civilightAttackFields[key].max, amount))) : 0
  }
  const advancedEquipment = read('advancedEquipment')
  return {
    egirAttack: read('egirAttack'),
    normalEquipment: Math.min(read('normalEquipment'), civilightAttackFields.normalEquipment.max - advancedEquipment),
    advancedEquipment,
  }
}

const pramanix = supportSkill('chess_char_3_09_a', 'skchr_slbell_2')
const reed = supportSkill('char_1020_reed2', 'skchr_reed2_3')
const silverash = supportSkill('chess_char_5_08_a', 'skchr_svash2_3')
export const skadiOperatorId = 'chess_char_6_03_a'
const skadiS2 = supportSkill(skadiOperatorId, 'skchr_skadi2_2')
const skadiS3 = supportSkill(skadiOperatorId, 'skchr_skadi2_3')
const skadiProfile = skadiS2.profile
const skadiModule = modules[skadiProfile.defaultModule]?.phases[skadiProfile.moduleLevel]
const skadiTalent = skadiProfile.talents.find(talent => talent.name === '捕食习性')!.params

export const defaultSkadiAttack = Math.round((skadiProfile.attack + (skadiModule?.stats.atk ?? 0))
  * skadiProfile.attackMultiplier * (1 + Number(skadiTalent['skadi2_t_2[atk][1].atk'])))

function tockaPreset(elite: boolean) {
  const { operatorId, name, skill } = supportSkill('chess_char_5_25_a', 'skchr_tocka_2', elite)
  return {
    operatorId, name, skill, effect: 'attackSpeed' as const, keyword: '东河 攻速 攻击速度',
    value: skill.params.attack_speed, duration: skill.params.buff_duration,
  }
}
const initialTocka = tockaPreset(false)
const eliteTocka = tockaPreset(true)
export const tockaSupport = (elite: boolean) => elite ? eliteTocka : initialTocka

export type SupportEffect = 'arts' | 'artsFragility' | 'fragility' | 'inspiration' | 'mitigation' | 'attackSpeed'
export type SupportSkill = {
  operatorId: string
  name: string
  skill: typeof saria.skill
  effect: SupportEffect
  value: number
  keyword: string
  resistanceReduction?: number
  repeat?: { interval: number; duration: number }
}

export const supports = {
  saria: {
    operatorId: saria.operatorId, name: saria.name, skill: saria.skill, effect: 'arts',
    value: saria.skill.params['demkni_s_3.damage_scale'] - 1, keyword: '塞雷亚 塞妈',
  },
  suzuran: {
    operatorId: suzuran.operatorId, name: suzuran.name, skill: suzuran.skill, effect: 'fragility',
    // 赛季精锐天赋「画地为牢」的基础脆弱为 20%。
    value: 0.2 * suzuran.skill.params.scale_delta_to_one, keyword: '',
  },
  civilight: {
    operatorId: civilight.operatorId, name: civilight.name, skill: civilight.skill, effect: 'inspiration',
    value: civilight.skill.params['attack@atk'], keyword: '特蕾西娅 特蕾西亚',
  },
  pramanix: {
    operatorId: pramanix.operatorId, name: pramanix.name, skill: pramanix.skill, effect: 'mitigation',
    value: -pramanix.skill.params.def, resistanceReduction: -pramanix.skill.params.magic_resistance, keyword: '减防 减抗',
  },
  reed: {
    operatorId: reed.operatorId, name: reed.name, skill: reed.skill, effect: 'artsFragility',
    value: Number(reed.profile.talents.find(talent => talent.name === '灼痕')!.params.damage_scale) - 1, keyword: '苇草 异苇',
  },
  skadiS2: {
    operatorId: skadiS2.operatorId, name: skadiS2.name, skill: skadiS2.skill, effect: 'inspiration',
    value: skadiS2.skill.params.atk, keyword: '红蒂',
  },
  skadiS3: {
    operatorId: skadiS3.operatorId, name: skadiS3.name, skill: skadiS3.skill, effect: 'inspiration',
    value: skadiS3.skill.params.atk, keyword: '红蒂',
  },
  silverash: {
    operatorId: silverash.operatorId, name: silverash.name, skill: silverash.skill, effect: 'fragility',
    value: silverash.skill.params.damage_scale_display, keyword: '异银灰 银灰',
    repeat: { interval: silverash.profile.interval, duration: silverash.skill.params['weak[limit]'] },
  },
  tocka: eliteTocka,
} satisfies Record<string, SupportSkill>

export type SupportId = keyof typeof supports

export const supportIds = Object.keys(supports) as SupportId[]
export function canUseSupport(id: SupportId, target: Pick<Scenario, 'operator' | 'tier' | 'elite' | 'skill'>) {
  const { operator, tier, elite, skill } = target
  if (id === 'tocka') {
    if (!operator) return true
    const selected = operators[operator].tiers[tier][Number(elite)].skillOptions.find(item => item.id === skill)
    return operator !== supports.tocka.operatorId && !!selected && selected.skillType !== 'PASSIVE'
  }
  return supports[id].effect !== 'inspiration' || supports[id].operatorId !== operator
}

export function isSupportId(id: unknown): id is SupportId {
  return typeof id === 'string' && Object.hasOwn(supports, id)
}
