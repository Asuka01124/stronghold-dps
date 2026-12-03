import { chenModifiers, huangModifiers, type DirectAttackConditions } from './basic-attacks'
import type { ModulePhase, Profile, Skill, Target } from './catalog'
import type { SkillTimeline, TimelineHit } from './skill-timeline'

export const guardTimelineSkills = ['skchr_chen_2', 'skchr_chen_3', 'skchr_huang_3']

export function createGuardTimeline(skill: Skill, profile: Profile, module: ModulePhase | undefined, target: Target,
  fps: number, conditions: DirectAttackConditions) {
  if (!guardTimelineSkills.includes(skill.id)) return undefined
  const traits = skill.id === 'skchr_huang_3' ? huangModifiers(profile, module, conditions) : chenModifiers(profile, module, fps)
  const effects = { fixedDefenseIgnore: traits.fixedDefenseIgnore, damageMultiplier: traits.skillMultiplier }
  let timeline: SkillTimeline
  if (skill.id === 'skchr_chen_2') {
    const frame = Math.round(0.3 * fps)
    const hits: TimelineHit[] = (['法术', '物理'] as const).map(type => ({
      frame, label: skill.name, type, scale: skill.params.atk_scale, ...effects,
    }))
    timeline = { lastFrame: fps, attackFrames: [frame], hits, fixedTiming: true }
  } else if (skill.id === 'skchr_chen_3') {
    // 客户端技能表给出斩击次数和倍率，起手、段间隔及收招按理论窗口估算。
    const hits = Array.from({ length: target.airborne ? 0 : skill.params.times }, (_, index): TimelineHit => ({
      frame: Math.round((0.2 + index * 0.25) * fps), label: skill.name,
      type: '物理', scale: skill.params.atk_scale, ...effects,
    }))
    timeline = { lastFrame: 3 * fps, attackFrames: hits.map(hit => hit.frame), hits, fixedTiming: true }
  } else {
    const ticks = Math.max(1, Math.floor(skill.duration) - 1)
    const lastFrame = Math.round(skill.duration * fps)
    const scale = traits.attackScale ?? 1
    const hits: TimelineHit[] = target.airborne ? [] : Array.from({ length: ticks }, (_, index) => ({
      frame: Math.round((0.95 + index) * fps), label: `${skill.name} · 切割`,
      type: '物理', scale, attackBonus: skill.params.atk * index / Math.max(1, ticks - 1), ...effects,
    }))
    if (!target.airborne) hits.push({ frame: lastFrame, label: `${skill.name} · 尾爆`, type: '物理',
      scale: scale * skill.params.damage_by_atk_scale, attackBonus: skill.params.atk, ...effects })
    timeline = { lastFrame, attackFrames: hits.map(hit => hit.frame), hits, fixedTiming: true }
  }
  return { traits, timeline }
}
