import { distanceScale, hits, intervals, pulse, summonAttacks, talent, trait, type Attack, type Context, type Rule } from './tier-six/shared'
import { belloneRecovery } from './tier-six/bellone'
import { snowHunter } from './snow-hunter'

const value = (params: Record<string, number | string> | undefined, key: string, fallback = 0) => Number(params?.[key] ?? fallback)
const isElite = ({ target }: Context) => target.kind === 'boss' || Boolean(target.eliteEnemy)
const clampRatio = (n: number) => Math.max(0, Math.min(1, n))
const incoming = (c: Context, duration = c.skill.duration) => intervals(duration, c.conditions.sixIncomingInterval)
const skillCost = (c: Context) => Math.ceil((c.skill.spCost ?? 0) * c.costRatio)
const requiredSp = (c: Context) => Math.max(0, skillCost(c) - (c.skill.initSp ?? 0) - c.initialBonus)
const preparationFrames = (c: Context, speed = 0) =>
  Math.max(1, Math.round(c.profile.interval * c.fps * 100 / Math.min(600, Math.max(20, c.preparationSpeed + speed))))

const archetto: Rule = c => {
  const air = c.target.airborne
  const speed = air && !c.conditions.sixCompanion ? 0 : value(talent(c, '10'), 'attack_speed')
  const periodic = talent(c, '1')
  const required = Math.max(0, requiredSp(c) - (c.conditions.sixSpecial ? value(talent(c, '2'), 'sp') : 0))
  const attackInterval = preparationFrames(c, speed)
  const spInterval = Math.round(value(periodic, 'interval') * c.fps)
  const periodicSp = value(periodic, 'sp')
  let frame = 0, attack = attackInterval, nextSp = spInterval || Infinity, sp = 0
  while (sp < required) {
    frame = Math.min(attack, nextSp)
    if (frame === attack) {
      sp += c.skill.spIncrement || 1
      attack += attackInterval
    }
    if (frame === nextSp) {
      sp += periodicSp
      nextSp += spInterval
    }
  }
  const scale = air ? value(trait(c), 'atk_scale', 1) : 1
  return { targetsAir: true, attackSpeed: speed, firstReadySeconds: frame / c.fps, openingSeconds: frame / c.fps,
    shot: () => hits(scale, c.skill.params['attack@times']),
  }
}

const fartooth: Rule = c => {
  const t = talent(c, '1')
  const attackTime = preparationFrames(c) / c.fps
  const sp = value(trait(c), 'sp')
  const needed = requiredSp(c)
  let firstReadySeconds = c.fieldSeconds
  if (sp > 0 && (!c.conditions.sixSpecial || c.conditions.sixBlocked)) {
    for (let time = attackTime; time <= c.fieldSeconds; time += attackTime) {
      const attacks = Math.round(time / attackTime)
      if (time * c.naturalRate + attacks * sp >= needed) {
        firstReadySeconds = Math.max(time - attackTime, Math.min(time, (needed - (attacks - 1) * sp) / c.naturalRate))
        break
      }
      firstReadySeconds = Math.min(c.fieldSeconds, (needed - attacks * sp) / c.naturalRate)
    }
  }
  const scale = distanceScale(c) * (c.conditions.sixSpecial ? c.skill.params.damage_scale : 1)
  return { targetsAir: true, firstReadySeconds, openingSeconds: firstReadySeconds,
    attackBonusAt: frame => !c.conditions.sixCompanion && firstReadySeconds + frame / c.fps >= value(t, 'delay')
      ? value(t, 'atk') : 0,
    shot: () => [{ scale }],
  }
}

const stainless: Rule = c => {
  const device = c.profile.prototypeDevice
  const devices = Math.min(2, c.conditions.sixContacts)
  const ownAttacks: number[] = []
  const allyAttacks = intervals(c.skill.duration, c.conditions.sixIncomingInterval)
  const inRange = c.conditions.sixBlocked && devices > 0
  return { suppressAttackEvents: inRange, targetsAir: inRange,
    shot(frame) {
      if (!inRange) return [{ scale: 1, label: '白铁 · 普通攻击' }]
      ownAttacks.push(frame / c.fps)
      return []
    },
    afterAttacks() {
      if (!device || device.spCost <= 0) return []
      const cap = Math.ceil(1 / device.hpLoss)
      const scale = c.conditions.sixSpecial ? device.splashScale : device.attackScale
      return Array.from({ length: devices }, (_, index) => {
        const triggers = index === 0 ? [...allyAttacks, ...ownAttacks].sort((a, b) => a - b) : allyAttacks
        return triggers.filter((_, i) => (i + 1) % device.spCost === 0).slice(0, cap)
          .map(time => ({ ...pulse(c, time, scale, '物理', '铁钳号·原型机'), independentAttack: true, noSource: true }))
      }).flat()
    },
  }
}

