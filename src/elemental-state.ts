import type { Target } from './catalog'

const rules = {
  burn: { label: '灼燃爆发', seconds: 10, damage: 7000, resistanceLoss: 20 },
  necrosis: { label: '凋亡爆发', seconds: 15, damagePerSecond: 800 },
  nervous: { label: '神经爆发', seconds: 10, damage: 6000 },
  corrosion: { label: '侵蚀爆发', seconds: 8, damage: 5000, defenseLoss: 120 },
} as const

export type ElementKind = keyof typeof rules
export type ElementBurst = { kind: ElementKind; label: string; frame: number; until: number }

export function createElementalState(target: Target, fps: number, breakRecovery = 0, startingElement?: ElementKind) {
  const threshold = target.kind === 'boss' ? 2000 : 1000
  const injuryScale = Math.max(0, 1 - (target.epResistance ?? 0) / 100)
  const progress = new Map<ElementKind, number>()
  const bursts: ElementBurst[] = []
  let current: ElementBurst | undefined = startingElement ? {
    kind: startingElement, label: rules[startingElement].label, frame: 0, until: Math.round(rules[startingElement].seconds * fps),
  } : undefined
  let defenseLoss = 0

  const activeAt = (frame: number) => current && frame >= current.frame && frame < current.until ? current.kind : undefined

  return {
    bursts, activeAt, activeUntil: (frame: number) => activeAt(frame) ? current?.until ?? frame : frame,
    resistanceLossAt: (frame: number) => activeAt(frame) === 'burn' ? rules.burn.resistanceLoss : 0,
    get defenseLoss() { return defenseLoss },
    accumulate(frame: number, kind: ElementKind, amount: number) {
      const applied = amount * injuryScale
      if (applied <= 0 || activeAt(frame)) return undefined
      const total = (progress.get(kind) ?? 0) + applied
      if (total < threshold) {
        progress.set(kind, total)
        return undefined
      }
      const rule = rules[kind]
      current = { kind, label: rule.label, frame, until: frame + Math.max(1, Math.round(rule.seconds * fps / (1 + breakRecovery))) }
      bursts.push(current)
      progress.clear()
      if ('defenseLoss' in rule) defenseLoss += rule.defenseLoss
      return { ...current, rule }
    },
  }
}
