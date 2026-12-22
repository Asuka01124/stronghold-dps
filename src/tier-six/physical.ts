import { hits, talent, trait, pulse, intervals, distanceScale, type Attack, type Rule } from './shared'
import type { TimelineHit } from '../skill-timeline'

export const gavial: Rule = c => {
  const member = talent(c, '1')
  const blockedScale = c.conditions.sixBlocked ? Number(trait(c)?.atk_scale ?? 1) : 1
  const vulnerability = c.conditions.sixBlocked ? Number(talent(c, '20')?.damage_scale ?? 1) : 1
  return { attackBonus: Number(member?.atk ?? 0), shot: () => [{ scale: blockedScale, damageMultiplier: vulnerability }] }
}

export const siegeSniper: Rule = c => {
  const p = c.skill.params
  const armor = talent(c, '1'), field = talent(c, '10_root')
  const heavy = (c.target.weight ?? 0) >= Number(armor?.value ?? Infinity)
  const defenseIgnore = heavy ? Number(armor?.def_penetrate ?? 0) : 0
  const scale = heavy ? Number(talent(c, '10')?.atk_scale ?? 1) : 1
  const damageMultiplier = distanceScale(c)
  const extra = heavy ? Number(talent(c, '11')?.extra_atk_scale ?? 0) : 0
  const attacks: Attack[] = [{ scale, defenseIgnore, damageMultiplier }]
  if (extra) attacks.push({ scale: extra, defenseIgnore, damageMultiplier, label: '重型目标附伤' })
  const attackBonus = Number(talent(c, '2')?.atk ?? 0) + Number(field?.init_atk ?? 0)
  if (c.skill.code !== 'S3') return { targetsAir: true, attackBonus, shot: () => attacks }
  return { noAttacks: true, attackBonus,
    pulses: intervals(p.hit_duration || c.skill.duration, p.hit_interval).flatMap(time => attacks.map(hit => ({
      ...pulse(c, time, hit.scale, '物理', hit.label), damageMultiplier, defenseIgnore,
    }))),
  }
}

export const bagpipe: Rule = c => {
  const { skill, hp } = c
  const t = talent(c, '1'), hpTrait = trait(c), sp = talent(c, '2')
  const attack = Number(hpTrait?.hp_ratio ?? 0) > hp / 100 ? Number(hpTrait?.atk_scale ?? 1) : 1
  const proc = { chance: Number(t?.prob ?? 0), scale: Number(t?.atk_scale ?? 1) }
  return { recovery: skill.code === 'S2', initialSp: Number(sp?.sp ?? 0) + Number(sp?.['bpipe_e_2[locate].sp'] ?? 0),
    shot: (_frame, _index, charged) => {
      const count = skill.code === 'S3' ? 3 : charged ? 2 : 1
      const scale = attack * (charged && skill.code === 'S2' ? skill.params.atk_scale : 1)
      return hits(scale, count, { scale, proc })
    },
  }
}

export const horn: Rule = c => {
  const { skill, conditions } = c, p = skill.params
  const moduleScale = conditions.sixBlocked ? Number(trait(c)?.atk_scale ?? 1) : 1
  const attackSpeed = (conditions.sixBlocked ? 0 : Number(talent(c, '10_root')?.attack_speed ?? 0))
    + Number(talent(c, '11_root')?.['horn_e_003_t[attr].attack_speed'] ?? 0)
  const stats = { attackBonus: Number(talent(c, '2')?.atk ?? 0), attackSpeed }
  if (skill.code === 'S1') return { ...stats, recovery: true,
    shot: (_frame, _index, charged) => hits(moduleScale * (charged ? p.atk_scale : 1)) }
  if (skill.code === 'S2') return { ...stats, ammo: p['attack@s2.trigger_time'],
    shot: (_frame, index) => index >= Math.ceil(p['attack@s2.trigger_time'] / 2)
      ? [{ scale: moduleScale * p['attack@s2.atk_scale'] }, { type: '法术', label: '过载 · 法术附伤', scale: p['attack@s2.magic_atk_scale'] }]
      : hits(moduleScale * p['attack@s2.atk_scale']),
  }
  return { ...stats, shot: frame => [{ scale: moduleScale,
    attackBonus: frame >= (skill.duration - p['horn_s_3[overload_start].damage_duration']) * c.fps ? p['horn_s_3[overload_start].atk'] - p.atk : 0,
  }] }
}

export const lessing: Rule = c => {
  const { conditions, skill } = c
  const strike = Number(trait(c)?.atk_scale ?? 1)
  const defenseIgnore = conditions.sixBlocked ? Number(talent(c, '10_root')?.def_penetrate ?? 0) : 0
  const retaliates = conditions.sixIncomingInterval > 0
  const counter = talent(c, '2')
  const attackBonus = retaliates ? Number(counter?.atk ?? 0) : 0
  return { recovery: skill.code === 'S1', shot: (frame, _index, charged) => {
    const seconds = frame / c.fps
    const interval = conditions.sixIncomingInterval
    const activeBonus = interval > 0 && seconds >= interval
      && seconds % interval <= Number(counter?.duration ?? counter?.add_atk_duration ?? 15) ? attackBonus : 0
    const boost = charged && skill.code === 'S1' ? skill.params.atk_scale
      : skill.code === 'S3' && conditions.sixBlocked ? skill.params['lessng_s3[atk_scale].atk_scale'] : 1
    return hits(boost * (conditions.sixBlocked ? strike : 1), skill.code === 'S2' ? 2 : 1,
      { scale: boost * (conditions.sixBlocked ? strike : 1), defenseIgnore, attackBonus: activeBonus })
  } }
}