const hoolheyak: Rule = c => {
  const p = c.skill.params
  const distance = c.distance ?? 1
  const scale = p['attack@min_atk_scale'] + (p['attack@max_atk_scale'] - p['attack@min_atk_scale']) * Math.min(1, distance / 3)
  const airborneScale = value(talent(c, '1'), 'atk_scale', 1)
  const pathHits = c.conditions.sixSpecial ? 2 : 1
  return { targetsAir: true, type: '法术', resistanceIgnore: value(trait(c), 'magic_resist_penetrate_fixed'),
    noAttacks: distance > 5, finishProjectiles: true,
    shot: () => Array.from({ length: pathHits }, (_, i) => ({
      scale: scale * (c.target.airborne || i > 0 && !c.target.levitateImmune ? airborneScale : 1),
      delay: distance + 0.15 + i * 0.1, label: '博览者的狂语 · 旋风',
    })),
  }
}

const winter: Rule = c => {
  const p = c.skill.params, club = talent(c, '2'), waves = talent(c, '1')
  const hammer = c.conditions.sixCompanion ? value(trait(c), 'atk_scale_e', 1) : 1
  const splash = c.conditions.sixSpecial ? value(waves, 'damage_scale', 1) : 1
  const pulses = c.target.airborne ? [] : Array.from({ length: 5 }, (_, index) => {
    const time = 0.45 + index * 1.8
    const bonus = index * p.atk_step
    const towers = Math.min(index + 1, c.conditions.sixContacts)
    return [
      { ...pulse(c, time, p.atk_scale * hammer * splash, '物理', '无可抵挡 · 锤击'), attackBonus: bonus },
      ...Array.from({ length: towers }, (_, i) => ({
        ...pulse(c, time + 0.05 * (i + 1), value(waves, 'attack@splash_atk_scale') * p.splash_atk_scale_bonus, '物理', '汹涌怒火 · 高台扩散'),
        attackBonus: bonus,
      })),
    ]
  }).flat()
  return { duration: 8, noAttacks: true, attackBonus: p.atk_base + value(club, 'atk') * value(club, 'scale_bonus', 1), pulses }
}

const tocka: Rule = c => {
  const p = c.skill.params, t = talent(c, '2')
  const triggered = c.conditions.sixCompanion
  const appliesEffect = triggered || c.conditions.sixSpecial
  const start = c.conditions.sixContacts
  let first: number | undefined
  return {
    attackBonusAt(frame) {
      const elapsed = frame / c.fps - start
      return triggered && elapsed >= 0 && elapsed < p.bonus_duration ? Math.max(0, p.bonus_init_atk - Math.floor(elapsed) * p.bonus_atk_dec_per_sec) : 0
    },
    shot(frame) {
      if (first === undefined && appliesEffect) first = frame
      return [{ scale: p['attack@atk_scale'] }]
    },
    afterAttacks() {
      const firstHit = first
      return firstHit === undefined ? [] : intervals(value(t, 'attack@t2_buff_duration'), 1)
        .map(time => pulse(c, firstHit / c.fps + time, value(t, 'attack@t2_magic_atk_scale'), '法术', '后续 · 持续法伤'))
    },
  }
}

function refreshingDot(c: Context, label: string, damage: number, duration: number, interval = 1) {
  const spans: { start: number; end: number }[] = []
  return {
    refresh(frame: number) {
      const end = frame + Math.round(duration * c.fps)
      const active = spans.at(-1)
      if (active && frame <= active.end) active.end = end
      else spans.push({ start: frame, end })
    },
    hits: () => spans.flatMap(({ start, end }) => intervals((end - start) / c.fps, interval)
      .map(time => ({ ...pulse(c, start / c.fps + time, 0, '法术', label), flatRaw: damage }))),
  }
}

const mlynar: Rule = c => {
  const p = c.skill.params
  const nearby = c.conditions.sixContacts >= value(talent(c, '1'), 'cnt', 3)
  const scale = value(talent(c, '1'), nearby ? 'atk_scale_up' : 'atk_scale_base', 1)
  const maxCharge = value(c.profile.operatorTrait, 'atk', 2)
  const initialCharge = value(trait(c), 'init_atk')
  const chargedAfter = (maxCharge - initialCharge) * 40 / maxCharge
  const openingSeconds = c.conditions.sixSpecial ? Math.max(c.fieldSeconds, chargedAfter) : c.fieldSeconds
  const charge = Math.min(maxCharge, initialCharge + openingSeconds * maxCharge / 40)
  const reflection = value(talent(c, '2'), 'atk_scale')
  return { openingSeconds, attackBonus: charge * p.trait_up, targetsAir: true,
    shot: () => [{ scale: scale * p['attack@atk_scale'] }, { scale: p.atk_scale, type: '真实', label: '未照耀的荣光 · 附伤' }],
    pulses: incoming(c).map(time => pulse(c, time, reflection, '真实', '无动于衷 · 反伤')),
  }
}

const qiubai: Rule = c => {
  const p = c.skill.params
  const bind = talent(c, '2')
  const chance = c.target.bindImmune || c.conditions.sixCompanion ? 0 : value(bind, 'prob')
  const memory = value(bind, 'duration') * c.fps
  const bonus = value(talent(c, '1'), 'atk_scale')
  let recent: number[] = []
  return { type: '法术', targetsAir: true, ignoreSkillAttackSpeed: true,
    attackSpeed: c.conditions.sixContacts >= value(talent(c, '-1'), 'cnt', Infinity) ? value(talent(c, '-1'), 'attack_speed') : 0,
    speedAt: count => Math.min(count, p.max_stack_cnt) * p.attack_speed,
    shot(frame) {
      recent = recent.filter(previous => frame - previous < memory)
      recent.push(frame)
      const expected = c.conditions.sixSpecial ? 1 : 1 - (1 - chance) ** recent.length
      return [{ scale: 1 }, { scale: value(trait(c), 'atk_scale_m'), label: '模组 · 法术附伤' },
        { scale: bonus, weight: expected, label: '入隙 · 法术附伤' }]
    },
  }
}

