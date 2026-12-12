import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadModelWithTargetOverrides } from '../scripts/load-model.mjs'

const ground = { kind: 'boss', name: '验算领袖', label: '验算领袖', hp: 1000000, defense: 1000, resistance: 40, lowHp: false }
const { calculator, catalog, 'tier-four-five': models, 'scenario-share': share, 'garrison-records': garrison } =
  await loadModelWithTargetOverrides({
    ground, flying: { ...ground, airborne: true }, immune: { ...ground, bindImmune: true, stunImmune: true },
    small: { ...ground, hp: 1000, defense: 100000 },
    weightFour: { ...ground, weight: 4 }, weightFive: { ...ground, weight: 5 },
  }, 'calculator', 'catalog', 'tier-four-five', 'scenario-share', 'garrison-records')
const scenario = (operator, skill, overrides) => calculator.readScenario({
  operator, skill, tier: catalog.operators[operator].defaultTier, elite: true, boss: 'ground',
  gear: [], bondSettings: {}, moduleId: '', ...overrides,
})
const calc = (operator, skill, overrides) => calculator.calculate(scenario(operator, skill, overrides))
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, a + ' 不等于 ' + b)

test('Ⅱ至Ⅴ阶已接入的 53 个技能在初始、精锐、合法模组和不同目标上均能结算', () => {
  let checked = 0
  const keys = [...models.fixedTierRules.keys(), ...models.sharedTierFiveSkills]
  assert.equal(keys.length, 53)
  for (const key of keys) {
    const [operator, skill] = key.split('/')
    const entry = catalog.operators[operator]
    const tier = models.sharedTierFiveSkills.has(key) ? 5 : entry.defaultTier
    assert.ok(catalog.hasOutputModel(operator, skill, tier), key)
    for (const [elite, profile] of entry.tiers[tier].entries()) {
      assert.ok(profile.skillOptions.some(s => s.id === skill), key)
      for (const moduleId of ['', ...profile.moduleIds]) {
        for (const boss of ['trainingDummy', 'mode_multi_abyss:boss_1', 'mode_multi_abyss:boss_2', 'flying']) {
          const result = calc(operator, skill, { tier, elite: Boolean(elite), moduleId, boss,
            sixBlocked: true, sixCompanion: true, sixSpecial: true, sixContacts: 3, sixIncomingInterval: 2 })
          const context = [key, elite, moduleId, boss].join(' / ')
          assert.ok(result?.window > 0 && Number.isFinite(result.dps), context)
          assert.ok(result.damageEvents.every(hit => Number.isFinite(hit.raw) && Number.isFinite(hit.applied)), context)
          if (boss !== 'flying') assert.ok(result.total > 0, context)
          near(result.total, result.damageEvents.reduce((sum, hit) => sum + hit.applied, 0))
          assert.ok(result.damageEvents.every((h, i, events) => h.frame >= (events[i - 1]?.frame ?? 0)), context)
          checked += 1
        }
      }
    }
  }
  assert.equal(catalog.hasOutputModel('char_1013_chen2', 'skchr_chen2_1', 5), false)
  assert.equal(catalog.hasOutputModel('chess_char_4_13_a', 'skchr_mlynar_3', 5), false)
  assert.equal(catalog.hasOutputModel('chess_char_4_12_a', 'skcom_quickattack[3]', 4), false)
  assert.ok(catalog.hasOutputModel('char_1013_chen2', 'skchr_chen2_1', 6))
  assert.ok(checked >= 600, String(checked))
})

const snow = (code, overrides) => calc('chess_char_2_05_a', 'skchr_snhunt_' + code, {
  boss: 'trainingDummy', moduleId: 'uniequip_002_snhunt', ...overrides,
})

