import type { Skill } from './catalog'
import type { SkillTimeline, TimelineHit } from './skill-timeline'

const skillTimelines = new Map<string, (skill: Skill, fps: number) => SkillTimeline>([
  ['skchr_liesel_2', (skill, fps) => {
    const duration = skill.params['liesel_s_2[dot].duration']
    const hits: TimelineHit[] = [{ frame: 0, label: '直到终曲 · 开场', type: '法术', scale: skill.params.atk_scale }]
    // 客户端的持续伤害使用创建效果时缓存的攻击力，命中时读取目标状态。
    for (let second = 1; second <= duration; second += 1) {
      hits.push({ frame: second * fps, snapshotFrame: 0, label: '直到终曲 · 持续伤害', type: '法术',
        scale: skill.params['liesel_s_2[dot].atk_scale'] })
    }
    return { lastFrame: Math.round(duration * fps), attackFrames: [0], hits, fixedTiming: true }
  }],
])

export const periodicSkillIds = [...skillTimelines.keys()]
export function periodicSkillTimeline(skill: Skill, fps: number) {
  return skillTimelines.get(skill.id)?.(skill, fps)
}