const bellone: Rule = c => {
  const p = c.skill.params
  const technique = talent(c, '1')
  const s2 = c.skill.code === 'S2' && 'attack@atk_scale' in p
  const maxStacks = value(technique, s2 ? 'attack@s2_limited_stack_cnt' : 'attack@limited_stack_cnt')
  const end = value(technique, 'max_hp_ratio', 0.2), begin = value(technique, 'min_hp_ratio', 1)
  const stackFrames = value(technique, 'attack@def_dec_duration') * c.fps
  const familyTactics = (stacks: number) => ({
    defenseReduction: -value(technique, 'attack@def') * stacks,
    damageAtHp: (hp: number) => 1 + value(technique, 'max_add_on_scale') * clampRatio((begin - hp) / (begin - end)),
  })
  const moduleSpeed = value(trait(c), 'attack_speed')
  if (c.skill.code === 'S1') return {
    recovery: true, attackSpeed: moduleSpeed,
    recoveryTimeline: belloneRecovery({ name: c.skill.name, skillScale: p.atk_scale, airborne: c.target.airborne,
      maxStacks, stackFrames, hit: familyTactics }),
  }
  let stacks = 0, previous = -Infinity
  return { attackBonus: p['attack@demetr_s3[bonus].atk'] ?? 0,
    attackSpeed: (p['attack@demetr_s3[bonus].attack_speed'] ?? 0) + moduleSpeed,
    shot(frame) {
      if (frame - previous >= stackFrames) stacks = 0
      previous = frame
      stacks = Math.min(stacks + 1, maxStacks)
      return [{ scale: s2 ? p['attack@atk_scale'] : 1, ...familyTactics(stacks),
        proc: { chance: p['attack@demetr_s3[bonus].prob'] ?? 0, scale: p['attack@demetr_s3[bonus].prob_atk_scale'] ?? 1 } }]
    },
  }
}

const ulpianus: Rule = c => {
  const p = c.skill.params
  const boost = talent(c, '1')
  const kills = Math.min(c.conditions.sixContacts, value(boost, 'max_stack_cnt'))
  const multiplier = c.conditions.sixBlocked ? value(trait(c), 'damage_scale', 1) : 1
  if (c.skill.code === 'S2') return { duration: 30, observationWindow: true,
    flatAttackBonus: kills * value(boost, 'atk') * p.talent_scale,
    shot: () => [{ scale: 1, damageMultiplier: multiplier }],
  }
  return { flatAttackBonus: kills * value(boost, 'atk'), targetsAir: false,
    pulses: c.target.airborne || c.conditions.sixSpecial ? [] : [{
      ...pulse(c, 0.4, p.atk_scale, '物理', '船锚'), damageMultiplier: multiplier,
    }],
    shot: () => [{ scale: 1, damageMultiplier: multiplier }],
  }
}

const vina: Rule = c => {
  const units = Math.min(8, c.conditions.sixContacts + Number(c.conditions.sixCompanion))
  const selfBlocked = c.conditions.sixSpecial
  const appliesFragility = selfBlocked || c.conditions.sixCompanion
  return { attackBonus: units * value(talent(c, '1'), 'atk'),
    attackSpeed: selfBlocked ? 0 : value(trait(c), 'attack_speed'), type: '真实',
    noAttacks: !c.conditions.sixBlocked && !appliesFragility,
    shot: () => [{ scale: 1, targetFragility: appliesFragility ? value(trait(c), 'damage_scale', 1) - 1 : 0 }],
  }
}

const ebenholz: Rule = c => {
  const p = c.skill.params
  const s1 = c.skill.code === 'S1'
  const eligible = c.target.kind === 'dummy' || isElite(c)
  const charge = talent(c, '1')
  const held = Math.min(c.conditions.sixContacts, value(trait(c), 'times', value(c.profile.operatorTrait, 'times', 3))
    + (eligible ? value(charge, 'times_2') : 0))
  const shotScale = s1 ? p['attack@atk_scale'] : 1
  const storedScale = value(charge, 'atk_scale', 1) * shotScale * (p.talent_scale_multiplier ?? 1)
  const injury = value(talent(c, '10'), 'ep_damage_ratio')
  const bonus = c.conditions.sixCompanion ? 0 : value(talent(c, '2'), 'atk_scale')
  return { type: '法术', targetsAir: true, noAttacks: !s1 && !eligible,
    ignoreSkillInterval: s1, intervalBonus: s1 ? c.profile.interval * (p.base_attack_time - 1) + 0.5 : 0,
    firstSpeed: held > 0 ? value(talent(c, '10'), 'attack_speed') : 0,
    shot: (_frame, index) => {
      const result: Attack[] = [{ scale: shotScale },
        ...Array.from({ length: index === 0 ? held : 0 }, () => ({ scale: storedScale, label: '强弱法 · 储能' }))]
      if (bonus) result.push(...Array.from({ length: result.length }, () => ({ scale: bonus, label: '倚音' })))
      return injury ? result.map(hit => ({ ...hit, injury: { kind: 'necrosis', ratio: injury, basis: 'dealt' } })) : result
    },
  }
}

