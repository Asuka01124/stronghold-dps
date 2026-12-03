import type { ModulePhase, Profile, Skill, Target } from './catalog'
import type { DamageType, RawDamageProc } from './damage'

type Burst = { scale: number; count: number }
type AttackDefinition = {
  mode: 'recovery' | 'skill-window' | 'aura-window'
  burst(skill: Skill): Burst
  targetsAir?: true
  type?: '法术'
  refillOnDefeat?: true
}

const attackDefinitions = new Map<string, AttackDefinition>([
  ['skchr_surtr_1', { mode: 'recovery', type: '法术', refillOnDefeat: true,
    burst: skill => ({ scale: skill.params.atk_scale, count: 1 }) }],
  ['skchr_highmo_1', { mode: 'recovery', burst: skill => ({ scale: skill.params.atk_scale, count: 2 }) }],
  ['skchr_highmo_2', { mode: 'skill-window', burst: () => ({ scale: 1, count: 1 }) }],
  ['skchr_angel_1', { mode: 'recovery', targetsAir: true,
    burst: skill => ({ scale: skill.params.atk_scale, count: skill.params.times }) }],
  ['skchr_angel_2', { mode: 'skill-window', targetsAir: true,
    burst: skill => ({ scale: skill.params['attack@atk_scale'], count: skill.params['attack@times'] }) }],
  ['skchr_angel_3', { mode: 'skill-window', targetsAir: true,
    burst: skill => ({ scale: skill.params['attack@atk_scale'], count: skill.params['attack@times'] }) }],
  ['skchr_swllow_1', { mode: 'recovery', targetsAir: true,
    burst: skill => ({ scale: skill.params.atk_scale, count: 2 }) }],
  ['skchr_swllow_2', { mode: 'skill-window', targetsAir: true, burst: () => ({ scale: 1, count: 3 }) }],
  ['skchr_liesel_1', { mode: 'recovery', type: '法术', targetsAir: true,
    burst: skill => ({ scale: skill.params.atk_scale, count: 1 }) }],
  ['skchr_fang2_1', { mode: 'recovery', burst: skill => ({ scale: skill.params.atk_scale, count: 2 }) }],
  ['skchr_fang2_2', { mode: 'skill-window', burst: () => normalHit }],
  ['skchr_blemsh_1', { mode: 'recovery', burst: skill => ({ scale: skill.params.atk_scale, count: 1 }) }],
  ['skchr_cello_1', { mode: 'recovery', type: '法术', targetsAir: true,
    burst: skill => ({ scale: skill.params.atk_scale, count: 1 }) }],
  ['skchr_cello_2', { mode: 'skill-window', type: '法术', targetsAir: true, burst: () => normalHit }],
  ['skchr_cello_3', { mode: 'aura-window', burst: () => normalHit }],
  ['skchr_mantra_1', { mode: 'recovery', type: '法术', targetsAir: true,
    burst: skill => ({ scale: skill.params.atk_scale, count: 1 }) }],
  ['skchr_mantra_2', { mode: 'skill-window', type: '法术', targetsAir: true,
    burst: skill => ({ scale: skill.params['attack@atk_scale'], count: 1 }) }],
  ['skchr_clemnt_1', { mode: 'recovery', burst: skill => ({ scale: skill.params.atk_scale, count: 1 }) }],
  ['skchr_pallas_1', { mode: 'recovery', burst: skill => ({ scale: skill.params.atk_scale, count: 2 }) }],
  ['skchr_pallas_2', { mode: 'skill-window', burst: () => normalHit }],
  ['skchr_pallas_3', { mode: 'skill-window', burst: () => normalHit }],
  ['skchr_nearl2_1', { mode: 'skill-window', burst: () => normalHit }],
  ['skchr_nearl2_2', { mode: 'skill-window', burst: () => normalHit }],
  ['skchr_nearl2_3', { mode: 'skill-window', burst: () => normalHit }],
  ['skchr_chen_1', { mode: 'recovery', burst: skill => ({ scale: skill.params.atk_scale, count: 1 }) }],
  ['skchr_huang_1', { mode: 'recovery', burst: skill => ({ scale: skill.params.atk_scale, count: 1 }) }],
  ['skchr_huang_2', { mode: 'skill-window', burst: () => normalHit }],
  ['skchr_svrash_1', { mode: 'recovery', targetsAir: true, burst: skill => ({ scale: skill.params.atk_scale, count: 1 }) }],
  ['skchr_svrash_2', { mode: 'skill-window', burst: () => normalHit }],
  ['skchr_svrash_3', { mode: 'skill-window', targetsAir: true, burst: () => normalHit }],
  ['skchr_acguad_3', { mode: 'skill-window', burst: () => normalHit }],
  ['skchr_sharp2_1', { mode: 'skill-window', targetsAir: true, burst: () => normalHit }],
  ['skchr_accast_3', { mode: 'skill-window', type: '法术', targetsAir: true, burst: () => normalHit }],
  ['skchr_acnipe_3', { mode: 'skill-window', targetsAir: true,
    burst: skill => ({ scale: 1, count: skill.params['attack@times'] }) }],
])
export const basicAttackSkills = [...attackDefinitions.keys()]
export function isAttackCycle(skillId: string) {
  return skillId === 'skchr_wisdel_1' || skillId === 'skchr_morphs_1' || skillId === 'skchr_thorn2_1' || skillId === 'skchr_lemuen_1'
    || attackDefinitions.get(skillId)?.mode === 'recovery'
}

