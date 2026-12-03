import { bondNumberFields, normalizeBondSetting, type BondSetting } from './calculator'
import { modeledBonds } from './catalog'
import type { ScreenshotBond } from './screenshot-layout'

export function planScreenshotBonds(recognized: ScreenshotBond[], previous: Record<string, BondSetting>, keepExisting: boolean) {
  const settings: Record<string, BondSetting> = {}
  const retained = new Set<string>()
  const skipped: Array<string | null> = []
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
    const bond = normalizeBondSetting(id, previous[id]?.count, stacks)
    retained.delete(id)
    if (bond) settings[id] = bond
    else {
      delete settings[id]
      skipped.push(id)
    }
  }
  return { settings, retained, skipped }
}
