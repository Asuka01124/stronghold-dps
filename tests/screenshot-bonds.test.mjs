import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadModel } from '../scripts/load-model.mjs'

const { calculator, 'screenshot-bonds': screenshot, 'scenario-share': share } = await loadModel(
  'calculator', 'screenshot-bonds', 'scenario-share',
)
const plain = value => JSON.parse(JSON.stringify(value))

test('截图导入默认替换盟约，合并时明确保留其余盟约', () => {
  const previous = {
    skillfulShip: calculator.defaultBond('skillfulShip'),
    victoriaShip: { count: 6, stacks: 80 },
  }
  const recognized = [{ id: 'victoriaShip', stacks: 120 }, { id: 'visiShip', stacks: 150 }]
  const replacement = screenshot.planScreenshotBonds(recognized, previous, false)
  assert.deepEqual(plain(replacement.settings), {
    victoriaShip: { count: 6, stacks: 120 },
    visiShip: { ...calculator.defaultBond('visiShip'), stacks: 150 },
  })
  assert.equal(replacement.retained.size, 0)

  const merged = screenshot.planScreenshotBonds(recognized, previous, true)
  assert.deepEqual(plain(merged.settings), {
    ...plain(replacement.settings), skillfulShip: plain(previous.skillfulShip),
  })
  assert.deepEqual([...merged.retained], ['skillfulShip'])
  assert.equal(previous.victoriaShip.stacks, 80)
})

test('缺层数和重复的识别结果跳过，固定档位在导入和方案码中一致', () => {
  const previous = {
    raidShip: calculator.defaultBond('raidShip'),
    visiShip: { ...calculator.defaultBond('visiShip'), stacks: 90 },
  }
  const threshold = previous.raidShip.stacks
  const recognized = [
    { id: 'raidShip', stacks: threshold - 1 }, { id: 'visiShip', stacks: null },
    { id: 'victoriaShip', stacks: 95 }, { id: 'victoriaShip', stacks: 120 },
    { id: 'steadShip', stacks: null }, { id: null, stacks: 10 },
  ]
  const replacement = screenshot.planScreenshotBonds(recognized, previous, false)
  assert.deepEqual(Object.keys(replacement.settings), ['steadShip'])
  assert.equal(replacement.skipped.length, 5)
  const merged = screenshot.planScreenshotBonds(recognized, previous, true)
  assert.deepEqual(Object.keys(merged.settings), ['visiShip', 'steadShip'])
  assert.deepEqual([...merged.retained], ['visiShip'])

  const plan = screenshot.planScreenshotBonds([{ id: 'raidShip', stacks: threshold + 10 }], previous, false)
  assert.deepEqual(plain(plan.settings.raidShip), plain(previous.raidShip))
  const scenario = calculator.example()
  scenario.bondSettings = plan.settings
  const restored = share.readScenarioCode(share.writeScenarioCode(scenario))
  assert.deepEqual(plain(restored.bondSettings), plain(plan.settings))
})
