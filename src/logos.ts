import type { ModulePhase, Profile, Skill, Target } from './catalog'
import type { SkillTimeline, TimelineHit } from './skill-timeline'

export const logosSkillIds = ['skchr_logos_1', 'skchr_logos_2', 'skchr_logos_3']

export function createLogosModel(skill: Skill, profile: Profile, module: ModulePhase | undefined,
  target: Target, activeStacks: (id: string) => number, fps: number) {
  if (!logosSkillIds.includes(skill.id)) return undefined
  const trait = profile.logos
  const stacks = trait?.bondIds.reduce((sum, id) => sum + activeStacks(id), 0) ?? 0
  const echo = module?.talentEffects?.find(entry => entry.id === '11_root' || entry.id === '1')
    ?? profile.talents.find(entry => entry.id === '1')
  const hex = profile.talents.find(entry => entry.id === '2')?.params
  const decay = module?.talentEffects?.find(entry => entry.id === '10')?.params.ep_damage_ratio
  const eligibleForSp = target.kind === 'boss' || target.eliteEnemy
  const spOnHit = eligibleForSp ? Number(module?.traitEffects?.[0]?.params.sp ?? 0) : 0
  const echoCount = Number(echo?.params.emit_count ?? 1)
  const echoChance = Number(echo?.params.prob ?? 0)
  const hexDuration = Math.round(Number(hex?.duration ?? 0) * fps)
  let hexUntil = 0
  return {
    attackSpeed: trait ? Math.floor(stacks / trait.stacksPerBonus) * trait.speedPerBonus : 0,
    echoCount, echoChance,
    echoScale: Number(echo?.params.atk_scale ?? 0),
    echoElementScale: Number(echo?.params.element_atk_scale ?? 0),
    injuryRatio: Number(decay ?? 0),
    executeScale: skill.code === 'S1' && target.kind !== 'boss' ? skill.params['attack@kill_atk_scale'] : 0,
    applyHex(frame: number) { hexUntil = frame + hexDuration },
    resistanceLoss: (frame: number) => frame < hexUntil ? -Number(hex?.magic_resistance ?? 0) : 0,
    artsAddition: (frame: number) => frame < hexUntil ? Number(hex?.atk_addition ?? 0) : 0,
    firstReadySeconds(required: number, rate: number, frames: number) {
      let readyFrame = Math.ceil(required / rate * fps)
      const spPerRound = spOnHit * (1 + echoCount * echoChance)
      for (let frame = frames; spPerRound > 0 && frame < readyFrame; frame += frames) {
        required -= spPerRound
        readyFrame = Math.max(frame, Math.ceil(required / rate * fps))
      }
      return readyFrame / fps
    },
  }
}

export function logosTimeline(skill: Skill, nextFrames: (frame: number, attacks?: number) => number, fps: number): SkillTimeline {
  const lastFrame = Math.round((skill.code === 'S1' ? 30 : skill.duration) * fps)
  const lock = skill.code === 'S2'
  const lockFrames = Math.max(1, Math.round((skill.params['attack@cooldown'] ?? 0) * fps))
  const hits: TimelineHit[] = []
  const interval = lock ? () => lockFrames : nextFrames
  for (let frame = interval(0), index = 0; frame <= lastFrame; frame += interval(frame, ++index)) {
    const scale = lock ? skill.params['attack@atk_scale_base']
      + skill.params['attack@atk_scale_delta'] * Math.min(index, skill.params['attack@max_stack_cnt']) : 1
    hits.push({ frame, label: skill.name, type: '法术', scale })
  }
  return { lastFrame, attackFrames: hits.map(hit => hit.frame), hits, fixedTiming: lock }
}
