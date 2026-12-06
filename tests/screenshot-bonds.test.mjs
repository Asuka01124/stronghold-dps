import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadModel } from '../scripts/load-model.mjs'

const { calculator, catalog, 'screenshot-bonds': screenshot, 'scenario-share': share } = await loadModel(
  'calculator', 'catalog', 'screenshot-bonds', 'scenario-share',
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

test('缺层数和重复的识别结果跳过，突袭保留识别层数', () => {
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
  assert.deepEqual(Object.keys(replacement.settings), ['raidShip', 'steadShip'])
  assert.equal(replacement.settings.raidShip.stacks, threshold - 1)
  assert.equal(replacement.skipped.length, 4)
  const merged = screenshot.planScreenshotBonds(recognized, previous, true)
  assert.deepEqual(Object.keys(merged.settings), ['raidShip', 'visiShip', 'steadShip'])
  assert.deepEqual([...merged.retained], ['visiShip'])

  const plan = screenshot.planScreenshotBonds([{ id: 'raidShip', stacks: threshold + 10 }], previous, false)
  assert.deepEqual(plain(plan.settings.raidShip), { ...previous.raidShip, stacks: threshold + 10 })
  const scenario = calculator.example()
  scenario.bondSettings = plan.settings
  const restored = share.readScenarioCode(share.writeScenarioCode(scenario))
  assert.deepEqual(plain(restored.bondSettings), plain(plan.settings))
})

test('截图按已识别的全阵容推算进阶，证据不足时可手动选择', () => {
  const yan = Object.entries(catalog.operators)
    .filter(([, operator]) => operator.tiers[operator.defaultTier][1].bondIds.includes('yanShip'))
    .slice(0, 5)
    .map(([operatorId, operator], slot) => ({ slot, operatorId, tier: operator.defaultTier, elite: true }))
  const harmony = { slot: 5, operatorId: 'chess_char_6_12_a', tier: 6, elite: true }
  const recognized = [{ id: 'yanShip', stacks: 180 }, { id: 'maniShip', stacks: null }]
  const counts = screenshot.screenshotRosterCounts([yan[0], yan[0], yan[1], harmony])
  const incomplete = screenshot.planScreenshotBonds(recognized, {}, false, counts)
  assert.equal(incomplete.settings.yanShip.count, 3)
  assert.equal(incomplete.tiers.yanShip.count, null)

  const full = screenshot.screenshotRosterCounts([...yan, harmony])
  const advanced = screenshot.planScreenshotBonds(recognized, {}, false, full)
  assert.equal(advanced.tiers.yanShip.count, 6)
  assert.equal(advanced.settings.yanShip.count, 6)
  const manual = screenshot.planScreenshotBonds(recognized, {}, false, full, new Map([['yanShip', false]]))
  assert.equal(manual.settings.yanShip.count, 3)
  assert.equal(advanced.settings.yanShip.count, 6)
})