test('雪猎一技能按实际射击回技，空弹装填不吃攻速，X 模组每次多补一发', () => {
  const base = snow(1)
  assert.equal(base.windowStart, '部署起算')
  assert.equal(base.window, 30)
  assert.equal(base.firstReadySeconds, 8)
  assert.equal(base.shots, 14)
  assert.equal(base.skillUses, 2)
  near(base.total, 981 * (12 * 1.2 + 2 * (2 * 1.2 + 1.8)))
  assert.deepEqual(Array.from(base.damageEvents.filter(h => h.label === '强力击·β型'), h => h.frame), [165, 357])
  const noModule = snow(1, { moduleId: '' })
  assert.equal(noModule.shots, 13)
  near(noModule.attack, 931)
  const initial = snow(1, { elite: false })
  assert.equal(initial.shots, 12)
  near(initial.total, 799 * (10 * 1.2 + 2 * (1.85 * 1.2 + 1.5)))
  const fast = snow(1, { extraSpeed: 100 })
  assert.equal(fast.frames, 16)
  assert.equal(fast.shots, 22)
  assert.deepEqual(Array.from(fast.damageEvents.filter(h => h.label === '普通攻击'), h => h.frame).slice(6, 8), [129, 177])
})

test('雪猎二技能每次触发一次裂云兽，两段按目标移动状态分别结算，潜能加成作用于天赋', () => {
  const base = snow(2)
  assert.equal(base.firstReadySeconds, 7)
  assert.equal(base.skillUses, 2)
  assert.equal(base.shots, 16)
  near(base.total, 981 * (14 * 1.2 + 2 * (2 * 2.1 * 1.2 + 1.8)))
  const impacts = base.damageEvents.filter(h => h.label !== '普通攻击')
  assert.deepEqual(Array.from(impacts, h => h.frame), [142, 144, 147, 445, 447, 450])
  const moving = snow(2, { sixSpecial: true, potentialRank: 4, boss: 'flying' })
  const beast = moving.damageEvents.find(h => h.label === '裂云一击')
  near(beast.raw, 1013 * 1.85)
  for (const hit of moving.damageEvents.filter(h => h.label === '风雪连弩')) {
    near(hit.raw, 1013 * 1.2 * 1.8)
    near(hit.applied, hit.raw - ground.defense)
  }
  const initial = snow(2, { elite: false, sixCompanion: true })
  assert.equal(initial.firstReadySeconds, 13)
  assert.equal(initial.skillUses, 1)
  near(initial.total, 799 * (12 * 1.2 + 2 * 1.85 * 1.2 + 1.5))
})

test('雪猎的寒冷从裂云一击命中后生效，谢拉格增伤到期回落且不叠乘', () => {
  const bondSettings = { kjeragShip: { count: 3, stacks: 10 } }
  const hits = snow(2, { bondSettings }).damageEvents
  for (const frame of [142, 216]) near(hits.find(h => h.frame === frame).multiplier, 1.25)
  for (const frame of [144, 147, 184]) near(hits.find(h => h.frame === frame).multiplier, 1.45)
  const always = snow(1, { bondSettings, coreBonds: { kjeragCold: true } })
  near(always.total, snow(1).total * 1.45)
})

test('雪猎回技受初始技力、自然回复、绝技和迅捷影响，攒满连放与移动条件可分享', () => {
  assert.equal(snow(1, { gear: ['chess_item_3_04_e_a'] }).firstReadySeconds, 3.2)
  assert.equal(snow(2, { gear: ['chess_item_2_04_e_b'] }).firstReadySeconds, 5.6)
  assert.equal(snow(2, { bondSettings: { suntShip: { count: 5, stacks: 0 } } }).skillUses, 3)
  assert.equal(snow(1, { bondSettings: { swiftShip: { count: 2, stacks: 229 } } }).skillUses, 10)
  const input = scenario('chess_char_2_05_a', 'skchr_snhunt_2', { sixSpecial: true, sixCompanion: true })
  const parsed = share.readScenarioCode(share.writeScenarioCode(input))
  assert.equal(parsed.sixSpecial, true)
  assert.equal(parsed.sixCompanion, true)
  const saved = calculator.calculate(parsed)
  assert.equal(saved.firstReadySeconds, 21)
  assert.deepEqual(Array.from(saved.damageEvents.filter(h => h.label === '裂云一击'), h => h.frame), [422, 445])
})

test('玛恩纳蓄力与基础攻击加成影响主击和真伤，盟约附伤独立计入', () => {
  const id = 'chess_char_4_13_a', skill = 'skchr_mlynar_3'
  const base = calc(id, skill, { boss: 'trainingDummy' })
  const charged = calc(id, skill, { boss: 'trainingDummy', sixSpecial: true })
  assert.equal(base.firstReadySeconds, 25)
  assert.equal(charged.openingSeconds, 40)
  near(charged.damageEvents[0].raw, 337 * 5 * 1.1 * 1.5)
  near(charged.damageEvents[1].raw, 337 * 5 * 0.11)
  const bonded = calc(id, skill, { sixSpecial: true, bondSettings: { kazimierzShip: { count: 6, stacks: 50 } } })
  assert.ok(bonded.attack > charged.attack + 200 * 5)
  assert.ok(bonded.rows.some(row => row.label === '卡西米尔 · 真实附伤'))
})

