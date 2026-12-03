import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadModel } from '../scripts/load-model.mjs'

const { calculator, catalog, 'core-bonds': core, 'scenario-share': share } = await loadModel(
  'calculator', 'catalog', 'core-bonds', 'scenario-share',
)
const sample = (operator, skill, id, count, stacks = 0, options = {}) => calculator.readScenario({
  operator, skill, boss: 'trainingDummy', gear: [], moduleId: '',
  bondSettings: id ? { [id]: { count, stacks } } : {}, ...options,
})
const events = (result, label) => result.damageEvents.filter(event => event.label === label)
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} 不等于 ${expected}`)

test('十个新版主盟约均可启用，六人档和可调条件随方案码保存', () => {
  assert.equal(catalog.catalog.bondVersion.clientVersion, '2.8.01')
  const ids = ['yanShip', 'sargonShip', 'victoriaShip', 'kjeragShip', 'egirShip', 'siracusaShip',
    'kazimierzShip', 'ursusShip', 'iberiaShip', 'lethaniaShip']
  const bondSettings = Object.fromEntries(ids.map(id => {
    assert.equal(calculator.defaultBond(id).count, 3)
    assert.equal(catalog.modeledBonds.get(id).upgrade.count, 6)
    return [id, { count: 6, stacks: 40 }]
  }))
  const scenario = sample('chess_char_6_06_a', 'skchr_whitw2_3', '', 0, 0,
    { bondSettings, coreBonds: { egirAttack: 120, sargonCasts: 2, lethaniaBands: 2, lethaniaBandSeconds: 3.7 } })
  const restored = share.readScenarioCode(share.writeScenarioCode(scenario))
  assert.equal(calculator.activeBondKinds(restored), 10)
  assert.equal(restored.bondSettings.kazimierzShip.count, 6)
  assert.equal(restored.coreBonds.egirAttack, 120)
  assert.equal(restored.coreBonds.sargonCasts, 2)
  assert.equal(restored.coreBonds.lethaniaBands, 2)
  assert.equal(restored.coreBonds.lethaniaBandSeconds, 3.7)
  assert.equal(share.readScenarioCode('SD4A').coreBonds.lethaniaBands, 0)
})

test('炎的六人档按新版 20% 攻击力施加损伤，并缩短元素爆发时间', () => {
  const settings = { yanShip: { count: 6, stacks: 40 } }
  const input = { settings, conditions: core.defaultCoreBonds, member: () => true, age: 0, fps: 20 }
  const model = core.createCoreBondModel(input)
  near(model.attackBonus, 0.23 + 40 * 0.009)
  near(model.yanInjury, 0.2)
  near(model.breakRecovery, 1.4)
  const foreigner = core.createCoreBondModel({ ...input, member: () => false })
  assert.equal(foreigner.yanInjury, 0)
  near(foreigner.breakRecovery, model.breakRecovery)
  const result = calculator.calculate(sample('char_103_angel', 'skchr_angel_2', 'yanShip', 6, 900, { extraSpeed: 300 }))
  assert.ok(result.elementalBursts.length > 0)
  assert.ok(result.elementalBursts[0].until - result.elementalBursts[0].frame < 8 * 20)
})

test('真言保留萨尔贡同期开技的攻速，进阶流沙不计伤害、扣血和奥术减抗', () => {
  const run = (count, sargonCasts = 2) => calculator.calculate(
    sample('chess_char_6_09_a', 'skchr_mantra_2', '', 0, 0, {
      boss: calculator.defaultBoss, trackHp: true,
      bondSettings: { sargonShip: { count, stacks: 0 }, arcaneShip: { count: 3, stacks: 0 } },
      coreBonds: { sargonCasts },
    }),
  )
  const basic = run(3)
  const advanced = run(6)
  assert.equal(advanced.speed, run(6, 0).speed + 24)
  assert.equal(basic.changingSpeed, true)
  assert.ok(advanced.damageEvents.length > 0)
  assert.deepEqual(advanced, basic)
  assert.ok(advanced.damageEvents.every(hit => !hit.label.startsWith('萨尔贡 · 流沙')))
})

test('缇缇二技能无自身伤害时保持零 DPS，旧方案保留同期人数并忽略流沙开关', () => {
  const scenario = sample('char_4056_titi', 'skchr_titi_2', 'sargonShip', 6, 0, {
    tier: 6, boss: calculator.defaultBoss, trackHp: true, coreBonds: { sargonCasts: 2 },
  })
  const legacy = { ...scenario, coreBonds: { ...scenario.coreBonds, sargonSand: true } }
  const restored = share.readScenarioCode(share.writeScenarioCode(legacy))
  assert.equal(restored.coreBonds.sargonCasts, 2)
  assert.equal(Object.hasOwn(restored.coreBonds, 'sargonSand'), false)
  const result = calculator.calculate(restored)
  assert.equal(result.speed, 124)
  assert.equal(result.shots, 0)
  assert.equal(result.dps, 0)
  assert.equal(result.damageEvents.length, 0)
})

test('谢拉格寒风以新版 25 秒为间隔，并可按给定状态结算冷冻增伤', () => {
  const model = core.createCoreBondModel({ settings: { kjeragShip: { count: 6, stacks: 0 } },
    conditions: core.defaultCoreBonds, member: () => true, age: 0, fps: 20 })
  assert.deepEqual([499, 500, 899, 900, 1000].map(frame => model.damageAt(frame)), [1.25, 1.35, 1.35, 1.25, 1.35])
  const run = cold => calculator.calculate(sample('chess_char_6_14_a', 'skchr_blkkgt_3', 'kjeragShip', 3, 10,
    { coreBonds: { kjeragCold: cold } }))
  near(run(true).total / run(false).total, 1.45 / 1.25)
})

test('阿戈尔吞噬增加攻击面板，乌萨斯阻挡法伤只在六人档生效', () => {
  const egir = attack => calculator.calculate(sample('chess_char_6_04_a', 'skchr_clemnt_1', 'egirShip', 3, 0,
    { coreBonds: { egirAttack: attack } }))
  near(egir(200).attack - egir(0).attack, 200)
  const ursus = count => calculator.calculate(sample('chess_char_6_16_a', 'skchr_oxi_3', 'ursusShip', count, 40,
    { coreBonds: { ursusBlock: true } }))
  const advanced = ursus(6)
  const blocks = events(advanced, '乌萨斯 · 阻挡法伤')
  assert.equal(events(ursus(3), '乌萨斯 · 阻挡法伤').length, 0)
  assert.equal(blocks[0].frame, 20)
  near(blocks[0].raw, advanced.attack * 0.6)
})

test('叙拉古攻速随部署计时到期，三技能沿用新版 3% 真伤并保留 10 秒尾窗', () => {
  const lappland = { fieldSeconds: 30, bodyHits: true }
  const run = count => calculator.calculate(sample('chess_char_6_06_a', 'skchr_whitw2_3', 'siracusaShip', count, 0, { lappland }))
  const result = run(6)
  const own = events(result, '本体 · 普通攻击')
  const trueHits = events(result, '叙拉古 · 真实附伤（期望）')
  assert.equal(result.speed, 125)
  assert.equal(result.changingSpeed, true)
  assert.equal(own[0].frame, 21)
  assert.equal(own.at(-1).frame - own.at(-2).frame, 26)
  assert.ok(trueHits.some(hit => hit.frame >= 40))
  assert.ok(trueHits.every(hit => hit.frame < 240 && hit.raw === 5000 && hit.weight === 0.03))
  assert.equal(events(run(3), '叙拉古 · 真实附伤（期望）').length, 0)
})

test('卡西米尔按部署数加攻并封顶，六人档附带新版 55% 攻击力真伤', () => {
  const input = deployments => sample('chess_char_6_05_a', 'skchr_nearl2_2', 'kazimierzShip', 6, 0,
    { coreBonds: { kazimierzDeployments: deployments } })
  const profile = calculator.profile(input(0))
  const capped = calculator.calculate(input(5))
  near(capped.attack - calculator.calculate(input(0)).attack, profile.attack * profile.attackMultiplier * 0.5)
  near(events(capped, '卡西米尔 · 真实附伤')[0].raw, capped.attack * 0.55)
})

test('伊比利亚持续法伤叠至十层，六人档每层翻倍且不会自触发', () => {
  const run = count => calculator.calculate(sample('chess_char_3_04_a', 'skchr_highmo_2', 'iberiaShip', count, 0,
    { extraSpeed: 250 }))
  const normal = run(3)
  const advanced = run(6)
  const dots = events(normal, '伊比利亚 · 持续法伤')
  assert.ok(dots.length > 5)
  assert.ok(dots.every(event => event.raw <= normal.attack * 1.1 + 1e-8))
  near(dots.at(-1).raw, normal.attack * 1.1)
  near(events(advanced, '伊比利亚 · 持续法伤').at(-1).raw, dots.at(-1).raw * 2)
})

test('莱塔尼亚计入干员加攻和乐部攻速，召唤物攻击不扣除 Boss 血量', () => {
  const input = sample('chess_char_4_02_a', 'skchr_amgoat_3', 'lethaniaShip', 6, 0,
    { boss: calculator.defaultBoss, trackHp: true, coreBonds: { lethaniaBands: 2, lethaniaBandSeconds: 2.5 } })
  const result = calculator.calculate(input)
  const noBands = calculator.calculate({ ...input, coreBonds: core.defaultCoreBonds })
  assert.equal(result.speed, noBands.speed + 40)
  assert.equal(result.attack, noBands.attack)
  assert.equal(result.changingSpeed, true)
  assert.ok(result.damageEvents.length > 0)
  assert.deepEqual(new Set(Array.from(result.damageEvents, hit => hit.label)), new Set(Array.from(noBands.damageEvents, hit => hit.label)))
  near(result.damageEvents.at(-1).remainingHp, catalog.bosses[input.boss].hp - result.total)
  const config = { settings: input.bondSettings, conditions: input.coreBonds, member: () => true, age: 0, fps: 20 }
  const model = core.createCoreBondModel(config)
  near(model.attackBonus, 0.3)
  assert.equal(model.speedAt(49), 40)
  assert.equal(model.speedAt(50), 0)
  assert.equal(model.periodicHits(120, () => 1000, catalog.bosses.trainingDummy).length, 0)
  const baseTier = core.createCoreBondModel({ ...config, settings: { lethaniaShip: { count: 3, stacks: 0 } } })
  const otherOperator = core.createCoreBondModel({ ...config, member: () => false })
  near(baseTier.attackBonus, 0.3)
  assert.equal(baseTier.speedAt(0), 0)
  assert.equal(otherOperator.speedAt(0), 0)
  assert.equal(otherOperator.attackBonus, 0)
})

test('莱塔尼亚旧方案保留乐部数量和默认时长，丢弃小节数量', () => {
  const input = sample('chess_char_4_02_a', 'skchr_amgoat_3', 'lethaniaShip', 6)
  const legacy = { ...input, coreBonds: { ...input.coreBonds, lethaniaMeasures: 2, lethaniaBands: 1 } }
  delete legacy.coreBonds.lethaniaBandSeconds
  const restored = share.readScenarioCode(share.writeScenarioCode(legacy))
  assert.equal(restored.coreBonds.lethaniaBands, 1)
  assert.equal(restored.coreBonds.lethaniaBandSeconds, 7)
  assert.equal(Object.hasOwn(restored.coreBonds, 'lethaniaMeasures'), false)
})
