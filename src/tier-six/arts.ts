import { hits, supportOnly, talent, trait, pulse, intervals, distanceScale, type Attack, type Rule } from './shared'
import type { TimelineHit } from '../skill-timeline'

export const ifrit: Rule = c => {
  const { skill, fps } = c, p = skill.params
  const research = talent(c, '2')
  const mod = trait(c)
  const ratio = Number(mod?.ep_damage_ratio ?? 0)
  const damageMultiplier = distanceScale(c)
  const elements = ratio > 0 ? { injury: { kind: 'burn' as const, ratio, basis: 'dealt' as const },
    bonusDuringBurst: { kind: 'burn' as const, scale: Number(talent(c, '10')?.element_atk_scale ?? 0) } } : {}
  const resistanceReduction = -Number(talent(c, '1')?.magic_resistance ?? 0) * Math.max(0, c.target.resistance)
  if (skill.code === 'S3') return { noAttacks: true, resistanceReduction: resistanceReduction - p.magic_resistance,
    pulses: c.target.airborne ? [] : intervals(skill.duration, 1).map(time => ({
      ...pulse(c, time, p.atk_scale, '法术'), ...elements, damageMultiplier,
    })),
  }
  if (skill.code === 'S1') return { type: '法术', targetsAir: true, resistanceReduction,
    shot: () => [{ scale: 1, damageMultiplier, ...elements }] }
  const periodicSp = research?.interval ? {
    frames: Math.round(Number(research.interval) * fps),
    amount: Number(research.sp ?? 0) + Number(research['ifrit_e_002[dice_sp].sp'] ?? 0) * Number(research['ifrit_e_002[dice_sp].prob'] ?? 0),
  } : undefined
  return { type: '法术', targetsAir: true, recovery: true, periodicSp, resistanceReduction, refreshLabels: ['炎爆 · 持续伤害'],
    shot: (_frame, _index, charged) => {
      const projectile: Attack = { scale: charged ? p.atk_scale : 1, damageMultiplier, ...elements }
      return charged ? [projectile, ...intervals(p.duration, 1).map(delay => ({
        scale: p['burn.atk_scale'], delay, label: '炎爆 · 持续伤害', damageMultiplier,
        ...(ratio > 0 ? { injury: elements.injury } : {}),
      }))] : [projectile]
    },
  }
}

export const ceobe: Rule = c => {
  const { skill, conditions, target } = c
  const t = talent(c, '1'), solitude = talent(c, '2')
  const normal = Number(t?.basic_atk_scale ?? t?.atk_scale ?? 0)
  return { type: skill.code === 'S3' ? '物理' : '法术', targetsAir: true, recovery: skill.code === 'S1',
    ignoreSkillInterval: skill.code === 'S2',
    intervalBonus: skill.code === 'S2' ? skill.params.base_attack_time - c.profile.interval : undefined,
    attackBonus: conditions.sixCompanion ? 0 : Number(solitude?.atk ?? 0),
    attackSpeed: conditions.sixCompanion ? 0 : Number(solitude?.attack_speed ?? 0),
    resistanceIgnore: Number(trait(c)?.magic_resist_penetrate_fixed ?? 0),
    shot: (_frame, index, charged) => [
      { scale: charged && skill.code === 'S1' ? skill.params.atk_scale : 1 },
      { type: '法术', label: '剥壳', scale: 0, flatRaw: target.defense * Math.min(Number(t?.max_atk_scale ?? normal),
        normal + index * Number(t?.delta_atk_scale ?? 0)) },
    ],
  }
}

export const nian: Rule = c => {
  const p = c.skill.params
  const incoming = c.conditions.sixIncomingInterval
  const guard = talent(c, '2')
  const shieldAttack = (frame: number) => incoming > 0 ? Number(guard?.atk ?? 0)
    * Math.min(Number(guard?.max_stack_cnt ?? 0), Math.floor(frame / (incoming * c.fps))) : 0
  const type = c.skill.code === 'S3' ? '物理' : '法术'
  return { type, attackBonus: p['nian_s_3[self].atk'] ?? 0, noAttacks: c.skill.code === 'S2',
    shot: frame => [{ scale: 1, attackBonus: shieldAttack(frame) }],
    pulses: c.skill.code === 'S2' ? intervals(c.skill.duration, incoming).map(time => ({
      ...pulse(c, time, p.atk_scale, '法术', '铜印 · 反击'), attackBonus: shieldAttack(Math.round(time * c.fps)),
    })) : [],
  }
}

