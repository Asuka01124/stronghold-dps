import type { DamageType, RawDamageProc } from './damage'
import type { ElementKind } from './elemental-state'

export type TimelineDamage = {
  weight?: number
  coldFrames?: number
  proc?: RawDamageProc
  // 与攻击倍率不同，这类概率增伤在防抗结算后生效。
  multiplierProc?: RawDamageProc | (() => RawDamageProc)
  skillHit?: boolean
  injury?: { kind: ElementKind; ratio: number; basis: 'attack' | 'dealt' | 'flat' }
  bonusDuringBurst?: { kind: ElementKind; scale: number }
  convertDuringBurst?: ElementKind
  burstDot?: { kind: ElementKind; scale: number; interval: number }
  hpRawRatio?: number
  weakerDefense?: boolean
  flatInjury?: boolean
  fixedArtsIgnore?: number
  defenseReduction?: number
  resistanceReduction?: number
  targetFragility?: number
  damageAtHp?: (ratio: number) => number
  transfer?: { remaining: number; minScale: number }
}

export type TimelineHit = TimelineDamage & {
  frame: number
  label: string
  type: DamageType
  scale: number
  attackVariants?: { scale: number; attackBonus?: number; chance: number }[]
  flatRaw?: number
  snapshotFrame?: number
  attackBonus?: number
  defenseIgnore?: number
  defenseIgnoreChance?: number
  fixedDefenseIgnore?: number
  damageMultiplier?: number
  noSource?: boolean
  independentAttack?: boolean
}

export type SkillTimeline = {
  lastFrame: number
  expectedLastFrame?: number
  attackFrames: number[]
  skillStarts?: number[]
  skillUseWeights?: Map<number, number>
  hits: TimelineHit[]
  fixedTiming?: boolean
}
