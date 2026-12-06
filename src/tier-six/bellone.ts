import type { TimelineHit } from '../skill-timeline'
import type { Attack, Settings } from './shared'

// 原版 Spine 动作共 24 帧，普攻在第 10 帧，一技能在第 7、13 帧命中。
// https://raw.githubusercontent.com/arkpedia/arkpedia-sd-assets/main/source-reviews/demetr.json
const animation = { frames: 24, normal: [10], skill: [7, 13] }
const noRecovery = [{ amount: 0, weight: 1 }]

export function belloneRecovery({ name, skillScale, airborne, maxStacks, stackFrames, hit }: {
  name: string; skillScale: number; airborne?: boolean; maxStacks: number; stackFrames: number
  hit: (stacks: number) => Omit<Attack, 'scale'>
}): NonNullable<Settings['recoveryTimeline']> {
  return ({ nextFrames, recovery, lastFrame, swift, roll }) => {
    type State = { sp: ReturnType<typeof recovery.checkpoint>; stacks: number; lastHit: number; weight: number }
    const hits: TimelineHit[] = []
    const attackFrames: number[] = []
    const skillUseWeights = new Map<number, number>()
    if (airborne) return { lastFrame, hits, attackFrames, skillStarts: [], skillUseWeights }

    let states: State[] = [{ sp: recovery.checkpoint(), stacks: 0, lastHit: -Infinity, weight: 1 }]
    const skillStarts: number[] = []
    const outcomes = swift.length ? swift : noRecovery
    for (let frame = nextFrames(0); frame <= lastFrame;) {
      attackFrames.push(frame)
      const interval = nextFrames(frame, 0, attackFrames.length)
      const following = new Map<string, State>()
      const frameHits = new Map<string, TimelineHit>()
      let skillWeight = 0
      for (const state of states) {
        recovery.restoreCheckpoint(state.sp)
        const charged = recovery.startAttack(frame)
        if (charged) skillWeight += state.weight
        const markers = charged ? animation.skill : animation.normal
        let { stacks, lastHit } = state
        for (const marker of markers) {
          const impact = frame + Math.round(interval * marker / animation.frames)
          stacks = Math.min(maxStacks, impact - lastHit >= stackFrames ? 1 : stacks + 1)
          lastHit = impact
          if (impact > lastFrame) continue
          const key = `${marker}/${stacks}`
          const previous = frameHits.get(key)
          if (previous) previous.weight = (previous.weight ?? 1) + state.weight
          else frameHits.set(key, {
            ...hit(stacks), frame: impact, snapshotFrame: frame, skillHit: charged, type: '物理',
            label: charged ? name : '普通攻击', scale: charged ? skillScale : 1,
            weight: state.weight === 1 ? undefined : state.weight,
          })
        }
        if (frame + interval > lastFrame) continue
        // 暂按第二段命中时结束技能。收招仍占用当前出手间隔。
        if (charged) recovery.endSkill(lastHit)
        const beforeSwift = recovery.checkpoint()
        const refunds = charged && outcomes.length > 1 && roll ? [{ amount: roll(outcomes), weight: 1 }]
          : charged ? outcomes : noRecovery
        for (const { amount, weight } of refunds) {
          recovery.restoreCheckpoint(beforeSwift)
          recovery.restore(amount)
          const sp = recovery.checkpoint()
          const key = `${sp.points}/${sp.lastAttack}/${sp.nextDefeat}/${stacks}/${lastHit}`
          const existing = following.get(key)
          if (existing) existing.weight += state.weight * weight
          else following.set(key, { sp, stacks, lastHit, weight: state.weight * weight })
        }
      }
      if (skillWeight > 0) {
        skillUseWeights.set(frame, skillWeight)
        if (skillWeight === 1) skillStarts.push(frame)
      }
      hits.push(...frameHits.values())
      states = [...following.values()]
      frame += interval
    }
    return { lastFrame, attackFrames, skillStarts, skillUseWeights, hits }
  }
}