const normalHit: Burst = { scale: 1, count: 1 }
export type AttackModifiers = {
  attackBonus?: number; attackSpeed?: number; attackScale?: number; damageProc?: RawDamageProc
  defenseIgnore?: number; fixedDefenseIgnore?: number; resistanceIgnore?: number; damageType?: DamageType
  opening?: { label: string; scale: number; count: number; type?: DamageType }
  normalCount?: number; skillMultiplier?: number; artsScale?: number
  periodicSp?: { frames: number; amount: number }
  timedAttack?: { seconds: number; value: number }; timedSpeed?: { seconds: number; value: number }
  attackBonusPerShot?: { value: number; max: number }
  extraHitAboveHp?: { ratio: number; scale: number }
  penetrationAt?(frame: number): number
  didDealDamage?(frame: number, weight: number): void
}

export type BasicAttackConditions = {
  pallasHp: number; pallasBlocked: boolean; pallasFrontAlly: boolean
  nearlBlocker: 'none' | 'self' | 'sun' | 'ally'; nearlDeploymentHits: number; nearlSunHits: boolean
}

export const defaultDirectAttackConditions = {
  silverashMelee: false, huangBlocked: false, huangAboveHalf: true, sharpBlocked: false,
}
export type DirectAttackConditions = typeof defaultDirectAttackConditions

export function talentParams(profile: Profile, module: ModulePhase | undefined, id: string) {
  return module?.talentEffects?.find(effect => effect.id === id)?.params
    ?? profile.talents.find(talent => talent.id === id)?.params
}

export function chenModifiers(profile: Profile, module: ModulePhase | undefined, fps: number): AttackModifiers {
  const sp = talentParams(profile, module, '1')
  const selfSp = module?.talentEffects?.find(effect => effect.id === '10')?.params.sp
  const trait = module?.traitEffects?.[0]?.params
  return {
    attackBonus: Number(talentParams(profile, module, '2')?.atk ?? 0), normalCount: 2,
    fixedDefenseIgnore: Number(trait?.def_penetrate_fixed ?? 0), skillMultiplier: Number(trait?.damage_scale ?? 1),
    periodicSp: sp?.interval ? { frames: Math.round(Number(sp.interval) * fps), amount: Number(sp.sp ?? 0) + Number(selfSp ?? 0) } : undefined,
  }
}

export function huangModifiers(profile: Profile, module: ModulePhase | undefined, conditions: Partial<DirectAttackConditions>): AttackModifiers {
  const training = talentParams(profile, module, '2')
  const penetration = module?.talentEffects?.find(effect => effect.id === '10_root')?.params.def_penetrate_fixed
  return {
    attackScale: conditions.huangBlocked ? Number(module?.traitEffects?.[0]?.params.atk_scale ?? 1) : 1,
    fixedDefenseIgnore: conditions.huangAboveHalf !== false ? Number(penetration ?? 0) : 0,
    timedAttack: training?.['huang_t_2[e_002_atk].interval'] ? {
      seconds: Number(training['huang_t_2[e_002_atk].interval']), value: Number(training['huang_t_2[e_002_atk].atk'] ?? 0),
    } : undefined,
    timedSpeed: training?.['huang_t_2[e_002_atk_speed].interval'] ? {
      seconds: Number(training['huang_t_2[e_002_atk_speed].interval']), value: Number(training['huang_t_2[e_002_atk_speed].attack_speed'] ?? 0),
    } : undefined,
  }
}

