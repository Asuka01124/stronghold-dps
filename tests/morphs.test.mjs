import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadModel } from '../scripts/load-model.mjs'

const { calculator, catalog, morphs, 'scenario-share': share } = await loadModel('calculator', 'catalog', 'morphs', 'scenario-share')
const operator = 'char_4152_morphs'
const module = 'uniequip_002_morphs'
const scenario = (skill, options = {}) => calculator.readScenario({
  operator, skill: 'skchr_morphs_' + skill, moduleId: '', gear: [], bondSettings: {}, ...options,
})
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} 不等于 ${expected}`)

test('莫菲丝按新版自选配置载入Ⅴ和Ⅵ阶的初始、精锐和可选模组', () => {
  assert.equal(calculator.example(operator).tier, 6)
  assert.equal(calculator.example(operator).skill, 'skchr_morphs_3')
  for (const tier of [5, 6]) {
    for (const elite of [false, true]) {
      const input = scenario(3, { tier, elite, moduleId: module })
      const profile = calculator.profile(input)
      assert.equal(profile.moduleLevel, elite ? (tier === 6 ? 3 : 1) : 0)
      assert.equal(profile.attack, elite ? 639 : 567)
      assert.equal(profile.morphsToken.attack, elite ? 141 : 123)
      assert.equal(calculator.selectedSkill(input).level, elite ? 7 : 4)
      for (const skill of [1, 2, 3]) {
        const result = calculator.calculate(scenario(skill, { tier, elite, moduleId: module }))
        assert.ok(Number.isFinite(result?.dps) && result.dps > 0)
      }
    }
  }
})

test('一技能按自然技力即时施放，卡尔顿击倒增伤留到下一发且碰撞不叠加', () => {
  const input = scenario(1, { morphs: { defeats: 2, firstCastStacks: 5 } })
  const result = calculator.calculate(input)
  assert.equal(result.window, 30)
  const casts = result.damageEvents.filter(event => event.label === '群星高高挂')
  assert.deepEqual(Array.from(casts, event => event.frame), [140, 360, 580])
  near(casts[0].raw, 639 * 5 * 1.75)
  for (const event of casts.slice(1)) near(event.raw, 639 * 5 * 1.3)
  const collision = result.damageEvents.filter(event => event.label === '卡尔顿 · 碰撞')
  assert.equal(collision.length, 15)
  assert.deepEqual(Array.from(collision.slice(0, 5), event => event.frame), [142, 144, 146, 148, 150])
  near(collision[0].raw, 63.9)
})

test('二技能对免疫沉睡或未达到惊醒阈值的目标不结算惊醒伤害', () => {
  const immune = calculator.calculate(scenario(2))
  assert.equal(immune.window, 36)
  assert.equal(immune.speed, 166)
  assert.ok(catalog.bosses[calculator.defaultBoss].sleepImmune)
  assert.ok(immune.damageEvents.every(event => event.label !== '噩梦 · 惊醒'))
  const highHpBoss = 'mode_multi_abyss:boss_17'
  assert.ok(!catalog.bosses[highHpBoss].sleepImmune)
  const canSleep = calculator.calculate(scenario(2, { boss: highHpBoss }))
  assert.ok(canSleep.damageEvents.every(event => event.label !== '噩梦 · 惊醒'))
})

test('二技能在后续伤害达到目标最大生命值四成时按独立噩梦概率结算惊醒', () => {
  const boss = 'enemy_10034_cnvsax:0'
  const canSleep = calculator.calculate(scenario(2, { boss }))
  const wake = canSleep.damageEvents.filter(event => event.label === '噩梦 · 惊醒')
  const direct = canSleep.damageEvents.filter(event => event.label === '闹钟静悄悄')
  const threshold = catalog.bosses[boss].hp * 0.4
  assert.ok(direct[1].applied + direct[2].applied < threshold)
  assert.ok(direct[1].applied + direct[2].applied + direct[3].applied >= threshold)
  assert.equal(wake[0].frame, direct[3].frame)
  near(wake[0].weight, 0.2)
  near(wake[1].weight, 0.8 * 0.2)
  near(wake[0].raw, canSleep.attack * 3)
  assert.ok(wake.every(event => event.frame <= 36 * 20))
})

test('噩梦满六秒自然结束，惊醒伤害保留进入噩梦时的攻击力', () => {
  const input = scenario(2, { boss: 'enemy_10034_cnvsax:0' })
  const target = catalog.bosses[input.boss]
  const model = morphs.createMorphsModel(calculator.selectedSkill(input), calculator.profile(input), target, undefined, input.morphs, 20)
  const threshold = target.hp * 0.4
  assert.equal(model.nightmare(0, threshold, 100).length, 0)
  assert.equal(model.nightmare(120, threshold, 200).length, 0)
  const wake = model.nightmare(239, threshold, 300)
  assert.equal(wake.length, 1)
  near(wake[0].raw, 200 * 3)
  near(wake[0].weight, 0.2)
})

test('三技能默认按直击，卡尔顿为莫菲丝叠法穿，低语时光按阻挡提高本体倍率', () => {
  const input = scenario(3, { moduleId: module, morphs: { attackers: 1, blocked: true } })
  const result = calculator.calculate(input)
  assert.equal(result.window, 32)
  const own = result.damageEvents.filter(event => event.label === '美梦无尽时')
  const tokens = result.damageEvents.filter(event => event.label === '卡尔顿 · 攻击')
  assert.equal(own.length, 20)
  assert.equal(tokens.length, 32)
  near(own[0].raw, (639 + 60) * 2.3 * 2 * 1.15)
  assert.equal(own[0].fixedResPenetration, 1)
  assert.equal(own.at(-1).fixedResPenetration, 15)
  assert.ok(tokens.every(event => event.raw === 141 && event.fixedResPenetration === 0))
  near(own[0].afterMitigation, own[0].raw * (1 - (25 - 1) / 100))
  near(calculator.calculate({ ...input, tier: 5 }).damageEvents.find(event => event.label === '美梦无尽时').fixedResPenetration, 0.8)

  const collisions = calculator.calculate({ ...input, morphs: { ...input.morphs, defeats: 1 } })
    .damageEvents.filter(event => event.label === '卡尔顿 · 碰撞')
  near(collisions[0].raw, result.attack * 0.15)
})

test('三技能开启重叠溅射只追加法伤，每次攻击只触发一组卡尔顿碰撞', () => {
  for (const tier of [5, 6]) {
    const input = scenario(3, { tier, moduleId: module, morphs: { attackers: 1, blocked: true, defeats: 1 } })
    const base = calculator.calculate(input)
    const withSplash = calculator.calculate({ ...input, morphs: { ...input.morphs, splash: true } })
    const splash = withSplash.damageEvents.filter(event => event.label === '美梦无尽时 · 溅射')
    const direct = base.damageEvents.filter(event => event.label === '美梦无尽时')
    assert.deepEqual(Array.from(splash, event => event.frame), Array.from(direct, event => event.frame))
    near(splash[0].raw, base.attack * 1.05)
    assert.deepEqual(withSplash.damageEvents.filter(event => event.label !== '美梦无尽时 · 溅射'), base.damageEvents)
  }
})

test('莫菲丝的条件随方案码保存，旧方案默认从零层和零只参战卡尔顿起算', () => {
  const input = scenario(3, { morphs: { attackers: 4, penetrationStacks: 7, defeats: 3, firstCastStacks: 2, blocked: true, splash: true } })
  const code = share.writeScenarioCode(input)
  assert.match(code, /^SD5[A-Za-z0-9]+$/)
  const output = share.readScenarioCode(code)
  assert.equal(output.operator, operator)
  for (const [key, value] of Object.entries(input.morphs)) assert.equal(output.morphs[key], value)
})
