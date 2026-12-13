import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadModelWithTargetOverrides } from '../scripts/load-model.mjs'

const boss = { name: '测试领袖', label: '测试领袖', kind: 'boss', hp: 1e9, defense: 0, resistance: 0, lowHp: false }
const { calculator, catalog, 'scenario-share': share, 'gear-model': gearModel } = await loadModelWithTargetOverrides({
  gearTest: boss, gearArmor: { ...boss, defense: 800, resistance: 30 }, gearRes: { ...boss, resistance: 90 },
}, 'calculator', 'catalog', 'scenario-share', 'gear-model')

const item = (id, advanced = false) => `chess_item_${id}_e_${advanced ? 'b' : 'a'}`
const scenario = (gear = [], overrides = {}) => calculator.readScenario({
  operator: 'char_010_chen', tier: 6, skill: 'skchr_chen_1', boss: 'gearTest', moduleId: '', bondSettings: {}, gear, ...overrides,
})
const calc = (gear, overrides) => calculator.calculate(scenario(gear, overrides))
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-7, `${actual} ≠ ${expected}`)
const panel = calculator.profile(scenario())
const baseAttack = panel.attack * panel.attackMultiplier

test('转职预设保留已有同盟约装备，先补空栏，再从末栏替换', () => {
  const morph = item('6_03')
  const scope = item('3_02')
  const advanced = item('3_02', true)
  const hammer = item('4_05')
  const knife = item('3_03')
  const gloves = item('2_10')
  const gear = [advanced, hammer, 'none']
  assert.deepEqual(Array.from(gearModel.conversionLoadout(gear, 3, 'preciShip')), [advanced, hammer, morph])
  assert.deepEqual(gear, [advanced, hammer, 'none'])
  assert.deepEqual(Array.from(gearModel.conversionLoadout([hammer, knife, gloves], 3, 'preciShip')), [hammer, scope, morph])
  assert.deepEqual(Array.from(gearModel.conversionLoadout([morph, null], 2, 'preciShip')), [morph, scope])
  assert.equal(gearModel.conversionLoadout([advanced], 1, 'preciShip'), null)

  const converted = scenario(gearModel.conversionLoadout([hammer, 'none'], 2, 'preciShip'))
  assert.equal(calculator.hasBond(converted, 'preciShip'), true)
  assert.equal(gearModel.advancedScopeEquipment, advanced)
})

test('普通和进阶固定加攻按基础攻击力相加', () => {
  const empty = calc([])
  for (const [id, normal, advanced] of [['3_08', .25, .45], ['2_03', .2, .35], ['1_05', .4, .6], ['5_01', .3, .5]]) {
    close(calc([item(id)]).attack, empty.attack + baseAttack * normal)
    close(calc([item(id, true)]).attack, empty.attack + baseAttack * advanced)
  }
  close(calc([item('3_08'), item('1_05', true)]).attack, empty.attack + baseAttack * .85)
})

test('谢拉格不融冰只提供转职归属，普通和进阶均不施加寒冷', () => {
  const morph = item('6_03')
  const ordinary = item('4_10')
  const advanced = item('4_10', true)
  const options = { bondSettings: { kjeragShip: { count: 3, stacks: 0 } } }
  const baseline = calc([], options)
  assert.equal(calculator.hasBond(scenario(), 'kjeragShip'), false)
  assert.deepEqual(Array.from(gearModel.conversionLoadout([morph, 'none'], 2, 'kjeragShip')), [morph, ordinary])
  assert.deepEqual(Array.from(gearModel.conversionLoadout([advanced, 'none'], 2, 'kjeragShip')), [advanced, morph])
  for (const ice of [ordinary, advanced]) {
    assert.equal(calculator.hasBond(scenario([ice], options), 'kjeragShip'), false)
    assert.deepEqual(calc([ice], options), baseline)
    const converted = scenario([morph, ice], options)
    assert.equal(calculator.hasBond(converted, 'kjeragShip'), true)
    const result = calculator.calculate(converted)
    close(result.total, baseline.total * 1.25)
    assert.ok(result.damageEvents.every(event => event.multiplier === 1.25))
  }
})

test('卡西米尔竞技旗按部署时间逐击增伤，普通、进阶分别衰减且多面旗独立乘算', () => {
  const baseline = calc([])
  const first = baseline.damageEvents[0]
  const firstSeconds = first.frame / calculator.bossFps
  const ordinary = item('4_04'), advanced = item('4_04', true)
  for (const [age, normalScale, advancedScale] of [[14.95, 1.35, 1.6], [15, 1.35, 1.6], [15.5, 1.31, 1.53], [19, 1.03, 1.04], [19.5, 1, 1]]) {
    const field = { gearFlagFieldSeconds: age - firstSeconds }
    for (const [gear, scale] of [[[ordinary], normalScale], [[advanced], advancedScale], [[ordinary, advanced], normalScale * advancedScale]]) {
      const result = calc(gear, field)
      close(result.attack, baseline.attack)
      close(result.damageEvents[0].applied, first.applied * scale)
    }
  }
  close(calc([ordinary]).damageEvents[0].applied, first.applied * 1.35)
})

