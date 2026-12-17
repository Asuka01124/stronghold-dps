import type { Result } from './calculator'
import type { DamageEvent, DamageRow } from './damage'

export type SwiftSpOutcome = { amount: number; weight: number }
export type SwiftRoll = (outcomes: readonly SwiftSpOutcome[]) => number

export function swiftSpOutcomes(probability: number, normal: number, powered: number): SwiftSpOutcome[] {
  if (probability <= 0 || (!normal && !powered)) return []
  let outcomes = [{ amount: 0, weight: 1 }]
  // 同时享受两档时，暂按各自独立判定。
  for (const amount of [normal, powered]) {
    if (!amount) continue
    outcomes = outcomes.flatMap(outcome => [
      { amount: outcome.amount, weight: outcome.weight * (1 - probability) },
      { amount: outcome.amount + amount, weight: outcome.weight * probability },
    ].filter(entry => entry.weight > 0))
  }
  return outcomes
}

// 追踪血量、元素或装备状态时，每次回技判定在独立的战斗路径上结算。
export function sampleSwiftBattle(run: (roll: SwiftRoll) => Result, fps: number): Result {
  const samples = 256
  const draws: number[][] = []
  let seed = 0x85ebca6b
  const random = () => {
    seed ^= seed << 13
    seed ^= seed >>> 17
    seed ^= seed << 5
    return (seed >>> 0) / 0x100000000
  }
  const rollAt = (decision: number, trial: number) => {
    if (!draws[decision]) {
      const strata = Array.from({ length: samples }, (_, i) => (i + random()) / samples)
      for (let i = samples - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1))
        const value = strata[i]
        strata[i] = strata[j]
        strata[j] = value
      }
      draws[decision] = strata
    }
    return draws[decision][trial]
  }

  const rows = new Map<string, DamageRow>()
  const events = new Map<string, DamageEvent[]>()
  const numeric = ['raw', 'afterMitigation', 'multiplier', 'fragility', 'artsVulnerability', 'moduleArtsVulnerability',
    'fixedDefenseIgnore', 'fixedResPenetration', 'damage', 'overLimitChance', 'overLimitDamage'] as const
  let first: Result | undefined
  let shots = 0, skillUses = 0, overLimitHits = 0
  let phaseReduction = false
  for (let trial = 0; trial < samples; trial++) {
    let decision = 0
    const result = run(outcomes => {
      let draw = rollAt(decision++, trial)
      return outcomes.find(outcome => (draw -= outcome.weight) < 0)?.amount ?? outcomes.at(-1)!.amount
    })
    first ??= result
    shots += result.shots / samples
    skillUses += (result.skillUses ?? 0) / samples
    overLimitHits += result.overLimitHits / samples
    phaseReduction ||= result.phaseReduction
    for (const row of result.rows) {
      const key = `${row.type}/${row.label}`
      const sum = rows.get(key) ?? { ...row, hits: 0, total: 0 }
      sum.hits += row.hits / samples
      sum.total += row.total / samples
      rows.set(key, sum)
    }
    const ordinals = new Map<string, number>()
    for (const event of result.damageEvents) {
      const key = `${event.frame}/${event.type}/${event.label}`
      const index = ordinals.get(key) ?? 0
      ordinals.set(key, index + 1)
      const group = events.get(key) ?? []
      if (!events.has(key)) events.set(key, group)
      const sum = group[index]
      const weight = event.weight / samples
      if (!sum) {
        const weighted = { ...event, weight, applied: event.applied / samples,
          remainingHp: event.remainingHp === null ? null : event.remainingHp * weight }
        for (const key of numeric) weighted[key] *= weight
        group[index] = weighted
      } else {
        sum.weight += weight
        sum.applied += event.applied / samples
        sum.phaseReduction ||= event.phaseReduction
        for (const key of numeric) sum[key] += event[key] * weight
        if (sum.remainingHp !== null && event.remainingHp !== null) sum.remainingHp += event.remainingHp * weight
      }
    }
  }
  const base = first!
  const damageEvents = [...events.values()].flat().sort((a, b) => a.frame - b.frame)
  const points = [{ time: 0, total: 0 }]
  let total = 0
  for (const event of damageEvents) {
    for (const key of numeric) event[key] /= event.weight
    if (event.remainingHp !== null) event.remainingHp /= event.weight
    total += event.applied
    const time = event.frame / fps
    if (points.at(-1)?.time === time) points.at(-1)!.total = total
    else points.push({ time, total })
  }
  if (points.at(-1)?.time !== base.window) points.push({ time: base.window, total })
  return { ...base, total, dps: total / base.window, shots, skillUses, phaseReduction, overLimitHits, swiftSampled: true,
    rows: [...rows.values()], points, damageEvents, elementalBursts: [] }
}
