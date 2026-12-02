import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadModel } from '../scripts/load-model.mjs'

const { calculator, catalog, 'elemental-state': state } = await loadModel('calculator', 'catalog', 'elemental-state')
const scenario = (operator, skill, options = {}) => calculator.readScenario({
  operator, skill: `skchr_${skill}`, boss: 'trainingDummy', gear: [], bondSettings: {}, moduleId: '', ...options,
})
const closeTo = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} 不等于 ${expected}`)

test('四种损伤独立累计，任何一种爆发后共用冷却并在结束帧清条', () => {
  const model = state.createElementalState(catalog.bosses.trainingDummy, 20)
  assert.equal(model.accumulate(0, 'burn', 999), undefined)
  assert.equal(model.accumulate(1, 'necrosis', 999), undefined)
  const nervous = model.accumulate(2, 'nervous', 1000)
  assert.equal(nervous.rule.damage, 6000)
  assert.equal(model.activeAt(1), undefined)
  assert.equal(model.activeAt(201), 'nervous')
  assert.equal(model.accumulate(201, 'corrosion', 5000), undefined)
  assert.equal(model.activeAt(202), undefined)
  assert.equal(model.accumulate(202, 'burn', 1), undefined)
  const burn = model.accumulate(203, 'burn', 999)
  assert.equal(burn.rule.damage, 7000)
  assert.equal(model.resistanceLossAt(402), 20)
  assert.equal(model.resistanceLossAt(403), 0)
  assert.equal(model.accumulate(403, 'corrosion', 1000).rule.damage, 5000)
  assert.equal(model.defenseLoss, 120)
  assert.equal(model.accumulate(563, 'corrosion', 1000).until, 723)
  assert.equal(model.defenseLoss, 240)
})

test('领袖需要 2000 点有效损伤，损伤抵抗独立于元素伤害抗性', () => {
  const target = { ...catalog.bosses[calculator.defaultBoss], epResistance: 50 }
  const model = state.createElementalState(target, 20)
  assert.equal(model.accumulate(0, 'necrosis', 3999), undefined)
  const burst = model.accumulate(1, 'necrosis', 1)
  assert.equal(burst.rule.damagePerSecond, 800)
  assert.equal(burst.until, 301)

  const normalTarget = state.createElementalState({ ...catalog.bosses.trainingDummy, epDamageResistance: 100 }, 20)
  assert.equal(normalTarget.accumulate(0, 'burn', 1000).rule.damage, 7000)
})

test('重锤可以为史尔特尔引爆灼燃，烈性反应只放大爆发冷却内的有来源伤害', () => {
  const input = scenario('chess_char_6_13_a', 'surtr_2', { gear: ['chess_item_4_05_e_b'] })
  const base = calculator.calculate(input)
  assert.equal(base.elementalBursts.length, 1)
  const explosion = base.elementalBursts[0]
  assert.equal(explosion.kind, 'burn')
  assert.equal(explosion.until - explosion.frame, 200)
  assert.equal(base.rows.find(row => row.label === '灼燃爆发').total, 7000)
  const enhanced = calculator.calculate({ ...input, gear: [...input.gear, 'chess_item_5_10_e_b'] })
  for (const [index, event] of enhanced.damageEvents.entries()) {
    const original = base.damageEvents[index]
    const boosted = event.frame > explosion.frame && event.frame < explosion.until && event.label !== '灼燃爆发'
    closeTo(event.applied, original.applied * (boosted ? 1.5 : 1))
  }
  const physical = calculator.calculate(scenario('acrbot', 'acrbot_1', { gear: ['chess_item_4_05_e_a'] }))
  assert.equal(physical.elementalBursts.length, 0)
})

test('塑心一技能跳过爆发期，二技能开启攻击与凋亡，三技能仅施加光环损伤', () => {
  const one = calculator.calculate(scenario('char_245_cello', 'cello_1'))
  assert.equal(one.damageEvents.some(event => event.label === '普通攻击'), false)
  const [firstBreak] = one.elementalBursts
  const artsHits = one.damageEvents.filter(event => event.type === '法术')
  assert.ok(firstBreak)
  assert.equal(artsHits.length, one.shots)
  assert.equal(artsHits.some(event => event.frame > firstBreak.frame && event.frame < firstBreak.until), false)

  const two = calculator.calculate(scenario('char_245_cello', 'cello_2'))
  assert.equal(two.speed, 145)
  assert.equal(two.elementalBursts[0].kind, 'necrosis')

  const three = calculator.calculate(scenario('char_245_cello', 'cello_3'))
  assert.equal(three.shots, 0)
  const first = three.elementalBursts[0]
  const ticks = three.damageEvents.filter(event => event.frame >= first.frame && event.frame < first.until)
  assert.equal(ticks.length, 15)
  assert.ok(ticks.every(event => event.applied === 800))
  assert.equal(ticks.at(-1).frame, first.until - 20)
})

test('塑心 X 模组对精英加快爆发，Y 模组的额外跳伤独立且读取元素脆弱', () => {
  const eliteEnemy = Object.keys(catalog.bosses).find(id => catalog.bosses[id].eliteEnemy)
  assert.ok(eliteEnemy)
  const withX = scenario('char_245_cello', 'cello_2', { tier: 6, moduleId: 'uniequip_002_cello' })
  const basic = calculator.calculate(withX)
  const elite = calculator.calculate({ ...withX, boss: eliteEnemy })
  assert.ok(elite.elementalBursts[0].frame < basic.elementalBursts[0].frame)
  const withY = calculator.calculate(scenario('char_245_cello', 'cello_2', { tier: 6, moduleId: 'uniequip_003_cello' }))
  const normalTick = withY.damageEvents.find(event => event.label === '凋亡爆发')
  const extraTick = withY.damageEvents.find(event => event.label === '凋亡爆发 · 模组附伤')
  assert.equal(normalTick.raw, 800)
  assert.equal(extraTick.raw, 150)
  closeTo(normalTick.applied, 880)
  closeTo(extraTick.applied, 165)
})

test('真言的神经附伤只在爆发已存在时触发，克莱门莎的侵蚀减防穿过冷却持续', () => {
  for (const name of ['mantra_1', 'mantra_2']) {
    const result = calculator.calculate(scenario('chess_char_6_09_a', name))
    assert.ok(result.damageEvents.some(event => event.label.includes('神经附伤')))
    for (const event of result.damageEvents.filter(item => item.label.includes('神经附伤'))) {
      assert.ok(result.elementalBursts.some(burst => burst.kind === 'nervous' && event.frame > burst.frame && event.frame < burst.until))
    }
  }
  const target = Object.keys(catalog.bosses).find(id => catalog.bosses[id].defense === 200 && !catalog.bosses[id].airborne)
  const result = calculator.calculate(scenario('chess_char_6_04_a', 'clemnt_1', { boss: target }))
  const first = result.elementalBursts[0]
  assert.ok(first)
  const before = result.damageEvents.find(event => event.label === '普通攻击' && event.frame < first.frame)
  const after = result.damageEvents.find(event => event.label === '普通攻击' && event.frame >= first.until)
  closeTo(before.raw, result.attack * (0.75 + 0.25 * 1.35))
  closeTo(after.raw, result.attack * (0.5 + 0.5 * 1.35))
  closeTo(after.afterMitigation, after.raw - 80)
})

test('新元素技能的初始及精锐面板均能按合法模组与目标结算', () => {
  for (const [operator, ids] of [['char_245_cello', ['cello_1', 'cello_2', 'cello_3']],
    ['chess_char_6_09_a', ['mantra_1', 'mantra_2']], ['chess_char_6_04_a', ['clemnt_1']]]) {
    for (const [tier, profiles] of Object.entries(catalog.operators[operator].tiers)) {
      for (const [elite, profile] of profiles.entries()) {
        for (const moduleId of ['', ...profile.moduleIds]) {
          for (const skill of ids) {
            for (const boss of ['trainingDummy', calculator.defaultBoss]) {
              const input = scenario(operator, skill, { tier: Number(tier), elite: Boolean(elite), moduleId, boss })
              const result = calculator.calculate(input)
              assert.ok(result && Number.isFinite(result.dps), `${operator}/${tier}/${elite}/${skill}/${moduleId}/${boss}`)
            }
          }
        }
      }
    }
  }
})