export const crownslayer: Rule = c => {
  const { target, skill, conditions } = c, p = skill.params
  const attackBonus = Number(trait(c)?.atk ?? 0)
  const talentScale = !target.airborne ? Number(talent(c, 't2')?.damage_scale ?? 1) : 1
  const duration = skill.code === 'S2' ? p.duration : skill.duration
  const shots: TimelineHit[] = []
  if (!target.airborne) {
    if (skill.code === 'S2') shots.push({ ...pulse(c, duration, p['attack@atk_scale_s2'], '物理'), damageMultiplier: talentScale })
    if (skill.code === 'S3') {
      const times = intervals(duration - p['attack@hit_interval'] * (p['attack@times'] - 1), Math.max(p['attack@s3_cd'], p.mark_duration))
      for (const time of [p['attack@s3_cd'], ...times.map(time => time + p['attack@s3_cd'])]) {
        for (let hit = 0; hit < p['attack@times']; hit++) {
          const at = time + hit * p['attack@hit_interval']
          if (at <= duration) shots.push({ ...pulse(c, at, p['attack@atk_scale_s3'], '物理'), damageMultiplier: talentScale })
        }
      }
    }
  }
  return { duration, attackBonus, noAttacks: skill.code !== 'S1', pulses: shots,
    shot: frame => [{ scale: 1, damageMultiplier: !conditions.sixIncomingInterval || frame < conditions.sixIncomingInterval * c.fps ? talentScale : 1 }] }
}

export const hoshiguma: Rule = c => {
  const incoming = c.conditions.sixIncomingInterval
  const duration = c.skill.duration > 0 ? c.skill.duration : 30
  const t = talent(c, '1')
  const bonusAt = (seconds: number, scale: number) => {
    if (!incoming || !t?.atk) return {}
    const events = Math.floor(seconds / incoming) - Math.max(0, Math.floor((seconds - Number(t.duration)) / incoming))
    const chance = 1 - (1 - Number(t.prob ?? 0)) ** events
    if (c.target.kind !== 'boss') return { attackBonus: Number(t.atk) * chance }
    return { attackVariants: [{ scale, chance: 1 - chance }, { scale, chance, attackBonus: Number(t.atk) }] }
  }
  return { duration, shot: frame => [{ scale: 1, ...bonusAt(frame / c.fps, 1) }],
    pulses: c.skill.code === 'S2' ? intervals(duration, incoming).map(time => ({
      ...pulse(c, time, c.skill.params.atk_scale, '物理', '荆棘 · 反伤'), ...bonusAt(time, c.skill.params.atk_scale),
    })) : [],
  }
}

export const chen2: Rule = c => {
  const { skill, conditions, target } = c, p = skill.params
  const heavy = skill.code === 'S3'
  const t = talent(c, '1')
  const water = talent(c, '2')
  const ammo = skill.code === 'S2' && conditions.sixSpecial ? p['attack@another_trigger_time'] : p['attack@trigger_time']
  const scale = skill.code !== 'S2' || conditions.sixBlocked ? Number(trait(c)?.atk_scale ?? 1.5) : 1
  const attackSpeed = conditions.sixCompanion ? Number(water?.['chen2_t_2[map].attack_speed'] ?? 0)
    + (water?.['chen2_t_2[map].atk'] ? 0 : Number(water?.['chen2_t_2[common].attack_speed'] ?? 0))
    : Number(water?.['chen2_t_2[common].attack_speed'] ?? 0)
  const attackBonus = Number(water?.[conditions.sixCompanion ? 'chen2_t_2[map].atk' : 'chen2_t_2[common].atk'] ?? 0)
  return { targetsAir: true, ammo: ammo / (heavy ? 2 : 1), attackBonus, attackSpeed,
    ammoSave: Number(t?.['e_spareshot_chen.prob'] ?? t?.['spareshot_chen.prob'] ?? 0),
    shot: (_frame, index) => hits(scale, heavy ? 2 : 1, {
      scale, fixedDefenseIgnore: index && !target.airborne ? -Number(p['attack@def'] ?? 0) : 0,
    }),
  }
}

export const typhon: Rule = c => {
  const { skill, fps } = c, p = skill.params
  const armor = talent(c, '1'), heavy = talent(c, '10'), focus = talent(c, '2')
  const count = skill.code === 'S3' ? p['attack@s3_max_hit_num'] : skill.code === 'S2' ? 2 : 1
  const scale = skill.code === 'S3' ? p['attack@s3_atk_scale'] : 1
  const damageMultiplier = distanceScale(c)
  let last = -Infinity
  let stacks = 0
  return { targetsAir: true, ammo: p['attack@s3_trigger_time'],
    duration: skill.code === 'S2' && c.conditions.sixSpecial ? 30 : undefined,
    shot: (frame, index) => {
      if (frame - last >= Number(armor?.duration ?? 0) * fps) stacks = 0
      last = frame
      stacks = Math.min(stacks + 1, Number(armor?.max_stack_cnt ?? 0))
      const defenseIgnore = stacks * Number(armor?.def_penetrate ?? 0)
      const heavyScale = (c.target.weight ?? 0) >= Number(heavy?.value ?? Infinity) ? Number(heavy?.atk_scale ?? 1) : 1
      return Array.from({ length: count }, (_, hit) => ({
        defenseIgnore, damageMultiplier, scale: scale * heavyScale
          * (index * count + hit < Number(focus?.max_stack_cnt ?? 1) ? Number(focus?.atk_scale ?? 1) : 1),
      }))
    },
  }
}

