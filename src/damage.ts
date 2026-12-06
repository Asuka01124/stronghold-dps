import type { Target } from './catalog'
import type { TimelineDamage, TimelineHit } from './skill-timeline'

export type DamageType = '物理' | '法术' | '真实' | '元素'
export type RawDamageProc = { chance: number; scale: number }
export type ConditionalPenetration = { chance: number; defense: number; resistance: number }
export type HitModifiers = Pick<TimelineHit,
  'defenseIgnore' | 'defenseIgnoreChance' | 'fixedDefenseIgnore' | 'damageMultiplier' | 'defenseReduction' | 'resistanceReduction'>
export type DamageRow = { label: string; type: DamageType; hits: number; total: number }
export type DamageEvent = {
  frame: number; label: string; type: DamageType; raw: number; weight: number
  afterMitigation: number; multiplier: number; fragility: number; artsVulnerability: number; phaseReduction: boolean
  moduleArtsVulnerability: number; fixedDefenseIgnore: number
  fixedResPenetration: number
  damage: number; applied: number; remainingHp: number | null
}

function physicalDamage(raw: number, defense: number, preciseIgnore: number, hit?: HitModifiers) {
  const reduced = defense * (1 - (hit?.defenseReduction ?? 0)) - (hit?.fixedDefenseIgnore ?? 0)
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
  supportDefenseReductionAt?: (frame: number) => number; supportResistanceReductionAt?: (frame: number) => number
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

  const defenseAt = (frame: number, loss: number) =>
    (target.defense - loss) * (1 - (config.supportDefenseReductionAt?.(frame) ?? 0))

  function mitigatedArts(frame: number, raw: number, additionalResistanceLoss: number, fixedPenetration: number, independentAttack: boolean,
    extraPenetration = 0, resistanceReduction = 0) {
    const rawResistance = (config.baseResistance - resistanceLoss - additionalResistanceLoss)
      * (1 - (config.supportResistanceReductionAt?.(frame) ?? 0)) * (1 - resistanceReduction)
    const resistance = rawResistance > 0 ? Math.max(0, rawResistance - fixedPenetration) : rawResistance
    const effective = resistance > 0 && !independentAttack
      ? resistance * Math.max(0, 1 - config.resistancePenetration - extraPenetration) : resistance
    return raw * Math.max(0.05, 1 - effective / 100)
  }

  function apply({ frame, label, type, raw, multiplier, weight = 1, additionalResistanceLoss = 0, additionalDefenseLoss = 0,
    extraResPenetration = 0, independentAttack = false, flatArtsAttack = 0, hit, proc, gearProcs = [], penetration,
    targetFragility = 0, damageAtHp, transfer }: {
    frame: number; label: string; type: DamageType; raw: number; multiplier: number
    weight?: number; additionalResistanceLoss?: number; additionalDefenseLoss?: number; hit?: HitModifiers; proc?: RawDamageProc
    extraResPenetration?: number; independentAttack?: boolean; flatArtsAttack?: number
    gearProcs?: RawDamageProc[]; penetration?: ConditionalPenetration
  } & Pick<TimelineDamage, 'targetFragility' | 'damageAtHp' | 'transfer'>) {
    const addition = type === '法术' ? flatArtsAttack : 0
    if (raw + addition <= 0 || weight <= 0 || (trackHp && remaining <= 0)) return 0
    if (transfer && transfer.remaining <= 0) return 0
    const fixedResPenetration = independentAttack ? 0 : config.fixedResPenetration + extraResPenetration
    const mitigate = (amount: number, extra?: ConditionalPenetration) => type === '物理'
      ? physicalDamage(amount, defenseAt(frame, additionalDefenseLoss),
        independentAttack ? 0 : config.defenseIgnore + (extra?.defense ?? 0), hit)
      : type === '法术' ? mitigatedArts(frame, amount, additionalResistanceLoss, fixedResPenetration, independentAttack,
        extra?.resistance, hit?.resistanceReduction)
      : type === '元素' ? amount * Math.max(0, 1 - (target.epDamageResistance ?? 0) / 100) : amount
    let rawOutcomes = [{ raw, chance: 1 }]
    for (const boost of proc ? [proc, ...gearProcs] : gearProcs) {
      if (boost.chance > 0) rawOutcomes = rawOutcomes.flatMap(outcome => [
        { raw: outcome.raw, chance: outcome.chance * (1 - boost.chance) },
        { raw: outcome.raw * boost.scale, chance: outcome.chance * boost.chance },
      ])
    }
    const outcomes = rawOutcomes.flatMap(({ raw, chance }) => {
      const amount = raw + addition
      return penetration && penetration.chance > 0 && (type === '物理' || type === '法术') ? [
        { amount, chance: chance * (1 - penetration.chance), mitigated: mitigate(amount) },
        { amount, chance: chance * penetration.chance, mitigated: mitigate(amount, penetration) },
      ] : [{ amount, chance, mitigated: mitigate(amount) }]
    })
    const afterMitigation = outcomes.reduce((sum, outcome) => sum + outcome.mitigated * outcome.chance, 0)
    const moduleArtsVulnerability = type === '法术' ? config.magicVulnerability : 1
    const fragility = transfer || type === '元素' ? 0 : Math.max(targetFragility, config.bondFragility, config.supportFragilityAt?.(frame) ?? 0)
    const artsVulnerability = type === '法术' ? config.supportArtsVulnerabilityAt?.(frame) ?? 0 : 0
    const reduced = !transfer && target.lowHp && (trackHp ? remaining : initialHp) < target.hp * 0.2
    phaseReduction ||= reduced
    const hpFactor = damageAtHp?.(target.hp ? (trackHp ? remaining : initialHp) / target.hp : config.hp / 100) ?? 1
    const finalDamage = (amount: number, attack: number) => transfer
      ? Math.min(transfer.remaining, Math.max(attack * transfer.minScale, amount))
      : amount * moduleArtsVulnerability * multiplier * hpFactor * (1 + fragility)
      * (1 + artsVulnerability) * (reduced ? 0.5 : 1)
    const damage = transfer
      ? outcomes.reduce((sum, outcome) => sum + finalDamage(outcome.mitigated, outcome.amount) * outcome.chance, 0)
      : finalDamage(afterMitigation, raw)
    const applied = (trackHp ? outcomes.reduce((sum, outcome) => sum
      + Math.min(finalDamage(outcome.mitigated, outcome.amount), remaining) * outcome.chance, 0) : damage) * weight
    if (transfer) {
      transfer.remaining = Math.max(0, transfer.remaining - damage * weight)
      type = '真实'
    }
    const key = `${type}\0${label}`
    const row = records.get(key) ?? { label, type, hits: 0, total: 0 }
    row.hits += weight
    row.total += applied
    records.set(key, row)
    total += applied
    if (trackHp) remaining -= applied
    const stacking = config.stackingResistanceLoss
    if (stacking && type !== '元素') resistanceLoss = Math.min(stacking.cap, resistanceLoss + stacking.step * weight)
    const expectedRaw = outcomes.reduce((sum, outcome) => sum + outcome.amount * outcome.chance, 0)
    events.push({ frame, label, type, raw: expectedRaw, weight, afterMitigation, multiplier: multiplier * hpFactor,
      fragility, artsVulnerability, moduleArtsVulnerability,
      fixedDefenseIgnore: type === '物理' ? hit?.fixedDefenseIgnore ?? 0 : 0,
      fixedResPenetration: type === '法术' ? fixedResPenetration : 0,
      phaseReduction: reduced, damage, applied, remainingHp: trackHp ? remaining : null })
    return applied
  }

  return {
    apply, events,
    weakerType(raw: number, defenseLoss: number, resistanceLoss: number, hit: HitModifiers, penetration?: ConditionalPenetration, frame = 0): DamageType {
      const chance = penetration?.chance ?? 0
      const physical = (extra = 0) => physicalDamage(raw, defenseAt(frame, defenseLoss), config.defenseIgnore + extra, hit)
      const arts = (extra = 0) => mitigatedArts(frame, raw, resistanceLoss, config.fixedResPenetration, false, extra, hit?.resistanceReduction)
      return physical() * (1 - chance) + physical(penetration?.defense) * chance
        >= arts() * (1 - chance) + arts(penetration?.resistance) * chance ? '物理' : '法术'
    },
    get defeated() { return trackHp && remaining <= 0 },
    get remainingHp() { return trackHp ? remaining : null },
    get total() { return total },
    get phaseReduction() { return phaseReduction },
    get rows() { return Array.from(records.values()) },
  }
}
