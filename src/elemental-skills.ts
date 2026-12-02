import type { ModulePhase, Profile, Skill, Target } from './catalog'
import type { ElementKind } from './elemental-state'

type InjurySource = { kind: ElementKind; ratio: number; basis: 'attack' | 'dealt' }
type ElementalSkill = {
  onlyWhenCharged?: boolean; auraRatio?: number; injury?: InjurySource; onlySkillHit?: boolean
  injuryScale?: number; elementVulnerability?: number; necrosisVulnerability?: number; necrosisExtraTick?: number
  burstDamageScale?: number; burstBonus?: { kind: ElementKind; ratio: number }
  defenseProc?: { scale: number; chance: number; loweredDefenseChance: number }
}

export function elementalSkill(skill: Skill, profile: Profile, target: Target, module: ModulePhase | undefined): ElementalSkill {
  const p = skill.params
  const talent = (id: string) => module?.talentEffects?.find(effect => effect.id === id)?.params
    ?? profile.talents.find(effect => effect.id === id)?.params
  const trait = module?.traitEffects?.[0]?.params

  if (skill.id.startsWith('skchr_cello_')) {
    const amplification = skill.code === 'S3' ? p.scale_delta_to_one : 1
    const aura = talent('2')
    const baseInjury = Number(aura?.ep_damage_scale ?? 1)
    const bonusOnElite = target.eliteEnemy || target.kind === 'boss' ? Number(trait?.ep_damage_scale ?? 1) : 1
    const vulnerability = Number(aura?.damage_scale ?? 1)
    const extraTick = Number(aura?.damage_value ?? 0)
    return {
      onlyWhenCharged: skill.code === 'S1', auraRatio: Number(talent('1')?.ep_damage_ratio ?? 0),
      injury: skill.code === 'S3' ? undefined : { kind: 'necrosis', ratio: p.ep_damage_ratio, basis: 'attack' },
      onlySkillHit: skill.code === 'S1',
      injuryScale: (1 + (baseInjury - 1) * amplification) * bonusOnElite,
      elementVulnerability: Number(module?.talentEffects?.find(effect => effect.id === '10')?.params.damage_scale ?? 1),
      necrosisVulnerability: 1 + (vulnerability - 1) * amplification,
      // Y 模组模板对固定伤害作差值转换，三技能的强化留在额外伤害的加法项。
      necrosisExtraTick: extraTick > 0 ? extraTick + amplification - 1 : 0,
    }
  }
  if (skill.id === 'skchr_mantra_1' || skill.id === 'skchr_mantra_2') {
    return {
      injury: { kind: 'nervous', ratio: p.ep_damage_ratio ?? p['attack@ep_damage_ratio'], basis: 'dealt' },
      onlySkillHit: true,
      burstBonus: { kind: 'nervous', ratio: p.element_atk_scale ?? p['attack@element_atk_scale'] },
      burstDamageScale: Number(trait?.damage_scale ?? 1),
    }
  }
  if (skill.id === 'skchr_clemnt_1') {
    const proc = talent('1')
    return {
      injury: { kind: 'corrosion', ratio: p.ep_damage_ratio, basis: 'dealt' }, onlySkillHit: true,
      defenseProc: {
        scale: Number(proc?.t1_atk_scale ?? 1), chance: Number(proc?.prob_normal ?? 0),
        loweredDefenseChance: Number(proc?.prob_special ?? 0),
      },
    }
  }
  return {}
}
