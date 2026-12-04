import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadModel } from '../scripts/load-model.mjs'

const { calculator, 'garrison-records': garrison } = await loadModel('calculator', 'garrison-records')
const asJson = value => JSON.parse(JSON.stringify(value))

const wisdel = {
  charId: 'char_1035_wisdel', name: '维什戴尔', chessLevel: 5, evolvePhase: 2, charLevel: 60,
  skillId: 'skchr_wisdel_3', moduleId: 'uniequip_002_wisdel', equips: ['chess_item_3_03_e_a'],
}

test('同精英化阶段的两种卡按等级区分，应用对局配置后保留当前目标', () => {
  const [record] = garrison.readGarrisonRecords({ activityId: 'act3autochess', records: [{
    squad: [wisdel, { ...wisdel, charLevel: 1 }],
    bonds: [{ id: 'victoriaShip', active: true, layer: 72 }, { id: 'arcaneShip', active: false, layer: 44 }],
  }] }).records
  const [promoted, initial] = record.members
  assert.equal(promoted.loadout.elite, true)
  assert.equal(initial.loadout.elite, false)
  assert.equal(initial.loadout.moduleId, '')
  assert.equal(initial.notes.length, 0)

  const scenario = calculator.createScenario('acrbot')
  scenario.boss = 'trainingDummy'
  garrison.applyGarrisonLoadout(scenario, record, promoted.loadout)
  assert.equal(scenario.boss, 'trainingDummy')
  assert.equal(scenario.operator, 'wisdel')
  assert.equal(scenario.tier, 5)
  assert.equal(scenario.elite, true)
  assert.equal(scenario.skill, 'skchr_wisdel_3')
  assert.equal(scenario.moduleId, 'uniequip_002_wisdel')
  assert.deepEqual(asJson(scenario.gear), ['chess_item_3_03_e_a'])
  assert.deepEqual(asJson(scenario.bondSettings), { victoriaShip: { count: 3, stacks: 72 } })
  scenario.bondSettings.victoriaShip.stacks = 10
  assert.equal(record.bondSettings.victoriaShip.stacks, 72)
})

test('技能或装备已失效时使用当前赛季的默认值并提示', () => {
  const [record] = garrison.readGarrisonRecords({ activityId: 'act3autochess', records: [{
    squad: [{ ...wisdel, skillId: 'removed-skill', moduleId: 'removed-module', equips: ['removed-equipment'] }],
  }] }).records
  const [member] = record.members
  assert.equal(member.loadout.skill, calculator.selectedSkill(calculator.createScenario('wisdel')).id)
  assert.equal(member.loadout.moduleId, '')
  assert.deepEqual(asJson(member.loadout.gear), ['none'])
  assert.ok(member.notes.includes('技能使用当前赛季默认值'))
  assert.ok(member.notes.includes('部分装备无法导入'))
})

test('校验战绩赛季，按时间排序并保留无法匹配的干员提示', () => {
  assert.throws(() => garrison.readGarrisonRecords({ activityId: 'old', records: [] }), /当前赛季/)
  assert.throws(() => garrison.readGarrisonRecords({ activityId: 'act3autochess', records: [null] }), /阵容数据/)
  const result = garrison.readGarrisonRecords({ activityId: 'act3autochess', historyCoverage: { careerTotalBattles: 5 }, records: [
    { startedAt: '2026-11-22T12:00:00Z', squad: [wisdel] },
    { startedAt: '2026-11-23T12:00:00Z', squad: [{ name: '未知', chessLevel: 1, evolvePhase: 2 }] },
  ] })
  assert.equal(result.careerTotalBattles, 5)
  assert.equal(result.records[0].startedAt, Date.parse('2026-11-23T12:00:00Z'))
  assert.equal(result.records[0].members[0].loadout, undefined)
  assert.match(result.records[0].members[0].notes[0], /无法匹配/)
})

test('待缓存的战绩只包含选局和计算所需的数据', () => {
  const accountValue = '不应进入缓存的测试字段'
  const input = {
    activityId: 'act3autochess', uid: accountValue, cred: accountValue,
    historyCoverage: { careerTotalBattles: 5, token: accountValue },
    records: [{
      startedAt: '2026-11-22T12:00:00Z', round: 13, cleared: true, owner: accountValue,
      squad: [{ ...wisdel, session: accountValue }],
      bonds: [{ id: 'victoriaShip', active: true, layer: 72, extra: accountValue }],
    }],
  }
  const result = garrison.readGarrisonRecords(input)
  const stored = JSON.stringify(result.snapshot)
  assert.equal(stored.includes(accountValue), false)
  const restored = garrison.readGarrisonRecords(JSON.parse(stored))
  assert.deepEqual(asJson(restored.records), asJson(result.records))
  assert.equal(restored.careerTotalBattles, result.careerTotalBattles)
})
