import type { Target } from './catalog'
import type { TimelineHit } from './skill-timeline'

export type DamageType = '物理' | '法术' | '真实' | '元素'
export type RawDamageProc = { chance: number; scale: number }
export type HitModifiers = Pick<TimelineHit, 'defenseIgnore' | 'defenseIgnoreChance' | 'fixedDefenseIgnore' | 'damageMultiplier'>
export type DamageRow = { label: string; type: DamageType; hits: number; total: number }
export type DamageEvent = {
  frame: number; label: string; type: DamageType; raw: number; weight: number
  afterMitigation: number; multiplier: number; fragility: number; artsVulnerability: number; phaseReduction: boolean
  moduleArtsVulnerability: number; fixedDefenseIgnore: number
  fixedResPenetration: number
  damage: number; applied: number; remainingHp: number | null
}

function physicalDamage(raw: number, defense: number, preciseIgnore: number, hit?: HitModifiers) {
  const reduced = defense - (hit?.fixedDefenseIgnore ?? 0)
  const damageAt = (ignore: number) => Math.max(raw * 0.05, raw - Math.max(0, reduced * Math.max(0, 1 - ignore)))
  const normal = damageAt(preciseIgnore)
  const skillIgnore = hit?.defenseIgnore ?? 0
  const chance = hit?.defenseIgnoreChance ?? 1
  return skillIgnore ? normal * (1 - chance) + damageAt(preciseIgnore + skillIgnore) * chance : normal
}

export function createDamageLedger(config: {
  target: Target; hp: number; trackHp: boolean; baseResistance: number
  fixedResPenetration: number; resistancePenetration: number; defenseIgnore: number
  magicVulnerability: number; bondFragility: number
  supportFragilityAt?: (frame: number) => number; supportArtsVulnerabilityAt?: (frame: number) => number
  stackingResistanceLoss?: { step: number; cap: number }
}) {
  const { target, trackHp } = config
  const initialHp = target.hp * config.hp / 100
  let remaining = initialHp
  let total = 0
  let phaseReduction = false
  let resistanceLoss = 0
  const records = new Map<string, DamageRow>()
  const events: DamageEvent[] = []

  function mitigatedArts(raw: number, additionalResistanceLoss: number, fixedPenetration: number, independentAttack: boolean) {
    const rawResistance = config.baseResistance - resistanceLoss - additionalResistanceLoss
    const resistance = rawResistance > 0 ? Math.max(0, rawResistance - fixedPenetration) : rawResistance
    const effective = resistance > 0 && !independentAttack ? resistance * (1 - config.resistancePenetration) : resistance
    return raw * Math.max(0.05, 1 - effective / 100)
  }

  function apply({ frame, label, type, raw, multiplier, weight = 1, additionalResistanceLoss = 0, additionalDefenseLoss = 0,
    extraResPenetration = 0, independentAttack = false, flatArtsAttack = 0, hit, proc }: {
    frame: number; label: string; type: DamageType; raw: number; multiplier: number
    weight?: number; additionalResistanceLoss?: number; additionalDefenseLoss?: number; hit?: HitModifiers; proc?: RawDamageProc
    extraResPenetration?: number; independentAttack?: boolean; flatArtsAttack?: number
  }) {
    const addition = type === '法术' ? flatArtsAttack : 0
    if (raw + addition <= 0 || weight <= 0 || (trackHp && remaining <= 0)) return 0
    const fixedResPenetration = independentAttack ? 0 : config.fixedResPenetration + extraResPenetration
    const mitigate = (amount: number) => type === '物理' ? physicalDamage(amount, target.defense - additionalDefenseLoss, independentAttack ? 0 : config.defenseIgnore, hit)
      : type === '法术' ? mitigatedArts(amount, additionalResistanceLoss, fixedResPenetration, independentAttack)
      : type === '元素' ? amount * Math.max(0, 1 - (target.epDamageResistance ?? 0) / 100) : amount
    const normal = mitigate(raw + addition)
    const chance = proc?.chance ?? 0
    const boostedRaw = chance > 0 ? raw * (proc?.scale ?? 1) : raw
    const boosted = chance > 0 ? mitigate(boostedRaw + addition) : normal
    const expected = (base: number, enhanced: number) => chance > 0 ? base * (1 - chance) + enhanced * chance : base
    const afterMitigation = expected(normal, boosted)
    const moduleArtsVulnerability = type === '法术' ? config.magicVulnerability : 1
    const fragility = type === '元素' ? 0 : Math.max(config.bondFragility, config.supportFragilityAt?.(frame) ?? 0)
    const artsVulnerability = type === '法术' ? config.supportArtsVulnerabilityAt?.(frame) ?? 0 : 0
    const reduced = target.lowHp && (trackHp ? remaining : initialHp) < target.hp * 0.2
    phaseReduction ||= reduced
    const finalDamage = (amount: number) => amount * moduleArtsVulnerability * multiplier * (1 + fragility)
      * (1 + artsVulnerability) * (reduced ? 0.5 : 1)
    const damage = finalDamage(afterMitigation)
    const applied = (trackHp ? expected(Math.min(finalDamage(normal), remaining), Math.min(finalDamage(boosted), remaining)) : damage) * weight
    const key = `${type}\0${label}`
    const row = records.get(key) ?? { label, type, hits: 0, total: 0 }
    row.hits += weight
    row.total += applied
    records.set(key, row)
    total += applied
    if (trackHp) remaining -= applied
    const stacking = config.stackingResistanceLoss
    if (stacking && type !== '元素') resistanceLoss = Math.min(stacking.cap, resistanceLoss + stacking.step * weight)
    events.push({ frame, label, type, raw: expected(raw, boostedRaw) + addition, weight, afterMitigation, multiplier, fragility, artsVulnerability, moduleArtsVulnerability,
      fixedDefenseIgnore: type === '物理' ? hit?.fixedDefenseIgnore ?? 0 : 0,
      fixedResPenetration: type === '法术' ? fixedResPenetration : 0,
      phaseReduction: reduced, damage, applied, remainingHp: trackHp ? remaining : null })
    return applied
  }

  return {
    apply, events,
    weakerType(raw: number, defenseLoss: number, resistanceLoss: number, hit: HitModifiers): DamageType {
      return physicalDamage(raw, target.defense - defenseLoss, config.defenseIgnore, hit)
        >= mitigatedArts(raw, resistanceLoss, config.fixedResPenetration, false) ? '物理' : '法术'
    },
    get defeated() { return trackHp && remaining <= 0 },
    get remainingHp() { return trackHp ? remaining : null },
    get total() { return total },
    get phaseReduction() { return phaseReduction },
    get rows() { return Array.from(records.values()) },
  }
}
