import type { ModulePhase, Profile, Skill } from './catalog'
import type { SkillTimeline, TimelineHit } from './skill-timeline'

export const lapplandSkillIds = ['skchr_whitw2_1', 'skchr_whitw2_2', 'skchr_whitw2_3']
export const lapplandLimits = { fieldSeconds: 180, travelSeconds: 40 }

type LapplandSettings = { fieldSeconds: number | null; travelSeconds: number; bodyHits: boolean }
export const defaultLappland: LapplandSettings = { fieldSeconds: null, travelSeconds: 0, bodyHits: true }

export function readLappland(value: unknown): LapplandSettings {
  if (!value || typeof value !== 'object') return { ...defaultLappland }
  const raw = value as Partial<LapplandSettings>
  const seconds = (value: unknown, max: number, precision = 1) => typeof value === 'number' && Number.isFinite(value)
    ? Math.round(Math.min(max, Math.max(0, value)) * precision) / precision : null
  return {
    fieldSeconds: seconds(raw.fieldSeconds, lapplandLimits.fieldSeconds),
    travelSeconds: seconds(raw.travelSeconds, lapplandLimits.travelSeconds, 10) ?? defaultLappland.travelSeconds,
    bodyHits: typeof raw.bodyHits === 'boolean' ? raw.bodyHits : defaultLappland.bodyHits,
  }
}

export function createLapplandModel(skill: Skill, profile: Profile, module: ModulePhase | undefined) {
  if (!profile.lapplandDrones || !lapplandSkillIds.includes(skill.id)) return undefined
  const trait = { ...profile.lapplandDrones, ...module?.traitEffects?.find(effect => effect.id === null)?.params }
  const headWolf = profile.talents.find(talent => talent.id === '1')
  const siracusa = module?.talentEffects?.find(effect => effect.id === '2') ?? profile.talents.find(talent => talent.id === '2')
  return {
    firstSp: Number(siracusa?.params.sp ?? 0),
    attackSpeed: Number(siracusa?.params.attack_speed ?? 0),
    interval: Number(headWolf?.params.interval ?? Infinity),
    raisedCap: Number(trait.max_atk_scale) * Number(headWolf?.params.scale ?? 1),
    cap: Number(trait.max_atk_scale),
    start: Number(trait.init_atk_scale),
    step: Number(trait.delta_atk_scale),
  }
}

export function lapplandTimeline(skill: Skill, model: NonNullable<ReturnType<typeof createLapplandModel>>,
  settings: LapplandSettings, fieldSeconds: number, nextFrames: (frame: number, attacks?: number) => number, fps: number): SkillTimeline {
  const lastFrame = Math.round((skill.code === 'S1' ? 30 : skill.duration) * fps)
  const attackFrames: number[] = []
  const hits: TimelineHit[] = []
  const addHit = (frame: number, label: string, scale: number) => hits.push({ frame, label, scale, type: '法术' })
  if (settings.bodyHits) {
    for (let frame = nextFrames(0); frame <= lastFrame; frame += nextFrames(frame, attackFrames.length)) {
      attackFrames.push(frame)
      addHit(frame, '本体 · 普通攻击', 1)
    }
  }

  const s3 = skill.code === 'S3'
  const scatter = Math.round((skill.params['attack@times'] + settings.travelSeconds) * fps)
  const firstDroneHit = s3 ? scatter : nextFrames(0)
  const extraDroneAt = Math.max(0, Math.round((model.interval * 3 - fieldSeconds) * fps))
  const capRaiseAt = Math.round((model.interval - fieldSeconds) * fps)
  const baseDrones = 1 + (skill.code === 'S1' ? 1 : skill.params['attack@cnt'])
  const attackDrone = (number: number, start: number) => {
    for (let frame = start, previousHits = 0; frame <= lastFrame; frame += nextFrames(frame), previousHits += 1) {
      const cap = frame >= capRaiseAt ? model.raisedCap : model.cap
      const scale = Math.min(cap, model.start + previousHits * model.step)
      addHit(frame, `浮游单元 ${number} · 攻击`, scale)
    }
  }
  for (let number = 1; number <= baseDrones; number += 1) attackDrone(number, firstDroneHit)
  attackDrone(baseDrones + 1, extraDroneAt + (s3 ? scatter : nextFrames(extraDroneAt)))

  if (s3) {
    // 同一个 Boss 始终只承受一份范围法伤。
    for (let frame = firstDroneHit + fps; frame <= lastFrame; frame += fps) {
      addHit(frame, '终幕·浩劫 · 范围法伤', skill.params['attack@magic_atk_scale'])
    }
  }
  return { lastFrame, attackFrames, hits }
}
