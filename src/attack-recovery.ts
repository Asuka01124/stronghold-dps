import type { Skill } from './catalog'

export type DefeatSp = { frames: readonly number[]; amount: number }

export function createAttackRecovery(skill: Skill, costRatio: number, clock?: {
  fps: number; naturalBonus: number; initialBonus: number
  periodicSp?: { frames: number; amount: number }
  defeatSp?: DefeatSp
  onReady?: (frame: number) => boolean
}) {
  const cost = Math.max(1, Math.ceil((skill.spCost ?? 1) * costRatio))
  const capacity = cost * Math.max(1, skill.maxCharges ?? 1)
  const increment = skill.spIncrement ?? 1
  const perFrame = skill.spType === 'INCREASE_WITH_TIME' && clock ? (increment + clock.naturalBonus) / clock.fps : 0
  let points = Math.min(capacity, (skill.initSp ?? 0) + (clock?.initialBonus ?? 0))
  let lastAttack = 0
  const defeats = clock?.defeatSp?.frames ?? []
  const defeatAmount = clock?.defeatSp?.amount ?? 0
  let nextDefeat = 0
  const threshold = cost - cost * Number.EPSILON * 64
  const ready = () => points >= threshold

  function recoveredAt(frame: number, count: number) {
    const periodic = clock?.periodicSp
    const pulses = periodic ? Math.floor(frame / periodic.frames) - Math.floor(lastAttack / periodic.frames) : 0
    return points + (frame - lastAttack) * perFrame + pulses * (periodic?.amount ?? 0) + count * defeatAmount
  }

  function consumeDefeats(frame: number) {
    const start = nextDefeat
    while (nextDefeat < defeats.length && defeats[nextDefeat] <= frame) nextDefeat += 1
    return nextDefeat - start
  }

  return {
    ready,
    startAttack(frame = 0, waitForFull = false) {
      const start = nextDefeat
      const recovered = recoveredAt(frame, consumeDefeats(frame))
      // 自然、周期和击倒回技都可能在两次出手之间使技能就绪。
      if (clock?.onReady && !ready() && recovered >= threshold && lastAttack < frame) {
        let end = start
        for (let time = lastAttack; time < frame; time++) {
          while (end < nextDefeat && defeats[end] <= time) end++
          if (recoveredAt(time, end - start) >= threshold) {
            clock.onReady(time)
            break
          }
        }
      }
      points = Math.min(capacity, recovered)
      lastAttack = frame
      const autoActivate = ready() && clock?.onReady?.(frame)
      const required = waitForFull && !autoActivate ? capacity : cost
      if (points >= required - required * Number.EPSILON * 64) {
        points = Math.max(0, points - cost)
        return true
      }
      if (skill.spType === 'INCREASE_WHEN_ATTACK') {
        points = Math.min(capacity, points + increment)
        if (ready()) clock?.onReady?.(frame)
      }
      return false
    },
    discardDefeatsThrough(frame: number) { consumeDefeats(frame) },
    endSkill(frame: number) {
      consumeDefeats(frame)
      lastAttack = frame
    },
    checkpoint() { return { points, lastAttack, nextDefeat } },
    restoreCheckpoint(state: { points: number; lastAttack: number; nextDefeat: number }) {
      points = state.points
      lastAttack = state.lastAttack
      nextDefeat = state.nextDefeat
    },
    restore(amount: number) {
      points = Math.min(capacity, points + amount)
      if (ready()) clock?.onReady?.(lastAttack)
    },
    refill() { points = capacity },
  }
}