export const skadi: Rule = c => {
  if (c.skill.code !== 'S3') return supportOnly(c)
  const t = talent(c, '2'), key = c.conditions.sixCompanion ? '[1].atk' : ''
  const bonus = key ? Number(Object.entries(t ?? {}).find(([param]) => param.endsWith(key))?.[1] ?? 0) : 0
  const pulses = intervals(c.skill.duration, 1).flatMap(time => {
    const hit = pulse(c, time, c.skill.params.atk_scale, '真实')
    return c.conditions.sixContacts > 0 ? [hit, { ...hit, label: '海嗣 · 真实伤害' }] : [hit]
  })
  return { noAttacks: true, attackBonus: bonus, ignoreSkillAttack: true, pulses }
}

export const texas: Rule = c => {
  const { skill, target } = c, p = skill.params
  const attackBonus = Number(talent(c, '1')?.atk ?? 0) + Number(trait(c)?.atk ?? 0)
  const attackSpeed = Number(talent(c, '2')?.attack_speed ?? 0)
  if (skill.code === 'S1') {
    const dot = 'texas2_s_1[dot]'
    return { duration: skill.duration, attackBonus, attackSpeed, refreshLabels: ['沉默 · 持续伤害'],
      shot: () => [{ scale: 1 }, ...intervals(p[`attack@${dot}.duration`], p[`attack@${dot}.interval`])
        .map(delay => ({ delay, label: '沉默 · 持续伤害', type: '法术' as const, flatRaw: p[`attack@${dot}.dot_damage`], scale: 0 }))] }
  }
  if (skill.code === 'S2') return { type: '法术', attackBonus, attackSpeed,
    resistanceReduction: target.airborne ? 0 : -p.magic_resistance * target.resistance,
    pulses: target.airborne ? [] : [pulse(c, 0, p.atk_scale, '法术')], shot: () => hits(1, 2),
  }
  return { attackBonus, attackSpeed, pulses: [
    ...(!target.airborne ? [pulse(c, 0, p['appear.atk_scale'], '法术'), pulse(c, 0, p['appear.atk_scale'], '法术')] : []),
    ...intervals(skill.duration, p['texas2_s_3[sword].interval']).map(time => pulse(c, time, p.atk_scale, '法术', '剑雨')),
  ] }
}

export const reed: Rule = c => {
  const { skill, target, conditions, fps } = c, p = skill.params
  const burn = talent(c, '1')
  const artsScale = Number(talent(c, '10_root')?.damage_scale ?? 1)
  const markDamage = Number(burn?.damage_scale ?? 1)
  const mark = Number(burn?.prob ?? 0)
  const expiry = Number(burn?.duration ?? 0) * fps
  const always = skill.code === 'S3'
  let times: number[] = []
  const base = { type: '法术' as const, targetsAir: true, attackBonus: p['reed2_skil_3[switch_mode].atk'] ?? 0 }
  const markedShot = (frame: number, scale: number): Attack => {
    times = times.filter(time => frame - time < expiry)
    times.push(frame)
    const chance = always ? 1 : 1 - (1 - mark) ** times.length
    return { scale, damageMultiplier: artsScale, multiplierProc: { chance, scale: markDamage } }
  }
  if (skill.code === 'S2') {
    if (c.tier === 5) {
      const carriers = Math.min(p.max_target ?? 1, conditions.sixCompanion ? 2 : 1)
      const fireballs = Math.min(3, conditions.sixContacts)
      const moduleScale = conditions.sixBlocked ? artsScale : 1
      const hitModifier = (frame: number) => () => {
        times = times.filter(time => frame - time < expiry)
        times.push(frame)
        return { chance: 1 - (1 - mark) ** times.length, scale: markDamage }
      }
      const pulses = target.airborne ? [] : Array.from({ length: fireballs }, (_, i) => {
        const delay = i * 0.25
        return [0, ...intervals(skill.duration, p.cooldown)].map(time => time + delay)
          .filter(time => time < skill.duration)
          .flatMap(time => Array.from({ length: carriers }, () => ({
            ...pulse(c, time, p.atk_scale, '法术', '枯荣共息 · 火球'), damageMultiplier: moduleScale, multiplierProc: hitModifier(Math.round(time * fps)),
          })))
      }).flat()
      return { ...base, pulses, shot: frame => [{ scale: 1, damageMultiplier: moduleScale, multiplierProc: hitModifier(frame) }] }
    }
    const carriers = conditions.sixCompanion ? 2 : 1
    const pulses = target.airborne ? [] : [0, p.cooldown, p.cooldown * 2].flatMap(time => {
      const damage = markedShot(Math.round(time * fps), p.atk_scale)
      return Array.from({ length: carriers }, () => ({ ...pulse(c, time, damage.scale, '法术', '火球'), ...damage }))
    })
    return { ...base, pulses, shot: frame => [markedShot(frame, 1)] }
  }
  return { ...base, shot: (frame, index) => [
    markedShot(frame, 1),
    ...(always && index === 0 ? intervals(skill.duration - frame / fps, 1).map(delay => ({
      delay, scale: p['talent@s3_atk_scale'], label: '灼痕 · 持续伤害', damageMultiplier: artsScale * markDamage,
    })) : []),
  ] }
}

