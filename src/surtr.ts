import type { Profile, Skill, SurtrModule, Target } from './catalog'
import type { SkillTimeline, TimelineHit } from './skill-timeline'

export function surtrModifiers(profile: Profile, module: SurtrModule | undefined, blocked: boolean) {
  const molten = profile.talents.find(talent => talent.id === '1')?.params.magic_resist_penetrate_fixed
  return {
    attackSpeed: blocked ? 0 : module?.attackSpeedUnblocked ?? 0,
    resistanceIgnore: module?.resistanceIgnore ?? Number(molten ?? 0),
    magicVulnerability: blocked ? module?.blockedMagicVulnerability ?? 1 : 1,
  }
}

export function surtrTimeline({ skill, profile, target, module, fps, nextFrames, speedAt }: {
  skill: Skill; profile: Profile; target: Target; module?: SurtrModule; fps: number
  nextFrames: (frame: number, attacks?: number) => number; speedAt: (frame: number, attacks?: number) => number
}): SkillTimeline {
  const hits: TimelineHit[] = []
  if (skill.code === 'S2') {
    const lastFrame = Math.round(skill.duration * fps)
    if (!target.airborne) {
      for (let frame = nextFrames(0); frame < lastFrame; frame += nextFrames(frame, hits.length)) {
        hits.push({ frame, label: '熔核巨影', type: '法术', scale: skill.params['attack@surtr_s_2[critical].atk_scale'] })
      }
    }
    return { lastFrame, attackFrames: hits.map(hit => hit.frame), hits }
  }
  const { interval: drainInterval, hp_ratio: drainRate, duration: rampDuration } = skill.params
  const activation = Math.round(0.6 * fps)
  let lostRatio = 0
  let drainTick = 0
  while (lostRatio < 1) {
    drainTick += 1
    lostRatio += drainRate * drainInterval * Math.min(1, drainTick * drainInterval / rampDuration)
  }
  const emberStart = activation + Math.round(drainTick * drainInterval * fps)
  const baseEmber = profile.talents.find(talent => talent.id === '2')?.params['surtr_t_2[withdraw].interval']
  const lastFrame = emberStart + (module?.emberDuration ?? Number(baseEmber ?? 0)) * fps
  const emberFrames = (frame: number) => Math.max(1, Math.round(profile.interval * fps * 100
    / Math.min(600, speedAt(frame, hits.length) + (module?.emberSpeed ?? 0))))
  if (!target.airborne) {
    for (let frame = activation + nextFrames(0); frame < lastFrame;
      frame += frame >= emberStart ? emberFrames(frame) : nextFrames(frame, hits.length)) {
      hits.push({ frame, label: frame < emberStart ? '黄昏' : '黄昏 · 余烬', type: '法术', scale: 1 })
    }
  }
  return { lastFrame, attackFrames: hits.map(hit => hit.frame), hits }
}
