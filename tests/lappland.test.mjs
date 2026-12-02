import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadModel } from '../scripts/load-model.mjs'

const { calculator, 'scenario-share': share } = await loadModel('calculator', 'scenario-share')
const operator = 'chess_char_6_06_a'
const wolfModule = 'uniequip_002_whitw2'
const scenario = (skill, options = {}) => calculator.readScenario({
  operator, skill: 'skchr_whitw2_' + skill, moduleId: '', gear: [], bondSettings: {}, ...options,
})
const wolfHits = (result, wolf) => result.damageEvents.filter(event => event.label === `浮游单元 ${wolf} · 攻击`)
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} 不等于 ${expected}`)

test('荒芜拉普兰德使用Ⅵ阶固定卡位的初始、精锐、技能等级与狼时', () => {
  assert.equal(calculator.example(operator).moduleId, wolfModule)
  for (const [elite, attack, level, s2Duration, moduleId] of [[false, 287, 4, 15, ''], [true, 323, 7, 18, wolfModule]]) {
    for (const [skill, window] of [[1, 30], [2, s2Duration], [3, 40]]) {
      const input = scenario(skill, { elite, moduleId: wolfModule })
      const result = calculator.calculate(input)
      assert.equal(calculator.profile(input).attack, attack)
      assert.equal(calculator.selectedSkill(input).level, level)
      assert.equal(input.moduleId, moduleId)
      assert.equal(result.window, window)
      assert.ok(result.dps > 0)
    }
  }
})

test('狼时单独提高浮游单元初始倍率，开技后加攻速并提高全体使用的攻击面板', () => {
  const initial = calculator.calculate(scenario(2))
  const withModule = calculator.calculate(scenario(2, { moduleId: wolfModule }))
  assert.equal(initial.speed, 100)
  assert.equal(withModule.speed, 110)
  assert.equal(withModule.frames, 24)
  near(withModule.attack, (323 + 33) * 1.8)
  near(wolfHits(initial, 1)[0].raw, initial.attack * 0.2)
  near(wolfHits(withModule, 1)[0].raw, withModule.attack * 0.35)
  near(wolfHits(withModule, 4)[1].raw, withModule.attack * 0.50)
  assert.equal(wolfHits(withModule, 5).length, 0)
})

test('头狼按在场时间提升倍率上限和数量，新增的狼独立叠层', () => {
  const input = scenario(1, { lappland: { fieldSeconds: 50, bodyHits: false } })
  const result = calculator.calculate(input)
  const extra = wolfHits(result, 3)
  assert.equal(extra[0].frame, 10 * calculator.bossFps + result.frames)
  near(extra[0].raw, result.attack * 0.2)
  near(extra.at(-1).raw, result.attack * 1.21)
  const fromDeployment = calculator.calculate(scenario(1, { lappland: { fieldSeconds: 0 } }))
  const hits = wolfHits(fromDeployment, 1)
  near(hits.findLast(hit => hit.frame < 400).raw, fromDeployment.attack * 1.1)
  near(hits.find(hit => hit.frame >= 400).raw, fromDeployment.attack * 1.21)
})

test('三技能在散开并追到目标后攻击，范围法伤每秒只结算一份', () => {
  const options = { lappland: { fieldSeconds: 59, travelSeconds: 0.6, bodyHits: false }, extraSpeed: 100 }
  const result = calculator.calculate(scenario(3, options))
  assert.equal(result.shots, 0)
  const first = wolfHits(result, 1)
  const extra = wolfHits(result, 4)
  assert.equal(first[0].frame, 38)
  assert.equal(first[1].frame - first[0].frame, result.frames)
  assert.equal(extra[0].frame, 58)
  const aura = result.damageEvents.filter(event => event.label === '终幕·浩劫 · 范围法伤')
  assert.equal(aura.length, 38)
  assert.equal(aura[0].frame, 58)
  assert.equal(aura[1].frame, 78)
  assert.ok(aura.every(event => event.raw === result.attack))
})

test('荒芜拉普兰德可改参数随方案码保存，旧方案采用默认值', () => {
  const input = scenario(3, { lappland: { fieldSeconds: 60, travelSeconds: 2.5, bodyHits: false } })
  const code = share.writeScenarioCode(input)
  assert.match(code, /^SD4B/)
  const output = share.readScenarioCode(code)
  assert.equal(output.operator, operator)
  for (const [key, value] of Object.entries(input.lappland)) assert.equal(output.lappland[key], value)
  assert.equal(share.readScenarioCode('SD4A').lappland.fieldSeconds, null)
  assert.equal(share.readScenarioCode('SD4A').lappland.bodyHits, true)
})
