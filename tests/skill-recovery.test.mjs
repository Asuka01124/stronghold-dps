import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadModel } from '../scripts/load-model.mjs'

const { calculator, catalog, damage, 'attack-recovery': recovery, 'periodic-skills': periodic, 'scenario-share': share } = await loadModel(
  'calculator', 'catalog', 'damage', 'attack-recovery', 'periodic-skills', 'scenario-share',
)
const scenario = (operator, skill, options = {}) => calculator.readScenario({
  operator, skill, boss: 'trainingDummy', gear: [], bondSettings: {}, moduleId: '', ...options,
})
const closeTo = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} 不等于 ${expected}`)
const firstSkillFrame = (config, label) => calculator.calculate(config).damageEvents.find(event => event.label === label)?.frame

test('自然回技在达到门槛当帧可用，满充能后的技力不溢出', () => {
  const skill = calculator.selectedSkill(scenario('chess_char_1_07_a', 'skchr_swllow_1'))
  const clock = { fps: 20, naturalBonus: 0, initialBonus: 0 }
  const charge = recovery.createAttackRecovery(skill, 1, clock)
  assert.equal(charge.startAttack(99), false)
  assert.equal(charge.startAttack(100), true)
  assert.equal(charge.startAttack(500), true)
  assert.equal(charge.startAttack(501), true)
  assert.equal(charge.startAttack(502), false)
  assert.equal(charge.startAttack(600), true)

  const deployment = recovery.createAttackRecovery(skill, 1, { ...clock, initialBonus: 30 })
  assert.equal(deployment.startAttack(0), true)
  assert.equal(deployment.startAttack(1), true)
  assert.equal(deployment.startAttack(2), false)
})

test('浓茶和作战粮改变自然回技循环，部署技力和同盟约人数可分享', () => {
  const input = scenario('chess_char_1_07_a', 'skchr_swllow_1')
  assert.equal(firstSkillFrame(input, '飞羽'), 114)
  assert.equal(firstSkillFrame({ ...input, gear: ['chess_item_2_04_e_a'] }, '飞羽'), 95)
  assert.equal(firstSkillFrame({ ...input, gear: ['chess_item_2_04_e_b'] }, '飞羽'), 95)
  const tea = recovery.createAttackRecovery(calculator.selectedSkill(input), 1, { fps: 20, naturalBonus: 0.15, initialBonus: 0 })
  const upgradedTea = recovery.createAttackRecovery(calculator.selectedSkill(input), 1, { fps: 20, naturalBonus: 0.25, initialBonus: 0 })
  assert.equal(tea.startAttack(80), false)
  assert.equal(upgradedTea.startAttack(80), true)

  const withRations = { ...input, gear: ['chess_item_3_04_e_a'] }
  assert.equal(firstSkillFrame(withRations, '飞羽'), 57)
  assert.equal(firstSkillFrame({ ...withRations, sameBondAllies: 1 }, '飞羽'), 19)
  assert.equal(firstSkillFrame({ ...input, gear: ['chess_item_3_04_e_b'] }, '飞羽'), 19)
  const code = share.writeScenarioCode({ ...withRations, sameBondAllies: 3 })
  assert.equal(share.readScenarioCode(code).sameBondAllies, 3)
  assert.equal(share.readScenarioCode('SD4A').sameBondAllies, 0)

  const attackRecovery = scenario('wisdel', 'skchr_wisdel_1')
  const original = calculator.calculate(attackRecovery)
  const brewed = calculator.calculate({ ...attackRecovery, gear: ['chess_item_2_04_e_b'] })
  assert.equal(brewed.total, original.total)
})

test('灰喉天赋逐个伤害段计算期望，并在伤害下限之后加权', () => {
  const targetId = Object.keys(catalog.bosses).find(id => catalog.bosses[id].defense === 600)
  assert.ok(targetId)
  const input = scenario('chess_char_1_07_a', 'skchr_swllow_1', { boss: targetId })
  const result = calculator.calculate(input)
  const { afterMitigation, raw, weight } = result.damageEvents[0]
  const lower = Math.max(result.attack * 0.05, result.attack - 600)
  const higher = Math.max(result.attack * 1.5 * 0.05, result.attack * 1.5 - 600)
  assert.equal(weight, 1)
  closeTo(raw, result.attack * (0.85 + 1.5 * 0.15))
  closeTo(afterMitigation, lower * 0.85 + higher * 0.15)
  assert.notEqual(afterMitigation, Math.max(raw * 0.05, raw - 600))

  const rapid = calculator.calculate(scenario('chess_char_1_07_a', 'skchr_swllow_2'))
  assert.equal(rapid.window, 17)
  assert.equal(rapid.damageEvents.length, rapid.shots * 3)
})

test('两条概率分支分别按目标生命扣除，再写入同一次期望命中', () => {
  const target = { kind: 'enemy', name: '测试目标', label: '测试目标', hp: 150, defense: 0, resistance: 0, lowHp: false }
  const ledger = damage.createDamageLedger({ target, hp: 100, trackHp: true, baseResistance: 0,
    fixedResPenetration: 0, resistancePenetration: 0, defenseIgnore: 0, magicVulnerability: 1,
    bondFragility: 0 })
  assert.equal(ledger.apply({ frame: 0, label: '测试攻击', type: '物理', raw: 100, multiplier: 1, proc: { chance: 0.5, scale: 2 } }), 125)
  assert.equal(ledger.events[0].remainingHp, 25)
  assert.equal(ledger.rows[0].hits, 1)
})

test('复奏持续伤害固定六跳，缓存攻击力并读取每跳目标法抗', () => {
  const input = scenario('chess_char_2_07_a', 'skchr_liesel_2')
  const result = calculator.calculate(input)
  assert.equal(result.shots, 1)
  assert.equal(result.window, 6)
  assert.deepEqual(Array.from(result.damageEvents, event => event.frame), [0, 20, 40, 60, 80, 100, 120])
  closeTo(result.damageEvents[0].raw, result.attack * 1.6)
  for (const event of result.damageEvents.slice(1)) closeTo(event.raw, result.attack * 0.3)
  const timeline = periodic.periodicSkillTimeline(calculator.selectedSkill(input), 20)
  assert.ok(timeline.hits.slice(1).every(hit => hit.snapshotFrame === 0))

  const withArcane = calculator.calculate({ ...input, boss: calculator.defaultBoss,
    bondSettings: { arcaneShip: { count: 3, stacks: 0 } } })
  const ticks = withArcane.damageEvents.filter(event => event.label === '直到终曲 · 持续伤害')
  assert.ok(ticks.at(-1).afterMitigation > ticks[0].afterMitigation)
  assert.equal(ticks.at(-1).raw, ticks[0].raw)
})

test('七个新技能在初始和精锐的所有可选模组配置都能结算', () => {
  const newSkills = new Set(['skchr_swllow_1', 'skchr_swllow_2', 'skchr_liesel_1', 'skchr_liesel_2',
    'skchr_fang2_1', 'skchr_fang2_2', 'skchr_blemsh_1'])
  const seen = new Set()
  for (const [id, operator] of Object.entries(catalog.operators)) {
    for (const [tier, profiles] of Object.entries(operator.tiers)) {
      for (const [state, profile] of profiles.entries()) {
        for (const skill of profile.skillOptions.filter(item => newSkills.has(item.id))) {
          seen.add(`${skill.id}/${state}`)
          for (const moduleId of ['', ...profile.moduleIds]) {
            const input = scenario(id, skill.id, { elite: Boolean(state), tier: Number(tier), moduleId })
            const result = calculator.calculate(input)
            assert.ok(result && Number.isFinite(result.dps) && result.total > 0, `${skill.id}/${tier}/${state}/${moduleId}`)
          }
        }
      }
    }
  }
  assert.equal(seen.size, newSkills.size * 2)
})
