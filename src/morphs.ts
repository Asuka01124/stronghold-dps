import type { ModulePhase, Profile, Skill, Target } from './catalog'

export const morphsSkillIds = ['skchr_morphs_1', 'skchr_morphs_2', 'skchr_morphs_3']

export const morphsLimits = { attackers: 7, penetrationStacks: 15, defeats: 7, firstCastStacks: 5 } as const
export const defaultMorphs = { attackers: 0, penetrationStacks: 0, defeats: 0, firstCastStacks: 0, blocked: false }
export type MorphsSettings = typeof defaultMorphs
export type MorphsHit = 'attack' | 'cast' | 'token' | 'wake' | 'collision'

export function morphsTokenLimit(skill: Skill, profile: Profile) {
  return Number(profile.talents.find(entry => entry.id === '1')?.params.max_token_cnt ?? 0)
    + (skill.params['talent@skill_token_cnt_add'] ?? 0)
}

export function readMorphs(value: unknown): MorphsSettings {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { ...defaultMorphs }
  const input = value as Record<string, unknown>
  const settings = { ...defaultMorphs, blocked: input.blocked === true }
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
  const wakeDelay = Math.round((skill.params['attack@sleep'] ?? 0) * fps)
  const nightmareChance = skill.code === 'S2' && !target.sleepImmune ? skill.params['attack@sleep_prob'] : 0
  const wakeWeights = new Map<number, number>()
  let penetrationStacks = Math.min(maxPenetration, settings.penetrationStacks)
  let firstSkillStacks = settings.firstCastStacks
  let collisionEnds = -Infinity

  return {
    manualCycle: skill.code === 'S1',
    attackScale: (skill.params['attack@atk_scale'] ?? 1)
      * (settings.blocked && !target.airborne ? Number(module?.traitEffects?.[0]?.params.atk_scale ?? 1) : 1),
    tokenAttack: token.attack,
    tokenFrames: Math.max(1, Math.round(token.interval * fps)),
    tokenAttackers: attackers,
    collisionScale: Number(collision.damage_scale ?? 0),
    wakeScale: skill.params['attack@wake_atk_scale'] ?? 0,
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
    nightmareHit(frame: number) {
      if (!nightmareChance) return undefined
      let asleep = 0
      for (const [wake, weight] of wakeWeights) {
        if (wake > frame) asleep += weight
      }
      const entered = Math.max(0, 1 - asleep) * nightmareChance
      if (entered <= 0) return undefined
      const wake = frame + wakeDelay
      const alreadyQueued = wakeWeights.has(wake)
      wakeWeights.set(wake, (wakeWeights.get(wake) ?? 0) + entered)
      return alreadyQueued ? undefined : wake
    },
    wake(frame: number) {
      const weight = wakeWeights.get(frame) ?? 0
      wakeWeights.delete(frame)
      return weight
    },
  }
}