test('仇白随出手加速，免疫束缚的目标只有在显式指定停顿时触发入隙', () => {
  const id = 'chess_char_4_23_a', skill = 'skchr_qiubai_3'
  const immune = calc(id, skill, { boss: 'immune' })
  assert.ok(immune.damageEvents[2].frame - immune.damageEvents[1].frame
    < immune.damageEvents[1].frame - immune.damageEvents[0].frame)
  assert.ok(!immune.rows.some(row => row.label === '入隙 · 法术附伤'))
  const slowed = calc(id, skill, { boss: 'immune', sixSpecial: true })
  assert.equal(slowed.rows.find(row => row.label === '入隙 · 法术附伤').hits, slowed.shots)
})

test('贝洛内本次命中先叠手段，扣防后再加权暴击，低血增伤追踪剩余生命', () => {
  const id = 'chess_char_5_13_a', skill = 'skchr_demetr_3'
  const full = calc(id, skill)
  const low = calc(id, skill, { hp: 20, trackHp: true })
  const hits = full.damageEvents
  near(hits[0].afterMitigation, full.attack * (0.6 + 0.4 * 1.5) - 930)
  near(hits[1].afterMitigation - hits[0].afterMitigation, 70)
  near(hits[4].afterMitigation, hits[5].afterMitigation)
  near(low.damageEvents[0].damage, hits[0].damage * 1.28)
  const bonded = calc(id, skill, { bondSettings: { raidShip: { count: 2, stacks: 24 } } })
  near(bonded.attack - full.attack, 566 * 0.24)
})

test('贝洛内三个技能按满血档结算模组攻速，旧方案的本体生命比例不影响输出', () => {
  for (const skill of ['skchr_demetr_1', 'skchr_demetr_2', 'skchr_demetr_3']) {
    const run = overrides => calc('chess_char_5_13_a', skill, overrides)
    const moduleId = 'uniequip_002_demetr'
    const full = run({ moduleId })
    const low = run({ moduleId, sixSelfHp: 9 })
    assert.deepEqual(low, full)
    assert.equal(full.speed - run().speed, 10)
  }
})

test('贝洛内一技能在攻击动作开始后双段命中，30 秒窗口按命中截断', () => {
  const run = overrides => calc('chess_char_5_13_a', 'skchr_demetr_1', {
    boss: 'trainingDummy', ...overrides,
  })
  const normal = run()
  assert.equal(normal.window, 30)
  assert.equal(normal.windowStart, '部署起算')
  assert.equal(normal.firstReadySeconds, 4)
  assert.equal(normal.skillUses, 7)
  assert.deepEqual(Array.from(normal.damageEvents.slice(0, 6), event => event.frame), [23, 39, 55, 71, 85, 89])

  const swift = run({ bondSettings: { swiftShip: { count: 2, stacks: 229 } } })
  const hits = swift.damageEvents.filter(event => event.label === '家主的余裕')
  assert.equal(swift.swiftChance, 1)
  assert.equal(swift.skillUses, 33)
  assert.equal(hits.length, 65)
  assert.deepEqual(Array.from(hits.slice(0, 4), event => event.frame), [85, 89, 101, 105])
  assert.equal(hits.at(-1).frame, 597)
  near(swift.total, swift.attack * (4 + 65 * 2.1))
})

