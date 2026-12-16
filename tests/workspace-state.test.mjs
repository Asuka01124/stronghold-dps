import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadModel } from '../scripts/load-model.mjs'

const { calculator, catalog, 'workspace-state': workspace } = await loadModel('calculator', 'catalog', 'workspace-state')

test('批量添加按阶级列出已建模干员，优先选择可计算的默认技能', () => {
  for (const [id, operator] of Object.entries(catalog.operators)) {
    const options = workspace.batchOperatorOptions(id)
    for (const [key, [, elite]] of Object.entries(operator.tiers)) {
      const tier = Number(key)
      const modeled = elite.skillOptions.filter(skill => catalog.hasOutputModel(id, skill.id, tier))
      const matches = options.filter(option => option.tier === tier)
      const label = `${operator.name} ${tier} 阶`
      assert.equal(matches.length, modeled.length ? 1 : 0, label)
      if (!modeled.length) continue
      const choice = matches[0]
      assert.equal(choice.operator, id, label)
      assert.equal(choice.skill.id, modeled.some(skill => skill.id === elite.defaultSkill) ? elite.defaultSkill : modeled[0].id, label)
    }
  }
})

test('首次选择干员时使用干净的配装', () => {
  const fresh = calculator.createScenario('acrbot')
  assert.equal(fresh.operator, 'acrbot')
  assert.ok(fresh.skill)
  assert.equal(fresh.gear.length, 0)
  assert.equal(Object.keys(fresh.bondSettings).length, 0)
})

test('恢复 A/B 配置和最后编辑的方案', () => {
  const a = calculator.createScenario('acrbot')
  const b = calculator.createScenario('chess_char_6_16_a')
  b.gear = ['chess_item_4_04_e_b']
  b.gearFlagFieldSeconds = 15.55
  b.bondSettings.skillfulShip = { count: 2, stacks: 185 }
  const serialized = JSON.stringify({ a, b, editing: 'b' })
  const restored = workspace.readWorkspaceState(serialized)
  assert.deepEqual(restored.plans[0].scenario, a)
  const restoredB = restored.plans[1].scenario
  assert.equal(restoredB.operator, b.operator)
  assert.deepEqual(Array.from(restoredB.gear), b.gear)
  assert.equal(restoredB.gearFlagFieldSeconds, b.gearFlagFieldSeconds)
  assert.equal(restoredB.bondSettings.skillfulShip.stacks, 185)
  assert.equal(restored.editing, 1)
  assert.deepEqual(Array.from(restored.chartPlans), [0, 1])
})

test('缓存缺失或损坏时进入空白状态，失效的对比方案回退到 A', () => {
  for (const invalid of [null, '', '{', 'null', '{}', '{"a":{"operator":"removed"}}']) {
    assert.equal(workspace.readWorkspaceState(invalid), null)
  }
  const a = calculator.createScenario('acrbot')
  const restored = workspace.readWorkspaceState(JSON.stringify({ a, b: { operator: 'removed' }, editing: 'b' }))
  assert.equal(restored.plans[0].scenario.operator, a.operator)
  assert.equal(restored.plans.length, 1)
  assert.equal(restored.editing, 0)
})

test('未选择干员时可恢复独立配置，并在选人后沿用', () => {
  const draft = calculator.createScenario()
  draft.boss = 'trainingDummy'
  draft.bondSettings.skillfulShip = { count: 2, stacks: 17 }
  draft.supports = ['saria']
  const b = calculator.createScenario('acrbot')
  const saved = workspace.readWorkspaceState(JSON.stringify({ a: draft, b, editing: 'b' }))
  const scenario = saved.plans[0].scenario
  assert.equal(scenario.operator, '')
  assert.equal(scenario.tier, 0)
  assert.equal(calculator.calculate(scenario), null)
  assert.equal(saved.plans.length, 1)
  assert.equal(saved.editing, 0)
  calculator.selectOperator(scenario, 'acrbot')
  assert.equal(scenario.boss, 'trainingDummy')
  assert.equal(scenario.bondSettings.skillfulShip.stacks, 17)
  assert.equal(scenario.supports[0], 'saria')
  assert.ok(calculator.calculate(scenario).dps > 0)
})

