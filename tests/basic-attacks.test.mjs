import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadModel } from '../scripts/load-model.mjs'

const { calculator, catalog, 'basic-attacks': basicAttacks, 'scenario-share': share } = await loadModel(
  'calculator', 'catalog', 'basic-attacks', 'scenario-share',
)
const testScenario = (operator, skill, options = {}) => calculator.readScenario({
  operator, skill, boss: 'trainingDummy', gear: [], bondSettings: {}, moduleId: '', ...options,
})
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} 不等于 ${expected}`)

test('能天使三个技能分别结算三、四、五段，天赋和过载间隔影响单目标输出', () => {
  for (const [number, hits, scale] of [[1, 3, 1.21], [2, 4, 1.1], [3, 5, 1]]) {
    const input = testScenario('char_103_angel', `skchr_angel_${number}`)
    const profile = calculator.profile(input)
    const skill = calculator.selectedSkill(input)
    const result = calculator.calculate(input)
    assert.equal(result.window, number === 1 ? 30 : 15)
    assert.equal(result.speed, profile.speed + 12)
    near(result.attack, profile.attack * 1.06)
    assert.equal(result.frames, Math.round((profile.interval - (number === 3 ? 0.08 : 0)) * 2000 / result.speed))
    assert.equal(result.shots, Math.floor(result.window * 20 / result.frames))
    const empowered = number === 1 ? Math.floor(result.shots / (skill.spCost + 1)) : result.shots
    assert.equal(result.rows.find(row => row.label === skill.name).hits, empowered * hits)
    near(result.total, result.attack * (empowered * hits * scale + result.shots - empowered))
    const first = result.damageEvents.find(event => event.label === skill.name)
    assert.equal(first.frame, result.frames * (number === 1 ? skill.spCost + 1 : 1))
  }
})

test('能天使 X 模组按飞行目标倍率并读取三级攻击天赋', () => {
  const airborne = Object.keys(catalog.bosses).find(id => catalog.bosses[id].airborne)
  const input = testScenario('char_103_angel', 'skchr_angel_2', { tier: 6, moduleId: 'uniequip_002_angel' })
  const air = calculator.calculate({ ...input, boss: airborne })
  const ground = calculator.calculate(input)
  assert.equal(ground.speed, air.speed)
  near(ground.attack, (calculator.profile(input).attack + 41) * 1.08)
  near(air.damageEvents[0].raw, ground.damageEvents[0].raw * 1.1)
})

test('能天使 Y 模组地面加攻速，每段命中后累积穿透并在五秒后重置', () => {
  const airborne = Object.keys(catalog.bosses).find(id => catalog.bosses[id].airborne)
  const input = testScenario('char_103_angel', 'skchr_angel_3', {
    tier: 6, moduleId: 'uniequip_003_angel', boss: calculator.defaultBoss,
  })
  const result = calculator.calculate(input)
  const air = calculator.calculate({ ...input, boss: airborne })
  assert.equal(result.speed - air.speed, 8)
  assert.deepEqual(Array.from(result.damageEvents.slice(0, 5), event => event.fixedDefenseIgnore), [0, 10, 20, 30, 40])
  assert.equal(result.damageEvents.at(-1).fixedDefenseIgnore, 250)
  for (const event of result.damageEvents) {
    near(event.afterMitigation, Math.max(event.raw * 0.05, event.raw - (1000 - event.fixedDefenseIgnore)))
  }
  const profile = calculator.profile(input)
  const target = catalog.bosses[input.boss]
  const skill = calculator.selectedSkill(input)
  const tiers = catalog.modules[input.moduleId].phases
  const levelTwo = basicAttacks.createBasicAttack(skill, profile, target, tiers[2], 20).modifiers
  levelTwo.didDealDamage(20, 1)
  assert.equal(levelTwo.penetrationAt(119), 6)
  assert.equal(levelTwo.penetrationAt(120), 0)
  levelTwo.didDealDamage(120, 1)
  assert.equal(levelTwo.penetrationAt(120), 6)
  const levelOne = basicAttacks.createBasicAttack(skill, profile, target, tiers[1], 20).modifiers
  levelOne.didDealDamage(20, 1)
  assert.equal(levelOne.penetrationAt(21), 0)
})

test('海沫的一技能强化为两段，二技能只改变攻击力，两者均无法对空', () => {
  const airborne = Object.keys(catalog.bosses).find(id => catalog.bosses[id].airborne)
  const first = testScenario('chess_char_3_04_a', 'skchr_highmo_1')
  const second = testScenario('chess_char_3_04_a', 'skchr_highmo_2')
  const normal = calculator.calculate(first)
  const skill = calculator.selectedSkill(first)
  const enhanced = Math.floor(normal.shots / (skill.spCost + 1))
  assert.equal(normal.rows.find(row => row.label === skill.name).hits, enhanced * 2)
  near(normal.total, normal.attack * (normal.shots - enhanced + enhanced * 2 * 1.35))
  const timed = calculator.calculate(second)
  assert.equal(timed.window, 20)
  assert.equal(timed.damageEvents.length, timed.shots)
  near(timed.total, calculator.profile(second).attack * 1.5 * timed.shots)
  for (const config of [first, second]) {
    const air = calculator.calculate({ ...config, boss: airborne })
    assert.equal(air.shots, 0)
    assert.equal(air.total, 0)
  }
})

test('狙击镜只看理论射程，斜向三格加一格满足条件，叠戴独立乘算', () => {
  const gear = ['chess_item_3_02_e_a', 'chess_item_3_02_e_b']
  for (const [operator, skill, scale] of [
    ['acrbot', 'skchr_acrbot_1', 1],
    ['chess_char_6_13_a', 'skchr_surtr_3', 1], // 前方一格加两格，恰好三格
    ['char_103_angel', 'skchr_angel_1', 1.3 * 1.5],
    ['chess_char_6_08_a', 'skchr_logos_2', 1],
    ['chess_char_6_08_a', 'skchr_logos_3', 1.3 * 1.5],
    ['chess_char_6_06_a', 'skchr_whitw2_3', 1.3 * 1.5],
  ]) {
    const input = testScenario(operator, skill)
    const total = calculator.calculate(input).total
    for (const targetDistance of [null, 1, 3, 4.5]) {
      const equipped = { ...input, gear, targetDistance }
      near(calculator.calculate(equipped).total, total * scale)
    }
  }
})

test('乌尔比安三技能扩大射程，狙击镜不加成开技前的普攻', () => {
  const input = testScenario('chess_char_5_10_a', 'skchr_ulpia_3')
  const equipped = { ...input, gear: ['chess_item_3_02_e_a'] }
  near(calculator.calculate(equipped, 10).total, calculator.calculate(input, 10).total)
  near(calculator.calculate(equipped).total, calculator.calculate(input).total * 1.3)
})

test('霍尔海雅的距离仍影响旋风，方案码中的距离不决定狙击镜是否触发', () => {
  const input = testScenario('heyak', 'skchr_heyak_3')
  for (const targetDistance of [1, 3.125]) {
    const base = { ...input, targetDistance }
    const code = share.writeScenarioCode({ ...base, gear: ['chess_item_3_02_e_a'] })
    const restored = share.readScenarioCode(code)
    assert.equal(restored.targetDistance, targetDistance)
    near(calculator.calculate(restored).total, calculator.calculate(base).total * 1.3)
  }
})

test('叙拉古正装的普通和进阶版读取佩戴者攻速', () => {
  const input = testScenario('acrbot', 'skchr_acrbot_1')
  const speed = calculator.calculate(input).speed
  for (const [grade, increase] of [['a', 15], ['b', 25]]) {
    const gear = [`chess_item_3_01_e_${grade}`]
    assert.equal(calculator.calculate({ ...input, gear }).speed, speed + increase)
  }
})

test('灵巧启用后只按层数加攻速，旧方案保留原有激活结果', () => {
  const input = testScenario('acrbot', 'skchr_acrbot_1')
  const base = calculator.calculate(input).speed
  for (const [count, stacks, increase] of [[1, 40, 0], [2, 0, 10], [8, 40, 50]]) {
    const legacy = { ...input, bondSettings: { skillfulShip: { count, stacks } } }
    const restored = share.readScenarioCode(share.writeScenarioCode(legacy))
    assert.equal(restored.bondSettings.skillfulShip?.count, count < 2 ? undefined : 2)
    assert.equal(calculator.activeBondKinds(restored), count < 2 ? 0 : 1)
    assert.equal(calculator.calculate(restored).speed, base + increase)
  }
})

test('人数型进阶沿用旧方案的计算结果，人数统一为对应档位门槛', () => {
  const input = testScenario('acrbot', 'skchr_acrbot_1')
  for (const [id, base, advanced] of [
    ['arcaneShip', 2, 3], ['preciShip', 2, 3], ['victoriaShip', 3, 6],
    ['suntShip', 2, 5], ['lethaniaShip', 3, 6],
  ]) {
    assert.equal(calculator.defaultBond(id).count, base)
    for (const [count, expected] of [[base - 1, undefined], [advanced - 1, base], [8, advanced]]) {
      const legacy = { ...input, bondSettings: { [id]: { count, stacks: 0 } } }
      const restored = share.readScenarioCode(share.writeScenarioCode(legacy))
      assert.equal(restored.bondSettings[id]?.count, expected, id)
      near(calculator.calculate(restored).total, calculator.calculate(legacy).total)
    }
  }
})

test('坚守和突袭启用时直接使用 3 人档和 50 层档', () => {
  const input = testScenario('acrbot', 'skchr_acrbot_1')
  const base = calculator.calculate(input)
  const stead = calculator.defaultBond('steadShip')
  const raid = calculator.defaultBond('raidShip')
  assert.equal(stead.count, 3)
  assert.equal(raid.stacks, 50)
  near(calculator.calculate({ ...input, bondSettings: { steadShip: stead } }).total, base.total * 1.4)
  assert.equal(calculator.calculate({ ...input, bondSettings: { raidShip: raid } }).speed, base.speed + 50)

  for (const [id, count, stacks, field, expected] of [
    ['steadShip', 2, 0, 'count', undefined], ['steadShip', 8, 0, 'count', 3],
    ['raidShip', 2, 49, 'stacks', 49], ['raidShip', 2, 70, 'stacks', 70],
  ]) {
    const legacy = { ...input, bondSettings: { [id]: { count, stacks } } }
    const restored = share.readScenarioCode(share.writeScenarioCode(legacy))
    assert.equal(restored.bondSettings[id]?.[field], expected)
    near(calculator.calculate(restored).total, calculator.calculate(legacy).total)
  }
})

test('佣兵名牌和众志合一分别按盟约种数结算上限和档位', () => {
  const input = testScenario('acrbot', 'skchr_acrbot_1')
  const { attack: baseAttack } = calculator.calculate(input)
  const profile = calculator.profile(input)
  const base = profile.attack * profile.attackMultiplier
  const strategy = catalog.solidarityStrategy
  for (const [activeBondKinds, attack] of [[0, 0], [2, 0], [3, 0.2], [4, 0.3], [5, 0.4], [9, 0.4]]) {
    near(calculator.calculate({ ...input, strategy, activeBondKinds }).attack, baseAttack + base * attack)
  }
  const gear = ['chess_item_5_08_e_a', 'chess_item_5_08_e_b']
  near(calculator.calculate({ ...input, gear, activeBondKinds: 10 }).attack, baseAttack + base * 8 * (0.06 + 0.12))
  const auto = { ...input, gear, bondSettings: { skillfulShip: { count: 2, stacks: 0 }, arcaneShip: { count: 1, stacks: 20 } } }
  assert.equal(calculator.activeBondKinds(auto), 1)
  near(calculator.calculate(auto).attack, baseAttack + base * (0.06 + 0.12))
  const code = share.writeScenarioCode({ ...input, gear, strategy, activeBondKinds: 7 })
  assert.equal(share.readScenarioCode(code).activeBondKinds, 7)
})
