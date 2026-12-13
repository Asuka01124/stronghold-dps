import { createAttackRecovery, type DefeatSp } from './attack-recovery'
import type { SkillTimeline, TimelineHit } from './skill-timeline'
import type { SwiftRoll, SwiftSpOutcome } from './swift-recovery'
import { fixedTierRules, preparationRules, sharedTierFiveSkills } from './tier-four-five'
import { hits, intervals, pulse, supportOnly, talent, trait, weapon, type Context, type Rule } from './tier-six/shared'
import {
  gavial, siegeSniper, bagpipe, horn, lessing, crownslayer, hoshiguma, chen2,
  typhon, shwarz, vanguard, mudrock, ines, ela, ash, zuole,
  dorothy, executor, thumpy, marchDefender, narantuya, mixer, aak, originalChen,
  claw, artillery, yato, leizi, swire, marksman, wang, orchid,
  chongyue,
} from './tier-six/physical'
import {
  ifrit, ceobe, nian, skadi, texas, reed, nymph, blaze2,
  cleanser, angelina, angel, lin, marcille, aphris, ironDefense, gliderMedic,
  mechanicSinger, makoto, clement, phantasm, haruka, mantra, talulah, titi,
  floatCaster,
} from './tier-six/arts'
import {
  dusk, kaltsit, magallan, ling, radian, phantom, mechanist, foliate,
  flow,
} from './tier-six/summons'

export { defaultTierSixConditions, type TierSixConditions } from './tier-six/shared'