const hoederer: Rule = c => {
  const p = c.skill.params, t = talent(c, '1')
  const damage = c.conditions.sixBlocked ? value(trait(c), 'damage_scale', 1) : 1
  const mayStun = !c.target.stunImmune
  const hasControl = c.conditions.sixSpecial
  let recent: number[] = []
  let markedAt = c.conditions.sixIncomingInterval > 0 ? c.conditions.sixIncomingInterval : Infinity
  return {
    shot(frame) {
      const time = frame / c.fps
      markedAt = Math.min(markedAt, time)
      recent = recent.filter(previous => time - previous < p['attack@stun'])
      const chance = hasControl ? 1 : mayStun ? 1 - (1 - p['attack@buff_prob']) ** recent.length : 0
      recent.push(time)
      const normal = value(t, 'atk_scale_2', 1), enhanced = value(t, 'atk_scale', 1)
      const attackVariants = c.target.kind === 'boss' && chance > 0 && chance < 1
        ? [{ scale: normal, chance: 1 - chance }, { scale: enhanced, chance }] : undefined
      return [{ scale: normal + (enhanced - normal) * chance, attackVariants, damageMultiplier: damage }]
    },
    afterAttacks: () => intervals(c.skill.duration, 1).filter(time => !c.target.airborne && time > markedAt)
      .map(time => ({ ...pulse(c, time, 0, '真实', '死境硝烟 · 持续伤害'), flatRaw: p['attack@damage'] })),
  }
}

const passenger: Rule = c => {
  const p = c.skill.params, t = talent(c, '1')
  const storms = c.conditions.sixSpecial ? Math.min(2, p.ct) : 1
  let buffUntil = 0
  const hitAt = (frame: number) => (hp: number) => {
    if (hp > value(t, 'hp_ratio', 1)) buffUntil = frame + value(t, 'pasngr_t_1[enhance].duration') * c.fps
    return frame < buffUntil ? value(t, 'pasngr_t_1[enhance].damage_scale', 1) : 1
  }
  return { duration: p.duration, type: '法术', targetsAir: true,
    openingSeconds: c.fieldSeconds + (storms - 1) * skillCost(c) / c.naturalRate,
    attackBonus: c.distance === null || c.distance > 4 ? value(talent(c, '2'), 'atk') : 0,
    shot: frame => [{ scale: 1, damageAtHp: hitAt(frame) }],
    pulses: intervals(p.duration, p.interval).flatMap(time => Array.from({ length: storms }, () => ({
      ...pulse(c, time, p.atk_scale, '法术', '辉煌裂片 · 雷暴'), damageAtHp: hitAt(Math.round(time * c.fps)),
    }))),
  }
}

const eyjafjalla: Rule = c => {
  const p = c.skill.params
  const sp = talent(c, '2')
  const initialSp = (value(sp, 'sp_min') + value(sp, 'sp_max')) / 2
  let debuffUntil = 0
  return { type: '法术', targetsAir: true, recovery: true, initialSp,
    attackBonus: value(talent(c, '1'), 'atk'),
    shot(frame, _index, charged) {
      if (charged) debuffUntil = frame + p.duration * c.fps
      const resistanceReduction = frame < debuffUntil ? -p.magic_resistance : 0
      return charged ? [{ scale: p.atk_scale, resistanceReduction, label: '点燃 · 爆炸' },
        { scale: p.atk_scale_2, resistanceReduction, label: '点燃 · 主目标附击' }] : [{ scale: 1, resistanceReduction }]
    },
  }
}

const pramanix: Rule = c => {
  const p = c.skill.params
  const snow = talent(c, '1')
  const targets = Math.min(5, Math.max(1, c.conditions.sixContacts))
  const scale = 1 + Math.min(value(trait(c), 'damage_scale'), targets * value(talent(c, '10'), 'damage_scale'))
  return { type: '法术', targetsAir: true, resistanceIgnore: p.magic_resist_penetrate_fixed,
    openingSeconds: Math.max(0, c.fieldSeconds - (c.conditions.sixSpecial ? 2 : 0)),
    shot: () => [{ scale: p['attack@atk_scale_s3'], damageMultiplier: scale }],
    pulses: c.conditions.sixCompanion && !c.target.airborne ? intervals(c.skill.duration, p.interval)
      .map(time => ({ ...pulse(c, time, value(snow, 'talent_magic_scale'), '法术', '无垠的雪景 · 积雪'), damageMultiplier: scale })) : [],
  }
}

const pepe: Rule = c => {
  const p = c.skill.params
  const scale = c.conditions.sixCompanion ? value(trait(c), 'atk_scale_e', 1) : 1
  return { attackBonus: value(talent(c, '2'), 'atk'),
    shot: (_frame, index) => [{ scale, attackBonus: Math.min(index, p['attack@max_stack_cnt']) * p['attack@atk'] }],
  }
}