test('迅捷根据激活人数和归属选择回技判定，范围与层数随方案码往返', () => {
  const id = 'chess_char_5_13_a', skill = 'skchr_demetr_1'
  const run = (count, stacks, gear = []) => calc(id, skill, {
    bondSettings: { swiftShip: { count, stacks } }, gear,
  })
  assert.equal(run(1, 40).skillUses, 7)
  assert.equal(run(2, 39).skillUses, 7)
  const powered = run(2, 40)
  near(powered.swiftChance, 0.34)
  near(powered.skillUses, 9.578109214750723)
  near(powered.rows.reduce((total, row) => total + row.total, 0), powered.total)
  near(powered.damageEvents.find(event => event.frame === 101).weight, 0.34)

  const gear = ['chess_item_6_03_e_a', 'chess_item_3_04_e_a']
  const member = run(2, 39, gear)
  assert.ok(member.skillUses > 7)
  const both = run(2, 40, gear)
  const firstSkillFrame = Math.round(both.firstReadySeconds * calculator.bossFps)
  const nextSkillHit = both.damageEvents.find(event => event.label === '家主的余裕'
    && event.frame === firstSkillFrame + both.frames + Math.round(both.frames * 7 / 24))
  near(nextSkillHit.weight, 1 - 0.66 ** 2)
  const config = scenario(id, skill, { bondSettings: { swiftShip: { count: 2, stacks: 40 } } })
  const parsed = share.readScenarioCode(share.writeScenarioCode(config))
  assert.equal(parsed.bondSettings.swiftShip.stacks, 40)
  near(calculator.calculate(parsed).total, powered.total)
})

test('迅捷追踪血量时分开结算，重复计算的样本一致且伤害不会超过血量上限', () => {
  const input = scenario('chess_char_5_13_a', 'skchr_demetr_1', {
    boss: 'small', trackHp: true, bondSettings: { swiftShip: { count: 2, stacks: 40 } },
  })
  const result = calculator.calculate(input)
  assert.equal(result.swiftSampled, true)
  assert.ok(result.total > 0 && result.total <= 1000 + 1e-7)
  near(result.damageEvents.reduce((total, hit) => total + hit.applied, 0), result.total)
  near(result.rows.reduce((total, row) => total + row.total, 0), result.total)
  assert.equal(result.points.at(-1).time, 30)
  near(calculator.calculate(input).total, result.total)
})

test('乌尔比安单列船锚，维娜与 Mon3tr 的输出由阻挡条件控制', () => {
  const ulpianus = 'chess_char_5_10_a', anchor = 'skchr_ulpia_3'
  const hit = calc(ulpianus, anchor)
  assert.equal(hit.damageEvents[0].label, '船锚')
  const miss = calc(ulpianus, anchor, { sixSpecial: true })
  assert.ok(hit.total > miss.total && !miss.rows.some(row => row.label === '船锚'))
  for (const [operator, skill] of [['chess_char_5_14_a', 'skchr_siege2_3'], ['chess_char_5_20_a', 'skchr_monstr_3']]) {
    assert.equal(calc(operator, skill).total, 0)
    const blocked = { sixBlocked: true, sixCompanion: true }
    assert.equal(calc(operator, skill, { ...blocked, boss: 'flying' }).total, 0)
    const result = calc(operator, skill, blocked)
    assert.ok(result.total > 0 && result.damageEvents.every(hit => hit.type === '真实'))
  }
})

test('点燃同帧各结算一次爆炸和附击，两击都读取已降低的法抗', () => {
  const result = calc('chess_char_4_02_a', 'skchr_amgoat_2')
  const [burst, direct] = result.damageEvents
  assert.equal(burst.label, '点燃 · 爆炸')
  assert.equal(direct.label, '点燃 · 主目标附击')
  assert.equal(burst.frame, direct.frame)
  near(burst.raw, 608 * 1.14 * 1.55)
  near(burst.afterMitigation, burst.raw * (1 - 0.4 * 0.8))
})

test('假日威龙陈读取Ⅴ阶模组和面板，刻俄柏二技能以 0.4 秒为基础间隔', () => {
  const chen = 'char_1013_chen2', blast = 'skchr_chen2_3', moduleId = 'uniequip_002_chen2'
  const five = calc(chen, blast, { tier: 5, moduleId })
  const six = calc(chen, blast, { tier: 6, moduleId })
  assert.notEqual(five.damageEvents[0].raw, six.damageEvents[0].raw)
  assert.equal(five.damageEvents[0].frame, five.damageEvents[1].frame)
  const ceobe = calc('char_2013_cerber', 'skchr_cerber_2', { tier: 5, sixCompanion: true })
  assert.equal(ceobe.damageEvents[0].frame, 8)
  assert.equal(ceobe.damageEvents[1].label, '剥壳')
  assert.ok(ceobe.shots >= 89)
})