test('一组最多十套方案，图表最多勾选四条曲线，旧缓存可恢复编辑项和曲线', () => {
  const state = workspace.firstWorkspace(calculator.createScenario())
  const samples = Array.from({ length: 12 }, () => calculator.createScenario('acrbot'))
  const added = workspace.addPlans(state, samples)
  assert.equal(added.length, 10)
  assert.equal(state.plans.length, 10)
  assert.equal(workspace.availablePlans(state), 0)
  assert.deepEqual(Array.from(state.plans, item => item.id), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
  assert.deepEqual(Array.from(state.chartPlans), [0, 1, 2, 3])
  assert.equal(workspace.setChartPlan(state, 9, true), false)
  workspace.setChartPlan(state, 2, false)
  assert.equal(workspace.setChartPlan(state, 9, true), true)
  state.editing = 9
  const restored = workspace.readWorkspaceState(JSON.stringify({ ...state, baseline: 8 }))
  assert.equal(workspace.activePlan(restored).id, 9)
  assert.equal(Object.hasOwn(restored, 'baseline'), false)
  assert.deepEqual(Array.from(restored.chartPlans), [0, 1, 3, 9])
  workspace.removePlan(restored, 9)
  workspace.removePlan(restored, 8)
  assert.equal(restored.editing, 0)
  assert.deepEqual(Array.from(restored.chartPlans), [0, 1, 3])
  assert.deepEqual(Array.from(workspace.addPlans(restored, samples), item => item.id), [8, 9])
})

test('对比窗口区分部署回技和开技输出', () => {
  const tallulah = calculator.createScenario('chess_char_6_16_a')
  tallulah.skill = 'skchr_oxi_1'
  const recovery = calculator.calculate(tallulah)
  const burst = calculator.calculate(calculator.createScenario('acrbot'))
  assert.equal(recovery.windowStart, '部署起算')
  assert.equal(recovery.window, 30)
  assert.equal(burst.windowStart, '开技起算')
  assert.equal(burst.window, 20)
})

test('移除方案后按剩余顺序显示连续字母，刷新后沿用该顺序', () => {
  const state = workspace.firstWorkspace(calculator.createScenario('acrbot'))
  workspace.addPlans(state, Array.from({ length: 3 }, () => calculator.createScenario('acrbot')))
  const labels = current => Array.from(current.plans, plan => workspace.planName(current, plan.id))
  assert.deepEqual(labels(state), ['方案 A', '方案 B', '方案 C', '方案 D'])

  workspace.removePlan(state, 0)
  workspace.removePlan(state, 1)
  assert.deepEqual(labels(state), ['方案 A', '方案 B'])
  const removed = workspace.removePlan(state, 2)
  assert.equal(workspace.planName(state, 3), '方案 A')
  assert.equal(state.editing, 3)
  assert.deepEqual(Array.from(state.chartPlans), [3])

  const restored = workspace.readWorkspaceState(JSON.stringify(state))
  assert.deepEqual(labels(restored), ['方案 A'])
  const [added] = workspace.addPlans(restored, [calculator.createScenario('acrbot')])
  assert.equal(workspace.planName(restored, added.id), '方案 B')

  assert.equal(workspace.restorePlan(state, removed), true)
  assert.deepEqual(labels(state), ['方案 A', '方案 B'])
  assert.equal(workspace.planName(state, 3), '方案 B')
})

test('撤销移除按原顺序恢复方案、编辑项和曲线', () => {
  const a = calculator.createScenario('acrbot')
  const state = workspace.firstWorkspace(a)
  const b = calculator.createScenario('chess_char_6_16_a')
  const [planB] = workspace.addPlans(state, [b, calculator.createScenario('acrbot')])
  const removed = workspace.removePlan(state, planB.id)
  assert.equal(workspace.activePlan(state).id, 0)
  assert.equal(workspace.restorePlan(state, removed), true)
  assert.deepEqual(Array.from(state.plans, plan => plan.id), [0, 1, 2])
  assert.equal(workspace.activePlan(state).scenario, b)
  assert.deepEqual(Array.from(state.chartPlans), [0, 1, 2])
})

test('撤销移除保留后续选中的方案和修改，并维持曲线上限', () => {
  const state = workspace.firstWorkspace(calculator.createScenario('acrbot'))
  workspace.addPlans(state, Array.from({ length: 4 }, () => calculator.createScenario('acrbot')))
  state.editing = 0
  const removed = workspace.removePlan(state, 0)
  state.editing = 2
  workspace.activePlan(state).scenario.hp = 50
  assert.equal(workspace.setChartPlan(state, 4, true), true)
  assert.equal(workspace.restorePlan(state, removed), true)
  assert.equal(state.editing, 2)
  assert.equal(workspace.activePlan(state).scenario.hp, 50)
  assert.deepEqual(Array.from(state.chartPlans), [1, 2, 3, 4])
  assert.equal(workspace.restorePlan(state, removed), false)
})