const viviana: Rule = c => {
  const p = c.skill.params
  const elite = isElite(c) || c.target.kind === 'dummy'
  const t = talent(c, '1')
  const scale = (1 + value(t, 'damage_scale_m') * (elite ? value(t, 'super_scale', 1) : 1))
    * (c.conditions.sixBlocked ? value(trait(c), 'damage_scale', 1) : 1)
  const burstDamage = value(trait(c), 'ep_damage_ratio')
  return { type: '法术', duration: c.conditions.sixSpecial ? p.enhance_duration : c.skill.duration,
    openingSeconds: c.fieldSeconds + (c.conditions.sixSpecial ? c.skill.duration + skillCost(c) / c.naturalRate : 0),
    shot: () => hits(1, c.conditions.sixSpecial ? 3 : 2, {
      scale: 1, damageMultiplier: scale,
      ...(burstDamage ? { bonusDuringBurst: { kind: 'burn', scale: burstDamage } } : {}),
    }),
  }
}

const thorns: Rule = c => {
  const p = c.skill.params, toxin = talent(c, '1')
  const active = c.conditions.sixSpecial
  const distance = c.distance
  const scale = distance !== null && distance > 1 ? 1 + value(trait(c), 'atk_scale_m') : 1
  const damage = value(toxin, distance !== null && distance > 1 ? 'damage[ranged]' : 'damage[normal]')
  const injury = value(trait(c), 'ep_damage_ratio')
  const poison = refreshingDot(c, '神经腐蚀 · 毒素', damage, value(toxin, 'duration'))
  const firstReadySeconds = requiredSp(c) * c.profile.interval * 100 / (c.profile.speed + (c.module?.stats.attack_speed ?? 0))
  return { targetsAir: true, duration: active ? 30 : c.skill.duration, observationWindow: active,
    firstReadySeconds, openingSeconds: active ? firstReadySeconds + c.skill.duration
      + skillCost(c) * c.profile.interval : firstReadySeconds,
    ignoreSkillAttack: active, ignoreSkillAttackSpeed: active,
    attackBonus: active ? p['thorns_s_3[b].atk'] : 0, attackSpeed: active ? p['thorns_s_3[b].attack_speed'] : 0,
    shot(frame) {
      poison.refresh(frame)
      return [{ scale, ...(injury ? { injury: { kind: 'nervous', basis: 'dealt', ratio: injury } } : {}) }]
    },
    afterAttacks: poison.hits,
  }
}

const veen: Rule = c => {
  const p = c.skill.params, t = talent(c, '1'), burn = talent(c, '2')
  const energy = Math.min(c.conditions.sixContacts, value(c.profile.operatorTrait, 'times', 9))
  const group = p.merge_hit_cnt
  const converted = Math.floor(energy / group)
  const ammo = p['attack@trigger_time'] - converted * (group - 1)
  const cooldown = value(burn, 'attack@duration')
  const bounce = p['attack@delay']
  return { type: '法术', targetsAir: true, ammo,
    attackSpeed: value(talent(c, '10_root'), 'attack_speed'),
    firstSpeed: converted ? 0 : value(t, 'attack_speed'),
    speedAt: count => count < converted ? 0 : value(t, 'attack_speed'),
    minInterval: cooldown,
    shot: (_frame, index) => {
      const transposed = index < converted
      const attackBonus = transposed ? value(t, 'atk') : 0
      const extra = transposed && c.conditions.sixCompanion
        ? [{ scale: p['attack@bounce_atk_scale'], attackBonus, delay: bounce * 2, label: '转置能量 · 折返' }] : []
      return [{ scale: 1, attackBonus }, { scale: p['attack@base_atk_scale'], attackBonus,
        label: transposed ? '转置能量' : '储存能量' }, ...extra,
        ...intervals(cooldown, 1).map(delay => ({
          scale: 0, flatRaw: value(burn, 'attack@value') * (transposed ? value(burn, 'attack@max_stack_cnt', 1) : 1),
          delay, type: '法术' as const, label: '能量滞留',
        }))]
    },
  }
}

const entelechia: Rule = c => {
  const p = c.skill.params, t = talent(c, '1')
  const transfer = { remaining: c.target.hp ? c.target.hp * c.hp / 100 * p['attack@max_hp_scale'] : Infinity, minScale: 0.35 }
  const dot = refreshingDot(c, '萃血 · 持续伤害', value(t, 'magic_value'), value(t, 'dot_duration'), value(t, 'interval'))
  return { attackSpeed: c.conditions.sixContacts >= value(trait(c), 'cnt', Infinity) ? value(trait(c), 'attack_speed') : 0,
    shot(frame) {
      dot.refresh(frame)
      return [{ scale: 1 }, ...(c.conditions.sixCompanion ? [{ scale: 1, label: '心烛 · 生命流失', transfer, noSource: true }] : [])]
    },
    afterAttacks: dot.hits,
  }
}

