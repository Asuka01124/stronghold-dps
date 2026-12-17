import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { loadModel, loadModelWithTargetOverrides } from '../scripts/load-model.mjs'
import { legacyScenarios, resultDigest } from './legacy-scenarios.mjs'

const { calculator, catalog, 'combat-timeline': timeline, 'attack-recovery': attackRecovery, 'scenario-share': share, support } = await loadModel(
  'calculator', 'catalog', 'combat-timeline', 'attack-recovery', 'scenario-share', 'support',
)
const baseline = JSON.parse(readFileSync(new URL('legacy-results.json', import.meta.url), 'utf8'))
const closeTo = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} (${expected})`)

test('使用基线领袖血量时，完整输出与 42 个快照逐项一致', async () => {
  const { calculator: legacyCalculator, catalog: legacyCatalog } = await loadModelWithTargetOverrides(
    { [calculator.defaultBoss]: { hp: 3_940_000 } }, 'calculator', 'catalog',
  )
  const scenarios = legacyScenarios(legacyCalculator, legacyCatalog)
  assert.equal(scenarios.length, Object.keys(baseline).length)
  for (const [name, config] of scenarios) {
    const result = legacyCalculator.calculate(config)
    // 旧快照覆盖计算结果。对比表显示的窗口起点有独立测试。
    const { windowStart: _windowStart, overLimitHits, ...legacyResult } = result
    assert.equal(overLimitHits, 0, name)
    assert.equal(resultDigest(legacyResult), baseline[name], name)
    closeTo(result.damageEvents.reduce((sum, hit) => sum + hit.applied, 0), result.total)
    assert.ok(result.damageEvents.every((hit, i, events) => !i || hit.frame >= events[i - 1].frame), name)
  }
})

test('维什戴尔二技能默认满溅射，关闭时前半段只算直击及其余震', () => {
  const input = calculator.readScenario({ operator: 'wisdel', tier: 5, elite: true,
    skill: 'skchr_wisdel_2', moduleId: '', boss: calculator.defaultBoss })
  assert.equal(input.overloadHits, 4)
  assert.equal(input.wisdelFullSplash, true)
  const { damageEvents, total } = calculator.calculate(input)
  const main = damageEvents.filter(hit => hit.label === '主弹')
  const splash = damageEvents.filter(hit => hit.label === '溅射 · 主弹')
  const splashAftershocks = damageEvents.filter(hit => hit.label === '溅射 · 余震')
  assert.ok(main.length > 0)
  assert.equal(splash.length, 2 * main.length)
  assert.equal(splashAftershocks.length, splash.length)
  assert.equal(splash[0].frame, main[0].frame)
  closeTo(main[0].raw / splash[0].raw, calculator.profile(input).wisdelTalent.mainScale)
  closeTo(splash[0].afterMitigation, Math.max(splash[0].raw * .05, splash[0].raw - catalog.bosses[input.boss].defense))

  const explosions = damageEvents.filter(hit => hit.frame === splashAftershocks[0].frame && hit.label === '残影爆炸（期望）')
  assert.equal(explosions.length, 3)
  const chance = calculator.profile(input).wisdelTalent.explosionChance
  closeTo(explosions.reduce((weight, hit) => weight + hit.weight, 0), 1 - (1 - chance) ** 3)

  const overload = damageEvents.filter(hit => hit.label === '过载主弹')
  const gap = .1 * calculator.bossFps
  assert.ok(overload.length >= 5)
  assert.deepEqual(Array.from(overload.slice(0, 4), hit => hit.frame - overload[0].frame), [0, gap, 2 * gap, 3 * gap])
  assert.ok(overload[4].frame > overload[3].frame + gap)
  assert.ok(splash.at(-1).frame < overload[0].frame)

  const singleTarget = calculator.calculate({ ...input, wisdelFullSplash: false })
  assert.ok(singleTarget.total < total)
  const singleHits = singleTarget.damageEvents
  assert.ok(singleHits.every(hit => !hit.label.startsWith('溅射')))
  assert.deepEqual(singleHits.filter(hit => hit.label === '主弹'), main)
  assert.deepEqual(singleHits.filter(hit => hit.label === '过载主弹'), overload)
  const firstSingleExplosion = singleHits.find(hit => hit.label === '残影爆炸（期望）')
  closeTo(firstSingleExplosion.weight, chance)
})

test('新版领袖按难度读取生命，胄的减伤按新版生命阈值结算', () => {
  const target = catalog.bosses[calculator.defaultBoss]
  assert.equal(catalog.catalog.bossVersion.clientVersion, '2.8.01')
  assert.equal(target.hp, 6_501_000)
  assert.equal(catalog.bosses['mode_single_funny:boss_1'].hp, 249_638)
  assert.ok(catalog.catalog.targetGroups.mode_single_funny.targets.includes('mode_single_funny:boss_1'))
  const input = calculator.readScenario({ operator: 'acrbot', hp: 21, trackHp: true })
  const events = calculator.calculate(input).damageEvents
  const crossing = events.findIndex(event => event.remainingHp < target.hp * 0.2)
  assert.ok(crossing >= 0 && crossing < events.length - 1)
  assert.equal(events[crossing].phaseReduction, false)
  assert.equal(events[crossing + 1].phaseReduction, true)
})

test('同帧按出手、已排队命中、新命中的顺序结算，含结束帧', () => {
  const { scheduleAttack, scheduleHit, run } = timeline.createCombatTimeline(2)
  const seen = []
  scheduleAttack(2)
  scheduleHit(2, '延迟命中')
  scheduleHit(3, '窗口外')
  run({
    ended: () => false,
    onAttack(frame) { seen.push('出手'); scheduleHit(frame, '即时命中') },
    onHit(frame, hit) { seen.push(hit); if (hit === '延迟命中') scheduleHit(frame, '同帧附伤') },
    onFrame(frame) { seen.push(frame) },
  })
  assert.deepEqual(seen, ['出手', '延迟命中', '即时命中', '同帧附伤', 2])
})

const scenario = (options = {}) => calculator.readScenario({
  operator: 'chess_char_6_13_a', skill: 'skchr_surtr_1', boss: 'trainingDummy', moduleId: '', ...options,
})

test('烈焰魔剑按技力交替结算普攻和强化攻击，强化攻击本身不再回技', () => {
  const input = scenario()
  const skill = calculator.selectedSkill(input)
  const result = calculator.calculate(input)
  assert.equal(skill.spType, 'INCREASE_WHEN_ATTACK')
  assert.equal(result.window, 30)
  assert.equal(result.shots, 24)
  assert.equal(result.frames, 25)
  const enhanced = result.damageEvents.filter(hit => hit.label === skill.name)
  assert.deepEqual(Array.from(enhanced, hit => hit.frame), [100, 200, 300, 400, 500, 600])
  closeTo(result.total, (18 + 6 * 2.4) * result.attack)
  assert.ok(result.damageEvents.every(hit => hit.type === '法术'))

  const recovery = attackRecovery.createAttackRecovery(skill, 1)
  assert.equal(recovery.startAttack(), false)
  recovery.refill()
  assert.equal(recovery.startAttack(), true)
  assert.equal(recovery.startAttack(), false)
})

test('烈焰魔剑的 3 点消耗在绝技减耗后按现有模型向上取整', () => {
  const discounted = calculator.calculate(scenario({ bondSettings: { suntShip: { count: 8 } } }))
  assert.equal(discounted.damageEvents.find(hit => hit.label === '烈焰魔剑').frame, 100)
  const skill = calculator.selectedSkill(scenario())
  const recovery = attackRecovery.createAttackRecovery({ ...skill, spCost: 5 }, 0.7)
  assert.deepEqual(Array.from({ length: 5 }, () => recovery.startAttack()), [false, false, false, false, true])
})

test('烈焰魔剑无法对空，跟踪击杀时停止出手', () => {
  const airborne = Object.keys(catalog.bosses).find(id => catalog.bosses[id].airborne)
  const air = calculator.calculate(scenario({ boss: airborne }))
  assert.equal(air.shots, 0)
  assert.equal(air.total, 0)

  const kill = calculator.calculate(scenario({ boss: calculator.defaultBoss, hp: 0.005, trackHp: true }))
  assert.equal(kill.shots, 2)
  assert.equal(kill.damageEvents.at(-1).remainingHp, 0)
  closeTo(kill.total, catalog.bosses[calculator.defaultBoss].hp * 0.005 / 100)
})

test('史尔特尔的 X 模组仅未阻挡时加攻速，Y 模组仅阻挡时施加法术脆弱', () => {
  const x = 'uniequip_002_surtr'
  const y = 'uniequip_003_surtr'
  for (const skill of ['skchr_surtr_1', 'skchr_surtr_2', 'skchr_surtr_3']) {
    const withX = calculator.calculate(scenario({ skill, moduleId: x }))
    const withXBlocked = calculator.calculate(scenario({ skill, moduleId: x, surtrBlocked: true }))
    assert.equal(withX.speed - withXBlocked.speed, 8)
    assert.ok(withX.frames < withXBlocked.frames)
    const withY = calculator.calculate(scenario({ skill, moduleId: y }))
    const withYBlocked = calculator.calculate(scenario({ skill, moduleId: y, surtrBlocked: true }))
    closeTo(withYBlocked.total, withY.total * 1.1)
    assert.equal(withYBlocked.damageEvents[0].afterMitigation, withY.damageEvents[0].afterMitigation)
    assert.equal(withYBlocked.damageEvents[0].moduleArtsVulnerability, 1.1)
  }
})

test('方案码可恢复史尔特尔一技能及阻挡状态', () => {
  const input = scenario({ surtrBlocked: true, moduleId: 'uniequip_003_surtr' })
  assert.equal(share.readScenarioCode(share.writeScenarioCode(input)).skill, input.skill)
  assert.equal(share.readScenarioCode(share.writeScenarioCode(input)).surtrBlocked, true)
})

test('多位辅助同时生效，法术易伤和脆弱分别到期', () => {
  const options = { skill: 'skchr_surtr_3', bondSettings: {} }
  const unassisted = calculator.calculate(scenario(options))
  const assisted = calculator.calculate(scenario({ ...options, supports: ['saria', 'suzuran', 'civilight'], supportAttack: 1000 }))
  const { saria, suzuran, civilight } = support.supports
  const sariaEnd = saria.skill.duration * calculator.bossFps
  const suzuranEnd = suzuran.skill.duration * calculator.bossFps
  const hits = assisted.damageEvents
  assert.equal(hits.length, unassisted.damageEvents.length)
  assert.ok(hits[0].frame < sariaEnd)
  assert.ok(hits.some(hit => hit.frame >= sariaEnd && hit.frame < suzuranEnd))
  assert.ok(hits.at(-1).frame >= suzuranEnd)
  for (const [index, hit] of hits.entries()) {
    closeTo(hit.raw - unassisted.damageEvents[index].raw, 1000 * civilight.value)
    closeTo(hit.artsVulnerability, hit.frame < sariaEnd ? saria.value : 0)
    closeTo(hit.fragility, hit.frame < suzuranEnd ? suzuran.value : 0)
    closeTo(hit.damage, hit.raw * (1 + hit.artsVulnerability) * (1 + hit.fragility))
  }
})

test('初雪在自己的技能窗口降低物防与法抗，窗口外恢复', () => {
  const boss = catalog.bosses[calculator.defaultBoss]
  for (const operator of ['char_010_chen', 'chess_char_6_13_a']) {
    const options = operator === 'char_010_chen' ? { operator, skill: 'skchr_chen_1', tier: 6 } : { operator }
    const input = scenario({ ...options, boss: calculator.defaultBoss, gear: [], bondSettings: {} })
    const base = calculator.calculate(input)
    const boosted = calculator.calculate({ ...input, supports: ['pramanix'], supportStartTimes: { pramanix: 4 } })
    const start = 4 * calculator.bossFps
    const end = (4 + 18) * calculator.bossFps
    assert.ok(boosted.damageEvents.some(hit => hit.frame < start))
    assert.ok(boosted.damageEvents.some(hit => hit.frame >= end))
    for (const [index, hit] of boosted.damageEvents.entries()) {
      if (hit.frame >= start && hit.frame < end) {
        const expected = hit.type === '物理' ? Math.max(hit.raw * 0.05, hit.raw - boss.defense * 0.55)
          : hit.raw * (1 - Math.max(0, boss.resistance * 0.74 - hit.fixedResPenetration) / 100)
        closeTo(hit.afterMitigation, expected)
      } else closeTo(hit.afterMitigation, base.damageEvents[index].afterMitigation)
    }
  }
})

test('灼痕和钙质化各自乘算，凛御银灰与铃兰脆弱取最高', () => {
  const assists = ['reed', 'saria', 'silverash', 'suzuran']
  const config = { supports: assists, supportStartTimes: { reed: 6, silverash: 10 }, gear: [], bondSettings: {} }
  const result = calculator.calculate(scenario(config))
  for (const hit of result.damageEvents) {
    const t = hit.frame / calculator.bossFps
    const saria = t < support.supports.saria.skill.duration ? 1.4 : 1
    const reed = t >= 6 ? 1.3 : 1
    const suzuran = t < support.supports.suzuran.skill.duration ? support.supports.suzuran.value : 0
    closeTo(hit.artsVulnerability, saria * reed - 1)
    closeTo(hit.fragility, Math.max(suzuran, t >= 10 ? 0.25 : 0))
  }
  const physical = calculator.calculate(scenario({ ...config, operator: 'char_010_chen', tier: 6, skill: 'skchr_chen_1' }))
  assert.ok(physical.damageEvents.every(hit => hit.type === '物理' && hit.artsVulnerability === 0))
})

test('冻河 S2 在指定的 15 秒内加攻速，维什戴尔三技能耗弹加快且单击伤害不变', () => {
  const input = { ...calculator.createScenario('wisdel'), skill: 'skchr_wisdel_3', boss: 'trainingDummy' }
  const base = calculator.calculate(input)
  const run = options => calculator.calculate({ ...input, supports: ['tocka'], ...options })
  const elite = run()
  const initial = run({ tockaElite: false })
  assert.equal(elite.speed, base.speed + 35)
  assert.equal(initial.speed, base.speed + 25)
  assert.equal(elite.shots, 6)
  assert.ok(elite.window < initial.window && initial.window < base.window)
  closeTo(elite.total, base.total)
  const main = result => Array.from(result.damageEvents.filter(hit => hit.label === '主弹'), hit => hit.frame)
  assert.deepEqual(main(elite), [71, 142, 213, 284, 355, 450])
  const delayed = run({ supportStartTimes: { tocka: 5 } })
  assert.equal(delayed.speed, base.speed)
  assert.equal(delayed.changingSpeed, true)
  assert.deepEqual(main(delayed), [95, 190, 261, 332, 403, 498])
  assert.deepEqual(run({ supportStartTimes: { tocka: 30 } }), base)
})

test('冻河自动触发区分自然回复和攻击回复，生效期间雪猎不等满充能，到期后恢复攒满策略', () => {
  const run = (operator, skill, options) => calculator.calculate({
    ...calculator.createScenario(operator), skill, supports: ['tocka'], ...options,
  })
  assert.equal(run('chess_char_1_07_a', 'skchr_swllow_1').tockaStartSeconds, 5)
  const first = run('chess_char_2_05_a', 'skchr_snhunt_1')
  assert.equal(first.tockaStartSeconds, 6.4)
  assert.equal(first.firstReadySeconds, 7.6)
  const second = run('chess_char_2_05_a', 'skchr_snhunt_2', { sixCompanion: true })
  assert.equal(second.tockaStartSeconds, 7)
  assert.equal(second.firstReadySeconds, 7)
  assert.equal(second.skillUses, 1)
  assert.equal(run('chess_char_2_05_a', 'skchr_snhunt_2', { sixCompanion: true, supports: [] }).firstReadySeconds, 21)
})

test('冻河不能辅助被动技能或自己，方案码保留初始状态、零秒手动触发和小数时间', () => {
  for (const operator of ['chess_char_3_21_a', 'chess_char_5_25_a']) {
    const target = calculator.createScenario(operator)
    assert.equal(support.canUseSupport('tocka', target), false)
    assert.deepEqual(calculator.calculate({ ...target, supports: ['tocka'] }), calculator.calculate(target))
  }
  for (const start of [undefined, 0, 3.25]) {
    const input = { ...calculator.createScenario('chess_char_2_05_a'), supports: ['suzuran', 'tocka'],
      tockaElite: false, supportStartTimes: start === undefined ? {} : { tocka: start } }
    const restored = share.readScenarioCode(share.writeScenarioCode(input))
    assert.equal(restored.tockaElite, false)
    assert.equal(restored.supportStartTimes.tocka, start)
    assert.deepEqual(Array.from(restored.supports), input.supports)
    assert.equal(calculator.calculate(restored).tockaStartSeconds, start ?? 7)
  }
})

test('浊心斯卡蒂 S2 持续鼓舞，S3 限时，并与魔王按倍率覆盖', () => {
  const input = scenario({ bondSettings: {}, gear: [] })
  const baseResult = calculator.calculate(input)
  const base = baseResult.damageEvents
  const s2 = calculator.calculate({ ...input, supports: ['skadiS2'], skadiAttack: 1000 }).damageEvents
  assert.ok(s2.at(-1).frame >= 20 * calculator.bossFps)
  closeTo(s2.at(-1).raw - base.at(-1).raw, 450 * base.at(-1).raw / baseResult.attack)
  const both = calculator.calculate({ ...input, supports: ['skadiS2', 'civilight'],
    skadiAttack: 1000, supportAttack: 300, supportStartTimes: { civilight: 6 } }).damageEvents
  for (const [i, hit] of both.entries()) {
    const bonus = hit.frame < 6 * calculator.bossFps ? 450 : 240
    closeTo(hit.raw - base[i].raw, bonus * base[i].raw / baseResult.attack)
  }

  const config = scenario({ supports: ['skadiS2', 'skadiS3'], skadiAttack: 1000, supportStartTimes: { skadiS3: 4 } })
  const restored = share.readScenarioCode(share.writeScenarioCode(config))
  assert.deepEqual(Array.from(restored.supports), ['skadiS3'])
  assert.equal(restored.skadiAttack, 1000)
  assert.equal(restored.supportStartTimes.skadiS3, 4)
  const unassisted = calculator.calculate({ ...restored, supports: [] })
  const fps = calculator.bossFps
  for (const [i, hit] of calculator.calculate(restored).damageEvents.entries()) {
    const bonus = hit.frame >= 4 * fps && hit.frame < 24 * fps ? 800 : 0
    closeTo(hit.raw - unassisted.damageEvents[i].raw, bonus * unassisted.damageEvents[i].raw / unassisted.attack)
  }
})

test('调和按核心盟约计算魔王的鼓舞，战斗面板手填值直接覆盖', () => {
  const input = scenario({
    supports: ['civilight'],
    bondSettings: {
      maniShip: { count: 1 }, yanShip: { count: 3, stacks: 100 }, kazimierzShip: { count: 3, stacks: 0 },
      egirShip: { count: 3, stacks: 0 }, victoriaShip: { count: 6, stacks: 0 },
    },
    coreBonds: { kazimierzDeployments: 4, egirAttack: 900 },
    civilightAttack: { egirAttack: 125, normalEquipment: 1, advancedEquipment: 1 },
  })
  const base = support.defaultSupportAttack
  const expected = Math.round((base + 125) * (1 + 1.13 + 0.5 + 1.2))
  assert.equal(calculator.civilightSupportAttack(input).attack, expected)
  const unassisted = calculator.calculate({ ...input, supports: [] })
  const assisted = calculator.calculate(input)
  closeTo(assisted.damageEvents[0].raw - unassisted.damageEvents[0].raw, expected * support.supports.civilight.value)

  const { maniShip: _, ...withoutHarmony } = input.bondSettings
  assert.equal(calculator.civilightSupportAttack({ ...input, bondSettings: withoutHarmony }).attack, base)
  assert.equal(calculator.civilightSupportAttack({ ...input, supportAttack: base }).attack, base)
  assert.equal(calculator.civilightSupportAttack({ ...input, strategy: catalog.victoriaStrategy }).attack,
    Math.round((base + 125) * (1 + 1.13 + 0.5)))

  const restored = share.readScenarioCode(share.writeScenarioCode(input))
  assert.deepEqual(restored.civilightAttack, input.civilightAttack)
  assert.equal(calculator.civilightSupportAttack(restored).attack, expected)
})

test('魔王鼓舞使用自己的装备、转职盟约层数和精锐状态', () => {
  const { civilightSupportAttack: attack } = calculator
  const input = scenario({
    supports: ['civilight'],
    civilightLoadout: { elite: false, moduleId: '', gear: ['chess_item_6_03_e_a', 'chess_item_3_02_e_a'] },
    bondSettings: { preciShip: { count: 2, stacks: 100 } },
  })
  const expected = Math.round(306 * (1 + 0.1 + 100 * 0.012))
  assert.equal(attack(input).attack, expected)
  assert.equal(attack(input).inspiration, 0.65)
  const unassisted = calculator.calculate({ ...input, supports: [] })
  closeTo(calculator.calculate(input).damageEvents[0].raw - unassisted.damageEvents[0].raw, expected * 0.65)

  const noConversion = { ...input, civilightLoadout: { ...input.civilightLoadout, gear: ['chess_item_3_02_e_a'] } }
  assert.equal(attack(noConversion).attack, 306)
  assert.equal(attack({ ...noConversion, bondSettings: { preciShip: { count: 3, stacks: 100 } } }).attack, expected)

  const armed = scenario({
    supports: ['civilight'],
    civilightLoadout: { elite: true, moduleId: 'uniequip_002_cetsyr', gear: ['chess_item_4_05_e_a', 'chess_item_3_03_e_b'] },
    gearPriorCasts: 9,
    bondSettings: {},
  })
  assert.equal(attack(armed).attack, Math.round(375 * (1 + 0.3 + 0.08)))
  assert.equal(attack({ ...armed, supportAttack: 500 }).attack, 500)

  const hammer = { ...armed, civilightLoadout: {
    ...armed.civilightLoadout, gear: ['chess_item_6_11_e_a', 'chess_item_3_09_e_a'], hammerMask: 0b01100,
  } }
  assert.equal(attack(hammer).attack, Math.round(375 * (1 + 0.25 + 2 * 0.2)))
  const restored = share.readScenarioCode(share.writeScenarioCode(input))
  assert.equal(JSON.stringify(restored.civilightLoadout), JSON.stringify(input.civilightLoadout))
  assert.equal(attack(restored).attack, expected)
})

test('多选辅助可以通过方案码恢复', () => {
  const input = scenario({ supports: ['civilight', 'saria', 'saria', 'suzuran', 'unknown'], supportAttack: 1011 })
  const restored = share.readScenarioCode(share.writeScenarioCode(input))
  assert.deepEqual(Array.from(restored.supports), ['civilight', 'saria', 'suzuran'])
  assert.equal(restored.supportAttack, 1011)
})