export const nymph: Rule = c => {
  const p = c.skill.params
  const modifier = Number(trait(c)?.damage_scale ?? 1)
  const dot = talent(c, '1')
  const ramp = talent(c, '2')
  const stack = Math.min(Number(ramp?.max_stack_cnt ?? 0), c.conditions.sixContacts)
  const talentScale = Number(dot?.element_atk_scale ?? dot?.['nymph_t_1[ep_damage].element_atk_scale'] ?? 0)
  const talentInterval = Number(dot?.['nymph_t_1[ep_damage].interval'] ?? 1)
  const moduleSpeed = stack >= Number(ramp?.stack_cnt_check ?? Infinity) ? Number(ramp?.attack_speed ?? 0) : 0
  const base = { type: '法术' as const, targetsAir: true, attackBonus: stack * Number(ramp?.atk ?? 0),
    attackSpeed: moduleSpeed, startingElement: c.conditions.sixSpecial ? 'necrosis' as const : undefined }
  const necrosis = { kind: 'necrosis' as const, basis: 'dealt' as const }
  if (c.skill.code === 'S2') return { ...base, duration: c.conditions.sixSpecial ? 15 : 1, noAttacks: true,
    pulses: [pulse(c, 0.5, p.atk_scale, '法术'), pulse(c, 0.83, p.atk_scale, '法术', `${c.skill.name} · 溅射`)].map(hit => ({
      ...hit, damageMultiplier: modifier, injury: { ...necrosis, ratio: p.ep_damage_ratio },
      burstDot: { kind: 'necrosis', scale: p.element_atk_scale, interval: talentInterval },
    })),
  }
  return { ...base, shot: () => [{
    scale: 1, damageMultiplier: modifier, burstDot: { kind: 'necrosis', scale: talentScale, interval: talentInterval },
    ...(c.skill.code === 'S3' ? { convertDuringBurst: 'necrosis' as const } : {
      injury: { ...necrosis, ratio: p['attack@ep_damage_ratio'] },
      bonusDuringBurst: { kind: 'necrosis' as const, scale: p['attack@extra_ep_damage_scale'] },
    }),
  }] }
}

export const blaze2: Rule = c => {
  const { skill, target } = c, p = skill.params
  const t = talent(c, '1')
  const damageMultiplier = Number(trait(c)?.damage_scale ?? 1)
  const base = {
    type: '法术' as const, targetsAir: true,
    startingElement: c.conditions.sixSpecial ? 'burn' as const : undefined,
    burstStart: { kind: 'burn' as const, scale: Number(t?.ep_damage_scale ?? 0), label: '焚身 · 灼燃爆发附伤' },
  }
  const injury = { kind: 'burn' as const, basis: 'dealt' as const }
  if (skill.code === 'S1') return { ...base, duration: p.max_duration, noAttacks: true,
    pulses: intervals(p.max_duration, p.interval).map(time => ({
      ...pulse(c, time, p.atk_scale, '法术'), damageMultiplier, injury: { ...injury, ratio: p.element_multiplier },
    })),
  }
  if (skill.code === 'S2') return { ...base,
    shot: (_frame, index) => [
      { scale: 1, damageMultiplier },
      ...(!target.airborne && index === 0 ? intervals(skill.duration, 1).map(delay => ({
        delay, scale: p.atk_scale, damageMultiplier, label: '灼烧地段', injury: { ...injury, ratio: p.element_damage_scale },
      })) : []),
    ],
  }
  return { ...base, ammo: p['attack@trigger_time'], shot: () => [{ scale: 1, damageMultiplier,
    bonusDuringBurst: { kind: 'burn', scale: p['attack@atk_scale'] },
  }] }
}

