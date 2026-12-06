import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadModel } from '../scripts/load-model.mjs'

const { calculator, 'scenario-share': share, 'workspace-state': workspace } =
  await loadModel('calculator', 'scenario-share', 'workspace-state')

const create = (operator, tier, skill, options) => calculator.readScenario({
  operator, tier, skill, elite: true, boss: 'trainingDummy', gear: [], bondSettings: {}, moduleId: '', ...options,
})
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} 不等于 ${expected}`)

test('贝洛内四潜增加基础攻击，五潜更新低血天赋并保留迅捷的回转', () => {
  const input = create('chess_char_5_13_a', 5, 'skchr_demetr_1', {
    hp: 20, moduleId: 'uniequip_002_demetr', bondSettings: { swiftShip: { count: 2, stacks: 40 } },
  })
  const one = calculator.calculate(input)
  const four = calculator.calculate({ ...input, potentialRank: 3 })
  const five = calculator.calculate({ ...input, potentialRank: 4 })
  near(four.attack - one.attack, 24)
  near(five.attack, four.attack)
  near(four.damageEvents[0].multiplier, 1.28)
  near(five.damageEvents[0].multiplier, 1.36)
  near(five.skillUses, one.skillUses)
  assert.ok(five.total > four.total && four.total > one.total)
})

test('伊内丝四潜攻速改变出手帧，短窗口按新的节奏计数', () => {
  const input = create('char_4087_ines', 6, 'skchr_ines_2')
  const one = calculator.calculate(input)
  const four = calculator.calculate({ ...input, potentialRank: 3 })
  assert.equal(four.speed - one.speed, 8)
  assert.deepEqual([one.frames, four.frames], [20, 19])
  assert.deepEqual([one.shots, four.shots], [16, 17])
})

test('维什戴尔模组按潜能选取残影爆炸倍率', () => {
  const input = create('wisdel', 6, 'skchr_wisdel_1', { moduleId: 'uniequip_002_wisdel' })
  const one = calculator.calculate(input)
  const five = calculator.calculate({ ...input, potentialRank: 4 })
  const explosion = result => result.damageEvents.find(hit => hit.label.includes('残影爆炸'))
  near(five.attack - one.attack, 32)
  near(explosion(one).raw / one.attack, 1.75)
  near(explosion(five).raw / five.attack, 1.85)
})

test('锏的固定技能时间线读取潜能和模组同时修正的穿防', () => {
  const input = create('chess_char_6_14_a', 6, 'skchr_blkkgt_3', {
    moduleId: 'uniequip_003_blkkgt', boss: calculator.defaultBoss,
  })
  const four = calculator.calculate({ ...input, potentialRank: 3 }).damageEvents[0]
  const five = calculator.calculate({ ...input, potentialRank: 4 }).damageEvents[0]
  near(five.raw, four.raw)
  near(five.afterMitigation - four.afterMitigation, 0.05 * (1000 - 70))
})

test('潜能方案码和本地方案往返，旧方案和系统原型使用默认档', () => {
  const input = create('wisdel', 6, 'skchr_wisdel_1', { potentialRank: 4 })
  assert.equal(share.readScenarioCode(share.writeScenarioCode(input)).potentialRank, 4)
  const saved = workspace.readWorkspaceState(JSON.stringify(workspace.firstWorkspace(input)))
  assert.equal(workspace.activePlan(saved).scenario.potentialRank, 4)
  const { potentialRank, ...old } = input
  assert.equal(calculator.readScenario(old).potentialRank, 0)
  input.elite = false
  calculator.updateProfile(input)
  assert.equal(input.potentialRank, 4)
  calculator.selectOperator(input, 'char_608_acpion')
  assert.equal(input.potentialRank, 0)
  input.potentialRank = 5
  calculator.updateProfile(input)
  assert.equal(input.potentialRank, 0)
})
