import type { ModulePhase, Profile, Skill, Target } from './catalog'
import { talentParams } from './basic-attacks'
import type { SkillTimeline, TimelineHit } from './skill-timeline'

export const lemuenSkillIds = ['skchr_lemuen_1', 'skchr_lemuen_2', 'skchr_lemuen_3']
export const defaultLemuenConditions = { lemuenFieldSeconds: null as number | null, lemuenSwiftStacks: 0, lemuenWanted: true }
export type LemuenConditions = typeof defaultLemuenConditions
export const lemuenLimits = { fieldSeconds: 600, swiftStacks: 999 }

export function createLemuenModel(skill: Skill, profile: Profile, module: ModulePhase | undefined, target: Target, fps: number,
  fieldAge: number, conditions: LemuenConditions, preciseStacks: number, distance: number | null) {
  if (!lemuenSkillIds.includes(skill.id)) return undefined
  const wanted = talentParams(profile, module, '1')
  const extradition = talentParams(profile, module, '2')
  const trait = module?.traitEffects?.[0]?.params
  const canMark = conditions.lemuenWanted && (target.kind === 'boss' || target.eliteEnemy === true) && Boolean(wanted)
  const wantedAfter = Math.max(0, Number(wanted?.interval ?? 0) - fieldAge) * fps
  const markedAt = (frame: number) => canMark && frame >= wantedAfter
  const extraditionAt = (frame: number) => Boolean(extradition) && fieldAge + frame / fps >= Number(extradition?.interval ?? Infinity)
  const baseAmmo = skill.params['attack@trigger_time']
  const ammoAt = (frame: number) => baseAmmo + (extraditionAt(frame) ? Number(extradition?.add_count ?? 0) : 0)
  const phaseTrait = profile.lemuen
  const bondAttack = phaseTrait
    ? Math.floor((preciseStacks + conditions.lemuenSwiftStacks) / phaseTrait.stacksPerBonus) * phaseTrait.attackPerBonus : 0
  const minDistance = Number(trait?.min_dist ?? 0)
  const distanceWidth = Number(trait?.max_dist ?? 0) - minDistance
  const distanceScale = distanceWidth > 0 ? 1 + Number(trait?.damage_scale ?? 0)
    * Math.max(0, Math.min(1, ((distance ?? minDistance) - minDistance) / distanceWidth)) : 1
  const damageAt = (frame: number, directShot = true) => (markedAt(frame)
    ? Number(wanted?.damage_scale ?? 1) + Number(wanted?.damage_scale_add ?? 0) : 1) * (directShot ? distanceScale : 1)

  function barrage(): SkillTimeline {
    const ammo = ammoAt(0)
    const lockInterval = skill.params['attack@aim_interval']
    const release = Math.round(ammo * lockInterval * fps)
    const firstBlast = skill.params['attack@emit_offset']
    const attackFrames = Array.from({ length: ammo }, (_, index) => Math.round((index + 1) * lockInterval * fps))
    // 命中间隔按 0.3 秒估算，锁定同一 Boss 时以中心命中计。
    const hits = attackFrames.map((_, index): TimelineHit => {
      const frame = release + Math.round((firstBlast + index * 0.3) * fps)
      return { frame, label: `${skill.name} · 轰炸`, type: '物理', scale: skill.params['attack@proj_atk_scale_1'],
        snapshotFrame: release, damageMultiplier: damageAt(frame, false) }
    })
    return { lastFrame: hits.at(-1)?.frame ?? release, attackFrames, hits, fixedTiming: true }
  }

  const aimFrames = Math.round((skill.params['attack@aim_duration'] ?? 0) * fps)
  const aimStep = Math.round((skill.params['attack@interval'] ?? 0) * fps)
  const recoveryFrames = Math.round(1.2 * fps)
  function aim(frame: number, start: number, attack: number, hpAndDefense: number) {
    const elapsed = frame - start
    const scale = elapsed >= aimFrames ? skill.params['attack@fin_atk_scale']
      : Math.min(skill.params['attack@fin_atk_scale'], skill.params['attack@main_atk_scale']
        + Math.floor(elapsed / aimStep) * skill.params['attack@ex_atk_scale'])
    return { scale, fire: elapsed >= aimFrames || attack * scale >= hpAndDefense }
  }

  return {
    bondAttack, markedAt, ammoAt, damageAt, barrage, aim, aimStep, recoveryFrames,
    attackBonusAt: (frame: number) => extraditionAt(frame) ? Number(extradition?.atk ?? 0) : 0,
    normalSpOnSurvival: Number(trait?.sp ?? 0),
    aimedWindow: canMark ? Math.ceil(wantedAfter) + 15 * fps + ammoAt(0) * (aimFrames + recoveryFrames) : 30 * fps,
  }
}
