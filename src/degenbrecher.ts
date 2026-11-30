import type { Profile, Skill, Target } from './catalog'
import type { SkillTimeline, TimelineHit } from './skill-timeline'

const xModuleId = 'uniequip_002_blkkgt'
const yModuleId = 'uniequip_003_blkkgt'

export function degenbrecherAttackBonus(profile: Profile, moduleId: string): number {
  if (moduleId !== yModuleId) return 0
  return profile.moduleLevel >= 3 ? 0.08 : profile.moduleLevel >= 2 ? 0.05 : 0
}

export function degenbrecherTimeline({ skill, profile, target, moduleId, fps }: {
  skill: Skill; profile: Profile; target: Target; moduleId: string; fps: number
}): SkillTimeline {
  const xModule = moduleId === xModuleId
  const yModule = moduleId === yModuleId
  const level = profile.moduleLevel
  const talentScale = xModule && level >= 2 ? (level >= 3 ? 1.7 : 1.65) : 1.6
  const pierce = yModule && level >= 2 ? (level >= 3 ? 0.33 : 0.30) : 0.25
  // 第一天赋在普通优先级施加战栗，第二天赋以低优先级在同次伤害计算中读取。
  const effects = { defenseIgnore: target.trembleImmune ? 0 : pierce, fixedDefenseIgnore: yModule ? 70 : 0,
    damageMultiplier: xModule ? 1.1 : 1 }
  // 按预制体和动画估算：8 帧起手后开始十段斩击，收招动画第 10 帧触发尾斩。
  const loopStart = 8 / 30
  const loopDuration = 10 * skill.params.d_hit_interval
  const hits: TimelineHit[] = Array.from({ length: 10 }, (_, index) => ({
    frame: Math.round((loopStart + index * skill.params.d_hit_interval) * fps),
    label: '连续斩击', type: '物理', scale: skill.params.d_atk_scale * talentScale, ...effects,
  }))
  const finish = Math.round((loopStart + loopDuration + 10 / 30) * fps)
  hits.push({ frame: finish, label: '尾斩', type: '物理', scale: skill.params.e_atk_scale_end * talentScale, ...effects })
  const lastFrame = Math.round((loopStart + loopDuration + 47 / 30) * fps)
  return { lastFrame, attackFrames: hits.map(hit => hit.frame), hits, fixedTiming: true }
}
