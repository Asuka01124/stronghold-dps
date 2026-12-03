import { hits, talent, trait, pulse, intervals, summonAttacks, type Rule } from './shared'
import type { TimelineHit } from '../skill-timeline'

export const dusk: Rule = c => {
  const p = c.skill.params, ink = talent(c, '1')
  const stacks = Math.min(c.conditions.sixContacts, Number(ink?.max_stack_cnt ?? 0))
  const damageMultiplier = c.hp < Number(p.hp_ratio ?? 0) * 100 ? Number(p.damage_scale) : 1
  const pulses: TimelineHit[] = []
  return { type: '法术', targetsAir: true, attackBonus: stacks * Number(ink?.atk ?? 0), recovery: c.skill.code === 'S1', pulses,
    shot: (frame, index, charged) => {
      if (c.skill.code === 'S3' && index === 0 && c.conditions.sixCompanion && !c.target.airborne) {
        pulses.push(...summonAttacks(c, 'dragon', c.skill.duration, '法术', { start: frame / c.fps }))
      }
      return [{ scale: charged && c.skill.code === 'S1' ? p.atk_scale : 1, damageMultiplier }]
    },
  }
}

export const kaltsit: Rule = c => {
  const p = c.skill.params
  const count = c.conditions.sixCompanion ? 1 : 0, duration = c.skill.duration
  const speed = Number(talent(c, '1')?.attack_speed ?? 0)
  const type = c.skill.code === 'S3' ? '真实' : '物理'
  const pulses = summonAttacks(c, 'mon3tr', duration, type, { count, speed,
    attackBonus: c.skill.code === 'S2' ? p['attack@atk'] : 0,
    scaleAt: c.skill.code === 'S3' ? time => 1 + p['attack@atk'] * Math.max(0, 1 - time / duration) : undefined,
  })
  const t = talent(c, '2')
  if (c.conditions.sixSpecial && count && !c.target.airborne) {
    pulses.push({ ...pulse(c, duration, 0, '真实', 'Mon3tr · 结晶损毁'), flatRaw: Number(t?.value ?? 1200), independentAttack: true })
  }
  return { noAttacks: true, pulses }
}

export const magallan: Rule = c => {
  const { skill, conditions } = c, p = skill.params
  const type = skill.code === 'S3' ? '物理' : '法术'
  const pulses = skill.code === 'S1' ? [] : summonAttacks(c, skill.code === 'S3' ? 'drone3' : 'drone2', skill.duration, type, {
    count: Math.min(3, conditions.sixContacts), speed: p.attack_speed, attackBonus: p.atk, canHitAir: skill.code === 'S3',
  })
  return { type: '法术', targetsAir: true, pulses }
}

export const ling: Rule = c => {
  const { skill, conditions, target } = c, p = skill.params
  const slot = Math.min(3, conditions.sixContacts), merged = skill.code === 'S3' && conditions.sixSpecial
  const duration = skill.code === 'S2' ? 1 : skill.duration
  const spirit = c.profile.summons?.soul2
  if (skill.code === 'S2') {
    const hit = pulse(c, 0.5, p.atk_scale, '法术')
    return { duration, noAttacks: true, pulses: [hit, ...Array.from({ length: slot && spirit ? slot : 0 }, () => ({
      ...hit, label: '逍遥 · 束缚', flatRaw: (spirit?.attack ?? 0) * p.atk_scale, scale: 0, independentAttack: true, noSource: true,
    }))] }
  }
  const pulses = summonAttacks(c, merged ? 'soul3' : `soul${skill.code.at(-1)}`, duration, skill.code === 'S3' ? '物理' : '法术', {
    count: merged ? Math.min(2, slot) : slot, speed: p.attack_speed, attackBonus: p.atk,
    scaleAt: merged ? () => (1 + 0.8 + p.atk) / (1 + p.atk) : undefined, intervalBonus: merged ? 0.8 : 0,
  })
  if (skill.code === 'S3' && slot && !target.airborne) {
    pulses.push(...intervals(duration, p.interval).flatMap(time => Array.from({ length: merged ? Math.min(2, slot) : slot },
      () => pulse(c, time, p.atk_scale, '法术', '弦惊 · 周围伤害'))))
  }
  return { type: '法术', targetsAir: true, pulses }
}

export const radian: Rule = c => {
  const p = c.skill.params
  const s3 = c.skill.code === 'S3'
  const type = s3 ? '法术' : '物理'
  const attackBonus = Number(p.atk ?? 0)
  const pulses = summonAttacks(c, `tower${c.skill.code.at(-1)}`, c.skill.duration, type, {
    count: Math.min(3, c.conditions.sixContacts), attackBonus, canHitAir: s3, multiplier: s3 ? p.damage_scale : 1,
    perAttack: c.skill.code === 'S2' ? Math.max(1, Math.min(3, c.conditions.sixSpecial ? 3 : 1)) : 1,
  })
  return { type: '法术', targetsAir: true, pulses, shot: () => [{ scale: 1 }] }
}

