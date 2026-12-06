import type { Operator } from './catalog'

export function readPotentialRank(operator: Operator | undefined, rank: unknown = 0) {
  if (operator?.fixedPotentialRank !== undefined) return operator.fixedPotentialRank
  if (typeof rank !== 'number' || !Number.isInteger(rank)) return 0
  return Math.max(0, Math.min(operator?.potentialLabels?.length ?? 0, rank))
}

export function withPotential<T extends { potentialOverrides?: Record<number, Partial<T>> }>(base: T, rank: number): T {
  if (!base.potentialOverrides) return base
  for (let level = rank; level > 0; level--) {
    const changes = base.potentialOverrides[level]
    if (changes) return { ...base, ...changes }
  }
  return base
}