export const shwarz: Rule = c => {
  const { skill, conditions } = c, p = skill.params
  const critical = talent(c, '1')
  const attackBonus = conditions.sixCompanion ? Number(talent(c, '2')?.atk ?? 0) : 0
  const traitScale = Number(trait(c)?.atk_scale ?? 1)
  const scale = traitScale * (conditions.sixCompanion ? Number(talent(c, '10')?.atk_scale ?? 1) : 1)
  let regularHits: { time: number; chance: number }[] = []
  return { targetsAir: true, attackBonus, recovery: skill.code === 'S1',
    shot: (frame, _index, charged) => {
      const chance = charged ? p['talent@prob'] : Number(critical?.prob ?? 0)
      const raw = scale * (charged && skill.code === 'S1' ? p.atk_scale : 1)
      const at = frame / c.fps
      regularHits = regularHits.filter(previous => at - previous.time < Number(critical?.defdown_duration ?? 0))
      const present = 1 - regularHits.reduce((miss, previous) => miss * (1 - previous.chance), 1)
      regularHits.push({ time: at, chance })
      const ignore = -Number(critical?.def ?? 0)
      return [
        { scale: raw * Number(critical?.atk_scale ?? 1), weight: chance,
          fixedDefenseIgnore: c.target.defense * ignore, label: '破甲箭头 · 期望' },
        { scale: raw, weight: (1 - chance) * present, fixedDefenseIgnore: c.target.defense * ignore, label: '破甲期间 · 期望' },
        { scale: raw, weight: (1 - chance) * (1 - present) },
      ]
    },
  }
}

export const vanguard: Rule = c => {
  const { skill } = c, p = skill.params
  const attackBonus = Number(talent(c, '1')?.atk ?? 0) + Number(talent(c, '10')?.atk ?? 0) + Number(trait(c)?.atk ?? 0)
  const sameHp = c.hp < Number(p['attack@hp_ratio'] ?? 0) * 100
  const modifier = talent(c, '10')
  const scale = c.hp < Number(modifier?.hp_ratio ?? 0) * 100 ? Number(modifier?.damage_scale ?? 1) : 1
  if (skill.id === 'skchr_saga_2') return { duration: 1, noAttacks: true, attackBonus,
    pulses: c.target.airborne ? [] : [{ ...pulse(c, 0.4, p.atk_scale, '物理'), damageMultiplier: scale }] }
  if (skill.code === 'S1') return { duration: 30, attackBonus, shot: () => [{ scale: 1, damageMultiplier: scale }] }
  return { attackBonus, recovery: skill.code === 'S2',
    shot: (_frame, _index, charged) => hits(charged ? p['attack@atk_scale'] ?? p.atk_scale ?? 1 : 1, sameHp ? 2 : 1,
      { scale: charged ? p['attack@atk_scale'] ?? p.atk_scale ?? 1 : 1, damageMultiplier: scale }),
  }
}

export const mudrock: Rule = c => {
  const attackBonus = Number(trait(c)?.atk ?? 0)
  const incoming = c.conditions.sixIncomingInterval
  const periodicSp = incoming > 0 ? { frames: Math.round(incoming * c.fps), amount: c.skill.spIncrement ?? 1 } : undefined
  return { attackBonus, recovery: c.skill.code === 'S2', periodicSp, start: c.skill.params.sleep,
    shot: (_frame, _index, charged) => hits(c.skill.code === 'S2' && charged ? c.skill.params.atk_scale : 1),
  }
}

export const ines: Rule = c => {
  const p = c.skill.params
  const steal = Number(talent(c, '1')?.steal_atk ?? 0)
  const initial = c.skill.code === 'S3' && !c.target.airborne ? [pulse(c, 0, p.atk_scale, '物理', '影哨 · 回收')] : []
  return { recovery: c.skill.code === 'S1', targetsAir: c.skill.code === 'S2',
    speedAt: c.skill.code === 'S2' ? index => Math.min(p['attack@steal_atk_speed_max'], index * p['attack@steal_atk_speed']) : undefined,
    pulses: initial, refreshLabels: ['暗袭 · 持续伤害'],
    shot: (_frame, index, charged) => {
      const extra = index > 0 || initial.length ? 1 : 0
      const attack: Attack = { scale: 1, flatRaw: extra * steal }
      return c.skill.code === 'S1' && charged ? [attack, ...intervals(p.bleed_duration, 1).map(delay => ({
        delay, scale: p.bleed_atk_scale, flatRaw: extra * steal * p.bleed_atk_scale, type: '法术' as const, label: '暗袭 · 持续伤害',
      }))] : [attack]
    },
  }
}

export const ela: Rule = c => {
  const p = c.skill.params, t = talent(c, '2')
  const mineTime = c.skill.code === 'S3' ? Number(p['weak[limit]']) : Number(p.duration ?? p.stun)
  const mineCount = Math.min(Number(talent(c, '1')?.cnt ?? 0), c.conditions.sixContacts)
  const scale = Number(t?.atk_scale ?? 1)
  return { targetsAir: true, ammo: p['attack@trigger_time'],
    shot: frame => {
      const active = !c.target.airborne && frame < mineCount * mineTime * c.fps
      return [{ scale: 1, fixedDefenseIgnore: p.def_penetrate_fixed,
        ...(active && c.skill.code === 'S3' ? c.tier === 5 ? { targetFragility: p.damage_scale - 1 }
          : { damageMultiplier: p.damage_scale } : {}),
        proc: { chance: active ? 1 : Number(t?.prob ?? 0), scale } }]
    },
  }
}