export const phantom: Rule = c => {
  const p = c.skill.params, number = c.skill.code === 'S2' ? p.times : 0
  const duration = c.skill.code === 'S1' ? p.duration : (c.skill.duration > 0 ? c.skill.duration : 10)
  const module = Number(trait(c)?.atk ?? 0) + Number(talent(c, '10')?.atk ?? 0)
  const token = c.profile.summons?.phantom
  const copy = c.conditions.sixCompanion && !c.target.airborne && token
  const pulses: TimelineHit[] = []
  if (c.skill.code === 'S3' && !c.target.airborne) {
    pulses.push(pulse(c, 0, p.atk_scale, '物理'))
    if (copy) pulses.push({ ...pulse(c, 0, 0, '物理', '镜中虚影 · 部署伤害'),
      flatRaw: copy.attack * 3, independentAttack: true, noSource: true })
  }
  if (copy) pulses.push(...summonAttacks(c, 'phantom', duration, '物理', {
    scaleAt: time => 1 + (number ? Math.max(0, number + 2 - Math.round(time / copy.interval)) * 0.2 : 0),
  }))
  return { duration, attackBonus: module, ignoreSkillAttack: true, pulses, shot: (_frame, index) => [
    { scale: 1, attackBonus: Math.max(0, number - index) * (p.atk ?? 0) },
  ] }
}

export const mechanist: Rule = c => {
  const p = c.skill.params, incoming = c.conditions.sixIncomingInterval
  const skill = c.skill.code
  const count = c.conditions.sixCompanion ? 1 : 0
  const barriers = skill === 'S2' && incoming > 0 && !c.target.airborne
  const duration = skill === 'S2' ? barriers ? incoming * p.trigger_time : 30 : c.skill.duration > 0 ? c.skill.duration : 30
  const pulses = summonAttacks(c, 'machine', Math.min(duration, 30), skill === 'S3' ? '法术' : '物理', {
    count, attackBonus: p.atk, multiplier: skill === 'S3' ? p['attack@atk_scale'] : 1,
  })
  if (barriers) {
    pulses.push(...intervals(duration, incoming).flatMap(time => {
      const hit = pulse(c, time, p.atk_scale, '法术', '屏障 · 破碎')
      return count ? [hit, { ...hit, label: '结构性原理 · 屏障破碎' }] : [hit]
    }))
  }
  if (skill === 'S3' && count && !c.target.airborne) pulses.push(pulse(c, 1, p.atk_scale, '物理', '结构性原理 · 冲锋'))
  return { duration, pulses, type: skill === 'S3' ? '法术' : '物理', ammo: p['attack@trigger_time'],
    shot: () => skill === 'S1' ? Array.from({ length: p['attack@times'] }, (_, index) => ({
      scale: p['attack@atk_scale'], delay: p['attack@projectile_delay_time'] + index * p['attack@interval'],
    })) : hits(p['attack@atk_scale'] ?? 1),
  }
}

export const foliate: Rule = c => {
  const { skill, conditions, target } = c, p = skill.params
  const boost = Number(talent(c, '10')?.atk ?? 0)
  const damageMultiplier = c.hp < Number(talent(c, '2')?.hp_ratio ?? 0) * 100 ? Number(talent(c, '2')?.damage_scale ?? 1) : 1
  const duration = skill.duration > 0 ? skill.duration : skill.code === 'S2' ? p.hit_duration : 30
  const count = Math.min(3, conditions.sixContacts)
  const skeleton = summonAttacks(c, 'skeleton', duration, '法术', { count, attackBonus: skill.code === 'S3' ? p['attack@atk'] * Number(conditions.sixSpecial) : 0, multiplier: damageMultiplier })
  if (skill.code === 'S2') return { noAttacks: true, duration, attackBonus: boost,
    pulses: [...skeleton, ...(target.sleepImmune ? [] : intervals(duration, p.interval).map(time => ({
      ...pulse(c, time, p.atk_scale, '法术'), damageMultiplier,
    })))],
  }
  return { duration, type: '法术', targetsAir: true, attackBonus: boost, pulses: [
    ...skeleton,
    ...(target.airborne ? [] : skill.code === 'S3' ? [pulse(c, 0.5, p['attack@atk_scale'], '法术')]
      : Array.from({ length: Math.max(1, count) }, () => pulse(c, 0.5, p.atk_scale, '法术', '悲叹的仆役 · 生成'))),
  ], shot: () => [{ scale: 1, damageMultiplier }] }
}

export const flow: Rule = c => {
  const { skill, conditions, target } = c, p = skill.params
  const copyAttack = conditions.sixFlowAttack
  const ranged = conditions.sixCompanion
  const arts = conditions.sixFlowArts
  const type = arts ? '法术' : '物理'
  const shots = copyAttack <= 0 || (target.airborne && !ranged) ? [] : intervals(skill.duration,
    Math.max(1, Math.round(conditions.sixFlowInterval * c.fps * 100 / (100 + (p.attack_speed ?? 0)))) / c.fps)
    .flatMap(time => Array.from({ length: (ranged && skill.code === 'S2' ? 2 : 1)
      * (ranged ? Math.max(1, Math.min(5, conditions.sixContacts)) : 1) }, () => ({
      ...pulse(c, time, 0, type, '流形 · 攻击'), flatRaw: copyAttack * (1 + (p.atk ?? 0)),
      independentAttack: true, noSource: true,
    })))
  return { targetsAir: true, pulses: shots }
}
