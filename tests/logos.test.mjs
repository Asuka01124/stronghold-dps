import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadModel } from '../scripts/load-model.mjs'

const { calculator, catalog, 'scenario-share': share } = await loadModel('calculator', 'catalog', 'scenario-share')
const operator = 'chess_char_6_08_a'
const delta = 'uniequip_002_logos'
const y = 'uniequip_003_logos'
const sample = (skill, options = {}) => calculator.readScenario({
  operator, skill: 'skchr_logos_' + skill, moduleId: '', gear: [], bondSettings: {}, ...options,
})
const hits = (result, label) => result.damageEvents.filter(event => event.label === label)
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} 不等于 ${expected}`)

test('逻各斯三个技能均按卫戍Ⅵ阶面板结算，远见和奥术每合计三层加攻速', () => {
  const bondSettings = { visiShip: { count: 2, stacks: 2 }, arcaneShip: { count: 2, stacks: 1 } }
  for (const [elite, attack, level, speed] of [[false, 556, 4, 101], [true, 632, 7, 102]]) {
    for (const [skill, window] of [[1, 30], [2, 20], [3, 30]]) {
      const input = sample(skill, { elite, bondSettings })
      assert.equal(calculator.profile(input).attack, attack)
      assert.equal(calculator.selectedSkill(input).level, level)
      const result = calculator.calculate(input)
      assert.equal(result.window, window)
      assert.equal(result.speed, speed)
      assert.ok(result.dps > 0)
    }
  }
})

test('提喻保持 0.5 秒固定间隔，五秒锁定爬满倍率，首击即吃到减法抗和固定法伤', () => {
  const run = extraSpeed => calculator.calculate(sample(2, { extraSpeed }))
  const result = run(250)
  const primary = hits(result, '提喻')
  assert.equal(result.fixedTiming, true)
  assert.equal(result.shots, 40)
  assert.equal(run(0).dps, result.dps)
  assert.equal(primary[0].frame, 10)
  assert.equal(primary[10].frame - primary[0].frame, 100)
  near(primary[0].raw, 632 * 0.5 + 150)
  near(primary[10].raw, 632 * 1.5 + 150)
  near(primary[39].raw, primary[10].raw)
  near(primary[0].afterMitigation, primary[0].raw * (1 - (catalog.bosses[calculator.defaultBoss].resistance - 10) / 100))
})

test('延异视阈每次只打一发主击，Y 模组结算两次天赋并缩短对领袖首次开技时间', () => {
  const normal = calculator.calculate(sample(3))
  const modified = calculator.calculate(sample(3, { moduleId: y }))
  const primary = hits(modified, '延异视阈')
  const echo = hits(modified, '语汇演化 · 法术（期望）')
  assert.equal(primary.length, modified.shots)
  assert.equal(echo.length, 2 * modified.shots)
  assert.ok(echo.every(event => event.weight === 0.4))
  near(echo[0].raw, modified.attack * 0.65 + 150)
  assert.equal(normal.firstReadySeconds, 27)
  near(modified.firstReadySeconds, 12.8)
  const dummy = calculator.calculate(sample(3, { moduleId: y, boss: 'trainingDummy' }))
  assert.equal(dummy.firstReadySeconds, 27)
})

test('Δ 模组以期望累积凋亡，爆发后语汇演化产生元素附伤', () => {
  const result = calculator.calculate(sample(2, { moduleId: delta }))
  const burst = result.elementalBursts[0]
  assert.equal(burst.kind, 'necrosis')
  assert.ok(hits(result, '凋亡爆发').length > 0)
  const procs = hits(result, '语汇演化 · 元素（期望）')
  assert.ok(procs.length > 0)
  assert.ok(procs.every(event => event.weight === 0.6 && event.frame >= burst.frame && event.frame < burst.until))
  near(procs[0].raw, result.attack * 0.6)
})

test('殁亡在常规生命低于阈值时斩杀，领袖的理论输出维持技能窗口', () => {
  const regular = calculator.calculate(sample(1, { boss: 'enemy_1000_gopro_2:0', hp: 50, trackHp: true }))
  assert.equal(regular.shots, 0)
  assert.equal(regular.damageEvents[0].label, '殁亡 · 斩杀')
  assert.equal(regular.damageEvents[0].applied, 850)
  const boss = calculator.calculate(sample(1, { hp: 0.01, trackHp: true }))
  assert.ok(boss.shots > 0)
  assert.equal(hits(boss, '殁亡 · 斩杀').length, 0)
})

test('远见计算累计资金和 80、150 层折扣，方案码恢复原有层数', () => {
  for (const [stacks, funds, discount] of [[9, 0, 0], [10, 2, 0], [79, 14, 0], [80, 16, 1], [149, 28, 1], [150, 30, 2]]) {
    const rewards = calculator.foresightRewards(stacks)
    assert.equal(rewards.funds, funds)
    assert.equal(rewards.priceDiscount, discount)
  }
  const input = sample(3, { bondSettings: { visiShip: { count: 2, stacks: 150 } } })
  const restored = share.readScenarioCode(share.writeScenarioCode(input))
  assert.equal(restored.bondSettings.visiShip.stacks, 150)
  assert.equal(calculator.calculate(restored).speed, 200)
})
