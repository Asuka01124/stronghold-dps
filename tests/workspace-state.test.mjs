import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadModel } from '../scripts/load-model.mjs'

const { calculator, 'workspace-state': workspace, 'scenario-share': share } = await loadModel('calculator', 'workspace-state', 'scenario-share')

test('首次选择干员时使用干净的配装，旧方案码仍可复原原始示例', () => {
  const fresh = calculator.createScenario('acrbot')
  assert.equal(fresh.operator, 'acrbot')
  assert.ok(fresh.skill)
  assert.equal(fresh.gear.length, 0)
  assert.equal(Object.keys(fresh.bondSettings).length, 0)
  assert.ok(share.readScenarioCode('SD4A').gear.length > 0)
})

test('恢复 A/B 配置和最后编辑的方案', () => {
  const a = calculator.createScenario('acrbot')
  const b = calculator.createScenario('chess_char_6_16_a')
  b.gear = ['chess_item_4_04_e_b']
  b.gearFlagFieldSeconds = 15.55
  b.bondSettings.skillfulShip = { count: 2, stacks: 185 }
  const serialized = JSON.stringify({ a, b, editing: 'b' })
  const restored = workspace.readWorkspaceState(serialized)
  assert.deepEqual(restored.a, a)
  assert.equal(restored.b.operator, b.operator)
  assert.deepEqual(Array.from(restored.b.gear), b.gear)
  assert.equal(restored.b.gearFlagFieldSeconds, b.gearFlagFieldSeconds)
  assert.equal(restored.b.bondSettings.skillfulShip.stacks, 185)
  assert.equal(restored.editing, 'b')
})

test('缓存缺失或损坏时进入空白状态，失效的对比方案回退到 A', () => {
  for (const invalid of [null, '', '{', 'null', '{}', '{"a":{"operator":"removed"}}']) {
    assert.equal(workspace.readWorkspaceState(invalid), null)
  }
  const a = calculator.createScenario('acrbot')
  const restored = workspace.readWorkspaceState(JSON.stringify({ a, b: { operator: 'removed' }, editing: 'b' }))
  assert.equal(restored.a.operator, a.operator)
  assert.equal(restored.b, null)
  assert.equal(restored.editing, 'a')
})

test('未选择干员时可恢复独立配置，并在选人后沿用', () => {
  const draft = calculator.createScenario()
  draft.boss = 'trainingDummy'
  draft.bondSettings.skillfulShip = { count: 2, stacks: 17 }
  draft.supports = ['saria']
  const b = calculator.createScenario('acrbot')
  const saved = workspace.readWorkspaceState(JSON.stringify({ a: draft, b, editing: 'b' }))
  assert.equal(saved.a.operator, '')
  assert.equal(saved.a.tier, 0)
  assert.equal(calculator.calculate(saved.a), null)
  assert.equal(saved.b, null)
  assert.equal(saved.editing, 'a')
  calculator.selectOperator(saved.a, 'acrbot')
  assert.equal(saved.a.boss, 'trainingDummy')
  assert.equal(saved.a.bondSettings.skillfulShip.stacks, 17)
  assert.equal(saved.a.supports[0], 'saria')
  assert.ok(calculator.calculate(saved.a).dps > 0)
})