test('薇薇安娜第二次开技增加一段，棘刺永久窗口延后启动，黑键储能一次释放', () => {
  const viviana = 'chess_char_5_11_a', skill = 'skchr_vvana_3'
  const first = calc(viviana, skill)
  const second = calc(viviana, skill, { sixSpecial: true })
  assert.equal(first.damageEvents.length, first.shots * 2)
  assert.equal(second.damageEvents.length, second.shots * 3)
  assert.equal(second.window, 25)
  const thorns = calc('chess_char_5_04_a', 'skchr_thorns_3', { sixSpecial: true })
  assert.ok(thorns.observationWindow && thorns.openingSeconds > thorns.firstReadySeconds)
  assert.equal(thorns.rows.find(row => row.label === '神经腐蚀 · 毒素').hits, 29)
  const stored = calc('chess_char_4_01_a', 'skchr_ebnhlz_3', { sixContacts: 3 })
  assert.equal(stored.damageEvents.filter(hit => hit.label.includes('储能')).length, 3)
  assert.equal(new Set(stored.damageEvents.filter(hit => hit.label.includes('储能')).map(hit => hit.frame)).size, 1)
})

test('转置能量消耗三发，只在折返条件开启时计入额外命中', () => {
  const id = 'chess_char_4_04_a', skill = 'skchr_veen_3'
  const base = calc(id, skill)
  const transposed = calc(id, skill, { sixContacts: 3 })
  assert.equal(base.shots, 21)
  assert.equal(transposed.shots, 19)
  assert.equal(transposed.rows.find(row => row.label === '转置能量').hits, 1)
  const rebound = calc(id, skill, { sixContacts: 3, sixCompanion: true })
  assert.equal(rebound.rows.find(row => row.label === '转置能量 · 折返').hits, 1)
})

test('心烛以独立血池结算，输出记录为一次封顶的生命流失', () => {
  const result = calc('chess_char_5_16_a', 'skchr_etlchi_3', { boss: 'small', sixCompanion: true })
  const transfer = result.damageEvents.filter(hit => hit.label.includes('心烛'))
  assert.ok(transfer.length > 0 && transfer.every(hit => hit.type === '真实'))
  near(transfer.reduce((sum, hit) => sum + hit.applied, 0), 600)
  assert.equal(result.rows.find(row => row.label === '萃血 · 持续伤害').hits, 19)
})

test('鸿雪的打字机有独立攻击面板，战术装备影响迷迭香每段扣防', () => {
  const id = 'chess_char_5_23_a', s3 = 'skchr_bgsnow_3'
  const typewriter = calc(id, s3, { sixCompanion: true })
  const raised = calc(id, s3, { sixCompanion: true, moduleId: 'uniequip_003_bgsnow' })
  const firstShot = result => result.damageEvents.find(hit => hit.label.includes('打字机'))
  near(firstShot(typewriter).raw, firstShot(raised).raw)
  const rose = calc('chess_char_5_15_a', 'skchr_rosmon_3', {
    sixBlocked: true, sixCompanion: true, sixContacts: 2, moduleId: 'uniequip_002_rosmon',
  })
  assert.equal(rose.damageEvents[0].fixedDefenseIgnore, 320)
  assert.deepEqual(Array.from(rose.damageEvents.slice(0, 3), h => h.label), ['“如你所愿”', '歼灭战装备 · 余震', '歼灭战装备 · 余震'])
})

test('迷迭香三技能分别结算直击和另一名被阻挡目标带来的溅射与余震', () => {
  const run = overrides => calc('chess_char_5_15_a', 'skchr_rosmon_3', {
    sixContacts: 2, moduleId: 'uniequip_002_rosmon', ...overrides,
  })
  const direct = run({ sixBlocked: true })
  const overlap = run({ sixBlocked: true, rosmontisSplash: true })
  const splashOnly = run({ sixCompanion: true, rosmontisSplash: true })
  near(overlap.total, direct.total * 2)
  near(splashOnly.total, direct.total)
  assert.equal(run().total, 0)
  assert.equal(splashOnly.damageEvents[0].fixedDefenseIgnore, direct.damageEvents[0].fixedDefenseIgnore)
  assert.deepEqual(Array.from(splashOnly.damageEvents.slice(0, 3), hit => hit.label),
    ['歼灭战装备 · 溅射', '歼灭战装备 · 溅射余震', '歼灭战装备 · 溅射余震'])
})

