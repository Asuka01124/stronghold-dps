import type { ModulePhase, Profile, Skill, Target } from './catalog'

export const morphsSkillIds = ['skchr_morphs_1', 'skchr_morphs_2', 'skchr_morphs_3']

export const morphsLimits = { attackers: 7, penetrationStacks: 15, defeats: 7, firstCastStacks: 5 } as const
export const defaultMorphs = { attackers: 0, penetrationStacks: 0, defeats: 0, firstCastStacks: 0, blocked: false, splash: false }
export type MorphsSettings = typeof defaultMorphs
export type MorphsHit = 'attack' | 'cast' | 'token' | 'wake' | 'collision'

export function morphsTokenLimit(skill: Skill, profile: Profile) {
  return Number(profile.talents.find(entry => entry.id === '1')?.params.max_token_cnt ?? 0)
    + (skill.params['talent@skill_token_cnt_add'] ?? 0)
}

export function readMorphs(value: unknown): MorphsSettings {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { ...defaultMorphs }
  const input = value as Record<string, unknown>
  const settings = { ...defaultMorphs, blocked: input.blocked === true, splash: input.splash === true }
  for (const key of Object.keys(morphsLimits) as (keyof typeof morphsLimits)[]) {
    const raw = input[key]
    if (typeof raw === 'number' && Number.isFinite(raw)) {
      settings[key] = Math.round(Math.min(morphsLimits[key], Math.max(0, raw)))
    }
  }
  return settings
}

export function createMorphsModel(skill: Skill, profile: Profile, target: Target, module: ModulePhase | undefined,
  settings: MorphsSettings, fps: number) {
  const token = profile.morphsToken
  if (!token || !morphsSkillIds.includes(skill.id)) return undefined
  const talent = (id: string) => profile.talents.find(entry => entry.id === id)?.params
  const baseCollision = talent('2') ?? {}
  const collision = { ...baseCollision, ...module?.talentEffects?.find(entry => entry.id === '2')?.params }
  const maxPenetration = Number(collision['morphs_t_2[penetrate].max_stack_cnt'] ?? 0)
  const tokenLimit = morphsTokenLimit(skill, profile)
  const attackers = target.airborne ? 0 : Math.min(settings.attackers, tokenLimit)
  const defeats = skill.code === 'S2' ? 0 : Math.min(settings.defeats, tokenLimit)
  const duration = Math.round(Number(collision.damage_duration ?? 0) * fps)
  const interval = Math.max(1, Math.round(Number(collision.interval ?? 0) * fps))
  const nightmareChance = skill.code === 'S2' && !target.sleepImmune ? skill.params['attack@sleep_prob'] ?? 0 : 0
  let penetrationStacks = Math.min(maxPenetration, settings.penetrationStacks)
  let firstSkillStacks = settings.firstCastStacks
  let collisionEnds = -Infinity

  return {
    manualCycle: skill.code === 'S1',
    attackScale: (skill.params['attack@atk_scale'] ?? 1)
      * (settings.blocked && !target.airborne ? Number(module?.traitEffects?.[0]?.params.atk_scale ?? 1) : 1),
    splashScale: skill.code === 'S3' && settings.splash ? skill.params['attack@splash_atk_scale'] ?? 0 : 0,
    tokenAttack: token.attack,
    tokenFrames: Math.max(1, Math.round(token.interval * fps)),
    tokenAttackers: attackers,
    collisionScale: Number(collision.damage_scale ?? 0),
    nightmare: nightmareChance && target.hp > 0
      ? trackNightmares(nightmareChance, target.hp * 0.4, Math.round(6 * fps), skill.params['attack@wake_atk_scale'] ?? 0)
      : undefined,
    penetration: () => penetrationStacks * Number(collision.pen_per_stack ?? 0),
    tokenHit() { penetrationStacks = Math.min(maxPenetration, penetrationStacks + 1) },
    castScale() {
      const stacks = Math.min(firstSkillStacks, skill.params.max_stack_cnt)
      firstSkillStacks = defeats
      return skill.params.base_atk_scale * (1 + stacks * skill.params.extra_atk_scale)
    },
    collisionFrames(frame: number, hit: 'attack' | 'cast') {
      if (!defeats || frame < collisionEnds || (hit === 'attack' && skill.code !== 'S3')) return []
      collisionEnds = frame + duration
      return Array.from({ length: Math.floor(duration / interval) }, (_, index) => frame + (index + 1) * interval)
    },
  }
}

function trackNightmares(chance: number, threshold: number, duration: number, scale: number) {
  let sleeping: { expires: number; remaining: number; raw: number; weight: number }[] = []
  return (frame: number, damage: number, applyingAttack?: number) => {
    const wakes: { raw: number; weight: number }[] = []
    let sleepProbability = 0
    // 先结算原有噩梦。本次触发噩梦的命中不计入其惊醒阈值。
    sleeping = sleeping.filter(nightmare => {
      if (nightmare.expires <= frame) return false
      sleepProbability += nightmare.weight
      nightmare.remaining -= damage
      if (nightmare.remaining > 0) return true
      wakes.push({ raw: nightmare.raw, weight: nightmare.weight })
      return false
    })
    const weight = Math.max(0, 1 - sleepProbability) * chance
    if (applyingAttack !== undefined && weight > 0) {
      sleeping.push({ expires: frame + duration, remaining: threshold, raw: applyingAttack * scale, weight })
    }
    return wakes
  }
}