const pozyomka: Rule = c => {
  const p = c.skill.params
  const forward = c.conditions.sixSpecial
  const ownScale = forward ? p['bgsnow_s_3[atk_up].atk_scale'] * value(trait(c), 'atk_scale', 1) : p.atk_scale
  const reduction = talent(c, '2') ? (c.conditions.sixBlocked ? 0.23 : 0.18) : 0
  const pulses = c.conditions.sixCompanion ? summonAttacks(c, 'typewriter', Math.min(c.skill.duration, 25), '物理', {
    canHitAir: true, intervalBonus: p.base_attack_time, multiplier: p['bgsnow_s_3[atk_up].atk_scale'],
  }) : []
  return { targetsAir: true, pulses: pulses.map(hit => ({ ...hit, defenseReduction: reduction })),
    shot: frame => [{ scale: ownScale, defenseReduction: pulses.some(hit => hit.frame < frame && frame - hit.frame <= 4 * c.fps)
      ? reduction : 0 }],
  }
}

const rosmontis: Rule = c => {
  const p = c.skill.params
  const { sixBlocked, sixCompanion, sixContacts, sixSpecial, rosmontisSplash } = c.conditions
  const count = value(trait(c), 'attack@times', value(c.profile.operatorTrait, 'attack@times', 2))
  const shock = value(trait(c), 'attack@append_atk_scale', p['attack@append_atk_scale'])
  const defense = value(talent(c, '1'), 'def_penetrate_fixed') + (sixBlocked && sixCompanion ? 160 : 0)
  const impact = (label: string, shockLabel: string) => [
    { scale: 1, label, fixedDefenseIgnore: defense },
    ...Array.from({ length: Math.min(count - 1, sixContacts) }, (_, i) => ({
      scale: shock, delay: (i + 1) * 0.2, label: shockLabel, fixedDefenseIgnore: defense,
    })),
  ]
  return { noAttacks: !sixBlocked && !rosmontisSplash, attackBonus: sixSpecial ? value(talent(c, '2'), 'atk') : 0,
    shot: () => [
      ...(sixBlocked ? impact(c.skill.name, '歼灭战装备 · 余震') : []),
      ...(rosmontisSplash ? impact('歼灭战装备 · 溅射', '歼灭战装备 · 溅射余震') : []),
    ],
  }
}

const lee: Rule = c => {
  const speed = value(talent(c, '1'), 'lmlee_t_1[self].attack_speed')
  const { sixBlocked, sixSpecial } = c.conditions
  const feeBuff = talent(c, '10_root')
  const feeInterval = value(feeBuff, 'interval', Infinity)
  const feeStackBonus = value(feeBuff, 'atk')
  const maxFeeStacks = value(feeBuff, 'max_stack_cnt')
  const feeAttackAt = (seconds: number) => Math.min(Math.floor(seconds / feeInterval), maxFeeStacks) * feeStackBonus
  const openingAttack = feeAttackAt(c.fieldSeconds)
  return {
    attackSpeed: sixBlocked && !c.target.airborne ? speed * (sixSpecial ? 2 : 1) : 0,
    attackBonus: openingAttack,
    attackBonusAt: frame => feeAttackAt(c.fieldSeconds + frame / c.fps) - openingAttack,
  }
}

const closure: Rule = c => ({
  targetsAir: true,
  attackBonus: value(talent(c, '2'), 'atk'),
  shot: () => hits(c.skill.params['attack@atk_scale'] * (c.conditions.sixBlocked ? 1.5 : 1)),
})

const mon3tr: Rule = c => {
  const p = c.skill.params, t = talent(c, '2')
  const attackSpeed = value(t, 'attack_speed')
  const healingInterval = c.profile.interval * 100 / (c.profile.speed + attackSpeed)
  const healingHits = Math.ceil(requiredSp(c) / (c.skill.spIncrement ?? 1))
  const firstReadySeconds = healingHits > 0 ? c.profile.interval + (healingHits - 1) * healingInterval : 0
  const health = (c.profile.hp + (c.module?.stats.max_hp ?? 0) + p.max_hp) * c.conditions.sixSelfHp / 100
  const attacks = c.conditions.sixCompanion && c.conditions.sixBlocked && !c.target.airborne
  return { type: '真实', noAttacks: !attacks, firstReadySeconds, openingSeconds: firstReadySeconds,
    duration: attacks ? c.skill.duration : Math.max(1, Math.min(c.skill.duration, Math.ceil(health / p.damage_per_second))),
    speedAt: count => count > 0 ? attackSpeed : 0,
  }
}

const silverash: Rule = c => {
  const p = c.skill.params
  return { targetsAir: true, openingSeconds: Math.max(0, c.fieldSeconds
    - (c.conditions.sixSpecial ? value(talent(c, '1'), 'sp') : 0)),
    shot: () => [{ scale: p.bird_atk_scale, targetFragility: p.damage_scale_display }],
  }
}

