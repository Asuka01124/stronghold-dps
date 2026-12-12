import type { Skill } from './catalog'

export type DefeatSp = { frames: readonly number[]; amount: number }

export function createAttackRecovery(skill: Skill, costRatio: number, clock?: {
  fps: number; naturalBonus: number; initialBonus: number
  periodicSp?: { frames: number; amount: number }
  defeatSp?: DefeatSp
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

  function consumeDefeats(frame: number) {
    const start = nextDefeat
    while (nextDefeat < defeats.length && defeats[nextDefeat] <= frame) nextDefeat += 1
    return nextDefeat - start
  }

  return {
    startAttack(frame = 0, waitForFull = false) {
      const periodic = clock?.periodicSp
      const pulses = periodic ? Math.floor(frame / periodic.frames) - Math.floor(lastAttack / periodic.frames) : 0
      points = Math.min(capacity, points + (frame - lastAttack) * perFrame + pulses * (periodic?.amount ?? 0)
        + consumeDefeats(frame) * defeatAmount)
      lastAttack = frame
      const required = waitForFull ? capacity : cost
      if (points >= required - required * Number.EPSILON * 64) {
        points = Math.max(0, points - cost)
        return true
      }
      if (skill.spType === 'INCREASE_WHEN_ATTACK') points = Math.min(capacity, points + increment)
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
    restore(amount: number) { points = Math.min(capacity, points + amount) },
    refill() { points = capacity },
  }
}