test('老鲤三技能统计永续后的三十秒，阻挡加速与扣费模组按实战条件结算', () => {
  const run = options => calc('chess_char_5_19_a', 'skchr_lmlee_3', options)
  const base = run()
  assert.equal(base.firstReadySeconds, 10)
  assert.equal(base.window, 30)
  assert.equal(base.shots, 30)
  near(base.damageEvents[0].raw, 743 * 1.37)
  assert.equal(run({ sixBlocked: true }).speed, 114)
  assert.equal(run({ sixBlocked: true, sixSpecial: true, potentialRank: 4 }).speed, 130)
  assert.equal(run({ boss: 'flying' }).shots, 0)

  const stocked = run({ moduleId: 'uniequip_003_lmlee' })
  const perStack = 800 * 0.04
  near(stocked.attack, 800 * 1.37 + 3 * perStack)
  near(stocked.damageEvents.find(hit => hit.frame === 40).raw, stocked.attack + perStack)
  near(stocked.damageEvents.find(hit => hit.frame === 100).raw, stocked.attack + 2 * perStack)
  near(stocked.damageEvents.at(-1).raw, stocked.attack + 2 * perStack)
})

test('可露希尔三技能对单 Boss 每轮一击，援军阻挡使该击攻击力提升至 150%', () => {
  const run = options => calc('chess_char_5_21_a', 'skchr_closur_3', { boss: 'trainingDummy', ...options })
  const base = run()
  const blocked = run({ sixBlocked: true })
  assert.equal(base.window, 30)
  assert.equal(base.firstReadySeconds, 18)
  assert.equal(base.shots, 60)
  assert.equal(blocked.damageEvents.length, base.shots)
  near(base.damageEvents[0].raw, 451 * 1.04 * 1.9)
  near(blocked.total, base.total * 1.5)
  assert.equal(run({ boss: 'flying' }).shots, base.shots)
})

test('凯尔希·思衡托二技能能对空，精锐打完十发且每发为 350% 攻击力的真实伤害', () => {
  const run = options => calc('char_1052_kalts2', 'skchr_kalts2_2', { tier: 5, ...options })
  const result = run({ boss: 'flying' })
  assert.equal(result.firstReadySeconds, 15)
  assert.equal(result.shots, 10)
  assert.equal(result.window, 28.5)
  assert.ok(result.damageEvents.every(hit => hit.type === '真实' && hit.applied === hit.raw))
  near(result.damageEvents[0].raw, 476 * 2.25 * 3.5)
  assert.ok(run({ extraSpeed: 50 }).window < result.window)
  near(run({ extraSpeed: 50 }).total, result.total)
})

test('予愿安洁莉娜二技能吟唱后输出完整 22 秒，三技能按弹药数结算主击和法伤附段', () => {
  const run = (skill, options) => calc('char_1015_aglna2', 'skchr_aglna2_' + skill, { tier: 5, ...options })
  const s2 = run(2, { boss: 'weightFour' })
  assert.equal(s2.firstReadySeconds, 9)
  assert.equal(s2.window, 24.5)
  assert.equal(s2.damageEvents[0].frame, (2.5 + 0.7) * 20)
  assert.equal(s2.shots, 31)
  assert.ok(s2.damageEvents.every(hit => hit.type === '法术'))
  near(s2.damageEvents[0].raw, 739 * (1 + 1.35 + 0.13))
  near(s2.damageEvents[1].raw, s2.attack * 0.35)
  near(run(2, { boss: 'weightFive' }).damageEvents[1].raw, s2.attack * 0.25)
  assert.equal(run(2, { tier: 6 }).window, s2.window)

  const s3 = run(3, { boss: 'flying' })
  assert.equal(s3.firstReadySeconds, 14)
  assert.equal(s3.window, 46.5)
  assert.equal(s3.shots, 31)
  assert.equal(s3.damageEvents.length, s3.shots * 2)
  assert.equal(s3.damageEvents[0].type, '物理')
  assert.equal(s3.damageEvents[1].type, '法术')
  near(s3.damageEvents[0].raw, 739 * (1 + 0.30 + 0.13) * 3.05)
})