export const ash: Rule = c => {
  const p = c.skill.params
  const t = talent(c, '1')
  const attackSpeed = Number(talent(c, '10')?.attack_speed ?? 0)
  const scale = Number(trait(c)?.atk_scale ?? 1.0)
  if (c.skill.code === 'S3') {
    const explosion = c.conditions.sixSpecial ? p.hitwall_scale : p.not_hitwall_scale
    return { duration: 1, noAttacks: true, pulses: c.target.airborne ? [] : [
      pulse(c, 0.4, p.atk_scale * scale, '物理', '破墙弹 · 穿行'),
      pulse(c, 0.8, explosion * scale, '物理', '破墙弹 · 爆炸'),
    ] }
  }
  return { attackSpeed, targetsAir: true, ammo: c.skill.code === 'S2' ? 31 : undefined, shot: frame => {
    const stunned = c.conditions.sixSpecial && frame < Number(t?.stun ?? 0) * c.fps
    const factor = scale * (c.skill.code === 'S2' && stunned ? p['ash_s_2[atk_scale].atk_scale'] : 1)
    return hits(factor, p['attack@times'] ?? 1, { scale: factor, damageMultiplier: stunned ? Number(t?.damage_scale ?? 1) : 1 })
  } }
}

export const zuole: Rule = c => {
  const p = c.skill.params
  const t = talent(c, '1'), luck = talent(c, '2')
  const hp = c.conditions.sixSelfHp / 100 * (c.skill.code === 'S2' ? 1 - p.hp_ratio : 1)
  const ratio = Math.min(1, (1 - hp) / (1 - Number(t?.min_hp_ratio ?? 0.3)))
  const scale = hp <= Number(trait(c)?.hp_ratio ?? 0) ? Number(luck?.atk_scale ?? 1) : 1
  const attackSpeed = ratio * Number(t?.min_attack_speed ?? 0)
  if (c.skill.code === 'S3') return { noAttacks: true, duration: 2, attackSpeed,
    pulses: c.target.airborne ? [] : Array.from({ length: p.times }, (_, i) =>
      pulse(c, (i + 1) * 0.25, scale * p.atk_scale * (i === p.times - 1 ? p.last_atk_bonus : 1), '物理')),
  }
  return { attackSpeed, recovery: c.skill.code === 'S1', naturalSp: ratio * Number(t?.min_sp_recovery_per_sec ?? 0),
    attackSp: Number(luck?.sp ?? 0) * Number((hp < Number(luck?.hp_ratio) ? luck?.prob_2 : luck?.prob_1) ?? 0),
    shot: (_frame, _index, charged) => hits(charged && c.skill.code === 'S1' ? p.atk_scale * scale : scale,
      charged && c.skill.code === 'S1' ? hp < p.hp_ratio_tripple ? 3 : hp < p.hp_ratio_double ? 2 : 1 : 1),
  }
}

export const dorothy: Rule = c => {
  const p = c.skill.params
  const traps = talent(c, '1'), t = talent(c, '2')
  const count = c.target.airborne ? 0 : Math.min(Number(traps?.cnt ?? 0), c.conditions.sixContacts)
  const every = c.skill.code === 'S3' ? p.interval : 2
  const shots = Array.from({ length: count }, (_, index) => {
    const frame = index * every
    return { ...pulse(c, frame, p.atk_scale, c.skill.code === 'S3' ? '法术' : '物理', '共振装置'),
      attackBonus: Math.min(index, Number(t?.max_stack_cnt ?? 0)) * Number(t?.atk ?? 0),
      proc: { chance: Number(trait(c)?.prob ?? 0), scale: Number(trait(c)?.atk_scale ?? 1) },
    }
  })
  return { targetsAir: true, pulses: shots, shot: frame => {
    const elapsed = frame / c.fps
    const activeTraps = Math.min(count, Math.floor(elapsed / every) + 1)
    const reduced = c.skill.code === 'S1' && activeTraps && elapsed - (activeTraps - 1) * every < p.duration
    return [{ scale: 1, attackBonus: Math.min(activeTraps, Number(t?.max_stack_cnt ?? 0)) * Number(t?.atk ?? 0),
      fixedDefenseIgnore: reduced ? -p.def * c.target.defense : 0 }]
  } }
}

export const executor: Rule = c => {
  const p = c.skill.params
  const t = talent(c, '1'), trainer = talent(c, '2')
  const ammo = p['attack@trigger_time']
  const double = Number(t?.prob ?? 0) + ammo * Number(t?.prob_add ?? 0)
  const bonus = c.conditions.sixCompanion ? Number(trainer?.atk ?? 0) : 0
  const replenishment = c.skill.code === 'S2' && c.conditions.sixIncomingInterval > 0
    ? Math.min(0.75, c.profile.interval / c.conditions.sixIncomingInterval * p.prob * p.recover_cnt) : 0
  return { ammo, ammoSave: replenishment, attackBonus: bonus, shot: (_frame, index) => {
    const attackBonus = Math.min(index, p['attack@max_stack_cnt'] ?? 0) * (p['attack@atk'] ?? 0)
    const ignore = (p.def_penetrate_fixed ?? 0)
    const attacks: Attack[] = [{ scale: 1, attackBonus, fixedDefenseIgnore: ignore },
      { scale: 1, attackBonus, weight: Math.min(1, double), fixedDefenseIgnore: ignore + Number(t?.def_penetrate_fixed ?? 0), label: '追加射击 · 期望' }]
    if (index === ammo - 1 && c.skill.code === 'S3') attacks.push({
      scale: p['attack@final_atk_scale'], attackBonus, label: '圣约决裁 · 最后一击',
    })
    return attacks
  } }
}

