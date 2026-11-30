import type { Profile, Skill, Target } from './catalog'
import type { SkillTimeline, TimelineHit } from './skill-timeline'

export function surtrTimeline({ skill, profile, target, moduleId, fps, frames, speed, blocked }: {
  skill: Skill; profile: Profile; target: Target; moduleId: string; fps: number; frames: number; speed: number; blocked: boolean
}): SkillTimeline {
  const xModule = moduleId === 'uniequip_002_surtr'
  const yModule = moduleId === 'uniequip_003_surtr'
  const level = profile.moduleLevel
  const resistanceIgnore = xModule && level >= 2 ? (level >= 3 ? 26 : 24) : 20
  const magicVulnerability = yModule && blocked ? 1.1 : 1
  const hits: TimelineHit[] = []
  if (skill.code === 'S2') {
    const lastFrame = Math.round(skill.duration * fps)
    if (!target.airborne) {
      for (let frame = frames; frame < lastFrame; frame += frames) {
        hits.push({ frame, label: '熔核巨影', type: '法术', scale: skill.params['attack@surtr_s_2[critical].atk_scale'] })
      }
    }
    return { lastFrame, attackFrames: hits.map(hit => hit.frame), hits, resistanceIgnore, magicVulnerability }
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
  const lastFrame = emberStart + (yModule && level >= 3 ? 9 : 8) * fps
  const emberSpeed = yModule && level >= 2 ? Math.min(600, speed + (level >= 3 ? 30 : 20)) : speed
  const emberFrames = Math.max(1, Math.round(profile.interval * fps * 100 / emberSpeed))
  if (!target.airborne) {
    for (let frame = activation + frames; frame < lastFrame; frame += frame >= emberStart ? emberFrames : frames) {
      hits.push({ frame, label: frame < emberStart ? '黄昏' : '黄昏 · 余烬', type: '法术', scale: 1 })
    }
  }
  return { lastFrame, attackFrames: hits.map(hit => hit.frame), hits, resistanceIgnore, magicVulnerability }
}