test('战绩带入Ⅴ阶贝洛内，模组、技能、盟约和输出条件都能通过方案码恢复', () => {
  const operator = 'chess_char_5_13_a', skill = 'skchr_demetr_3', moduleId = 'uniequip_002_demetr'
  const config = scenario(operator, skill, { boss: 'trainingDummy', sixSelfHp: 75 })
  const profile = catalog.operators[operator].tiers[5][1]
  const [record] = garrison.readGarrisonRecords({ activityId: 'act3autochess', records: [{
    squad: [{ charId: 'char_4193_example', name: '贝洛内', chessLevel: 5, evolvePhase: profile.phase,
      charLevel: profile.level, moduleId, skillId: skill, equips: ['chess_item_3_03_e_a'] }],
    bonds: [{ id: 'siracusaShip', active: true, layer: 12 }],
  }] }).records
  garrison.applyGarrisonLoadout(config, record, record.members[0].loadout)
  config.sixSelfHp = 75
  const decoded = share.readScenarioCode(share.writeScenarioCode(config))
  assert.equal(decoded.tier, 5)
  assert.equal(decoded.operator, operator)
  assert.equal(decoded.moduleId, moduleId)
  assert.equal(decoded.skill, skill)
  assert.equal(decoded.sixSelfHp, 75)
  assert.ok(calculator.calculate(decoded).total > 0)
  near(calculator.calculate(decoded).total, calculator.calculate(config).total)
})

test('Ⅲ阶空弦同轮三箭分别扣防，护盾回技和两件模组各自生效', () => {
  const id = 'chess_char_3_16_a', skill = 'skchr_archet_3'
  const normal = calc(id, skill, { boss: 'trainingDummy' })
  const armored = calc(id, skill)
  const shield = calc(id, skill, { boss: 'trainingDummy', sixSpecial: true })
  assert.equal(normal.window, 20)
  near(normal.attack, 494 * 1.15)
  assert.equal(normal.shots, 20)
  assert.equal(normal.damageEvents.length, 60)
  assert.equal(new Set(normal.damageEvents.slice(0, 3).map(hit => hit.frame)).size, 1)
  near(armored.damageEvents[0].afterMitigation, normal.attack * 0.05)
  assert.equal(normal.firstReadySeconds, 14)
  assert.equal(shield.firstReadySeconds, 9)
  const groundModule = 'uniequip_002_archet', airModule = 'uniequip_003_archet'
  assert.ok(calc(id, skill, { moduleId: groundModule }).shots > normal.shots)
  const xGround = calc(id, skill, { moduleId: airModule })
  const xAir = calc(id, skill, { moduleId: airModule, boss: 'flying' })
  near(xAir.damageEvents[0].raw, xGround.damageEvents[0].raw * 1.1)
  const decoded = share.readScenarioCode(share.writeScenarioCode(scenario(id, skill, { sixSpecial: true, moduleId: airModule })))
  assert.equal(decoded.tier, 3)
  assert.equal(decoded.sixSpecial, true)
  assert.equal(decoded.moduleId, airModule)
  assert.equal(catalog.hasOutputModel(id, skill, 4), false)
})

test('怒潮凛冬五段相隔 1.8 秒，奇迹层数独立影响面板和首次就绪', () => {
  const id = 'chess_char_5_02_a', skill = 'skchr_headb2_3'
  const base = calc(id, skill)
  assert.equal(base.damageEvents.length, 5)
  for (let i = 1; i < base.damageEvents.length; i += 1) {
    const [previous, current] = base.damageEvents.slice(i - 1, i + 1)
    assert.equal(current.frame - previous.frame, 36)
    near(current.raw - previous.raw, 1194 * 0.3 * 2.1)
  }
  const prepared = calc(id, skill, { sixContacts: 2, bondSettings: { miraShip: { count: 2, stacks: 30 } } })
  near(prepared.firstReadySeconds, 17 / 1.6)
  near(prepared.attack - base.attack, 1194 * 0.06)
  assert.ok(prepared.rows.some(row => row.label.includes('高台扩散')))
})