export const cleanser: Rule = c => {
  const p = c.skill.params, t = talent(c, '1'), interval = Number(t?.interval ?? 1), life = Number(t?.debuff_duration ?? 0)
  const maxStacks = Number(t?.max_stack_cnt ?? 3)
  const strikes: number[] = []
  const duration = c.skill.duration > 0 ? c.skill.duration : 30
  return { duration, recovery: c.skill.code === 'S1',
    shot: (frame, _index, charged) => {
      const time = frame / c.fps
      const count = charged && c.skill.code === 'S1' ? 2 : 1
      for (let index = 0; index < count; index++) strikes.push(time)
      return hits(charged && c.skill.code === 'S1' ? p.atk_scale : 1, count)
    },
    afterAttacks: () => {
      if (!strikes.length) return []
      return intervals(duration - strikes[0], interval).flatMap(delay => {
        const time = strikes[0] + delay
        const count = Math.min(maxStacks, strikes.filter(hit => hit < time && time - hit <= life).length)
        return count ? [pulse(c, time, count * Number(t?.atk_ratio ?? 0), '法术', '弥漫 · 持续伤害')] : []
      })
    },
  }
}

export const angelina: Rule = c => {
  const p = c.skill.params, t = talent(c, '1')
  const mass = Math.max(0, (c.target.weight ?? 0) - 1)
  const extra = Number((mass <= Number(t?.mass_level ?? 3) ? t?.atk_scale_hi : t?.atk_scale_lo) ?? 0)
  return { targetsAir: true, activationDelay: p.chant_duration, ammo: p['attack@trigger_time'],
    attackBonus: Number(talent(c, '2')?.atk ?? 0),
    type: c.skill.code === 'S2' ? '法术' : '物理',
    shot: () => [{ scale: p['attack@atk_scale'] ?? 1 }, { scale: extra, type: '法术', label: '浮力场 · 法术附伤' }],
  }
}

export const angel: Rule = c => {
  const p = c.skill.params
  const t = talent(c, '1'), support = talent(c, '2')
  const stolen = c.conditions.sixCompanion ? Number(p.steal ?? 0) : 0
  const attackBonus = Number(support?.atk ?? 0) * Number(support?.mult ?? 1)
  const count = c.skill.code === 'S3' ? 5 : 1
  const scale = p['attack@atk_scale']
  const ammo = (p['attack@trigger_time'] + (stolen > 0 ? p.addtional_ammo_each : 0)) / count
  const mod = trait(c)
  const spThreshold = Number(mod?.['angel2_tr[e].hp_ratio'] ?? 1)
  const spBonus = c.conditions.sixSelfHp > spThreshold * 100 ? Number(mod?.['angel2_tr[e].sp_recovery_per_sec'] ?? 0) : 0
  const firstReadySeconds = c.fieldSeconds * c.naturalRate / (c.naturalRate + spBonus)
  const bombard = { scale: Number(t?.aoe_atk_scale ?? 0), weight: Number(t?.prob ?? 0) * count, label: '轰炸 · 期望' }
  return { ammo, targetsAir: true, attackBonus, attackSpeed: stolen,
    ...(c.tier === 5 ? { firstReadySeconds, openingSeconds: firstReadySeconds } : {}),
    pulses: c.skill.code === 'S3' && c.conditions.sixSpecial && !c.target.airborne
      ? [pulse(c, 0, p['attack@cannon_atk_scale'], '物理', '投递 · 炮击')] : [],
    shot: () => c.tier === 6 || c.conditions.sixBlocked ? [...hits(scale, count), bombard] : hits(scale, count),
  }
}

export const lin: Rule = c => {
  const active = c.skill.code !== 'S1' || c.conditions.sixSpecial
  const t = talent(c, '1'), module = talent(c, '10')
  const charges = c.target.airborne ? 0 : c.conditions.sixContacts
  const duration = c.skill.duration > 0 ? c.skill.duration : 30
  const every = Number(t?.interval ?? 0) || duration / Math.max(1, charges)
  return { duration, type: '法术', targetsAir: true, ignoreSkillAttack: !active, ignoreSkillInterval: !active,
    pulses: Array.from({ length: charges }, (_, i) => pulse(c, (i + 1) * every, Number(t?.atk_scale ?? 0), '法术', '琉璃璧 · 破碎')),
    shot: frame => {
      const stack = Math.min(charges, Math.floor(frame / c.fps / every), Number(module?.max_valid_stack_cnt ?? 0))
      return [{ scale: 1, damageMultiplier: 1 + stack * Number(module?.damage_scale ?? 0) }]
    },
  }
}

