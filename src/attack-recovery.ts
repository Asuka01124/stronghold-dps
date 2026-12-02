import type { Skill } from './catalog'

export function createAttackRecovery(skill: Skill, costRatio: number, clock?: {
  fps: number; naturalBonus: number; initialBonus: number
}) {
  const cost = Math.max(1, Math.ceil((skill.spCost ?? 1) * costRatio))
  const capacity = cost * Math.max(1, skill.maxCharges ?? 1)
  const increment = skill.spIncrement ?? 1
  const perFrame = skill.spType === 'INCREASE_WITH_TIME' && clock ? (increment + clock.naturalBonus) / clock.fps : 0
  const tolerance = cost * Number.EPSILON * 64
  let points = Math.min(capacity, (skill.initSp ?? 0) + (clock?.initialBonus ?? 0))
  let lastAttack = 0

  return {
    startAttack(frame = 0) {
      points = Math.min(capacity, points + (frame - lastAttack) * perFrame)
      lastAttack = frame
      if (points >= cost - tolerance) {
        points = Math.max(0, points - cost)
        return true
      }
      if (skill.spType === 'INCREASE_WHEN_ATTACK') points = Math.min(capacity, points + increment)
      return false
    },
    refill() { points = capacity },
  }
}