export const thumpy: Rule = c => {
  const { skill, conditions, target } = c, p = skill.params
  const t = talent(c, '2')
  const ground = !target.airborne
  const added = Number(t?.atk ?? 0) * Math.min(conditions.sixContacts, Number(t?.max_stack_cnt ?? 0))
  const pulses = !ground || !conditions.sixSpecial ? [] : intervals(skill.duration, p.interval)
    .map(time => ({ ...pulse(c, time, p.atk_scale, '物理', skill.code === 'S2' ? '强力胶' : '便携传送带'), flatRaw: added * p.atk_scale }))
  return { pulses, shot: () => [{ scale: 1, flatRaw: added }] }
}

export const marchDefender: Rule = c => {
  const p = c.skill.params
  const t = talent(c, '2')
  const health = c.conditions.sixSelfHp / 100
  const floor = Number(t?.min_hp_ratio ?? 0.3)
  const bonus = (Number(t?.min_atk ?? 0) - Number(t?.max_atk ?? 0)) * Math.min(1, (1 - health) / (1 - floor))
  const interval = c.conditions.sixIncomingInterval
  const natural = c.skill.duration > 0 ? c.skill.duration : 30
  const duration = c.skill.code === 'S3' && c.conditions.sixSpecial ? natural + p.before_dead_duration : natural
  const blockScale = c.conditions.sixBlocked ? 1 + Number(trait(c)?.atk_scale ?? 0) : 1
  const pulses = c.skill.code === 'S1' && !c.target.airborne ? intervals(duration, interval)
    .map(time => pulse(c, time, p.atk_scale, '法术', '饿刃 · 反击')) : []
  return { duration, attackBonus: bonus + Number(t?.atk ?? 0), recovery: c.skill.code === 'S2', pulses,
    shot: (frame, _index, charged) => {
      if (c.skill.code === 'S2' && charged) return [
        ...hits(blockScale * p['attack@atk_scale'], 3),
        ...Array.from({ length: c.conditions.sixContacts }, (_, index) => ({
          scale: p.shield_atk_scale, delay: index * p.interval, type: '法术' as const, label: '盾牌 · 碰撞',
        })),
      ]
      return hits(blockScale, c.skill.code === 'S3' ? frame / c.fps > natural ? 4 : 2 : 1)
    },
  }
}

export const narantuya: Rule = c => {
  const p = c.skill.params, t = talent(c, '1')
  const duration = c.skill.duration > 0 ? c.skill.duration : 30
  const attacks = c.skill.code === 'S3' ? p.cnt : 1
  const scale = Number(trait(c)?.atk_scale ?? 1) * Number(talent(c, '10')?.atk_scale ?? 1)
  let count = 0
  const segment = (hitScale: number, delay = 0): Attack => {
    const flatRaw = Math.min(count * Number(t?.['attack@steal_atk'] ?? 0), Number(t?.['attack@steal_atk_max'] ?? 0)) * hitScale
    const fixedDefenseIgnore = Math.min(count * Number(t?.['attack@steal_def'] ?? 0), Number(t?.['attack@steal_def_max'] ?? 0))
    count++
    return { scale: hitScale * scale, flatRaw: flatRaw * scale, fixedDefenseIgnore, delay }
  }
  return { duration, targetsAir: true, shot: () => [
    ...Array.from({ length: attacks }, () => segment(p['attack@atk_scale'])),
    ...(c.skill.code === 'S2' && c.conditions.sixSpecial ? [segment(p['attack@atk_scale_comeback'], p['attack@move_ahead_time'])] : []),
    ...(c.skill.code === 'S3' && c.conditions.sixSpecial ? [segment(p.atk_scale_aoe, 0.5)] : []),
  ] }
}

export const mixer: Rule = c => {
  const p = c.skill.params, t = talent(c, '1')
  const incoming = c.conditions.sixIncomingInterval
  const count = p['attack@trigger_time'] ?? 0
  const attackBonus = Number(talent(c, '21_root')?.atk ?? 0)
  if (c.skill.code === 'S3') {
    const seconds = Math.max(incoming, (c.profile.interval + p.base_attack_time) * 0.3)
    const pulses = incoming <= 0 || c.target.airborne ? [] : intervals(count * seconds, seconds)
      .map(time => pulse(c, time, 1, '物理', '信仰威仪 · 反击'))
    return { duration: pulses.length ? count * seconds : 30, attackBonus, noAttacks: true, pulses }
  }
  const recovery = c.skill.code === 'S1'
  const periodicSp = recovery && incoming > 0 ? { frames: Math.round(incoming * c.fps), amount: c.skill.spIncrement ?? 1 } : undefined
  return { attackBonus, ammo: count, recovery, periodicSp,
    speedAt: index => Math.min(index, Number(t?.max_stack_cnt ?? 0)) * Number(t?.attack_speed ?? 0),
    shot: (_frame, _index, charged) => recovery && charged ? hits(p.atk_scale, 3) : hits(1),
  }
}

export const aak: Rule = c => {
  const t = talent(c, '1')
  const proc = { chance: Number(t?.prob ?? 0), scale: Number(t?.atk_scale ?? 1) }
  return { targetsAir: true, shot: () => [{ scale: 1, proc }] }
}