test('竞技旗在技能窗口自动计入自然回技时间，并支持分享手动在场时间', () => {
  const gear = [item('4_04', true)]
  const options = { operator: 'chess_char_6_16_a', skill: 'skchr_oxi_3' }
  close(calc(gear, options).total, calc(gear, { ...options, gearFlagFieldSeconds: 7 }).total)
  close(calc(gear, { ...options, gearFlagFieldSeconds: 20 }).total, calc([], options).total)
  const adjusted = scenario(gear, { ...options, gearFlagFieldSeconds: 15.55 })
  assert.equal(share.readScenarioCode(share.writeScenarioCode(adjusted)).gearFlagFieldSeconds, 15.55)
})

test('莱塔尼亚小鼓在部署窗口按击倒时点和装备品级回复技力', () => {
  const ordinary = item('4_09')
  const advanced = item('4_09', true)
  const times = { gearDrumDefeatTimes: [1.1, 1.1, 10] }
  const firstHit = (result, name) => result.damageEvents.find(event => event.label === name).frame

  const base = calc([ordinary])
  const early = calc([ordinary], times)
  const stronger = calc([advanced], times)
  assert.equal(early.windowStart, '部署起算')
  assert.equal(early.window, 30)
  assert.equal(firstHit(base, '鞘击'), 130)
  assert.equal(firstHit(early, '鞘击'), 52)
  assert.equal(firstHit(stronger, '鞘击'), 26)
  const boosted = calc([advanced], { ...times, supports: ['tocka'] })
  assert.equal(boosted.tockaStartSeconds, 1.1)
  assert.equal(firstHit(boosted, '鞘击'), 26)
  const opening = calc([advanced], { gearDrumDefeatTimes: [0, 0], supports: ['tocka'] })
  assert.equal(opening.tockaStartSeconds, 0)
  assert.equal(opening.speed, base.speed + 35)
  assert.ok(stronger.total > early.total)
  assert.equal(calc([advanced], { gearDrumDefeatTimes: [30, 30] }).total, base.total)
  assert.equal(calc([], times).total, base.total)

  const ifrit = { operator: 'char_134_ifrit', skill: 'skchr_ifrit_2' }
  assert.equal(firstHit(calc([advanced], { ...ifrit, ...times }), '炎爆'), 58)
  assert.equal(firstHit(calc([], ifrit), '炎爆'), 174)
  const fixed = { skill: 'skchr_chen_2' }
  assert.equal(calc([advanced], { ...fixed, ...times }).total, calc([], fixed).total)

  const configured = scenario([advanced], { gearDrumDefeatTimes: [10, -1, 1.1, 1.1, 31, '5'] })
  const code = share.writeScenarioCode(configured)
  assert.deepEqual(Array.from(share.readScenarioCode(code).gearDrumDefeatTimes), [1.1, 1.1, 10])
})

test('炎国短刀只在开技能时叠层，当前释放立即吃到攻击力且十层封顶', () => {
  const empty = calc([])
  const stacked = calc([item('3_03'), item('3_03', true)])
  const charged = empty.damageEvents.findIndex(event => event.label !== '普通攻击')
  assert.ok(charged > 0)
  close(stacked.damageEvents[0].raw, empty.damageEvents[0].raw)
  close(stacked.damageEvents[charged].raw, (empty.attack + baseAttack * .13) * empty.damageEvents[charged].raw / empty.attack)
  const active = { skill: 'skchr_chen_2', gearPriorCasts: 9 }
  const expected = calc([], active).attack + baseAttack * .8
  close(calc([item('3_03', true)], active).attack, expected)
  close(calc([item('3_03', true)], { ...active, gearPriorCasts: 10 }).attack, expected)
})

test('乌萨斯呼吸器首次部署已有加成，普通和进阶各用自己的叠层上限', () => {
  const base = calc([]).attack
  for (const [advanced, start, max] of [[false, .2, .4], [true, .3, .9]]) {
    close(calc([item('3_12', advanced)]).attack, base + baseAttack * start)
    close(calc([item('3_12', advanced)], { gearRedeploys: 3 }).attack, base + baseAttack * max)
  }
})

test('双模机械臂根据 Boss 防抗切换伤害类型', () => {
  assert.equal(calc([item('5_01')], { boss: 'gearArmor' }).damageEvents[0].type, '法术')
  assert.equal(calc([item('5_01')], { boss: 'gearRes' }).damageEvents[0].type, '物理')
})

