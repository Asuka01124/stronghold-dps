import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadModel } from '../scripts/load-model.mjs'

const { calculator, 'scenario-share': share } = await loadModel('calculator', 'scenario-share')
const v5Short = 'SD57gQaRxlC3oqRZklzzeIBc4MWF8kv3vI7mhydD08crph0hrusO0QpZuwvmN0ocgq66'

test('六潜维什戴尔的 68 字符方案码可还原完整配置和伤害', () => {
  const before = calculator.readScenario({
    operator: 'wisdel', tier: 5, elite: true, skill: 'skchr_wisdel_2', moduleId: 'uniequip_002_wisdel',
    boss: 'mode_multi_abyss:boss_1', potentialRank: 5, gear: ['chess_item_3_07_e_a', 'chess_item_6_03_e_a'],
    bondSettings: {
      arcaneShip: { count: 3, stacks: 999 }, emptyShip: { count: 2, stacks: 0 }, visiShip: { count: 2, stacks: 588 },
      skillfulShip: { count: 2, stacks: 999 }, preciShip: { count: 3, stacks: 999 }, suntShip: { count: 5, stacks: 0 },
    },
    supports: ['pramanix', 'skadiS3', 'silverash'], activeBondKinds: 6,
  })
  const code = share.writeScenarioCode(before)
  assert.equal(code, v5Short)
  assert.match(code, /^[A-Za-z0-9]+$/)
  assert.equal(code.length, 68)
  const after = share.readScenarioCode(code)
  assert.equal(after.wisdelFullSplash, true)
  assert.equal(after.rosmontisSplash, false)
  assert.equal(after.morphs.splash, false)
  assert.deepEqual(JSON.parse(JSON.stringify(after)), JSON.parse(JSON.stringify(before)))
  assert.deepEqual(calculator.calculate(after), calculator.calculate(before))
  const withSplashDisabled = share.writeScenarioCode({ ...before, wisdelFullSplash: false })
  assert.equal(share.readScenarioCode(withSplashDisabled).wisdelFullSplash, false)
})

test('SD5 保留迷迭香的额外溅射开关', () => {
  const scenario = calculator.readScenario({
    operator: 'chess_char_5_15_a', tier: 5, skill: 'skchr_rosmon_3', rosmontisSplash: true,
  })
  const restored = share.readScenarioCode(share.writeScenarioCode(scenario))
  assert.equal(restored.rosmontisSplash, true)
  assert.deepEqual(calculator.calculate(restored), calculator.calculate(scenario))
})

test('SD5 保留小数、空装备栏、辅助配装和盟约额外参数', () => {
  const scenario = calculator.readScenario({
    operator: 'chess_char_5_13_a', tier: 5, skill: 'skchr_demetr_1', elite: true,
    moduleId: 'uniequip_002_demetr', potentialRank: 4, strategy: '',
    gear: ['none', 'chess_item_4_09_e_b'], gearDrumDefeatTimes: [0, 1.23, 4.5, 30],
    gearFlagFieldSeconds: 15.55, hp: 38.71, extraSpeed: -17, targetDistance: 0, trackHp: true,
    activeBondKinds: 0, supports: ['saria', 'civilight', 'skadiS2'],
    supportAttack: 622, skadiAttack: 451, supportStartTimes: { civilight: 0.45, skadiS2: 1.5 },
    civilightAttack: { egirAttack: 234, normalEquipment: 1, advancedEquipment: 1 },
    civilightLoadout: { elite: true, gear: [null, 'none', 'chess_item_3_03_e_a'], potentialRank: 4, hammerMask: 7 },
    bondSettings: { swiftShip: { count: 2, stacks: 40 }, kjeragShip: { count: 6, stacks: 999 } },
    coreBonds: { kjeragCold: true, lethaniaBandSeconds: 3.7 },
    lappland: { fieldSeconds: 11.41, travelSeconds: 1.2, bodyHits: false },
    morphs: { attackers: 2, penetrationStacks: 3, blocked: true },
  })
  const restored = share.readScenarioCode(share.writeScenarioCode(scenario))
  assert.deepEqual(JSON.parse(JSON.stringify(restored)), JSON.parse(JSON.stringify(scenario)))
})

test('仅接受有效的 SD5 方案码，支持分行粘贴', () => {
  for (const prefix of ['SD4A', 'SD4B', 'SD4C']) {
    assert.equal(share.readScenarioCode(prefix), null)
    assert.equal(share.readScenarioCode(prefix + v5Short.slice(3)), null)
  }
  assert.deepEqual(share.readScenarioCode(v5Short.slice(0, 15) + '\n ' + v5Short.slice(15)), share.readScenarioCode(v5Short))
  assert.equal(share.readScenarioCode(v5Short.slice(0, -1)), null)
  assert.equal(share.readScenarioCode(v5Short.slice(0, -1) + '7'), null)
})