export const originalChen: Rule = c => {
  const p = c.skill.params, t = talent(c, '1')
  const attackBonus = Number(t?.atk ?? 0)
  const attackSpeed = Number(t?.attack_speed ?? 0) + (c.tier === 5 && c.conditions.sixBlocked ? 0 : Number(trait(c)?.attack_speed ?? 0))
  if (c.skill.code === 'S2') return { noAttacks: true, attackBonus, attackSpeed,
    pulses: c.target.airborne ? [] : Array.from({ length: 10 }, (_, index) => pulse(c, (index + 1) * 0.45, p.atk_scale, '法术')) }
  if (c.skill.code === 'S3') return { type: '法术', attackBonus, attackSpeed, shot: () => hits(p['attack@atk_scale'], 3),
    pulses: c.target.airborne ? [] : [{ ...pulse(c, 0.45, p.projectile_min_atk_scale, '法术', '剑气'), hpRawRatio: p.hp_ratio }],
  }
  return { attackBonus, attackSpeed, shot: () => hits(1, 2, { scale: 1, weakerDefense: true }) }
}

export const claw: Rule = c => {
  const p = c.skill.params, t = talent(c, '1')
  const p1 = Number(t?.prob ?? 0)
  const multiplier = Number(trait(c)?.damage_scale ?? 1), penetration = Number(trait(c)?.def_penetrate_fixed ?? 0)
  const attackBonus = Number(talent(c, '2')?.atk ?? 0)
  const pierce = c.target.trembleImmune ? 0 : Number(talent(c, '2')?.def_penetrate ?? 0)
  const hitsAt: number[] = []
  return { recovery: true, attackBonus, shot: (frame, _index, charged) => {
    const count = 2
    const scale = charged ? p.atk_scale_s1 : 1
    const travel = Number(t?.not_combat ?? 0) * c.fps
    const parts: Attack[] = []
    for (let i = 0; i < count; i++) {
      const previous = hitsAt.filter(time => frame - time < travel).length
      const trembled = 1 - (1 - p1) ** previous
      parts.push(
        { scale: scale * Number(t?.atk_scale ?? 1), weight: p1, defenseIgnore: pierce,
          fixedDefenseIgnore: penetration, damageMultiplier: multiplier, label: '战栗 · 暴击期望' },
        { scale, weight: (1 - p1) * trembled, defenseIgnore: pierce, fixedDefenseIgnore: penetration, damageMultiplier: multiplier },
        { scale, weight: (1 - p1) * (1 - trembled), fixedDefenseIgnore: penetration, damageMultiplier: multiplier },
      )
      hitsAt.push(frame)
    }
    return parts
  } }
}

export const artillery: Rule = c => {
  const p = c.skill.params
  const t = talent(c, '1'), cadence = talent(c, '2')
  const health = c.conditions.sixSelfHp / 100
  const attackBonus = health > Number(t?.['phenxi_t_1[peak_2].peak_performance.hp_ratio'] ?? 0.8)
    ? Number(t?.['phenxi_t_1[peak_2].peak_performance.atk'] ?? 0)
    : health > Number(t?.['phenxi_t_1[peak_1].peak_performance.hp_ratio'] ?? 0.5)
      ? Number(t?.['phenxi_t_1[peak_1].peak_performance.atk'] ?? 0) : 0
  const scale = Number(trait(c)?.atk_scale ?? 1)
  const fixedDefenseIgnore = Number(trait(c)?.def_penetrate_fixed ?? 0)
  const attackSpeed = Number(cadence?.['phenxi_e_t_2[in_skill].attack_speed'] ?? 0)
  if (c.skill.code === 'S2') {
    const shots = c.target.airborne ? [] : [
      ...Array.from({ length: c.conditions.sixContacts }, (_, index) => ({ ...pulse(c, 0.45 + index * 0.25, p.atk_scale_2 * scale, '物理', '灼痕'), fixedDefenseIgnore })),
      ...(c.conditions.sixSpecial ? [{ ...pulse(c, 0.65, p.atk_scale * scale, '物理', '灼痕弹 · 爆炸'), fixedDefenseIgnore }] : []),
    ]
    return { duration: Math.max(1, ...shots.map(hit => hit.frame / c.fps + 0.25)), attackBonus, noAttacks: true, pulses: shots }
  }
  return { attackBonus, attackSpeed, shot: () => [{ scale: scale * (c.skill.code === 'S3'
    ? c.conditions.sixSpecial ? p['attack@atk_scale'] : p['attack@atk_scale_2'] : 1), fixedDefenseIgnore }] }
}

export const yato: Rule = c => {
  const p = c.skill.params, t = talent(c, '1')
  const attackBonus = Number(talent(c, '2')?.atk ?? 0) + Number(talent(c, '2')?.['yato2_e_002[atk].atk'] ?? 0) + Number(trait(c)?.atk ?? 0)
  const normal = Number(t?.['attack@atk_scale_1'] ?? 0)
  if (c.skill.code === 'S2' || c.skill.code === 'S3') {
    const s2 = c.skill.code === 'S2'
    const count = s2 ? 16 : Math.max(1, Math.min(20, c.conditions.sixContacts || 1))
    const interval = s2 ? 0.15 : p.dist_interval
    const limit = s2 ? 2.8 : 0.4 + count * interval
    return { duration: limit, noAttacks: true, attackBonus, pulses: s2 && c.target.airborne ? [] :
      Array.from({ length: count }, (_, index) => {
        const at = 0.25 + index * interval
        return [pulse(c, at, p.atk_scale, '物理'), pulse(c, at, s2 ? p.talent_scale * normal : normal, '法术', '双雷剑麒麟')]
      }).flat(),
    }
  }
  return { attackBonus, shot: (_frame, index) => Array.from({ length: index % 3 === 2 ? 6 : 2 },
    () => [{ scale: 1 }, { scale: normal, type: '法术' as const, label: '双雷剑麒麟' }]).flat() }
}