test('远牙远程倍率独立，霍尔海雅的旋风按目标距离和可浮空性结算', () => {
  const id = 'chess_char_4_12_a', skill = 'skchr_fartth_3'
  const gear = { targetDistance: 4.5, moduleId: 'uniequip_002_fartth' }
  const nearShot = calc(id, skill, gear)
  const farShot = calc(id, skill, { ...gear, sixSpecial: true })
  near(farShot.damageEvents[0].raw, nearShot.damageEvents[0].raw * 1.3)
  const single = calc('heyak', 'skchr_heyak_3', { targetDistance: 1 })
  const double = calc('heyak', 'skchr_heyak_3', { targetDistance: 3, sixSpecial: true })
  assert.ok(double.damageEvents[0].raw > single.damageEvents[0].raw)
  assert.ok(double.damageEvents[0].frame > single.damageEvents[0].frame)
  near(double.damageEvents[1].raw, double.damageEvents[0].raw * 1.2)
  assert.equal(calc('heyak', 'skchr_heyak_3', { targetDistance: 6 }).total, 0)
})

test('白铁的装置由实际受击数回技，主击、溅射和本体普攻分别归属', () => {
  const id = 'chess_char_4_15_a', skill = 'skchr_ironmn_3'
  const options = { sixContacts: 1, sixIncomingInterval: 1 }
  const config = calc(id, skill, options)
  const device = config.damageEvents.filter(hit => hit.label === '铁钳号·原型机')
  assert.equal(device.length, 6)
  assert.equal(device[0].frame, 100)
  near(device[0].raw, config.attack * 2.6)
  const splash = calc(id, skill, { ...options, sixSpecial: true })
  near(splash.damageEvents.find(hit => hit.label === '铁钳号·原型机').raw, config.attack * 1.2)
  const self = calc(id, skill, { sixContacts: 1, sixBlocked: true })
  assert.ok(self.damageEvents.length > 0 && self.damageEvents.every(hit => hit.label === '铁钳号·原型机'))
})

test('贝洛内二技能降防叠至八层，冻河的临时加攻到时衰减', () => {
  const bellone = calc('chess_char_5_13_a', 'skchr_demetr_2')
  near(bellone.damageEvents[0].afterMitigation, Math.max(bellone.attack * 1.7 * 0.05, bellone.attack * 1.7 - 930))
  near(bellone.damageEvents[7].afterMitigation, bellone.attack * 1.7 - 440)
  near(bellone.damageEvents[7].afterMitigation, bellone.damageEvents[8].afterMitigation)
  const tocka = calc('chess_char_5_25_a', 'skchr_tocka_3', { sixCompanion: true, sixContacts: 3 })
  const strikes = tocka.damageEvents.filter(hit => hit.type === '物理')
  const boosted = strikes.find(hit => hit.frame >= 60)
  assert.ok(boosted.raw > strikes[0].raw)
  near(strikes.at(-1).raw, strikes[0].raw)
})

test('Ⅴ阶自选读取剑气当前生命、耗弹、可用火球和陷阱触发', () => {
  const high = calc('char_1050_chen3', 'skchr_chen3_3', { tier: 5, trackHp: true })
  near(high.damageEvents[0].raw, 60000)
  const low = calc('char_1050_chen3', 'skchr_chen3_3', { tier: 5, trackHp: true, hp: 1 })
  near(low.damageEvents[0].raw, low.attack * 5.5)
  const angel = 'char_1041_angel2'
  assert.equal(calc(angel, 'skchr_angel2_2', { tier: 5 }).shots, 35)
  assert.equal(calc(angel, 'skchr_angel2_2', { tier: 5, sixCompanion: true }).shots, 40)
  const delivery = calc(angel, 'skchr_angel2_3', { tier: 5, sixSpecial: true })
  assert.equal(delivery.shots, 10)
  assert.equal(delivery.damageEvents[0].label, '投递 · 炮击')
  assert.equal(delivery.damageEvents.length, 51)
  const reed = options => calc('char_1020_reed2', 'skchr_reed2_2', { tier: 5, sixContacts: 1, ...options })
    .damageEvents.filter(hit => hit.label.includes('火球')).length
  assert.equal(reed({}), 14)
  assert.equal(reed({ sixCompanion: true }), 28)
  assert.equal(reed({ elite: false, sixCompanion: true }), reed({ elite: false }))
  assert.equal(reed({ boss: 'flying', sixCompanion: true }), 0)
  const ela = calc('char_4123_ela', 'skchr_ela_3', { tier: 5, sixContacts: 1 })
  assert.equal(ela.damageEvents[0].fragility, 0.25)
  assert.equal(ela.damageEvents.at(-1).fragility, 0)
})
