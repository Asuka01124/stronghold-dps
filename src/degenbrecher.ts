import type { ModulePhase, Profile, Skill, Target } from './catalog'
import { talentParams } from './basic-attacks'
import type { SkillTimeline, TimelineHit } from './skill-timeline'

const xModuleId = 'uniequip_002_blkkgt'
const yModuleId = 'uniequip_003_blkkgt'

export function degenbrecherAttackBonus(profile: Profile, moduleId: string): number {
  if (moduleId !== yModuleId) return 0
  return profile.moduleLevel >= 3 ? 0.08 : profile.moduleLevel >= 2 ? 0.05 : 0
}

export function degenbrecherTimeline({ skill, profile, target, moduleId, module, fps, blocked }: {
  skill: Skill; profile: Profile; target: Target; moduleId: string; module?: ModulePhase; fps: number; blocked: boolean
}): SkillTimeline {
  const xModule = moduleId === xModuleId
  const yModule = moduleId === yModuleId
  const talentScale = Number(talentParams(profile, module, '1')?.atk_scale ?? 1.6)
  const pierce = Number(talentParams(profile, module, '2')?.def_penetrate ?? 0.25)
  // 第一天赋在普通优先级施加战栗，第二天赋以低优先级在同次伤害计算中读取。
  const effects = { defenseIgnore: target.trembleImmune ? 0 : pierce, fixedDefenseIgnore: yModule ? 70 : 0,
    damageMultiplier: xModule ? 1.1 : 1 }
  if (skill.code === 'S2') {
    const count = target.airborne ? 0 : skill.params[blocked ? 'blkkgt_s_2[blocked].trig_cnt' : 'blkkgt_s_2[not_blocked].trig_cnt']
    const firstHit = Math.round(10 / 30 * fps)
    // 首次攻击事件触发斩击，0.01 秒的后续触发间隔按一个逻辑帧计。
    const hits: TimelineHit[] = Array.from({ length: count }, (_, index) => ({
      frame: firstHit + index, label: '无声的嘲笑', type: '物理', scale: skill.params.dot_scale * talentScale, ...effects,
    }))
    return { lastFrame: Math.round(65 / 30 * fps), attackFrames: count ? [firstHit] : [], hits, fixedTiming: true }
  }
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