test('电流重锤按已麻痹概率穿透，Boss 每次行动消耗一层', () => {
  const gear = [item('5_07')]
  const options = { boss: 'gearArmor' }
  const unmarked = calc(gear, options).damageEvents
  const marked = calc(gear, { ...options, gearPalsy: true }).damageEvents
  const spends = calc(gear, { ...options, gearPalsy: true, gearBossAttackInterval: .1 }).damageEvents
  const expected = (raw, chance) => Math.max(raw * .05, raw - 800) * (1 - chance) + Math.max(raw * .05, raw - 560) * chance
  close(unmarked[0].afterMitigation, expected(unmarked[0].raw, 0))
  close(unmarked[1].afterMitigation, expected(unmarked[1].raw, .05))
  close(marked[0].afterMitigation, expected(marked[0].raw, 1))
  close(spends[0].afterMitigation, unmarked[0].afterMitigation)
  const arts = calc(gear, { ...options, skill: 'skchr_chen_2', gearPalsy: true }).damageEvents.find(hit => hit.type === '法术')
  close(arts.afterMitigation, arts.raw * .79)
})

test('终极重锤自动继承自身重锤，队友的同类特殊效果只算一次', () => {
  const gear = [item('6_11'), item('3_09')]
  const speed = calc([item('3_09')]).speed
  const base = calc([item('3_09')]).attack
  const extra = calc(gear, { gearHammerMask: 1 | 4 | 16, boss: 'gearArmor', gearPalsy: true })
  close(extra.attack, base + baseAttack * .6)
  close(extra.speed, speed + 30)
  close(calc(gear, { gearHammerMask: 4 }).attack, calc(gear).attack)
})

test('装备附伤逐段结算，不以自己的附伤递归触发', () => {
  const normal = calc([item('3_14')])
  const advanced = calc([item('3_14', true)])
  const extra = result => result.rows.find(row => row.label.startsWith('伊比利亚骨刺刀'))
  assert.ok(extra(normal).hits > 0)
  close(extra(advanced).hits, extra(normal).hits * 2)
  close(extra(advanced).total, extra(normal).total * 2)
  const radiant = calc([item('6_12')], { boss: 'gearArmor' })
  const radiantRow = radiant.rows.find(row => row.label.startsWith('天马之耀'))
  assert.equal(radiantRow.type, '真实')
  close(radiantRow.total, radiant.attack * .3 * radiantRow.hits)
})

test('三组合成装备与直接装备成品等价，且维多利亚只计一件', () => {
  for (const [parts, product] of [[['6_01', '5_05'], '6_12'], [['6_07', '4_13'], '6_08'], [['6_09', '4_14'], '6_10']]) {
    const settings = { gearKineticStacks: 60, bondSettings: { victoriaShip: { count: 6, stacks: 60 } } }
    const composed = scenario(parts.map(id => item(id)), settings)
    assert.deepEqual(Array.from(calculator.worn(composed), gear => gear.name), [catalog.equipment[item(product)].name])
    assert.deepEqual(calculator.calculate(composed), calc([item(product)], settings))
  }
})

test('动能加速器缩短后续间隔，单手弩在扣防后取两种伤害的期望，满层轰击弩计溅射', () => {
  const base = calc([], { boss: 'gearArmor' })
  const bow = calc([item('4_13')], { boss: 'gearArmor' })
  const raw = base.damageEvents[0].raw
  const mitigated = value => Math.max(value * .05, value - 800)
  close(bow.damageEvents[0].applied, .7 * mitigated(raw) + .3 * mitigated(raw * 1.3))
  assert.ok(calc([item('6_07')]).shots > calc([]).shots)
  const cannon = calc([item('6_08')], { gearKineticStacks: 60 })
  const splash = cannon.damageEvents.filter(hit => hit.label.startsWith('动能轰击弩'))
  assert.ok(splash.length > 0)
  assert.ok(splash.every((hit, index) => hit.weight === .3 && (!index || hit.frame - splash[index - 1].frame >= 10)))
  close(splash[0].raw, cannon.attack)
})

test('汲取者之镰在瞬发强化段翻倍，普通攻击只吃基础加成，装备条件可分享', () => {
  const base = calc([])
  const scythe = calc([item('6_10')])
  const charged = result => result.damageEvents.find(hit => hit.label !== '普通攻击')
  close(scythe.damageEvents[0].raw, base.damageEvents[0].raw + baseAttack * .3)
  close(charged(scythe).raw, (base.attack + baseAttack * .6) * charged(base).raw / base.attack)
  const input = scenario([item('6_11'), item('6_08')], {
    gearPriorCasts: 10, gearHammerMask: 19, gearRedeploys: 2, gearKineticStacks: 43, gearPalsy: true, gearBossAttackInterval: 1.4,
  })
  assert.equal(JSON.stringify(share.readScenarioCode(share.writeScenarioCode(input))), JSON.stringify(input))
})
