import type { TimelineHit } from './skill-timeline'
import { talent, trait, type Rule } from './tier-six/shared'

// 原版动作以 30 帧/秒记录。普攻和强力击各 48 帧，风雪连弩为起手 5、连射 20、收招 10 帧。
// https://raw.githubusercontent.com/arkpedia/arkpedia-sd-assets/main/manifest.json （char_4211_snhunt）
const animation = { attack: 48, normal: 2, power: 7, volley: [5 + 1, 5 + 6], duration: 5 + 20 + 10 }

export const snowHunter: Rule = c => {
  const { skill, profile, fps, conditions } = c
  const manual = skill.code === 'S2'
  const hunter = trait(c) ?? profile.operatorTrait!
  const capacity = Number(hunter.value)
  const reloadCount = 1 + Number(hunter.extra_add ?? 0)
  const reloadFrames = Math.round(profile.interval * fps)
  const scale = Number(hunter.atk_scale)
  const beast = talent(c, '1')!
  const coldFrames = Math.round(Number(beast.cold) * fps)
  const volleyFrames = Math.round(animation.duration * fps / 30)
  const charges = skill.maxCharges ?? 1
  const saveCharges = manual && charges > 1 && conditions.sixCompanion

  return {
    recovery: true, targetsAir: true, variableCadence: true, sampleSwift: true,
    recoveryTimeline({ nextFrames, recovery, lastFrame, swift, roll }) {
      const hits: TimelineHit[] = []
      const attackFrames: number[] = []
      const skillStarts: number[] = []
      let ammo = capacity
      let nextShot = nextFrames(0)
      let canCastFrom = 0
      let queued = false
      for (let frame = 0; frame <= lastFrame; frame++) {
        // 二技能就绪即开，可在装填途中使用。攒满连放时仍按每次释放分别扣技力。
        const volley = manual && frame >= canCastFrom && recovery.startAttack(frame, saveCharges && !queued)
        if (!volley && frame !== nextShot) continue
        const charged = volley || (!manual && recovery.startAttack(frame))
        attackFrames.push(frame)
        const shot = { snapshotFrame: frame, skillHit: charged, type: '物理' as const }
        if (charged) {
          skillStarts.push(frame)
          hits.push({ ...shot, frame: frame + Math.round(0.1 * fps), label: '裂云一击',
            scale: Number(beast.atk_scale), coldFrames })
        }
        if (volley) {
          // 自动开启可能只消耗第一份充能，不能预支下一次开技。
          queued = saveCharges && recovery.ready()
          const multiplier = conditions.sixSpecial ? skill.params.atk_scale_1 : skill.params.atk_scale_2
          for (const marker of animation.volley) {
            hits.push({ ...shot, frame: frame + Math.round(marker * fps / 30), label: skill.name, scale: scale * multiplier })
          }
          // 特殊子弹不扣常规弹量，动作期间暂停普攻、装填和自然回技。
          canCastFrom = frame + volleyFrames
          nextShot += volleyFrames
          recovery.endSkill(canCastFrom)
        } else {
          const interval = nextFrames(frame, 0, attackFrames.length)
          const marker = charged ? animation.power : animation.normal
          const impact = frame + Math.round(interval * marker / animation.attack)
          hits.push({ ...shot, frame: impact, label: charged ? skill.name : '普通攻击',
            scale: scale * (charged ? skill.params.atk_scale : 1) })
          canCastFrom = impact + 1
          if (charged) recovery.endSkill(impact)
          nextShot = frame + interval
          if (--ammo === 0) {
            nextShot += reloadFrames
            ammo = reloadCount
          }
        }
        if (charged && swift.length) recovery.restore(roll ? roll(swift) : swift[0].amount)
      }
      return { lastFrame, attackFrames, skillStarts, skillUseWeights: new Map(skillStarts.map(frame => [frame, 1])), hits }
    },
  }
}