export const fixedTierRules = new Map<string, Rule>([
  ['chess_char_2_05_a/skchr_snhunt_1', snowHunter], ['chess_char_2_05_a/skchr_snhunt_2', snowHunter],
  ['chess_char_3_16_a/skchr_archet_3', archetto],
  ['chess_char_4_12_a/skchr_fartth_3', fartooth], ['chess_char_4_15_a/skchr_ironmn_3', stainless],
  ['heyak/skchr_heyak_3', hoolheyak], ['chess_char_4_01_a/skchr_ebnhlz_1', ebenholz],
  ['chess_char_5_02_a/skchr_headb2_3', winter], ['chess_char_5_25_a/skchr_tocka_3', tocka],
  ['chess_char_5_13_a/skchr_demetr_1', bellone], ['chess_char_5_13_a/skchr_demetr_2', bellone], ['chess_char_5_10_a/skchr_ulpia_2', ulpianus],
  ['chess_char_4_13_a/skchr_mlynar_3', mlynar], ['chess_char_4_23_a/skchr_qiubai_3', qiubai],
  ['chess_char_5_13_a/skchr_demetr_3', bellone], ['chess_char_5_10_a/skchr_ulpia_3', ulpianus],
  ['chess_char_5_14_a/skchr_siege2_3', vina], ['chess_char_4_01_a/skchr_ebnhlz_3', ebenholz],
  ['chess_char_4_21_a/skchr_hodrer_3', hoederer], ['chess_char_4_24_a/skchr_pasngr_3', passenger],
  ['chess_char_4_02_a/skchr_amgoat_2', eyjafjalla], ['chess_char_5_07_a/skchr_sbell2_3', pramanix],
  ['chess_char_5_06_a/skchr_pepe_3', pepe], ['chess_char_5_11_a/skchr_vvana_3', viviana],
  ['chess_char_5_04_a/skchr_thorns_3', thorns], ['chess_char_4_04_a/skchr_veen_3', veen],
  ['chess_char_5_16_a/skchr_etlchi_3', entelechia], ['chess_char_5_23_a/skchr_bgsnow_3', pozyomka],
  ['chess_char_5_15_a/skchr_rosmon_3', rosmontis], ['chess_char_5_20_a/skchr_monstr_3', mon3tr],
  ['chess_char_5_19_a/skchr_lmlee_3', lee], ['chess_char_5_21_a/skchr_closur_3', closure],
  ['chess_char_5_08_a/skchr_svash2_3', silverash],
])

export const sharedTierFiveSkills = new Set([
  'char_1050_chen3/skchr_chen3_3', 'char_1041_angel2/skchr_angel2_2', 'char_1041_angel2/skchr_angel2_3',
  'char_003_kalts/skchr_kalts_3', 'char_1020_reed2/skchr_reed2_2', 'char_4123_ela/skchr_ela_3',
  'char_1013_chen2/skchr_chen2_3', 'char_2013_cerber/skchr_cerber_2', 'char_134_ifrit/skchr_ifrit_3',
  'char_2012_typhon/skchr_typhon_3', 'char_340_shwaz/skchr_shwaz_3', 'char_4117_ray/skchr_ray_3',
  'char_4039_horn/skchr_horn_3', 'char_1028_texas2/skchr_texas2_2', 'char_1028_texas2/skchr_texas2_3',
  'char_1029_yato2/skchr_yato2_2', 'char_377_gdglow/skchr_gdglow_3',
  'char_1052_kalts2/skchr_kalts2_2', 'char_1015_aglna2/skchr_aglna2_2', 'char_1015_aglna2/skchr_aglna2_3',
])

export const preparationRules = new Map<string, Rule>([
  ['skchr_mlynar_3', () => ({ noAttacks: true })],
  ['skchr_qiubai_3', c => ({ targetsAir: true,
    shot: () => [{ scale: c.distance !== null && c.distance > 1 ? value(c.profile.operatorTrait, 'atk_scale', 0.8) : 1 },
      { scale: value(trait(c), 'atk_scale_m'), type: '法术' }] })],
  ['skchr_demetr_3', bellone],
  ['skchr_ulpia_3', c => {
    const t = talent(c, '1')
    return { flatAttackBonus: Math.min(c.conditions.sixContacts, value(t, 'max_stack_cnt')) * value(t, 'atk'),
      shot: () => [{ scale: 1, damageMultiplier: c.conditions.sixBlocked ? value(trait(c), 'damage_scale', 1) : 1 }] }
  }],
  ['skchr_siege2_3', c => ({
    attackBonus: Math.min(8, c.conditions.sixContacts) * value(talent(c, '1'), 'atk'),
    attackSpeed: c.conditions.sixSpecial ? 0 : value(trait(c), 'attack_speed'),
  })],
  ['skchr_chen2_3', c => {
    const water = talent(c, '2')
    const ground = c.conditions.sixCompanion ? 'chen2_t_2[map]' : 'chen2_t_2[common]'
    return { targetsAir: true, attackSpeed: value(water, ground + '.attack_speed'),
      attackBonus: value(water, ground + '.atk'),
      shot: () => [{ scale: c.conditions.sixBlocked ? value(trait(c), 'atk_scale', 1.5) : 1 }] }
  }],
  ['skchr_cerber_2', c => {
    const peeling = talent(c, '1'), solitary = c.conditions.sixCompanion ? undefined : talent(c, '2')
    return { type: '法术', targetsAir: true, attackBonus: value(solitary, 'atk'), attackSpeed: value(solitary, 'attack_speed'),
      resistanceIgnore: value(trait(c), 'magic_resist_penetrate_fixed'),
      shot: () => [{ scale: 1 }, { scale: 0, flatRaw: c.target.defense * value(peeling, 'basic_atk_scale', value(peeling, 'atk_scale')),
        label: '剥壳' }] }
  }],
  ['skchr_ifrit_3', c => ({ type: '法术', targetsAir: true,
    resistanceReduction: -value(talent(c, '1'), 'magic_resistance') * c.target.resistance })],
])