export const leizi: Rule = c => {
  const p = c.skill.params, t = talent(c, '1'), s2 = c.skill.code === 'S2'
  const module = talent(c, '10_root')
  const duration = c.skill.code === 'S1' ? 1 : c.skill.duration
  const initial = Number(module?.init_atk ?? 0)
  const openingSeconds = c.conditions.sixSpecial ? Math.max(c.fieldSeconds, (2 - initial) * 20) : c.fieldSeconds
  const charge = Math.min(2, initial + openingSeconds / 20)
  // 静止地面目标按每道电流在起点命中一次估算。手动追加的命中按四向均分。
  const contacts = c.skill.code === 'S3' && !c.target.airborne ? Math.min(24, c.conditions.sixContacts || 4) : 0
  const currents = Array.from({ length: contacts }, (_, index) => ({
    scale: p['attack@atk_scale_current'], type: '法术' as const, label: '电流',
    delay: index % 4 * 0.28 + Math.floor(index / 4) * 0.6,
  }))
  const interval = Number(t?.interval ?? 1)
  const lightning = Number(t?.atk_scale_t ?? 0)
  const opening = Number(talent(c, '2')?.atk_scale_t2 ?? 0)
  const active = Number(t?.['atk_scale[skill_up]'] ?? 1)
  const level = (frame: number) => s2
    ? Math.min(p.thunder_max_stack_cnt, (opening > 0 ? 1 : 0) + Math.floor(frame / c.fps / interval) * 0.1) * p.thunder_atk : 0
  const strikes = c.target.airborne ? [] : [
    { ...pulse(c, 0, opening, '法术', '落雷'), attackBonus: 0 },
    ...intervals(duration, interval).map(time => ({
      ...pulse(c, time, lightning, '法术', '落雷 · 期望'), weight: 0.1, attackBonus: level(time * c.fps),
    })),
  ]
  if (c.skill.code === 'S1' && !c.target.airborne) strikes.push({
    ...pulse(c, 0.45, p['attack@atk_scale_s1'] * active, '物理'), attackBonus: 0,
  })
  return { duration, noAttacks: c.skill.code === 'S1', targetsAir: c.skill.code === 'S3', openingSeconds, attackBonus: charge,
    pulses: strikes, shot: frame => [
      { scale: active * (p['attack@atk_scale_s2'] ?? p['attack@atk_scale_s3']), attackBonus: level(frame) },
      ...currents,
    ] }
}

export const swire: Rule = c => {
  const p = c.skill.params, t = talent(c, '1'), module = talent(c, '10_root')
  const traitInterval = Number(trait(c)?.interval ?? 3)
  const duration = c.skill.duration > 0 ? c.skill.duration : 30
  const coinsAt = (time: number) => Math.min(p.sp, Number(t?.sp ?? 0) + Math.floor(time / traitInterval) * Number(t?.trait_sp ?? 1))
  const attackAt = (time: number) => Math.min(Math.floor(time / traitInterval), Number(t?.max_stack_cnt ?? 0)) * Number(t?.atk ?? 0)
    + Math.min(Math.floor(time / traitInterval), Number(module?.max_stack_cnt ?? 0)) * Number(module?.atk ?? 0)
  const count = Math.min(c.conditions.sixContacts, coinsAt(duration))
  const ground = !c.target.airborne
  let pulses: TimelineHit[] = []
  if (ground && c.skill.code === 'S2') pulses = Array.from({ length: count }, (_, index) => {
    const at = 1 + index * 3
    const hit = { ...pulse(c, at, p.atk_scale, '物理', '香槟炸弹'), attackBonus: attackAt(at) }
    return c.conditions.sixSpecial ? [hit, { ...hit, frame: hit.frame + 3 * c.fps }] : [hit]
  }).flat()
  if (ground && c.skill.code === 'S3' && c.conditions.sixSpecial) {
    pulses = Array.from({ length: coinsAt(duration) }, () => ({
      ...pulse(c, duration, p.atk_scale, '物理', '抛洒金币'), attackBonus: attackAt(duration),
    }))
  }
  return { duration, pulses, shot: (frame, index) => index < count && c.skill.code === 'S1' ? []
    : hits(1, c.skill.code === 'S3' ? 2 : 1, { scale: 1, attackBonus: attackAt(frame / c.fps) }),
  }
}

export const marksman: Rule = c => {
  const p = c.skill.params, t = talent(c, '1'), focus = talent(c, '2'), mod = trait(c)
  const capacity = Number(mod?.value ?? 8)
  const scale = Number(mod?.atk_scale ?? 1.2)
  const reload = Math.max(0.1, 2.4 + Number(p.reload_interval ?? 0))
  const modifier = c.conditions.sixCompanion ? 1 + Number(t?.damage_scale ?? 0) : 1
  const duration = c.skill.duration > 0 ? c.skill.duration : 30
  const initial = c.skill.code === 'S3' ? Math.min(capacity, c.conditions.sixContacts) : capacity
  const start = c.skill.code === 'S3' ? (capacity - initial) * reload : 0
  if (c.skill.code === 'S1') return { duration: 1, noAttacks: true, pulses: [
    { ...pulse(c, 0.4, p.atk_scale * scale, '物理'), damageMultiplier: modifier },
  ] }
  return { duration, start, targetsAir: true,
    gapAfterAttack: index => index >= capacity ? reload : 0,
    shot: (_frame, index) => [{
      scale: scale * (p['attack@atk_scale'] ?? 1),
      attackBonus: Math.min(index, Number(focus?.max_stack_cnt ?? 0)) * Number(focus?.atk ?? 0),
      damageMultiplier: modifier,
    }],
  }
}

