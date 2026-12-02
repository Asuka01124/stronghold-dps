import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadModel } from '../scripts/load-model.mjs'

const { calculator, catalog, 'scenario-share': share } = await loadModel('calculator', 'catalog', 'scenario-share')
const regular = 'chess_item_3_01_e_a'
const advanced = 'chess_item_3_01_e_b'
const moduleId = 'uniequip_002_morphs'
const victoria = (count, stacks) => ({ victoriaShip: { count, stacks } })
const setup = (overrides = {}) => calculator.readScenario({
  operator: 'char_4152_morphs', skill: 'skchr_morphs_3', gear: [regular], moduleId,
  bondSettings: {}, ...overrides,
})
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} 不等于 ${expected}`)

test('维多利亚必须达到 3 人且干员确实穿戴装备，模组和空装备栏不触发', () => {
  const input = setup()
  const baseline = calculator.calculate(input)
  near(calculator.calculate({ ...input, bondSettings: victoria(2, 200) }).total, baseline.total)
  near(calculator.calculate({ ...input, bondSettings: victoria(3, 0) }).total, baseline.total * 1.25)
  const stacked = calculator.calculate({ ...input, bondSettings: victoria(3, 50) })
  near(stacked.total, baseline.total * 1.65)
  near(stacked.attack, baseline.attack)

  const noGear = setup({ gear: ['none', 'none', regular] })
  near(calculator.calculate({ ...noGear, bondSettings: victoria(6, 50) }).total, calculator.calculate(noGear).total)
  const other = setup({ operator: 'chess_char_6_05_a', skill: 'skchr_nearl2_1', moduleId: '' })
  near(calculator.calculate({ ...other, bondSettings: victoria(6, 50) }).total, calculator.calculate(other).total)
})

test('维多利亚 6 人档按普通与进阶装备分别加攻，自发制造改用装备共享方向', () => {
  assert.equal(catalog.equipment[advanced].advanced, true)
  for (const [gear, bonus] of [[[regular], 0.4], [[advanced], 0.8], [[regular, advanced], 1.2]]) {
    const input = setup({ gear, bondSettings: victoria(5, 50) })
    const base = calculator.calculate(input)
    const six = calculator.calculate({ ...input, bondSettings: victoria(6, 50) })
    const profile = calculator.profile(input)
    const panel = (profile.attack + catalog.modules[moduleId].phases[3].stats.atk) * profile.attackMultiplier
    near(six.attack - base.attack, panel * bonus)
    near(six.damageEvents[0].multiplier, 1.65)
    const shareDirection = calculator.calculate({ ...input, bondSettings: victoria(6, 50), strategy: catalog.victoriaStrategy })
    near(shareDirection.attack, base.attack)
    near(shareDirection.total, base.total)
  }
})

test('维多利亚提高莫菲丝本体和碰撞伤害，卡尔顿独立攻击保留自己的伤害', () => {
  const input = setup({ morphs: { attackers: 1, defeats: 1 } })
  const base = calculator.calculate(input)
  const boosted = calculator.calculate({ ...input, bondSettings: victoria(3, 50) })
  for (const [label, ratio] of [['美梦无尽时', 1.65], ['卡尔顿 · 碰撞', 1.65], ['卡尔顿 · 攻击', 1]]) {
    near(boosted.rows.find(row => row.label === label).total, base.rows.find(row => row.label === label).total * ratio)
  }
})

test('维多利亚人数、层数和自发制造方向随方案码保存', () => {
  const input = setup({ gear: [regular, advanced], bondSettings: victoria(6, 123), strategy: catalog.victoriaStrategy })
  const restored = share.readScenarioCode(share.writeScenarioCode(input))
  assert.equal(restored.bondSettings.victoriaShip.count, 6)
  assert.equal(restored.bondSettings.victoriaShip.stacks, 123)
  assert.equal(restored.strategy, catalog.victoriaStrategy)
  assert.ok(!share.readScenarioCode('SD4A').bondSettings.victoriaShip)
})