const all = (...rules: [string[], Rule][]) => rules.flatMap(([ids, rule]) => ids.map(id => [id, rule] as const))
const three = (name: string) => [1, 2, 3].map(index => `skchr_${name}_${index}`)
const rules = new Map<string, Rule>(all(
  [three('gvial2'), gavial], [three('ifrit'), ifrit], [three('hsguma'), hoshiguma], [three('nian'), nian],
  [three('crosly'), crownslayer], [three('cerber'), ceobe], [three('lessng'), lessing], [three('horn'), horn],
  [['char_197_poca/skcom_atk_up[3]', 'skchr_poca_2', 'skchr_poca_3'], siegeSniper],
  [['char_222_bpipe/skcom_quickattack[3]', 'skchr_bpipe_2', 'skchr_bpipe_3'], bagpipe],
  [['char_213_mostma/skcom_atk_up[3]', 'skchr_mostma_3'], weapon('法术', true)],
  [['skchr_mostma_2'], c => ({ noAttacks: true, pulses: intervals(c.skill.duration, 1)
    .map(time => pulse(c, time, c.skill.params.atk_scale, '法术')) })],
  [three('skadi2'), skadi],
  [three('chen2'), chen2], [three('texas2'), texas], [three('shwaz'), shwarz], [three('ines'), ines],
  [three('ela'), ela], [three('ash'), ash], [three('zuole'), zuole],
  [['char_1020_reed2/skcom_quickattack[3]', 'skchr_reed2_2', 'skchr_reed2_3'], reed],
  [three('nymph'), nymph], [three('blaze2'), blaze2], [three('ascln'), cleanser], [three('doroth'), dorothy],
  [three('dusk'), dusk],
  [three('excu2'), executor],
  [three('thumpy'), thumpy],
  [three('aglna2'), angelina], [three('angel2'), angel], [three('hsgma2'), marchDefender],
  [three('lin'), lin], [three('narant'), narantuya], [three('rmixer'), mixer], [three('haak'), aak],
  [three('marcil'), marcille], [three('aphris'), aphris], [three('dminon'), ironDefense], [three('kalts2'), gliderMedic],
  [three('kalts'), kaltsit], [three('mgllan'), magallan], [three('ling'), ling], [three('radian'), radian],
  [three('phatom'), phantom], [three('mcnist'), mechanist],
  [three('chen3'), originalChen], [three('gdglow'), floatCaster], [three('phenxi'), artillery], [three('yato2'), yato],
  [three('leizi2'), leizi], [three('oblvns'), mechanicSinger], [three('makoto'), makoto], [three('necras'), foliate],
  [['skchr_clemnt_2', 'skchr_clemnt_3'], clement], [three('phatm2'), phantasm],
  [['skchr_haruka_2', 'skchr_haruka_3'], haruka], [['skchr_mantra_3'], mantra],
  [['skchr_oxi_1', 'skchr_oxi_2'], talulah], [three('swire2'), swire], [three('titi'), titi],
  [three('ray'), marksman], [three('mlyss'), flow], [three('wang'), wang], [three('orchd2'), orchid], [three('chyue'), chongyue],
  [['skchr_blkkgt_1'], claw],
  [['skchr_nasti_1', 'skchr_nasti_3'], weapon()],
  [['skchr_nasti_2'], supportOnly],
  [['char_2012_typhon/skcom_quickattack[3]', 'skchr_typhon_2', 'skchr_typhon_3'], typhon],
  [['char_112_siege/skcom_charge_cost[3]', 'char_362_saga/skcom_charge_cost[3]', 'skchr_siege_2', 'skchr_siege_3', 'skchr_saga_2', 'skchr_saga_3'], vanguard],
  [['char_311_mudrok/skcom_def_up[3]', 'skchr_mudrok_2', 'skchr_mudrok_3'], mudrock],
  [['char_479_sleach/skcom_assist_cost[3]', 'skchr_sleach_2'], supportOnly],
  [['skchr_sleach_3'], c => ({ noAttacks: true,
    pulses: c.target.airborne ? [] : [pulse(c, 0.4, c.skill.params.atk_scale, '物理')],
  })],
  [['skchr_cetsyr_1', 'skchr_cetsyr_3', 'skchr_haruka_1', 'skchr_acmedc_3', ...three('shining')], supportOnly],
  [['skchr_cetsyr_2'], c => ({ noAttacks: true, pulses: Array.from({ length: c.conditions.sixContacts }, (_, index) =>
    pulse(c, (index + 1) * c.skill.duration / Math.max(1, c.conditions.sixContacts), c.skill.params.atk_scale, '真实', '微尘 · 碰撞')) })],
  [['skchr_acpion_3'], c => ({ duration: 2, noAttacks: true, attackBonus: Number(talent(c, '2')?.atk ?? 0)
    + (c.conditions.sixBlocked ? Number(trait(c)?.atk ?? 0) : 0),
    pulses: c.target.airborne ? [] : Array.from({ length: c.skill.params.times }, (_, index) => ({
      ...pulse(c, (index + 1) * 0.2, c.skill.params.atk_scale, '物理'), defenseIgnore: c.skill.params.def_penetrate,
    })),
  })],
  [['skchr_acfend_3'], c => ({ pulses: c.conditions.sixBlocked && !c.target.airborne ? intervals(c.skill.duration, 1)
    .map(time => pulse(c, time, c.skill.params.atk_scale, '法术')) : [] })],
  [['skchr_acsupo_3'], c => ({ type: '法术', targetsAir: true, ignoreSkillAttack: true,
    attackBonus: c.skill.params['acsupo_s_3.atk'], attackSpeed: Number(talent(c, '1')?.attack_speed ?? 0) * c.skill.params.talent_scale,
    enemyFragility: c.skill.params.damage_scale - 1,
  })],
  [['skchr_acspec_3'], c => ({ duration: 30, attackBonus: Number(talent(c, '2')?.atk ?? 0)
    + Number(talent(c, '1')?.atk ?? 0) + Number(trait(c)?.atk ?? 0),
    pulses: c.target.airborne ? [] : [pulse(c, 0, c.skill.params.atk_scale, '物理')],
    shot: () => [{ scale: 1 }, { scale: 1, weight: Number(talent(c, '1')?.['attack@prob'] ?? 0), label: '二连击 · 期望' }],
  })],
))

function lookup(operator: string, skill: string, tier: number) {
  const key = `${operator}/${skill}`
  if (tier < 6) {
    const fixedTier = operator === 'heyak' ? 4 : Number(/^chess_char_(\d)_/.exec(operator)?.[1])
    const fixed = fixedTier === tier ? fixedTierRules.get(key) : undefined
    if (fixed || tier !== 5 || !sharedTierFiveSkills.has(key)) return fixed
  } else if (tier !== 6) return undefined
  return rules.get(key) ?? rules.get(skill)
}
export function hasTimelineModel(operator: string, skill: string, tier: number) {
  return lookup(operator, skill, tier) !== undefined
}

