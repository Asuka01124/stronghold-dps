import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadModel } from '../scripts/load-model.mjs'

const { calculator, catalog, 'scenario-share': share } = await loadModel('calculator', 'catalog', 'scenario-share')
const pallas = 'chess_char_6_20_a'
const nearl = 'chess_char_6_05_a'
const input = (operator, skill, options = {}) => calculator.readScenario({
  operator, skill: 'skchr_' + skill, gear: [], bondSettings: {}, moduleId: '', ...options,
})
const closeTo = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} 不等于 ${expected}`)

test('司霆惊蛰四向电流独立触发奥术，技能窗口截断末尾电流', () => {
  const scenario = share.readScenarioCode('SD5ElIbzHTsWZA1CdYfkdcHtMJ3UytAE5OjaryrL0JnKN')
  const run = options => calculator.calculate({ ...scenario, ...options })
  const result = run({})
  const hits = (r, label) => r.rows.find(row => row.label === label)?.hits ?? 0
  assert.equal(result.shots, 48)
  assert.equal(hits(result, '电流'), 187)
  assert.equal(run({ sixContacts: 4 }).dps, result.dps)
  const single = run({ sixContacts: 1 })
  closeTo(hits(result, '奥术附伤') - hits(single, '奥术附伤'), 187 - 48)
  const air = run({ boss: 'enemy_10028_vtswd:0', sixContacts: 8 })
  assert.ok(air.shots > 0)
  assert.equal(hits(air, '电流'), 0)
  assert.equal(hits(air, '落雷'), 0)
  for (const [moduleId, full] of [[scenario.moduleId, 20], ['', 40]]) {
    const ready = run({ moduleId })
    const charged = run({ moduleId, sixSpecial: true })
    assert.equal(ready.firstReadySeconds, 19)
    assert.equal(charged.firstReadySeconds, full)
    closeTo(charged.attack - ready.attack, (moduleId ? 413 : 371) * (full - 19) / 20)
  }
})

test('妮芙二技能对同一目标结算直击和溅射，第二段触发凋亡时保留完整持续伤害', () => {
  const run = options => calculator.calculate(input('chess_char_6_10_a', 'nymph_2', options))
  const solo = run({ boss: 'trainingDummy' })
  assert.equal(solo.window, 1)
  assert.deepEqual(Array.from(solo.damageEvents, event => event.frame), [10, 17])
  assert.equal(solo.damageEvents[1].label, '怵然震爆 · 溅射')
  closeTo(solo.damageEvents[0].raw, solo.damageEvents[1].raw)

  const burst = run({ boss: 'enemy_1007_slime:0', supports: ['skadiS3'], skadiAttack: 400 })
  assert.equal(burst.elementalBursts.length, 1)
  assert.equal(burst.elementalBursts[0].frame, 17)
  assert.equal(burst.window, 15.85)
  assert.equal(burst.rows.find(row => row.label === '凋亡爆发').hits, 15)
  assert.equal(burst.rows.find(row => row.label === '编织 · 元素持续伤害').hits, 14)
})

test('帕拉斯一技能在第四次出手开始双击，每段单独扣除领袖防御', () => {
  const scenario = input(pallas, 'pallas_1')
  const result = calculator.calculate(scenario)
  const talentAttack = 650 * 1.25
  closeTo(result.attack, talentAttack)
  assert.equal(result.window, 30)
  assert.equal(result.frames, 21)
  const first = result.damageEvents[0]
  closeTo(first.raw, talentAttack * 1.2)
  closeTo(first.afterMitigation, first.raw * 0.05)
  const doubleHit = result.damageEvents.filter(event => event.frame === 21 * 4)
  assert.equal(doubleHit.length, 2)
  for (const hit of doubleHit) {
    closeTo(hit.raw, talentAttack * 1.2 * 1.45)
    closeTo(hit.afterMitigation, hit.raw - catalog.bosses[scenario.boss].defense)
  }
  closeTo(calculator.calculate({ ...scenario, pallasBlocked: true }).damageEvents[0].raw, talentAttack)
})

test('帕拉斯二三技能按各自窗口出手，精力充沛取最高并遵循严格生命阈值', () => {
  const x = 'uniequip_002_pallas'
  const second = calculator.calculate(input(pallas, 'pallas_2', { moduleId: x, pallasHp: 50 }))
  assert.equal(second.window, 22)
  closeTo(second.attack, (650 + 83) * 1.5)
  closeTo(second.damageEvents[0].raw, second.attack * 1.3)
  const third = input(pallas, 'pallas_3', { moduleId: x, pallasHp: 80 })
  const atThreshold = calculator.calculate(third)
  const overThreshold = calculator.calculate({ ...third, pallasHp: 81 })
  const ally = calculator.calculate({ ...third, pallasHp: 81, pallasFrontAlly: true })
  assert.equal(atThreshold.window, 30)
  closeTo(atThreshold.attack, (650 + 83) * (1 + 0.7 + 0.3))
  closeTo(overThreshold.attack, (650 + 83) * (1 + 0.7 + 0.4))
  closeTo(ally.total, atThreshold.total)
  assert.equal(overThreshold.damageEvents.length, overThreshold.shots)
})

test('耀骑士临光一技能统计启动后的输出，二技能的部署真伤读取技能和模组攻击力', () => {
  const first = input(nearl, 'nearl2_1')
  const sustained = calculator.calculate(first)
  assert.equal(sustained.window, 30)
  assert.equal(sustained.speed, 138)
  closeTo(sustained.damageEvents[0].afterMitigation, 1003 * 1.55 - 1000 * 0.8)
  const second = input(nearl, 'nearl2_2', { moduleId: 'uniequip_003_nearl2', nearlDeploymentHits: 2 })
  const burst = calculator.calculate(second)
  assert.equal(burst.window, 25)
  assert.equal(burst.damageEvents.filter(event => event.type === '真实').length, 2)
  for (const hit of burst.damageEvents.slice(0, 2)) {
    assert.equal(hit.frame, 0)
    assert.equal(hit.type, '真实')
    closeTo(hit.afterMitigation, (1003 + 90) * 2.2)
  }
  closeTo(burst.total - calculator.calculate({ ...second, nearlDeploymentHits: 0 }).total, 2 * (1003 + 90) * 2.2)
})

test('耀阳和自身阻挡使临光三技能转真伤，其他友方阻挡只触发 X 模组', () => {
  const scenario = input(nearl, 'nearl2_3', { moduleId: 'uniequip_002_nearl2', nearlSunHits: false })
  const unblocked = calculator.calculate(scenario)
  const ally = calculator.calculate({ ...scenario, nearlBlocker: 'ally' })
  const sun = calculator.calculate({ ...scenario, nearlBlocker: 'sun' })
  const own = calculator.calculate({ ...scenario, nearlBlocker: 'self' })
  const attack = (1003 + 105) * 2
  assert.equal(ally.damageEvents[0].type, '物理')
  closeTo(unblocked.damageEvents[0].afterMitigation, attack - 1000 * 0.72)
  closeTo(ally.damageEvents[0].afterMitigation, attack * 1.15 - 1000 * 0.72)
  assert.equal(sun.damageEvents[0].label, '耀阳 · 召唤')
  closeTo(sun.damageEvents[0].afterMitigation, attack)
  assert.equal(own.damageEvents.every(event => event.type === '真实'), true)
  closeTo(own.damageEvents[0].afterMitigation, attack * 1.15)
  const supported = calculator.calculate({ ...scenario, nearlBlocker: 'sun', supports: ['saria', 'suzuran'] })
  assert.equal(supported.damageEvents[0].fragility, 0.34)
  closeTo(supported.damageEvents[0].applied, attack * 1.34)
  assert.equal(supported.damageEvents[0].artsVulnerability, 0)
})

test('初始和精锐的合法模组均可算，方案码保留两名干员的输出条件', () => {
  for (const [operator, prefix] of [[pallas, 'pallas'], [nearl, 'nearl2']]) {
    for (const elite of [false, true]) {
      const operatorProfile = catalog.operators[operator].tiers[6][Number(elite)]
      for (const level of [1, 2, 3]) {
        for (const moduleId of ['', ...operatorProfile.moduleIds]) {
          const result = calculator.calculate(input(operator, `${prefix}_${level}`, { elite, moduleId }))
          assert.ok(Number.isFinite(result?.dps) && result.dps > 0 && result.window > 0)
        }
      }
    }
  }
  const filters = { pallasHp: 51, pallasBlocked: true, pallasFrontAlly: true,
    nearlBlocker: 'self', nearlDeploymentHits: 2, nearlSunHits: false }
  const decoded = share.readScenarioCode(share.writeScenarioCode(input(pallas, 'pallas_3', filters)))
  for (const [key, value] of Object.entries(filters)) assert.equal(decoded[key], value)
})