function directModifiers(skill: Skill, profile: Profile, target: Target, module: ModulePhase | undefined, fps: number,
  conditions: Partial<DirectAttackConditions>): AttackModifiers | undefined {
  const talent = (id: string) => talentParams(profile, module, id)
  const trait = module?.traitEffects?.[0]?.params
  const atk = Number(talent('1')?.atk ?? 0)
  switch (skill.id) {
    case 'skchr_chen_1': return chenModifiers(profile, module, fps)
    case 'skchr_huang_1':
    case 'skchr_huang_2': return huangModifiers(profile, module, conditions)
    case 'skchr_svrash_1':
    case 'skchr_svrash_2':
    case 'skchr_svrash_3': {
      const ranged = target.airborne || (skill.code === 'S1' && !conditions.silverashMelee)
      const rangedScale = ranged && skill.code !== 'S3' ? Number(trait?.atk_scale ?? 0.8) : 1
      const eliteScale = target.eliteEnemy || target.kind === 'boss' ? Number(talent('10')?.atk_scale ?? 1) : 1
      return { attackBonus: atk, attackScale: rangedScale * eliteScale, artsScale: Number(trait?.atk_scale_m ?? 0) }
    }
    case 'skchr_acguad_3': {
      const persistence = talent('2')
      return {
        attackBonus: atk, attackScale: conditions.sharpBlocked ? Number(trait?.atk_scale ?? 1) : 1,
        attackBonusPerShot: { value: skill.params.atk_each_stack, max: skill.params.max_atk_stack_cnt },
        timedSpeed: persistence?.interval ? { seconds: Number(persistence.interval), value: Number(persistence.attack_speed) } : undefined,
      }
    }
    case 'skchr_sharp2_1': return { attackBonus: atk, artsScale: Number(talent('10')?.magic_atk_scale ?? 0) }
    case 'skchr_accast_3': return {
      attackBonus: Number(talent('2')?.atk ?? 0), resistanceIgnore: Number(talent('1')?.magic_resist_penetrate_fixed ?? 0),
      opening: { label: `${skill.name} · 开场`, scale: skill.params.atk_scale_aoe, count: 1, type: '法术' },
    }
    case 'skchr_acnipe_3': return {
      attackScale: target.airborne ? Number(trait?.atk_scale ?? 1) : 1,
      damageProc: { chance: skill.params['talent@prob'], scale: Number(talent('1')?.atk_scale ?? 1) },
      extraHitAboveHp: { ratio: skill.params['attack@hp_ratio'], scale: skill.params['attack@atk_scale_extra'] },
    }
    default: return undefined
  }
}

function pallasModifiers(skill: Skill, profile: Profile, module: ModulePhase | undefined,
  conditions: Partial<BasicAttackConditions>): AttackModifiers {
  const hp = (conditions.pallasHp ?? 100) / 100
  const talent = talentParams(profile, module, '1')
  const talentVigor = hp > Number(talent?.['peak_performance.hp_ratio'] ?? 1)
    ? Number(talent?.['peak_performance.atk'] ?? 0) : 0
  const skillVigor = skill.code === 'S3' && !conditions.pallasFrontAlly && hp > skill.params['attack@peak_performance.hp_ratio']
    ? skill.params['attack@peak_performance.atk'] : 0
  return {
    attackBonus: Math.max(talentVigor, skillVigor),
    attackScale: conditions.pallasBlocked ? 1
      : Number(module?.traitEffects?.[0]?.params.atk_scale ?? profile.instructorAttackScale ?? 1.2),
  }
}