export function createTimelineModel(operator: string, tier: number, context: Context, preparing = false) {
  const registered = preparing ? preparationRules.get(context.skill.id) : lookup(operator, context.skill.id, tier)
  if (!registered) return undefined
  const settings = registered(context)
  const { skill, target, fps } = context
  const duration = settings.duration ?? (settings.recovery || skill.duration <= 0 ? 30 : skill.duration)
  function timeline(nextFrames: (frame: number, extraSpeed?: number, attacks?: number) => number,
    costRatio: number, naturalBonus: number, initialBonus: number, defeatSp?: DefeatSp,
    swift: readonly SwiftSpOutcome[] = [], roll?: SwiftRoll, onReady?: (frame: number) => boolean): SkillTimeline {
    const recovery = settings.recovery ? createAttackRecovery(skill, costRatio, {
      fps, naturalBonus: naturalBonus + (settings.naturalSp ?? 0), initialBonus: initialBonus + (settings.initialSp ?? 0),
      periodicSp: settings.periodicSp, defeatSp, onReady,
    }) : undefined
    if (recovery && settings.recoveryTimeline) {
      return settings.recoveryTimeline({ nextFrames, recovery, lastFrame: Math.round(duration * fps), swift, roll })
    }
    const attackFrames: number[] = []
    const skillStarts: number[] = []
    const attacks: TimelineHit[] = []
    const pulses = settings.pulses ?? []
    const ammo = settings.ammo ?? 0
    const spare = settings.ammoSave ?? 0
    const expectedShots = ammo / (1 - spare)
    const expectedRounded = Math.ceil(expectedShots)
    let expectedLastFrame: number | undefined
    const fixedEnd = Math.round((duration + (settings.activationDelay ?? 0)) * fps)
    let lastFrame = ammo ? 0 : fixedEnd
    if (!settings.noAttacks && (!target.airborne || settings.targetsAir)) {
      const start = Math.round((settings.start ?? settings.activationDelay ?? 0) * fps)
      let frame = start + nextFrames(start, settings.firstSpeed)
      for (let index = 0; ammo ? index < expectedRounded : frame <= fixedEnd; index++) {
        attackFrames.push(frame)
        const charged = recovery?.startAttack(frame) ?? !settings.recovery
        if (recovery && charged) skillStarts.push(frame)
        if (recovery && settings.attackSp) recovery.restore(settings.attackSp)
        if (charged && settings.refreshLabels) {
          for (let i = attacks.length - 1; i >= 0; i--) {
            const hit = attacks[i]
            if (hit.frame > frame && settings.refreshLabels.includes(hit.label)) attacks.splice(i, 1)
          }
        }
        const fraction = ammo ? Math.min(1, expectedShots - index) : 1
        if (spare > 0) expectedLastFrame = (expectedLastFrame ?? start) + (frame - (attackFrames[index - 1] ?? start)) * fraction
        for (const { delay = 0, label, type, ...hit } of settings.shot?.(frame, index, charged) ?? hits(1)) {
          const time = frame + Math.round(delay * fps)
          if (ammo || settings.finishProjectiles) lastFrame = Math.max(lastFrame, time)
          if (time <= lastFrame) attacks.push({ ...hit, frame: time,
            weight: fraction === 1 ? hit.weight : (hit.weight ?? 1) * fraction,
            label: label ?? (charged ? skill.name : '普通攻击'), type: type ?? settings.type ?? '物理', skillHit: charged,
            snapshotFrame: hit.snapshotFrame ?? (recovery && charged ? frame : undefined) })
        }
        const extraSpeed = settings.speedAt?.(index + 1) ?? 0
        frame += Math.max(nextFrames(frame, extraSpeed, index + 1), Math.round((settings.minInterval ?? 0) * fps))
          + Math.round((settings.gapAfterAttack?.(index + 1) ?? 0) * fps)
      }
    }
    if (!attackFrames.length) lastFrame = fixedEnd
    return { lastFrame, expectedLastFrame, attackFrames: settings.suppressAttackEvents ? [] : attackFrames,
      ...(recovery ? { skillStarts } : {}),
      hits: [...attacks, ...pulses, ...(settings.afterAttacks?.() ?? [])],
      fixedTiming: settings.noAttacks && pulses.length > 0 }
  }
  return { ...settings, timeline }
}
