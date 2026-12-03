import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadModelWithTargetOverrides } from '../scripts/load-model.mjs'

const large = { name: '验算 Boss', label: '验算 Boss', kind: 'boss', hp: 1e6, defense: 0, resistance: 0, lowHp: false }
const { calculator, catalog, 'scenario-share': share } = await loadModelWithTargetOverrides({
  large, armored: { ...large, defense: 300, resistance: 40 }, flying: { ...large, airborne: true },
  aimingHp: { ...large, hp: 9000, defense: 500 },
}, 'calculator', 'catalog', 'scenario-share')

const lemuen = 'chess_char_6_18_a', chen = 'char_010_chen', huang = 'char_017_huang', silverash = 'char_172_svrash'
const create = (operator, skill, options) => calculator.readScenario({
  operator, skill, tier: 6, boss: 'large', gear: [], bondSettings: {}, moduleId: '', ...options,
})
const calc = (operator, skill, options) => calculator.calculate(create(operator, skill, options))
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} 不等于 ${expected}`)

test('八名Ⅵ阶干员的16个技能在初始、精锐及合法模组下均能计算', () => {
  const ids = [lemuen, chen, huang, silverash, 'char_609_acguad', 'char_617_sharp2', 'char_611_acnipe', 'char_612_accast']
  const skills = new Set()
  for (const operator of ids) {
    for (const [elite, profile] of catalog.operators[operator].tiers[6].entries()) {
      for (const skill of profile.skillOptions) {
        skills.add(skill.id)
        assert.ok(catalog.modeledSkills.has(skill.id), skill.id)
        for (const moduleId of ['', ...profile.moduleIds]) {
          const result = calc(operator, skill.id, { elite: Boolean(elite), moduleId })
          assert.ok(result && result.window > 0 && Number.isFinite(result.dps), `${skill.id} / ${elite} / ${moduleId}`)
          near(result.total, result.damageEvents.reduce((sum, hit) => sum + hit.applied, 0))
        }
      }
    }
  }
  assert.equal(skills.size, 16)
})

test('所有已接入的Ⅵ阶技能按初始、精锐、各模组和三类目标结算有限伤害', () => {
  let checked = 0
  const missing = new Set()
  for (const [operator, entry] of Object.entries(catalog.operators)) {
    for (const [elite, profile] of (entry.tiers[6] ?? []).entries()) {
      for (const skill of profile.skillOptions) {
        if (!catalog.hasOutputModel(operator, skill.id, 6)) {
          missing.add(`${entry.name} / ${skill.name}`)
          continue
        }
        for (const moduleId of ['', ...profile.moduleIds]) {
          for (const [boss, extra] of [['large', {}], ['flying', {}], ['armored', {
            sixIncomingInterval: 1.6, sixSelfHp: 30, sixBlocked: true, sixCompanion: true, sixContacts: 3, sixSpecial: true,
          }]]) {
            const context = `${entry.name} / ${skill.name} / ${elite} / ${moduleId} / ${boss}`
            const result = calc(operator, skill.id, { elite: Boolean(elite), moduleId, boss, ...extra })
            assert.ok(result && result.window > 0 && Number.isFinite(result.dps), context)
            assert.ok(result.damageEvents.every(hit => Number.isFinite(hit.raw) && Number.isFinite(hit.applied)), context)
            near(result.total, result.damageEvents.reduce((sum, hit) => sum + hit.applied, 0))
            assert.ok(result.points.every((point, index) => !index || point.time >= result.points[index - 1].time), context)
            checked += 1
          }
        }
      }
    }
  }
  assert.ok(checked > 1500)
  assert.deepEqual(Array.from(missing), [])
})

test('年二技能按 Boss 攻击间隔反击，并通过方案码保存小数间隔', () => {
  const id = 'char_2014_nian', skill = 'skchr_nian_2'
  const scenario = create(id, skill, { sixIncomingInterval: 1.6 })
  const decoded = share.readScenarioCode(share.writeScenarioCode(scenario))
  assert.equal(decoded.sixIncomingInterval, 1.6)
  const result = calculator.calculate(decoded)
  assert.equal(calc(id, skill).total, 0)
  assert.deepEqual(Array.from(result.damageEvents.slice(0, 3), hit => [hit.frame, hit.type]), [[32, '法术'], [64, '法术'], [96, '法术']])
})

test('刻俄柏使用 Boss 防御计算剥壳，法术抗性分别作用于物理攻击与法术附伤', () => {
  const id = 'char_2013_cerber', skill = 'skchr_cerber_3'
  const result = calc(id, skill, { boss: 'armored' })
  const [attack, peeling] = result.damageEvents
  assert.equal(attack.type, '物理')
  assert.equal(peeling.label, '剥壳')
  assert.equal(peeling.type, '法术')
  assert.equal(peeling.frame, attack.frame)
  near(peeling.applied, peeling.raw * 0.6)
  assert.ok(peeling.raw > 0)
})

test('假日威龙陈的三技能按两发弹药、两段物伤及期望窗口结算', () => {
  const result = calc('char_1013_chen2', 'skchr_chen2_3')
  assert.equal(result.damageEvents.length, 40)
  assert.equal(result.damageEvents.at(0).frame, result.damageEvents.at(1).frame)
  assert.ok(result.damageEvents.every(hit => hit.type === '物理'))
  assert.equal(result.points.at(-1).time, result.window)
})

test('Mon3tr 使用自己对应阶段的攻击力，三技能真伤随战斗时间递减', () => {
  const id = 'char_003_kalts', skill = 'skchr_kalts_3'
  assert.equal(calc(id, skill).total, 0)
  const initial = calc(id, skill, { sixCompanion: true, elite: false })
  const elite = calc(id, skill, { sixCompanion: true, elite: true })
  assert.ok(elite.total > initial.total)
  assert.ok(elite.rows.some(row => row.label.startsWith('Mon3tr') && row.type === '真实'))
  assert.ok(elite.damageEvents[0].raw > elite.damageEvents.at(-1).raw)
})

test('蕾缪安一技能受技力模组影响，迅捷与精准层数合计进入Ⅵ阶特质', () => {
  const skill = 'skchr_lemuen_1'
  const base = calc(lemuen, skill)
  const charged = calc(lemuen, skill, { moduleId: 'uniequip_002_lemuen' })
  const first = result => result.damageEvents.find(hit => hit.label === '重逢问候')
  assert.equal(base.window, 30)
  assert.ok(first(charged).frame < first(base).frame)
  const precise = { bondSettings: { preciShip: { count: 2, stacks: 6 } } }
  const layered = calc(lemuen, skill, { ...precise, lemuenSwiftStacks: 4 })
  near(layered.attack - calc(lemuen, skill, precise).attack, base.attack * 0.02)
})

test('蕾缪安二技能逐发瞄准，低血可提前开火，通缉关闭后只普攻', () => {
  const skill = 'skchr_lemuen_2'
  const full = calc(lemuen, skill, { lemuenFieldSeconds: 25 })
  assert.equal(full.shots, 7)
  assert.equal(full.damageEvents[0].frame, 60)
  assert.equal(full.damageEvents[1].frame, 144)
  near(full.damageEvents[0].raw, full.attack * 3.9)
  const low = calc(lemuen, skill, { boss: 'aimingHp', hp: 1, lemuenFieldSeconds: 25 })
  assert.equal(low.damageEvents[0].frame, 0)
  near(low.damageEvents[0].raw, low.attack * 1.8)
  const tracking = calc(lemuen, skill, { boss: 'aimingHp', trackHp: true, lemuenFieldSeconds: 25 })
  assert.ok(tracking.window < full.window)
  near(tracking.total, 9000)
  const unmarked = calc(lemuen, skill, { lemuenWanted: false })
  assert.equal(unmarked.window, 30)
  assert.ok(unmarked.damageEvents.length && unmarked.damageEvents.every(hit => hit.label === '普通攻击'))
})

test('蕾缪安的弹药模组在开技时判定，胜算的距离倍率只用于直接射击', () => {
  const skill = 'skchr_lemuen_3'
  const before = calc(lemuen, skill, { lemuenFieldSeconds: 14.9, moduleId: 'uniequip_002_lemuen' })
  const after = calc(lemuen, skill, { lemuenFieldSeconds: 15, moduleId: 'uniequip_002_lemuen' })
  assert.equal(before.damageEvents.length, 5)
  assert.equal(after.damageEvents.length, 7)
  assert.ok(after.damageEvents.every(hit => hit.raw === after.damageEvents[0].raw))
  const range = { lemuenFieldSeconds: 25, moduleId: 'uniequip_003_lemuen' }
  near(calc(lemuen, skill, { ...range, targetDistance: 4.5 }).total, calc(lemuen, skill, { ...range, targetDistance: 1 }).total)
  const aim = 'skchr_lemuen_2'
  near(calc(lemuen, aim, { ...range, targetDistance: 4.5 }).total, calc(lemuen, aim, { ...range, targetDistance: 1 }).total * 1.15)
  const original = create(lemuen, aim, { ...range, lemuenWanted: false, lemuenSwiftStacks: 52, targetDistance: 4 })
  const restored = share.readScenarioCode(share.writeScenarioCode(original))
  assert.equal(restored.lemuenWanted, false)
  assert.equal(restored.lemuenSwiftStacks, 52)
  assert.equal(restored.lemuenFieldSeconds, 25)
  near(calculator.calculate(restored).total, calculator.calculate(original).total)
})

test('陈逐段结算混伤与十连击，煌三技能逐秒增攻并在尾爆时取最大值', () => {
  const c2 = calc(chen, 'skchr_chen_2', { boss: 'flying', moduleId: 'uniequip_002_chen' })
  assert.deepEqual([...c2.damageEvents.map(hit => hit.type)], ['法术', '物理'])
  assert.equal(c2.shots, 1)
  assert.ok(c2.damageEvents.every(hit => hit.multiplier === 1.1))
  const c3 = calc(chen, 'skchr_chen_3', { boss: 'armored', moduleId: 'uniequip_003_chen' })
  assert.equal(c3.damageEvents.length, 10)
  assert.ok(c3.damageEvents.every(hit => hit.fixedDefenseIgnore === 70))
  assert.equal(calc(chen, 'skchr_chen_3', { boss: 'flying' }).total, 0)
  const base = calc(huang, 'skchr_huang_3')
  assert.equal(base.damageEvents.length, 10)
  near(base.damageEvents.at(-1).raw, base.attack * 1.6 * 3.4)
  const shieldModule = { boss: 'armored', moduleId: 'uniequip_003_huang' }
  assert.equal(calc(huang, 'skchr_huang_2', shieldModule).damageEvents[0].fixedDefenseIgnore, 150)
  assert.equal(calc(huang, 'skchr_huang_2', { ...shieldModule, huangAboveHalf: false }).damageEvents[0].fixedDefenseIgnore, 0)
})

test('银灰区分远近倍率，系统原型处理叠层、高血附击和开场法伤', () => {
  const skill = 'skchr_svrash_1'
  const far = calc(silverash, skill)
  const melee = calc(silverash, skill, { silverashMelee: true })
  near(far.damageEvents[0].raw, melee.damageEvents[0].raw * 0.8)
  const trueSilverSlash = calc(silverash, 'skchr_svrash_3', { moduleId: 'uniequip_002_svrash', boss: 'flying' })
  assert.ok(trueSilverSlash.damageEvents.some(hit => hit.label === '模组法术附伤'))
  const sharp = calc('char_609_acguad', 'skchr_acguad_3')
  assert.ok(sharp.damageEvents[7].raw > sharp.damageEvents[0].raw)
  near(sharp.damageEvents[7].raw, sharp.damageEvents[8].raw)
  const storm = options => calc('char_611_acnipe', 'skchr_acnipe_3', options)
  assert.equal(storm({}).damageEvents.length, storm({}).shots * 3)
  assert.equal(storm({ hp: 90 }).damageEvents.length, storm({ hp: 90 }).shots * 2)
  const pith = calc('char_612_accast', 'skchr_accast_3', { boss: 'armored' })
  assert.equal(pith.damageEvents[0].frame, 0)
  assert.equal(pith.damageEvents[0].fixedResPenetration, 12)
  near(pith.damageEvents[0].raw, pith.attack * 1.4)
})