export const wang: Rule = c => {
  const p = c.skill.params, t = talent(c, '2')
  const duration = 30, attacks = c.conditions.sixIncomingInterval
  const count = Math.min(c.skill.code === 'S3' ? p.trigger_time : Number(talent(c, '1')?.cnt ?? 0), c.conditions.sixContacts)
  const step = Math.max(0.1, count > 1 && attacks > 0 ? attacks : 1)
  const stack = c.conditions.sixSpecial ? Number(t?.['attack@max_trigger_cnt'] ?? 0) : count > 0 ? 1 : 0
  const damageMultiplier = 1 + stack * Number(t?.['attack@per_atk_scale'] ?? 0)
  const fixedPenetration = stack * Number(t?.['attack@per_magic_resist_penetrate_fixed'] ?? 0)
  const pulses = c.target.airborne ? [] : Array.from({ length: count }, (_, index) => {
    const time = index * step
    const single = (at: number) => ({ ...pulse(c, at, p.atk_scale ?? p['attack@atk_scale'], '法术', '棋子 · 触发'),
      damageMultiplier, fixedArtsIgnore: fixedPenetration })
    if (c.skill.code === 'S1') return intervals(Math.min(p['attack@sluggish'], index < count - 1 ? step : Infinity), 1)
      .map(delay => single(time + delay))
    return [single(time)]
  }).flat()
  return { duration, targetsAir: true, noAttacks: c.skill.code === 'S3', pulses }
}

export const orchid: Rule = c => {
  const p = c.skill.params, t = talent(c, '1'), first = talent(c, '2')
  const s1 = c.skill.code === 'S1', s2 = c.skill.code === 'S2'
  const boosted = c.conditions.sixSpecial ? Number(first?.power_attack_scale ?? 1) : 1
  const attackBonus = c.conditions.sixCompanion ? Number(t?.atk ?? 0) : 0
  const pulses: TimelineHit[] = []
  if (s1) {
    for (let i = 0; i < 4; i++) pulses.push(pulse(c, 0.4 + i * 0.1, p.atk_scale_1 * boosted, '物理'))
    if (c.conditions.sixContacts > 0) {
      for (let i = 0; i < 5; i++) pulses.push(pulse(c, 0.95 + i * 0.1, p.atk_scale_2 * boosted, '物理', '刚连射'))
    }
  } else if (s2) {
    for (const [index, count] of [3, 4, 5].entries()) {
      for (let i = 0; i < count; i++) pulses.push(pulse(c, 0.8 + index * 1 + i * 0.08, p['attack@atk_scale_loop'] * boosted, '物理'))
    }
    if (!c.target.airborne) pulses.push(pulse(c, 4, p['attack@atk_scale_end'] * boosted, '物理', '落地 · 终击'))
  } else {
    const count = Math.max(1, Math.min(20, c.conditions.sixContacts || 1))
    for (let i = 0; i < count; i++) {
      const time = 3 + i * p.dist_interval
      pulses.push(pulse(c, time, p.atk_scale * boosted, '物理'), pulse(c, time, p.atk_scale_magic * boosted, '法术'))
    }
  }
  const duration = s2 ? c.skill.duration : Math.max(1, ...pulses.map(hit => hit.frame / c.fps + 0.25))
  return { duration, attackBonus, noAttacks: true, pulses }
}

export const chongyue: Rule = c => {
  const p = c.skill.params, t = talent(c, '1'), mod = trait(c)
  const chance = Number(t?.prob ?? 0)
  const damage = Number(t?.damage_scale ?? 1)
  const life = Number(t?.up_duration ?? 0) * c.fps
  const s3 = c.skill.code === 'S3'
  const s1 = c.skill.code === 'S1'
  const start = s3 && c.conditions.sixSpecial ? p.cast_cnt : 0
  let castCount = start
  let trials: number[] = []
  const speed = c.conditions.sixSelfHp < Number(mod?.hp_ratio ?? 0) * 100 ? Number(mod?.attack_speed ?? 0) : 0
  if (!s1 && !s3) {
    const hitsAt = c.target.airborne ? [] : [pulse(c, 0.3, p.atk_scale, '物理')]
    if (c.conditions.sixSpecial && !c.target.airborne && !c.target.levitateImmune) {
      hitsAt.push({ ...pulse(c, 0.85, p.atk_scale_down, '物理', '浮空 · 追加伤害'), damageMultiplier: damage })
    }
    return { duration: 1.2, noAttacks: true, attackSpeed: speed, pulses: hitsAt }
  }
  return { duration: 30, recovery: true, attackSpeed: speed,
    periodicSp: mod?.prob ? { frames: c.fps, amount: Number(mod.prob) * Number(talent(c, '10')?.sp ?? 0) } : undefined,
    shot: (frame, _index, charged) => {
      trials = trials.filter(at => frame - at < life)
      if (charged) {
        if (s3) castCount++
        const count = s3 && castCount > p.cast_cnt ? 2 : s1 && c.conditions.sixSpecial ? p.times : 1
        return hits(p.atk_scale, count, { scale: p.atk_scale, multiplierProc: { chance: 1 - (1 - chance) ** trials.length, scale: damage } })
      }
      const count = s3 && castCount >= p.cast_cnt ? 2 : 1
      const attacks = []
      for (let i = 0; i < count; i++) {
        trials.push(frame)
        attacks.push({ scale: 1, multiplierProc: { chance: 1 - (1 - chance) ** trials.length, scale: damage } })
      }
      return attacks
    },
  }
}