export const marcille: Rule = c => {
  const p = c.skill.params, t = talent(c, '2')
  const mana = Math.min(p.mana_max, (p.mana_init ?? 0) + Number(t?.mana_init ?? 0) + c.conditions.sixContacts)
  const attackSpeed = Number(t?.attack_speed ?? 0)
  if (c.skill.code === 'S3') {
    const start = p.chant_duration + (c.conditions.sixSpecial ? p.extra_chant_duration : 0)
    const count = c.conditions.sixSpecial ? Math.max(1, Math.floor(mana / p.sp_cost_extra)) : 1
    return { duration: start + (count - 1) * p.interval + 0.5, noAttacks: true,
      pulses: Array.from({ length: count }, (_, index) => pulse(c, start + index * p.interval, p.atk_scale, '法术')),
    }
  }
  return { type: '法术', targetsAir: true, attackSpeed, start: p.chant_duration,
    ammo: c.skill.code === 'S1' ? Math.max(1, Math.floor(mana / p.sp_cost)) : undefined,
    ignoreSkillAttackSpeed: c.skill.code === 'S2' && !c.conditions.sixSpecial,
  }
}

export const aphris: Rule = c => {
  const p = c.skill.params, repeater = talent(c, '1')
  const attackBonus = c.conditions.sixCompanion ? Number(repeater?.atk ?? 0) : 0
  const resistanceIgnore = Number(talent(c, '2')?.magic_resist_penetrate_fixed ?? 0)
  if (c.skill.code === 'S2') return { noAttacks: true, attackBonus, resistanceIgnore,
    pulses: intervals(c.skill.duration, p.interval).map(time => pulse(c, time, p.atk_scale, '法术', '光束')) }
  return { type: '法术', targetsAir: true, attackBonus, resistanceIgnore, start: p.charge_time, ammo: p['attack@trigger_time'],
    shot: () => [{ scale: p['attack@atk_scale'] ?? 1 }, ...(c.skill.code === 'S3' && c.conditions.sixCompanion
      ? [{ scale: p['attack@extra_atk_scale'], label: '中继器 · 折射' }] : [])],
  }
}

export const ironDefense: Rule = c => {
  const p = c.skill.params
  const t = talent(c, '1'), depart = talent(c, '2')
  const duration = c.skill.code === 'S2' && c.conditions.sixSpecial ? 30 : c.skill.duration
  const incoming = c.conditions.sixIncomingInterval
  return { duration, ignoreSkillAttackSpeed: c.skill.code === 'S2' && !c.conditions.sixSpecial,
    pulses: c.target.airborne ? [] : [
      ...intervals(duration, 1).map(time => pulse(c, time, Number(t?.atk_scale ?? 0), '法术', '国度 · 持续伤害')),
      ...(c.skill.code === 'S3' ? intervals(duration, incoming > 0 ? Math.max(incoming, p['attack@cd']) : 0)
        .map(time => pulse(c, time, p['attack@aoe_atk_scale'], '物理', '国度 · 反击')) : []),
      ...(c.conditions.sixCompanion ? [pulse(c, duration, Number(depart?.atk_scale ?? 0), '法术', '临别决意')] : []),
    ],
  }
}

export const gliderMedic: Rule = c => c.skill.code === 'S2'
  ? { type: '真实', targetsAir: true, ammo: c.skill.params['attack@trigger_time'],
    shot: () => hits(c.skill.params['attack@atk_scale']) }
  : supportOnly(c)

export const mechanicSinger: Rule = c => {
  const p = c.skill.params, t = talent(c, '1')
  const fever = c.conditions.sixSpecial
  const stacks = Math.min(c.conditions.sixContacts, Number(t?.max_cnt ?? 0))
  const piercing = stacks * Number(t?.def_penetrate_ratio ?? 0)
  const arts = stacks * Number(t?.magic_resist_penetrate_ratio ?? 0)
  const piano = (scale: number): Attack => ({ scale, defenseIgnore: piercing })
  const organ = (scale: number): Attack => ({ scale, type: '法术', label: '风琴音符' })
  const notes = [p.atk_scale, ...Array.from({ length: 7 }, (_, index) => p[`atk_scale_${index + 2}`])]
  if (c.skill.code === 'S1') {
    const matching = notes.slice(0, Math.max(1, Math.min(notes.length, c.conditions.sixContacts || 1)))
    return { duration: 1, noAttacks: true, pulses: matching.map((scale, index) => pulse(c, 0.35 + index * 0.06, scale, '法术')) }
  }
  const mode = c.conditions.sixCompanion
  const attackSpeed = Number(trait(c)?.attack_speed ?? 0) + Number(talent(c, '2')?.attack_speed ?? 0)
    + (c.skill.code === 'S2' && mode ? p['attack@attack_speed'] : 0)
  const attackBonus = c.skill.code === 'S2' && !mode ? p['attack@atk'] : 0
  return { attackBonus, attackSpeed, resistanceReduction: arts * c.target.resistance,
    shot: () => c.skill.code === 'S3'
      ? [piano(p['attack@atk_scale']), piano(p['attack@atk_scale']), organ(p['attack@atk_scale']), organ(p['attack@atk_scale'])]
      : hits(1, fever ? 2 : 1, mode ? organ(1) : piano(1)),
  }
}

