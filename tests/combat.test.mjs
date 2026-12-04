import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { loadModel, loadModelWithTargetOverrides } from '../scripts/load-model.mjs'
import { legacyScenarios, resultDigest } from './legacy-scenarios.mjs'

const { calculator, catalog, 'combat-timeline': timeline, 'attack-recovery': attackRecovery, 'scenario-share': share, support } = await loadModel(
  'calculator', 'catalog', 'combat-timeline', 'attack-recovery', 'scenario-share', 'support',
)
const baseline = JSON.parse(readFileSync(new URL('legacy-results.json', import.meta.url), 'utf8'))
const closeTo = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} (${expected})`)

test('使用基线领袖血量时，旧模型的完整输出与 42 个快照逐项一致', async () => {
  const { calculator: legacyCalculator, catalog: legacyCatalog } = await loadModelWithTargetOverrides(
    { [calculator.defaultBoss]: { hp: 3_940_000 } }, 'calculator', 'catalog',
  )
  const scenarios = legacyScenarios(legacyCalculator, legacyCatalog)
  assert.equal(scenarios.length, Object.keys(baseline).length)
  for (const [name, config] of scenarios) {
    const result = legacyCalculator.calculate(config)
    // 旧快照覆盖计算结果。对比表显示的窗口起点有独立测试。
    const { windowStart: _windowStart, ...legacyResult } = result
    assert.equal(resultDigest(legacyResult), baseline[name], name)
    closeTo(result.damageEvents.reduce((sum, hit) => sum + hit.applied, 0), result.total)
    assert.ok(result.damageEvents.every((hit, i, events) => !i || hit.frame >= events[i - 1].frame), name)
  }
})

test('新版领袖按难度读取生命，胄的减伤按新版生命阈值结算', () => {
  const target = catalog.bosses[calculator.defaultBoss]
  assert.equal(catalog.catalog.bossVersion.clientVersion, '2.8.01')
  assert.equal(target.hp, 6_501_000)
  assert.equal(catalog.bosses['mode_single_funny:boss_1'].hp, 249_638)
  assert.ok(catalog.catalog.targetGroups.mode_single_funny.targets.includes('mode_single_funny:boss_1'))
  const input = calculator.readScenario({ operator: 'acrbot', hp: 21, trackHp: true })
  const events = calculator.calculate(input).damageEvents
  const crossing = events.findIndex(event => event.remainingHp < target.hp * 0.2)
  assert.ok(crossing >= 0 && crossing < events.length - 1)
  assert.equal(events[crossing].phaseReduction, false)
  assert.equal(events[crossing + 1].phaseReduction, true)
})

test('同帧按出手、已排队命中、新命中的顺序结算，含结束帧', () => {
  const { scheduleAttack, scheduleHit, run } = timeline.createCombatTimeline(2)
  const seen = []
  scheduleAttack(2)
  scheduleHit(2, '延迟命中')
  scheduleHit(3, '窗口外')
  run({
    ended: () => false,
    onAttack(frame) { seen.push('出手'); scheduleHit(frame, '即时命中') },
    onHit(frame, hit) { seen.push(hit); if (hit === '延迟命中') scheduleHit(frame, '同帧附伤') },
    onFrame(frame) { seen.push(frame) },
  })
  assert.deepEqual(seen, ['出手', '延迟命中', '即时命中', '同帧附伤', 2])
})

const scenario = (options = {}) => calculator.readScenario({
  operator: 'chess_char_6_13_a', skill: 'skchr_surtr_1', boss: 'trainingDummy', moduleId: '', ...options,
})

test('烈焰魔剑按技力交替结算普攻和强化攻击，强化攻击本身不再回技', () => {
  const input = scenario()
  const skill = calculator.selectedSkill(input)
  const result = calculator.calculate(input)
  assert.equal(skill.spType, 'INCREASE_WHEN_ATTACK')
  assert.equal(result.window, 30)
  assert.equal(result.shots, 24)
  assert.equal(result.frames, 25)
  const enhanced = result.damageEvents.filter(hit => hit.label === skill.name)
  assert.deepEqual(Array.from(enhanced, hit => hit.frame), [100, 200, 300, 400, 500, 600])
  closeTo(result.total, (18 + 6 * 2.4) * result.attack)
  assert.ok(result.damageEvents.every(hit => hit.type === '法术'))

  const recovery = attackRecovery.createAttackRecovery(skill, 1)
  assert.equal(recovery.startAttack(), false)
  recovery.refill()
  assert.equal(recovery.startAttack(), true)
  assert.equal(recovery.startAttack(), false)
})

test('烈焰魔剑的 3 点消耗在绝技减耗后按现有模型向上取整', () => {
  const discounted = calculator.calculate(scenario({ bondSettings: { suntShip: { count: 8 } } }))
  assert.equal(discounted.damageEvents.find(hit => hit.label === '烈焰魔剑').frame, 100)
  const skill = calculator.selectedSkill(scenario())
  const recovery = attackRecovery.createAttackRecovery({ ...skill, spCost: 5 }, 0.7)
  assert.deepEqual(Array.from({ length: 5 }, () => recovery.startAttack()), [false, false, false, false, true])
})

test('烈焰魔剑无法对空，跟踪击杀时停止出手', () => {
  const airborne = Object.keys(catalog.bosses).find(id => catalog.bosses[id].airborne)
  const air = calculator.calculate(scenario({ boss: airborne }))
  assert.equal(air.shots, 0)
  assert.equal(air.total, 0)

  const kill = calculator.calculate(scenario({ boss: calculator.defaultBoss, hp: 0.005, trackHp: true }))
  assert.equal(kill.shots, 2)
  assert.equal(kill.damageEvents.at(-1).remainingHp, 0)
  closeTo(kill.total, catalog.bosses[calculator.defaultBoss].hp * 0.005 / 100)
})

test('史尔特尔的 X 模组仅未阻挡时加攻速，Y 模组仅阻挡时施加法术脆弱', () => {
  const x = 'uniequip_002_surtr'
  const y = 'uniequip_003_surtr'
  for (const skill of ['skchr_surtr_1', 'skchr_surtr_2', 'skchr_surtr_3']) {
    const withX = calculator.calculate(scenario({ skill, moduleId: x }))
    const withXBlocked = calculator.calculate(scenario({ skill, moduleId: x, surtrBlocked: true }))
    assert.equal(withX.speed - withXBlocked.speed, 8)
    assert.ok(withX.frames < withXBlocked.frames)
    const withY = calculator.calculate(scenario({ skill, moduleId: y }))
    const withYBlocked = calculator.calculate(scenario({ skill, moduleId: y, surtrBlocked: true }))
    closeTo(withYBlocked.total, withY.total * 1.1)
    assert.equal(withYBlocked.damageEvents[0].afterMitigation, withY.damageEvents[0].afterMitigation)
    assert.equal(withYBlocked.damageEvents[0].moduleArtsVulnerability, 1.1)
  }
})

test('方案码可恢复史尔特尔一技能及阻挡状态，并可读取旧默认方案', () => {
  const input = scenario({ surtrBlocked: true, moduleId: 'uniequip_003_surtr' })
  assert.equal(share.readScenarioCode(share.writeScenarioCode(input)).skill, input.skill)
  assert.equal(share.readScenarioCode(share.writeScenarioCode(input)).surtrBlocked, true)
  assert.equal(share.readScenarioCode('SD4A').operator, 'acrbot')
})

test('多位辅助同时生效，法术易伤和脆弱分别到期', () => {
  const options = { skill: 'skchr_surtr_3', bondSettings: {} }
  const unassisted = calculator.calculate(scenario(options))
  const assisted = calculator.calculate(scenario({ ...options, supports: ['saria', 'suzuran', 'civilight'], supportAttack: 1000 }))
  const { saria, suzuran, civilight } = support.supports
  const sariaEnd = saria.skill.duration * calculator.bossFps
  const suzuranEnd = suzuran.skill.duration * calculator.bossFps
  const hits = assisted.damageEvents
  assert.equal(hits.length, unassisted.damageEvents.length)
  assert.ok(hits[0].frame < sariaEnd)
  assert.ok(hits.some(hit => hit.frame >= sariaEnd && hit.frame < suzuranEnd))
  assert.ok(hits.at(-1).frame >= suzuranEnd)
  for (const [index, hit] of hits.entries()) {
    closeTo(hit.raw - unassisted.damageEvents[index].raw, 1000 * civilight.value)
    closeTo(hit.artsVulnerability, hit.frame < sariaEnd ? saria.value : 0)
    closeTo(hit.fragility, hit.frame < suzuranEnd ? suzuran.value : 0)
    closeTo(hit.damage, hit.raw * (1 + hit.artsVulnerability) * (1 + hit.fragility))
  }
})

test('多选辅助可以通过方案码恢复，旧单选方案码仍可读取', () => {
  const input = scenario({ supports: ['civilight', 'saria', 'saria', 'suzuran', 'unknown'], supportAttack: 1011 })
  const restored = share.readScenarioCode(share.writeScenarioCode(input))
  assert.deepEqual(Array.from(restored.supports), ['civilight', 'saria', 'suzuran'])
  assert.equal(restored.supportAttack, 1011)

  const legacy = share.readScenarioCode('SD4BYlryVFTSw6won')
  assert.deepEqual(Array.from(legacy.supports), ['civilight'])
  assert.equal(legacy.supportAttack, 1011)
})
