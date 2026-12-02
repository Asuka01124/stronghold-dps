import { modules, operators } from './catalog'

function supportSkill(operatorId: string, skillId: string) {
  const operator = operators[operatorId]
  const profile = operator.tiers[operator.defaultTier][1]
  const skill = profile.skillOptions.find(option => option.id === skillId)!
  return { operator, profile, skill }
}

const saria = supportSkill('chess_char_5_17_a', 'skchr_demkni_3')
const suzuran = supportSkill('chess_char_5_12_a', 'skchr_lisa_3')
const civilight = supportSkill('chess_char_6_12_a', 'skchr_cetsyr_2')
const civilightModule = modules[civilight.profile.defaultModule]?.phases[civilight.profile.moduleLevel]

export const supportAttackRange = [0, 1_000_000] as const
export const defaultSupportAttack = Math.round(
  (civilight.profile.attack + (civilightModule?.stats.atk ?? 0)) * civilight.profile.attackMultiplier,
)

export type SupportEffect = 'arts' | 'fragility' | 'inspiration'

export const supports = {
  saria: {
    name: saria.operator.name, skill: saria.skill, effect: 'arts',
    value: saria.skill.params['demkni_s_3.damage_scale'] - 1, keyword: '塞雷亚 塞妈',
  },
  suzuran: {
    name: suzuran.operator.name, skill: suzuran.skill, effect: 'fragility',
    // 赛季精锐天赋「画地为牢」的基础脆弱为 20%。
    value: 0.2 * suzuran.skill.params.scale_delta_to_one, keyword: '',
  },
  civilight: {
    name: civilight.operator.name, skill: civilight.skill, effect: 'inspiration',
    value: civilight.skill.params['attack@atk'], keyword: '特蕾西娅 特蕾西亚',
  },
} satisfies Record<string, { name: string; skill: typeof saria.skill; effect: SupportEffect; value: number; keyword: string }>

export type SupportId = keyof typeof supports

export function isSupportId(id: unknown): id is SupportId {
  return typeof id === 'string' && Object.hasOwn(supports, id)
}