export const makoto: Rule = c => {
  const p = c.skill.params, t = talent(c, '1'), finish = talent(c, '2')
  const duration = Number(trait(c)?.duration ?? 20)
  const oracle = c.skill.code === 'S3' && c.conditions.sixSpecial
  const health = c.target.hp * c.hp / 100
  return { duration, type: '法术', start: 0, attackBonus: Number(t?.atk ?? 0),
    intervalBonus: Number(t?.base_attack_time ?? 0), attackSpeed: p['talent@attack_speed'], noAttacks: oracle,
    pulses: !c.target.airborne && finish?.atk_scale ? [pulse(c, duration, Number(finish.atk_scale), '真实', 'S.E.E.S. · 总攻击')] : [],
    shot: () => [
      { scale: p['attack@atk_scale'], weakerDefense: c.skill.code === 'S3' },
      ...(c.skill.code === 'S2' && health > 0 && health <= c.profile.attack * p['attack@kill_atk_scale']
        ? [{ scale: 0, flatRaw: health, type: '真实' as const, weight: p['attack@prob'], label: '塔纳托斯 · 处决期望' }] : []),
    ],
  }
}

export const clement: Rule = c => {
  const p = c.skill.params
  const t = talent(c, '1')
  const proc = { chance: Number(t?.prob_normal ?? 0), scale: Number(t?.t1_atk_scale ?? 1) }
  const duration = c.skill.duration > 0 ? c.skill.duration : 30
  const corrosion = { kind: 'corrosion' as const, basis: 'dealt' as const }
  if (c.skill.code === 'S2') return {
    pulses: c.target.airborne || !c.conditions.sixSpecial ? [] : intervals(duration - 3, 1).map(time => ({
      ...pulse(c, time + 3, p['attack@physical_atk_scale'], '物理', '放逐舱 · 漩涡'),
      proc, injury: { kind: 'corrosion', basis: 'flat', ratio: p['attack@water_element'] },
    })),
    shot: () => [{ scale: p['attack@aoe_atk_scale'], proc }],
  }
  return { duration, shot: () => [{ scale: p['attack@atk_scale'], proc,
    injury: { ...corrosion, ratio: p['attack@ep_damage_ratio'] } }],
    burstSegments: { kind: 'corrosion', count: p.audio_trigger_cnt, interval: 0.2, limit: p.trigger_time,
      segments: [
        { scale: p.s3_atk_scale, proc, label: '炮击 · 物理' },
        { scale: p.ep_damage_scale, type: '元素', label: '炮击 · 元素' },
      ] },
  }
}

export const phantasm: Rule = c => {
  const p = c.skill.params, t = talent(c, '1'), t2 = talent(c, '2')
  const duration = c.skill.duration > 0 ? c.skill.duration : 30
  const ratio = Number(t?.['attack@ep_damage_ratio'] ?? 0) * Number(trait(c)?.ep_damage_scale ?? 1)
  const injury = { kind: 'nervous' as const, basis: 'attack' as const, ratio }
  const incoming = c.conditions.sixIncomingInterval
  const pulses: TimelineHit[] = intervals(duration, incoming).map(time => ({
    ...pulse(c, time, 0, '元素', '神经干扰'), injury: { kind: 'nervous', basis: 'flat', ratio: Number(t2?.value ?? 0) },
  }))
  if (c.skill.code === 'S2' && c.conditions.sixSpecial && !c.target.airborne) {
    pulses.push(...intervals(p.buff_time, p.interval_damage).map(time => ({
      ...pulse(c, time, p.atk_scale, '法术', '本能的召唤'), injury: { ...injury, ratio: p.ep_damage_ratio_token },
    })))
  }
  return { duration, recovery: c.skill.code === 'S1', type: '法术', targetsAir: true, pulses,
    shot: (frame, index, charged) => c.skill.code === 'S1' && charged ? hits(p.atk_scale, p.times,
      { scale: p.atk_scale, injury: { ...injury, ratio: injury.ratio * p.ep_damage_scale } })
      : [{ scale: 1, injury },
        ...(c.skill.code === 'S3' && index === 0 ? intervals(duration - frame / c.fps, p.interval).map(delay => ({
          scale: 0, delay, type: '元素' as const, label: '迷狂牢笼 · 神经损伤', flatInjury: true,
          injury: { ...injury, ratio: p.ep_damage_ratio },
        })) : [])],
  }
}

