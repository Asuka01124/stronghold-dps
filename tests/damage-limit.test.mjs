import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadModel } from '../scripts/load-model.mjs'

const { damage, calculator } = await loadModel('damage', 'calculator')
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} ≠ ${expected}`)

function ledger(target = {}, options = {}) {
  return damage.createDamageLedger({
    target: { kind: 'boss', hp: 1e7, defense: 0, resistance: 0, lowHp: false, ...target },
    hp: 100, trackHp: false, baseResistance: 0, fixedResPenetration: 0, resistancePenetration: 0,
    defenseIgnore: 0, magicVulnerability: 1, bondFragility: 0, ...options,
  })
}

const hit = (raw, options = {}) => ({ frame: 0, label: '测试', type: '物理', multiplier: 1, raw, ...options })

test('仅领袖本体的单段最终伤害超过 30 万时作废，边界和同帧多段各自结算', () => {
  for (const type of ['物理', '法术', '真实', '元素']) {
    const result = ledger()
    for (const raw of [200_000, 200_000, 300_000, 300_000.01]) {
      assert.equal(result.apply(hit(raw, { type })), raw > 300_000 ? 0 : raw)
    }
    assert.equal(result.total, 700_000)
    assert.equal(result.rows[0].total, result.total)
    assert.equal(result.overLimitHits, 1)
    assert.equal(result.events.at(-1).overLimitChance, 1)
  }
  for (const kind of ['enemy', 'dummy']) {
    const result = ledger({ kind })
    assert.equal(result.apply(hit(400_000)), 400_000)
    assert.equal(result.overLimitHits, 0)
  }
})

test('防抗、脆弱和低血减伤先于限伤，剩余血量与段数权重后于限伤', () => {
  const target = ledger({ defense: 1000, hp: 5000 }, { trackHp: true })
  assert.equal(target.apply(hit(201_001, { multiplier: 1.5 })), 0)
  assert.equal(target.remainingHp, 5000)
  assert.equal(target.defeated, false)
  assert.equal(target.apply(hit(301_000)), 5000)
  assert.equal(target.defeated, true)
  assert.equal(ledger({}, { bondFragility: 0.25 }).apply(hit(250_000)), 0)
  assert.equal(ledger({ lowHp: true }, { hp: 10 }).apply(hit(400_000)), 200_000)
  const weighted = ledger()
  assert.equal(weighted.apply(hit(400_000, { weight: 0.25 })), 0)
  assert.equal(weighted.apply(hit(200_000, { weight: 3 })), 600_000)
  assert.equal(weighted.overLimitHits, 0.25)
})

test('暴击、装备倍率、技能无视防御和条件穿透分别判定超限，再合并期望', () => {
  const proc = { chance: 0.5, scale: 2 }
  for (const options of [{ proc }, { gearProcs: [proc] }, { multiplierProc: proc }]) {
    const result = ledger()
    assert.equal(result.apply(hit(200_000, options)), 100_000)
    assert.equal(result.events[0].overLimitChance, 0.5)
    assert.equal(result.events[0].overLimitDamage / result.events[0].overLimitChance, 400_000)
    assert.equal(result.overLimitHits, 0.5)
  }
  const mixed = ledger({ defense: 2000 })
  const value = mixed.apply(hit(301_000, {
    hit: { defenseIgnore: 0.5, defenseIgnoreChance: 0.5 },
    penetration: { chance: 0.5, defense: 0.5, resistance: 0 },
  }))
  assert.equal(value, (299_000 + 300_000 * 2) / 4)
  assert.equal(mixed.overLimitHits, 0.25)
  const stacked = ledger({ hp: 100_000 }, { trackHp: true })
  assert.equal(stacked.apply(hit(200_000, { proc, gearProcs: [proc], weight: 0.5 })), 12_500)
  assert.equal(stacked.remainingHp, 87_500)
  assert.equal(stacked.overLimitHits, 0.375)
})

test('作废分支不叠加奥术减抗，保留分支按有效概率叠加', () => {
  const result = ledger({}, { baseResistance: 40, stackingResistanceLoss: { step: 10, cap: 40 } })
  assert.equal(result.apply(hit(400_000)), 0)
  assert.equal(result.apply(hit(200_000, { proc: { chance: 0.5, scale: 2 } })), 100_000)
  near(result.apply(hit(100, { type: '法术' })), 65)
})

test('维什戴尔三技能的超限主弹不计伤，余震单独判定，曲线、逐击和总伤一致', () => {
  const input = calculator.readScenario({
    operator: 'wisdel', tier: 6, skill: 'skchr_wisdel_3', supports: ['civilight', 'suzuran'], supportAttack: 9000,
    gear: ['chess_item_6_03_e_a', 'chess_item_4_10_e_a'],
    bondSettings: { kjeragShip: { count: 6, stacks: 999 } }, coreBonds: { kjeragCold: true },
  })
  const result = calculator.calculate(input)
  assert.equal(result.overLimitHits, 6)
  assert.equal(result.rows.find(row => row.label === '主弹').total, 0)
  assert.ok(result.rows.find(row => row.label === '余震').total > 0)
  near(result.points.at(-1).total, result.total)
  near(result.dps * result.window, result.total)
  near(result.damageEvents.reduce((sum, event) => sum + event.applied, 0), result.total)
})

test('动能单手弩仅在触发时超限，维什戴尔的残影爆炸按可标记概率计入', () => {
  const input = calculator.readScenario({
    operator: 'wisdel', tier: 6, skill: 'skchr_wisdel_3', supports: ['civilight'], supportAttack: 120_000,
    gear: ['chess_item_4_13_e_a'],
  })
  const result = calculator.calculate(input)
  const rounds = result.damageEvents.filter(event => event.label === '主弹')
  const explosions = result.damageEvents.filter(event => event.label === '残影爆炸')
  assert.equal(rounds.length, 6)
  near(result.overLimitHits, 1.8)
  for (const event of rounds) {
    near(event.overLimitChance, 0.3)
    near(event.applied + event.overLimitDamage, event.afterMitigation)
  }
  assert.equal(explosions.length, rounds.length)
  for (const event of explosions) near(event.weight, 0.7)
})

test('迅捷采样按每次战斗的实际分支汇总超限段数', () => {
  const input = calculator.readScenario({
    operator: 'chess_char_5_13_a', skill: 'skchr_demetr_1', trackHp: true,
    supports: ['civilight'], supportAttack: 180_000, bondSettings: { swiftShip: { count: 2, stacks: 40 } },
  })
  const result = calculator.calculate(input)
  assert.equal(result.swiftSampled, true)
  assert.ok(result.overLimitHits > 0 && !Number.isInteger(result.overLimitHits))
  near(result.damageEvents.reduce((sum, event) => sum + event.overLimitChance * event.weight, 0), result.overLimitHits)
  for (const event of result.damageEvents) {
    if (event.overLimitChance) assert.ok(event.overLimitDamage / event.overLimitChance > 300_000)
    else assert.equal(event.overLimitDamage, 0)
  }
  near(result.rows.reduce((sum, row) => sum + row.total, 0), result.total)
})