type ParameterLabels = Partial<Record<'blocked' | 'companion' | 'special' | 'contacts' | 'incoming' | 'selfHp', string>>
export const fixedTierParameters: Partial<Record<string, ParameterLabels>> = {
  skchr_snhunt_2: { special: 'Boss 处于移动状态' },
  skchr_archet_3: { special: '开技前护盾已破裂', companion: '攻击空中 Boss 时范围内另有地面敌人' },
  skchr_fartth_3: { special: 'Boss 位于原攻击范围以外', companion: '战斗中持续受伤，无法维持凝神',
    blocked: '开技前有其他可用普攻回技的目标' },
  skchr_ironmn_3: { contacts: '能命中 Boss 的装置数（最多 2）', blocked: '白铁普攻用于触发装置',
    incoming: '队友攻击每台装置的间隔（0 为关闭）', special: 'Boss 只受到装置的溅射' },
  skchr_heyak_3: { special: '同轮两股旋风命中 Boss' },
  skchr_headb2_3: { contacts: '每轮最多命中 Boss 的高台波数', companion: '锤击溅射范围内至少有三名敌人',
    special: 'Boss 受到锤击的溅射伤害' },
  skchr_tocka_3: { companion: '友方触发衰减加攻', contacts: '开技后第几秒触发加攻',
    special: '开技时向友方施加触发型效果' },
  skchr_ulpia_2: { contacts: '开窗前击倒数', blocked: '本体持续阻挡 Boss' },
  skchr_ebnhlz_1: { contacts: '开技前的储能数（含对精英储能）', companion: 'Boss 周围有其他敌人' },
  skchr_angel2_2: { blocked: '自身耗弹可触发轰炸并命中 Boss', selfHp: '技力就绪前本体生命比例' },
  skchr_angel2_3: { blocked: '自身耗弹可触发轰炸并命中 Boss', selfHp: '技力就绪前本体生命比例' },
  skchr_chen3_3: { blocked: '本体持续阻挡 Boss' },
  skchr_reed2_2: { blocked: '攻击范围内有已受伤的友方干员', contacts: '每名携带者能命中 Boss 的火球数（0 至 3）' },
  skchr_mlynar_3: { special: '蓄力达到上限后开技', contacts: '附近敌人数', incoming: '触发反伤的受击间隔（0 为关闭）' },
  skchr_qiubai_3: { special: 'Boss 持续停顿或束缚', companion: 'Boss 免疫束缚', contacts: '攻击范围内敌人数' },
  skchr_ulpia_3: { special: '船锚未命中 Boss', contacts: '开技前击倒数', blocked: '本体持续阻挡 Boss' },
  skchr_siege2_3: { blocked: '天赋范围内其他友方单位阻挡 Boss', companion: '黄金盟誓持续阻挡 Boss',
    special: '维娜持续阻挡 Boss', contacts: '范围内其他友方单位数' },
  skchr_ebnhlz_3: { contacts: '开技前的储能数（含对精英储能）', companion: 'Boss 周围有其他敌人' },
  skchr_hodrer_3: { blocked: '本体持续阻挡 Boss', special: 'Boss 持续晕眩或束缚', incoming: 'Boss 对本体的攻击间隔（0 为关闭）' },
  skchr_pasngr_3: { special: '储满后连续施放两次' },
  skchr_sbell2_3: { companion: 'Boss 持续经过新积雪', special: '开技前获得一次冻结回技', contacts: '攻击范围内敌人数' },
  skchr_pepe_3: { companion: '攻击范围内至少有三名敌人' },
  skchr_vvana_3: { special: '第二次及之后开技', blocked: '本体持续阻挡 Boss' },
  skchr_thorns_3: { special: '第二次开启，技能已永久生效' },
  skchr_veen_3: { contacts: '开技前的普通能量数（合并前）', companion: '转置能量能经其他敌人折返 Boss' },
  skchr_etlchi_3: { companion: '额外命中 Boss 对应的心烛', contacts: '同时命中的敌人数' },
  skchr_bgsnow_3: { special: 'Boss 位于鸿雪正前方三格', companion: '打字机持续命中 Boss', blocked: '打字机放在鸿雪周围四格' },
  skchr_rosmon_3: { blocked: 'Boss 可被阻挡且持续被阻挡', companion: '战术装备正在阻挡 Boss', special: '场上有术师',
    contacts: '每发命中 Boss 的额外余震数' },
  skchr_lmlee_3: { blocked: '老鲤持续阻挡敌人', special: '老鲤周围八格仅有一个敌人' },
  skchr_closur_3: { blocked: 'Boss 持续被可露希尔的援军阻挡' },
  skchr_monstr_3: { blocked: '变身后持续阻挡 Boss', companion: '有重构体可供变身', selfHp: '变身时生命比例' },
  skchr_svash2_3: { special: '受风雪之眼的初始技力加成' },
}