export const haruka: Rule = c => {
  const p = c.skill.params, t = talent(c, '2')
  if (c.skill.code === 'S2') {
    const count = Math.min(c.conditions.sixContacts, 1 + p['attack@max_target_heal_add']
      + Number(trait(c)?.['attack@max_target_heal'] ?? 1) - 1)
    const ratio = Number(trait(c)?.heal_scale ?? 1)
    const extra = c.conditions.sixIncomingInterval > 0 && count ? intervals(c.skill.duration, c.conditions.sixIncomingInterval)
      .map(time => pulse(c, time, p.atk_scale_extra * Number(t?.heal_scale ?? 0), '法术', '浮泡破碎 · 溅射')) : []
    return { duration: c.conditions.sixSpecial ? 30 : c.skill.duration, type: '法术', targetsAir: true,
      ignoreSkillAttack: !c.conditions.sixSpecial, pulses: extra, shot: () => hits(p.atk_scale_extra * ratio, count),
    }
  }
  const duration = c.skill.duration, incoming = c.conditions.sixIncomingInterval
  const seconds = c.target.levitateImmune || !incoming ? [] : intervals(duration, Math.max(incoming, p.levitate_duration))
  return { noAttacks: true, pulses: seconds.flatMap(time => intervals(p.levitate_duration, p.interval)
    .map(delay => pulse(c, time + delay, p.atk_scale, '法术', '浮空 · 持续伤害'))) }
}

export const mantra: Rule = c => {
  const p = c.skill.params, t = talent(c, '1')
  const incoming = c.conditions.sixIncomingInterval
  const duration = c.skill.duration
  const casts = Math.min(p.max_trigger_cnt, 1 + c.conditions.sixContacts)
  const actions: { time: number; cast: boolean }[] = [
    ...Array.from({ length: casts }, (_, index) => ({ time: index * p.interval_projectile_trigger, cast: true })),
    ...intervals(duration, incoming).map(time => ({ time, cast: false })),
  ].sort((a, b) => a.time - b.time)
  let stacks = c.conditions.sixSpecial ? 2 : 0
  const pulses: TimelineHit[] = []
  for (const { time, cast } of actions) {
    if (cast) {
      if (stacks) pulses.push({ ...pulse(c, time, p.atk_scale, '元素', '麻痹 · 溢出'), weight: stacks })
      stacks = Math.min(2, stacks + p.per_active)
    } else if (stacks > 0) {
      pulses.push({ ...pulse(c, time, Number(t?.atk_scale ?? 0), '元素', '麻痹 · 触发期望'), weight: Math.min(1, stacks) })
      stacks = Math.max(0, stacks - (1 - Number(t?.prob ?? 0)))
    }
  }
  return { type: '法术', targetsAir: true, pulses }
}

export const talulah: Rule = c => {
  const p = c.skill.params, start = talent(c, '1')
  const interval = c.conditions.sixIncomingInterval
  const duration = 30
  const injury = { kind: 'burn' as const, basis: 'dealt' as const, ratio: Number(start?.ep_damage_ratio ?? c.profile.talulah?.burnRatio ?? 0) }
  const t = talent(c, '2')
  const burstStart = c.conditions.sixSpecial ? { kind: 'burn' as const, count: Math.floor(Number(t?.field_duration ?? 0)
      / Number(t?.field_interval ?? 1)), interval: Number(t?.field_interval ?? 0.3), limit: 20,
    segments: [{ scale: Number(t?.field_atk_scale ?? 0), type: '法术' as const, label: '足迹' }] } : undefined
  if (c.skill.code === 'S1') return { duration, type: '法术', recovery: true, burstSegments: burstStart,
    shot: (_frame, _index, charged) => [{ scale: charged ? p.atk_scale : 1, injury }],
  }
  const stacksAt = (time: number) => interval > 0 ? Math.max(0, Math.min(p.max_stack_cnt,
    Math.floor(time / interval) - Math.max(0, Math.floor((time - p.stack_duration) / interval)))) : 0
  const pulses = c.target.airborne ? [] : intervals(duration, interval).map(time => ({
    ...pulse(c, time, p.retaliate_atk_scale, '法术', '反击'), attackBonus: Math.max(0, stacksAt(time) - 1) * p.atk, injury,
  }))
  return { duration, type: '法术', ignoreSkillAttack: true, pulses, burstSegments: burstStart,
    shot: frame => [{ scale: 1, attackBonus: stacksAt(frame / c.fps) * p.atk, injury }],
  }
}

