import type { Target } from './catalog'
import type { TimelineDamage, TimelineHit } from './skill-timeline'

export type DamageType = '物理' | '法术' | '真实' | '元素'
export const bossDamageLimit = 300_000
export type RawDamageProc = { chance: number; scale: number }
export type RawDamageOutcome = { raw: number; chance: number }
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
  overLimitChance: number; overLimitDamage: number
}

function physicalDamage(raw: number, defense: number, preciseIgnore: number, hit?: HitModifiers,
  chance = hit?.defenseIgnoreChance ?? 1) {
  const reduced = defense * (1 - (hit?.defenseReduction ?? 0)) - (hit?.fixedDefenseIgnore ?? 0)
  const damageAt = (ignore: number) => Math.max(raw * 0.05, raw - Math.max(0, reduced * Math.max(0, 1 - ignore)))
  const normal = damageAt(preciseIgnore)
  const skillIgnore = hit?.defenseIgnore ?? 0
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
  let overLimitHits = 0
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

  function applyEvent({ frame, label, type, raw, multiplier, weight = 1, additionalResistanceLoss = 0, additionalDefenseLoss = 0,
    extraResPenetration = 0, independentAttack = false, flatArtsAttack = 0, hit, proc, gearProcs = [], penetration,
    targetFragility = 0, damageAtHp, transfer, rawOutcomes = [{ raw, chance: 1 }], multiplierProc }: {
    frame: number; label: string; type: DamageType; raw: number; multiplier: number
    weight?: number; additionalResistanceLoss?: number; additionalDefenseLoss?: number; hit?: HitModifiers; proc?: RawDamageProc
    extraResPenetration?: number; independentAttack?: boolean; flatArtsAttack?: number
    gearProcs?: RawDamageProc[]; penetration?: ConditionalPenetration; rawOutcomes?: RawDamageOutcome[]
  } & Pick<TimelineDamage, 'targetFragility' | 'damageAtHp' | 'transfer' | 'multiplierProc'>): DamageEvent | undefined {
    const addition = type === '法术' ? flatArtsAttack : 0
    if (raw + addition <= 0 || weight <= 0 || (trackHp && remaining <= 0)) return
    if (transfer && transfer.remaining <= 0) return
    const fixedResPenetration = independentAttack ? 0 : config.fixedResPenetration + extraResPenetration
    const mitigate = (amount: number, extra?: ConditionalPenetration, ignoreChance?: number) => type === '物理'
      ? physicalDamage(amount, defenseAt(frame, additionalDefenseLoss),
        independentAttack ? 0 : config.defenseIgnore + (extra?.defense ?? 0), hit, ignoreChance)
      : type === '法术' ? mitigatedArts(frame, amount, additionalResistanceLoss, fixedResPenetration, independentAttack,
        extra?.resistance, hit?.resistanceReduction)
      : type === '元素' ? amount * Math.max(0, 1 - (target.epDamageResistance ?? 0) / 100) : amount
    for (const boost of proc ? [proc, ...gearProcs] : gearProcs) {
      if (boost.chance > 0) rawOutcomes = rawOutcomes.flatMap(outcome => [
        { raw: outcome.raw, chance: outcome.chance * (1 - boost.chance) },
        { raw: outcome.raw * boost.scale, chance: outcome.chance * boost.chance },
      ])
    }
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
    const boost = typeof multiplierProc === 'function' ? multiplierProc() : multiplierProc
    const expectedBoost = boost ? 1 + boost.chance * (boost.scale - 1) : 1
    let expectedRaw = 0, afterMitigation = 0, damage = 0, applied = 0
    let overLimitChance = 0, overLimitDamage = 0

    // 领袖按单段最终伤害判定。先作废超限分支，再截取剩余生命，最后乘命中权重。
    function settle(value: number, chance: number) {
      if (target.kind === 'boss' && value > bossDamageLimit) {
        overLimitChance += chance
        overLimitDamage += value * chance
        return
      }
      damage += value * chance
      applied += (trackHp ? Math.min(value, remaining) : value) * chance
    }
    function resolve(amount: number, chance: number, extra?: ConditionalPenetration, ignoreChance?: number) {
      if (!chance) return
      const mitigated = mitigate(amount, extra, ignoreChance)
      afterMitigation += mitigated * chance
      const value = finalDamage(mitigated, amount)
      if (target.kind === 'boss' && boost) {
        settle(value, chance * (1 - boost.chance))
        settle(value * boost.scale, chance * boost.chance)
      } else settle(value * expectedBoost, chance)
    }
    function resolveDefense(amount: number, chance: number, extra?: ConditionalPenetration) {
      const ignore = hit?.defenseIgnoreChance ?? 1
      if (target.kind === 'boss' && type === '物理' && hit?.defenseIgnore && ignore > 0 && ignore < 1) {
        resolve(amount, chance * (1 - ignore), extra, 0)
        resolve(amount, chance * ignore, extra, 1)
      } else resolve(amount, chance, extra)
    }
    for (const outcome of rawOutcomes) {
      const amount = outcome.raw + addition
      expectedRaw += amount * outcome.chance
      if (penetration && penetration.chance > 0 && (type === '物理' || type === '法术')) {
        resolveDefense(amount, outcome.chance * (1 - penetration.chance))
        resolveDefense(amount, outcome.chance * penetration.chance, penetration)
      } else resolveDefense(amount, outcome.chance)
    }
    applied = trackHp ? Math.min(remaining, applied * weight) : applied * weight
    overLimitChance = Math.min(1, overLimitChance)
    overLimitHits += overLimitChance * weight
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
    if (stacking && type !== '元素') resistanceLoss = Math.min(stacking.cap, resistanceLoss + stacking.step * weight * (1 - overLimitChance))
    const expectedMultiplier = multiplier * hpFactor * expectedBoost
    const event = { frame, label, type, raw: expectedRaw, weight, afterMitigation, multiplier: expectedMultiplier,
      fragility, artsVulnerability, moduleArtsVulnerability,
      fixedDefenseIgnore: type === '物理' ? hit?.fixedDefenseIgnore ?? 0 : 0,
      fixedResPenetration: type === '法术' ? fixedResPenetration : 0,
      phaseReduction: reduced, damage, applied, overLimitChance, overLimitDamage, remainingHp: trackHp ? remaining : null }
    events.push(event)
    return event
  }

  return {
    applyEvent, events,
    apply: (input: Parameters<typeof applyEvent>[0]) => applyEvent(input)?.applied ?? 0,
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
    get overLimitHits() { return overLimitHits },
    get phaseReduction() { return phaseReduction },
    get rows() { return Array.from(records.values()) },
  }
}