function nearlModifiers(skill: Skill, profile: Profile, module: ModulePhase | undefined,
  conditions: Partial<BasicAttackConditions>): AttackModifiers {
  // 耀阳由三技能召唤。切换到其他技能时忽略为三技能保存的阻挡条件。
  const blocker = conditions.nearlBlocker === 'sun' && skill.code !== 'S3' ? 'none' : conditions.nearlBlocker ?? 'none'
  const trueAttack = skill.code === 'S3' && (blocker === 'self' || blocker === 'sun')
  const opening = skill.code === 'S2'
    ? { label: '不畏苦暗 · 部署', count: conditions.nearlDeploymentHits ?? 1,
      scale: Number(talentParams(profile, module, '1')?.atk_scale ?? 0) }
    : skill.code === 'S3' && (blocker === 'sun' || conditions.nearlSunHits !== false)
      ? { label: '耀阳 · 召唤', count: 1, scale: skill.params.value } : undefined
  return {
    defenseIgnore: Number(talentParams(profile, module, '2')?.def_penetrate ?? 0),
    attackScale: blocker === 'none' ? 1 : Number(module?.traitEffects?.[0]?.params.atk_scale ?? 1),
    damageType: trueAttack ? '真实' : '物理',
    opening,
  }
}

function angelModifiers(profile: Profile, module: ModulePhase | undefined, target: Target, fps: number) {
  const talent = (id: string) => module?.talentEffects?.find(effect => effect.id === id)?.params
    ?? profile.talents.find(effect => effect.id === id)?.params
  const rapid = talent('1')
  const blessing = talent('2')
  const branch = module?.traitEffects?.[0]?.params
  const piercePerHit = Number(rapid?.def_penetrate_fixed ?? 0)
  const stackLimit = Number(rapid?.max_stack_cnt ?? 0)
  const timeout = Math.round(Number(rapid?.duration ?? 0) * fps)
  let lastDamageFrame = -Infinity
  let stacks = 0

  return {
    attackBonus: Number(blessing?.atk ?? 0),
    attackSpeed: Number(rapid?.attack_speed ?? 0) + (target.airborne ? 0 : Number(branch?.attack_speed ?? 0)),
    attackScale: target.airborne ? Number(branch?.atk_scale ?? 1) : 1,
    penetrationAt(frame: number) {
      return frame >= lastDamageFrame + timeout ? 0 : stacks * piercePerHit
    },
    didDealDamage(frame: number, weight: number) {
      if (frame >= lastDamageFrame + timeout) stacks = 0
      stacks = Math.min(stackLimit, stacks + weight)
      lastDamageFrame = frame
    },
  }
}

function swallowModifiers(profile: Profile, module: ModulePhase | undefined, target: Target): AttackModifiers {
  const rapid = module?.talentEffects?.find(effect => effect.id === '1')?.params
    ?? profile.talents.find(talent => talent.id === '1')?.params
  const groundSpeed = module?.talentEffects?.find(effect => effect.id === '10')?.params.attack_speed
  return {
    attackSpeed: Number(rapid?.attack_speed ?? 0) + (target.airborne ? 0 : Number(groundSpeed ?? 0)),
    damageProc: { chance: Number(rapid?.prob ?? 0), scale: Number(rapid?.atk_scale ?? 1) },
  }
}

export function createBasicAttack(skill: Skill, profile: Profile, target: Target, module: ModulePhase | undefined,
  fps: number, conditions: Partial<BasicAttackConditions & DirectAttackConditions> = {}) {
  const definition = attackDefinitions.get(skill.id)
  if (!definition) return undefined
  const burst = definition.burst(skill)
  const modifiers: AttackModifiers | undefined = skill.id.startsWith('skchr_angel_') ? angelModifiers(profile, module, target, fps)
    : skill.id.startsWith('skchr_swllow_') ? swallowModifiers(profile, module, target)
    : skill.id.startsWith('skchr_pallas_') ? pallasModifiers(skill, profile, module, conditions)
    : skill.id.startsWith('skchr_nearl2_') ? nearlModifiers(skill, profile, module, conditions)
    : directModifiers(skill, profile, target, module, fps, conditions)

  return {
    mode: definition.mode,
    canAttack: definition.mode !== 'aura-window' && (!target.airborne || definition.targetsAir === true),
    type: modifiers?.damageType ?? definition.type ?? '物理',
    modifiers,
    attack(charged: boolean) {
      const empowered = charged || definition.mode === 'skill-window'
      const hit = empowered ? burst : normalHit
      return {
        label: empowered ? skill.name : '普通攻击', count: empowered ? hit.count : modifiers?.normalCount ?? hit.count, skillHit: empowered,
        scale: hit.scale * (modifiers?.attackScale ?? 1), refillsOnDefeat: charged && definition.refillOnDefeat,
      }
    },
  }
}