export const titi: Rule = c => {
  const { skill, conditions, target, fps } = c, p = skill.params
  const t = talent(c, '1'), t2 = talent(c, '2')
  const damage = Number(t?.damage_atk_scale ?? 0)
  const stationary = Number(t?.extra_atk_scale ?? 0)
  const chance = Number(p['attack@prob'] ?? 0)
  const speed = c.conditions.sixSelfHp > 100 * Number(t2?.hp_ratio ?? 0.5) ? Number(t2?.attack_speed ?? 0) : 0
  const enters: number[] = []
  let sleepsUntil = 0
  const canSleep = !target.sleepImmune
  if (skill.code === 'S2') return { noAttacks: true,
    pulses: !canSleep || conditions.sixSpecial === false ? [] : intervals(skill.duration, 1)
      .map(time => pulse(c, time, damage * p.talent_scale, '法术', '织梦 · 睡眠伤害')),
  }
  const p3 = skill.code === 'S3'
  return { type: '法术', targetsAir: true, attackSpeed: speed,
    shot: frame => {
      const time = frame / fps
      if (canSleep && (p3 ? time >= sleepsUntil : true)) {
        enters.push(time)
        if (p3) sleepsUntil = time + p['attack@sleep']
      }
      const sleeping = p3 ? (time < sleepsUntil ? 1 : 0)
        : 1 - (1 - chance) ** enters.filter(at => time - at < p['attack@sleep']).length
      return [{ scale: 1 }, { scale: stationary, weight: conditions.sixSpecial ? 1 : sleeping, label: '织梦 · 附伤' }]
    },
    afterAttacks: () => {
      const hits = intervals(skill.duration, 1).map(time => {
        const count = enters.filter(enter => time >= enter && time < enter + p['attack@sleep']).length
        const weight = p3 ? Math.min(1, count) : 1 - (1 - chance) ** count
        return { ...pulse(c, time, damage, '法术', '织梦 · 睡眠伤害'), weight }
      })
      if (p3) hits.push(...enters.filter(enter => enter + p['attack@sleep'] <= skill.duration).map(enter => ({
        ...pulse(c, enter + p['attack@sleep'], p.max_atk_scale, '法术', '醒梦 · 终结伤害'), weight: 1,
      })))
      return hits
    },
  }
}

export const floatCaster: Rule = c => {
  const p = c.skill.params, t = talent(c, '1')
  const module = trait(c), count = 1 + p['attack@cnt']
  const interval = c.skill.duration > 0 ? c.skill.duration : 30
  const ramp = Number(module?.delta_atk_scale ?? 0.15)
  const initial = Number(module?.init_atk_scale ?? 0.2)
  const max = Number(module?.max_atk_scale ?? 1.1)
  const cap = Number(t?.['attack@max_stack_cnt'] ?? 40)
  let probabilities = [1]
  return { duration: interval, type: '法术', targetsAir: true,
    resistanceIgnore: Number(talent(c, '2')?.magic_resist_penetrate_fixed ?? 0),
    shot: () => {
      let regular = 0, exploded = 0
      const attackVariants = c.target.kind === 'boss' ? new Map<number, number>() : undefined
      const next = Array.from({ length: Math.min(cap + 1, probabilities.length + 1) }, () => 0)
      for (const [step, weight] of probabilities.entries()) {
        const chance = Math.min(1, Number(t?.['attack@prob'] ?? 0) * (step + 1))
        exploded += weight * chance
        const scale = Math.min(max, initial + ramp * step)
        regular += weight * scale
        if (attackVariants && weight) attackVariants.set(scale, (attackVariants.get(scale) ?? 0) + weight)
        next[0] += weight * chance
        next[Math.min(cap, step + 1)] += weight * (1 - chance)
      }
      probabilities = next
      return [
        ...(c.skill.code === 'S3' ? [] : hits(1)),
        { scale: regular, weight: count, label: '浮游单元 · 期望',
          attackVariants: attackVariants && Array.from(attackVariants, ([scale, chance]) => ({ scale, chance })) },
        { scale: Number(t?.['attack@atk_scale_2'] ?? 0), weight: exploded * count, label: '浮游单元 · 自爆期望' },
      ]
    },
  }
}
