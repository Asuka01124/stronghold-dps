import { bondNumberFields, normalizeBondSetting, type BondSetting } from './calculator'
import { bonds, harmonyBond, modeledBonds, operators } from './catalog'
import { rosterBondCount, rosterBondCounts, type RosterBondTier } from './roster-bonds'
import type { ScreenshotBond, ScreenshotCard } from './screenshot-layout'

export function screenshotRosterCounts(cards: ScreenshotCard[]) {
  return rosterBondCounts(cards.flatMap(card => {
    if (!card.operatorId) return []
    const operator = operators[card.operatorId]
    if (!operator) return []
    const tiers = card.tier === undefined ? Object.values(operator.tiers) : [operator.tiers[card.tier] ?? []]
    const candidates = tiers.flatMap(profiles => card.elite === undefined
      ? profiles : profiles.slice(Number(card.elite), Number(card.elite) + 1))
    if (!candidates.length) return []
    const bondIds = candidates[0].bondIds.filter(id => candidates.every(profile => profile.bondIds.includes(id)))
    return [{ operator: card.operatorId, bondIds, elite: card.elite === true }]
  }))
}

export function planScreenshotBonds(
  recognized: ScreenshotBond[],
  previous: Record<string, BondSetting>,
  keepExisting: boolean,
  counts?: ReadonlyMap<string, number>,
  overrides?: ReadonlyMap<string, boolean>,
) {
  const settings: Record<string, BondSetting> = {}
  const retained = new Set<string>()
  const skipped: Array<string | null> = []
  const tiers: Record<string, RosterBondTier> = {}
  if (keepExisting) {
    for (const [id, { count, stacks }] of Object.entries(previous)) {
      const bond = normalizeBondSetting(id, count, stacks)
      if (!bond) continue
      settings[id] = bond
      retained.add(id)
    }
  }

  const occurrences = new Map<string, number>()
  for (const { id } of recognized) {
    if (id) occurrences.set(id, (occurrences.get(id) ?? 0) + 1)
  }
  const harmony = occurrences.get(harmonyBond) === 1
  for (const { id, stacks } of recognized) {
    const model = id ? modeledBonds.get(id) : undefined
    if (!id || !model || occurrences.get(id) !== 1) {
      skipped.push(id)
      continue
    }
    const usesLayers = model.stacks !== undefined || model.toggle?.stacks !== undefined
    const [min, max] = bondNumberFields.stacks
    if (usesLayers && (stacks === null || !Number.isInteger(stacks) || stacks < min || stacks > max)) {
      skipped.push(id)
      continue
    }
    const baseCount = bonds[id].count
    const advancedAt = model.upgrade?.count ?? model.toggle?.count
    let count = previous[id]?.count
    if (counts && advancedAt !== undefined && advancedAt > baseCount) {
      const inferred = rosterBondCount(counts, id, harmony)
      tiers[id] = { count: inferred >= advancedAt ? inferred : null, advancedAt, layer: stacks }
      const override = overrides?.get(id)
      if (override !== undefined) count = override ? advancedAt : baseCount
      else if (inferred >= advancedAt) count = advancedAt
      else count ??= baseCount
    }
    const bond = normalizeBondSetting(id, count, stacks)
    retained.delete(id)
    if (bond) settings[id] = bond
    else {
      delete settings[id]
      if (!tiers[id]) skipped.push(id)
    }
  }
  return { settings, retained, skipped, tiers }
}
