import type { ModulePhase, Profile, Skill, Target } from './catalog'
import type { SkillTimeline, TimelineHit } from './skill-timeline'

export const thorn2SkillIds = ['skchr_thorn2_1', 'skchr_thorn2_2', 'skchr_thorn2_3']

export const defaultThorn2Conditions = {
  thorn2NearbyAlly: false, thorn2DoubledSpeed: false, thorn2AlchemyHits: true,
}
export type Thorn2Conditions = typeof defaultThorn2Conditions

export function createThorn2Model(skill: Skill, profile: Profile, module: ModulePhase | undefined, target: Target,
  fps: number, conditions: Thorn2Conditions) {
  if (!thorn2SkillIds.includes(skill.id)) return undefined

  const talent = (id: string) => module?.talentEffects?.find(effect => effect.id === id)?.params
    ?? profile.talents.find(effect => effect.id === id)?.params
  const affinity = talent('1')
  const vision = talent('2')
  const attackBonus = Number(affinity?.atk ?? 0)
  const attackSpeed = Number(vision?.attack_speed_ally ?? 0)
    + (conditions.thorn2DoubledSpeed ? Number(vision?.attack_speed_ally_extra ?? 0) : 0)
  const throwScale = Number(module?.traitEffects?.find(effect => 'atk_up' in effect.params)?.params.atk_up ?? 1)
  const area = skill.code === 'S3'
  const coversBoss = conditions.thorn2AlchemyHits && (area || (skill.code === 'S2' && !target.airborne))
  const params = skill.params
  const extension = conditions.thorn2NearbyAlly ? Number(affinity?.projectile_extend ?? 0) : 0
  const duration = skill.code === 'S1' ? 30 : params.projectile_delay_time + extension
  const lastFrame = Math.round(duration * fps)
  const tickFrames = Math.round((area ? params.interval : 1) * fps)
  const ramp = (frame: number) => Math.min(params.max_stack_cnt, Math.max(0, Math.ceil(frame / tickFrames) - 1))

  function timeline(nextAttackFrames: (frame: number, attacks?: number) => number): SkillTimeline {
    const attackFrames: number[] = []
    const hits: TimelineHit[] = []
    for (let frame = nextAttackFrames(0); frame <= lastFrame; frame += nextAttackFrames(frame, attackFrames.length)) {
      attackFrames.push(frame)
      hits.push({ frame, label: '普通攻击', type: '物理', scale: 1 })
    }
    if (coversBoss) {
      for (let frame = tickFrames; frame <= lastFrame; frame += tickFrames) {
        const scale = area ? Math.min(params.max_atk_scale, params.atk_scale + ramp(frame) * params.atk_scale_per_interval) : params.atk_scale
        hits.push({ frame, label: `${skill.name} · 持续伤害`, type: '法术', scale: scale * throwScale,
          snapshotFrame: 0, noSource: true, independentAttack: true })
      }
    }
    return { lastFrame, attackFrames, hits }
  }

  return {
    attackBonus, attackSpeed, timeline,
    defenseLoss: (frame: number) => area && coversBoss
      ? -target.defense * Math.max(params.max_def, params.def + ramp(frame) * params.def_per_interval) : 0,
    resistanceLoss: (frame: number) => area && coversBoss
      ? -Math.max(0, target.resistance) * Math.max(params.max_magic_resistance,
        params.magic_resistance + ramp(frame) * params.magic_resistance_per_interval) : 0,
  }
}
