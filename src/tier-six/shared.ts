import { talentParams } from '../basic-attacks'
import type { ModulePhase, Profile, Skill, Target } from '../catalog'
import type { DamageType } from '../damage'
import type { TimelineHit } from '../skill-timeline'
import type { ElementKind } from '../elemental-state'
import type { createAttackRecovery } from '../attack-recovery'
import type { SkillTimeline } from '../skill-timeline'
import type { SwiftRoll, SwiftSpOutcome } from '../swift-recovery'

export const defaultTierSixConditions = {
  sixBlocked: false, sixCompanion: false, sixIncomingInterval: 0, sixContacts: 0, sixSelfHp: 100, sixSpecial: false,
  sixFlowAttack: 0, sixFlowInterval: 1.6, sixFlowArts: false,
  rosmontisSplash: false,
}
export type TierSixConditions = typeof defaultTierSixConditions

export type Attack = Omit<TimelineHit, 'frame' | 'label' | 'type'> & { delay?: number; label?: string; type?: DamageType }
export type Context = { skill: Skill; profile: Profile; target: Target; module?: ModulePhase; fps: number;
  conditions: TierSixConditions; distance: number | null; hp: number; fieldSeconds: number;
  costRatio: number; initialBonus: number; naturalRate: number; preparationSpeed: number; tier: number }
export type Settings = {
  duration?: number; type?: DamageType; targetsAir?: boolean; noAttacks?: boolean; recovery?: boolean; ammo?: number
  ammoSave?: number; start?: number; activationDelay?: number; refreshLabels?: string[]; naturalSp?: number; attackSp?: number
  attackBonus?: number; attackSpeed?: number; ignoreSkillAttack?: boolean; resistanceReduction?: number; resistanceIgnore?: number
  ignoreSkillAttackSpeed?: boolean; ignoreSkillInterval?: boolean; intervalBonus?: number
  speedAt?: (completedAttacks: number) => number
  gapAfterAttack?: (completedAttacks: number) => number
  enemyFragility?: number; periodicSp?: { frames: number; amount: number }; initialSp?: number
  firstReadySeconds?: number; openingSeconds?: number; observationWindow?: boolean
  flatAttackBonus?: number; firstSpeed?: number; minInterval?: number
  attackBonusAt?: (frame: number) => number
  suppressAttackEvents?: boolean; finishProjectiles?: boolean
  variableCadence?: boolean; sampleSwift?: boolean
  shot?: (frame: number, index: number, charged: boolean) => Attack[]; pulses?: TimelineHit[]
  startingElement?: ElementKind; burstStart?: { kind: ElementKind; scale: number; label: string }
  burstSegments?: { kind: ElementKind; count: number; interval: number; limit: number; segments: Attack[] }
  afterAttacks?: () => TimelineHit[]
  recoveryTimeline?: (options: {
    nextFrames: (frame: number, extraSpeed?: number, attacks?: number) => number
    recovery: ReturnType<typeof createAttackRecovery>
    lastFrame: number
    swift: readonly SwiftSpOutcome[]
    roll?: SwiftRoll
  }) => SkillTimeline
}
export type Rule = (context: Context) => Settings

export const hits = (scale: number, count = 1, options: Attack = { scale }) => Array.from({ length: count }, () => options)
export const supportOnly: Rule = () => ({ noAttacks: true })
export const weapon = (type: DamageType = '物理', targetsAir = false): Rule => () => ({ type, targetsAir })
export const talent = (c: Context, id: string) => talentParams(c.profile, c.module, id)
export const trait = (c: Context) => c.module?.traitEffects?.[0]?.params
export const pulse = (c: Context, time: number, scale: number, type: DamageType, label = c.skill.name): TimelineHit => ({
  frame: Math.round(time * c.fps), scale, type, label,
})
export function intervals(duration: number, every: number) {
  return every > 0 ? Array.from({ length: Math.floor((duration + 1e-8) / every) }, (_, index) => (index + 1) * every) : []
}
export function distanceScale(c: Context): number {
  const data = trait(c)
  const min = Number(data?.min_dist ?? 0), span = Number(data?.max_dist ?? min) - min
  if (span <= 0 || c.distance === null) return 1
  return 1 + Number(data?.damage_scale ?? 0) * Math.max(0, Math.min(1, (c.distance - min) / span))
}

export function summonAttacks(c: Context, id: string, duration: number, type: DamageType, options: {
  count?: number; attackBonus?: number; speed?: number; multiplier?: number; start?: number; canHitAir?: boolean
  intervalBonus?: number; scaleAt?: (time: number) => number; perAttack?: number
} = {}): TimelineHit[] {
  const summon = c.profile.summons?.[id]
  const count = options.count ?? 1
  if (!summon || !count || (c.target.airborne && !options.canHitAir)) return []
  const interval = Math.max(1, Math.round((summon.interval + (options.intervalBonus ?? 0)) * c.fps * 100 / (100 + (options.speed ?? 0)))) / c.fps
  const start = options.start ?? 0
  return intervals(duration - start, interval).flatMap(delay => {
    const time = start + delay
    const flatRaw = summon.attack * (1 + (options.attackBonus ?? 0)) * (options.scaleAt?.(time) ?? 1)
    return Array.from({ length: count * (options.perAttack ?? 1) }, () => ({
      ...pulse(c, time, 0, type, `${summon.name} · 攻击`), flatRaw,
      independentAttack: true, noSource: true, damageMultiplier: options.multiplier,
    }))
  })
}
