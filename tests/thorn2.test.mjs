import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadModelWithTargetOverrides } from '../scripts/load-model.mjs'

const { calculator, catalog, 'scenario-share': share } = await loadModelWithTargetOverrides({
  trainingDummy: { defense: 300, resistance: 60 },
  flyingTest: { name: '飞行目标', label: '飞行目标', kind: 'boss', hp: 1000000, defense: 0, resistance: 0, lowHp: false, airborne: true },
}, 'calculator', 'catalog', 'scenario-share')

const operatorId = 'chess_char_6_01_a'
const scenario = (skill, fields = {}) => calculator.readScenario({
  operator: operatorId, skill: `skchr_thorn2_${skill}`, moduleId: '', boss: 'trainingDummy', gear: [], bondSettings: {}, ...fields,
})
const calc = (skill, fields) => calculator.calculate(scenario(skill, fields))
const dots = result => result.damageEvents.filter(event => event.label.endsWith('持续伤害'))
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} 不等于 ${expected}`)

test('Ⅵ 阶新版卡池读取新模组和特质，旧方案码保持干员身份', () => {
  assert.equal(catalog.catalog.tierSixVersion.clientVersion, '2.8.01')
  assert.match(catalog.operators[operatorId].tiers[6][1].trait, /\+32/)
  assert.match(catalog.operators.chess_char_6_13_a.tiers[6][1].trait, /部署时/)
  assert.match(catalog.operators.chess_char_6_14_a.tiers[6][1].trait, /获得时/)
  assert.ok(catalog.operators.chess_char_6_18_a.tiers[6][1].bondIds.includes('swiftShip'))
  assert.equal(catalog.modules.uniequip_003_lemuen.name, '胜算')
  assert.equal(share.readScenarioCode('SD4A').operator, 'acrbot')
  const original = scenario(3, { moduleId: 'uniequip_003_thorn2', thorn2NearbyAlly: true,
    thorn2AlchemyHits: false, thorn2DoubledSpeed: true })
  const restored = share.readScenarioCode(share.writeScenarioCode(original))
  assert.equal(restored.operator, operatorId)
  assert.equal(restored.moduleId, original.moduleId)
  assert.equal(restored.thorn2NearbyAlly, true)
  assert.equal(restored.thorn2DoubledSpeed, true)
  assert.equal(restored.thorn2AlchemyHits, false)
})

test('一技能统计常态物理普攻，二技能每秒对地结算法伤', () => {
  const first = calc(1)
  const second = calc(2)
  assert.equal(first.window, 30)
  assert.ok(first.damageEvents.every(event => event.type === '物理' && event.label === '普通攻击'))
  assert.equal(second.window, 15)
  assert.equal(dots(second).length, 15)
  assert.equal(dots(second)[0].frame, calculator.bossFps)
  near(dots(second)[0].raw, second.attack * 1.4)
  near(dots(second)[0].applied, second.attack * 1.4 * 0.4)
  const air = calc(2, { boss: 'flyingTest' })
  assert.equal(dots(air).length, 0)
  assert.ok(air.shots > 0)
  assert.equal(calc(2, { elite: false }).window, 12)
})

test('三技能削减目标防抗且首跳使用基础倍率，区域持续伤害不会触发奥术附伤', () => {
  const result = calc(3, { bondSettings: { arcaneShip: { count: 2, stacks: 200 } }, arcaneMember: true })
  const pulses = dots(result)
  const opening = pulses[0]
  assert.equal(result.window, 20)
  assert.equal(pulses.length, 20)
  near(result.attack, 469 * 1.1)
  near(opening.raw, result.attack * 1.5)
  near(opening.applied, opening.raw * (1 - 0.6 * (1 - 0.33)))
  near(pulses.at(-1).raw, result.attack * 3.3)
  near(pulses.at(-1).afterMitigation, pulses.at(-1).raw * (1 - 0.6 * (1 - 0.45)))
  const firstShot = result.damageEvents.find(event => event.label === '普通攻击')
  near(firstShot.afterMitigation, result.attack - 300 * (1 - 0.338))
  assert.equal(result.rows.find(row => row.label === '奥术附伤').hits, result.shots)
  const outside = calc(3, { thorn2AlchemyHits: false })
  assert.equal(dots(outside).length, 0)
  near(outside.damageEvents[0].afterMitigation, outside.attack - 300)
  assert.ok(dots(calc(3, { boss: 'flyingTest' })).length > 0)
})

test('边界感只放大投掷快照，延长时长与视界攻速进阶各自可调', () => {
  const newer = calc(2, { moduleId: 'uniequip_003_thorn2', thorn2DoubledSpeed: true, thorn2NearbyAlly: true })
  assert.equal(newer.window, 18)
  assert.equal(newer.speed, 120)
  near(dots(newer)[0].raw, newer.attack * 1.4 * 1.15)
  near(newer.damageEvents.find(event => event.label === '普通攻击').raw, newer.attack)
  const original = calc(2, { moduleId: 'uniequip_002_thorn2', thorn2NearbyAlly: true })
  assert.equal(original.window, 19)
  near(original.attack, (469 + 50) * 1.15)
  near(dots(original)[0].raw, original.attack * 1.4)
})
