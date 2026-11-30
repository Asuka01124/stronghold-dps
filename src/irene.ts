import type { Profile, Skill, Target } from './catalog'
import type { SkillTimeline, TimelineHit } from './skill-timeline'

export function ireneTimeline({ skill, profile, target, moduleId, fps }: {
  skill: Skill; profile: Profile; target: Target; moduleId: string; fps: number
}): SkillTimeline {
  const xModule = moduleId === 'uniequip_003_irene'
  const yModule = moduleId === 'uniequip_002_irene'
  const defenseIgnore = xModule && profile.moduleLevel >= 3 ? 0.55 : 0.5
  const effects = { defenseIgnore, fixedDefenseIgnore: yModule ? 70 : 0, damageMultiplier: xModule ? 1.1 : 1 }
  if (skill.code === 'S2') {
    const frame = Math.round(8 / 30 * fps)
    const hits: TimelineHit[] = target.airborne ? [] : [{
      frame, label: '裂潮斩击', type: '物理', scale: skill.params.atk_scale, defenseIgnoreChance: 0.5, ...effects,
    }]
    return { lastFrame: fps, attackFrames: hits.map(hit => hit.frame), hits, fixedTiming: true }
  }
  // 开场动画第 4 个原始帧斩击。轰击从 8 帧的开场动画后按固定间隔估算。
  const opener = 4 / 30
  const firstBomb = 8 / 30
  const lastFrame = Math.round(3.5 * fps)
  const levitateUntil = target.levitateImmune ? 0 : opener + skill.params.levitate * ((target.weight ?? 0) > 3 ? 0.5 : 1)
  const hits: TimelineHit[] = []
  if (!target.airborne) {
    hits.push({ frame: Math.round(opener * fps), label: '开场斩击', type: '物理', scale: skill.params.atk_scale,
      defenseIgnoreChance: 0.5, ...effects })
  }
  for (let index = 0; index < skill.params.multi_times; index += 1) {
    const time = firstBomb + index * skill.params.multi_hit_interval
    hits.push({ frame: Math.round(time * fps), label: '判决轰击', type: '物理', scale: skill.params.multi_atk_scale,
      defenseIgnoreChance: target.airborne || time < levitateUntil ? 1 : 0.5, ...effects })
  }
  return { lastFrame, attackFrames: hits.map(hit => hit.frame), hits, fixedTiming: true }
}
