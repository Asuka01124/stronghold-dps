import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadModel } from '../scripts/load-model.mjs'

const { calculator, catalog, 'garrison-records': garrison } = await loadModel('calculator', 'catalog', 'garrison-records')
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

test('战绩显式提供潜能才覆盖已有方案档位', () => {
  const [record] = garrison.readGarrisonRecords({ activityId: 'act3autochess', records: [{
    squad: [{ ...wisdel, potentialRank: 4 }, wisdel],
  }] }).records
  const scenario = calculator.createScenario('wisdel')
  garrison.applyGarrisonLoadout(scenario, record, record.members[0].loadout)
  assert.equal(scenario.potentialRank, 4)
  garrison.applyGarrisonLoadout(scenario, record, record.members[1].loadout)
  assert.equal(scenario.potentialRank, 4)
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

function rosterMember(operator, equips = []) {
  const { name, defaultTier, tiers } = catalog.operators[operator]
  const profile = tiers[defaultTier][1]
  return {
    charId: operator, name, chessLevel: defaultTier, evolvePhase: profile.phase, charLevel: profile.level,
    skillId: profile.defaultSkill, equips,
  }
}

test('确认加入同局魔王 S2 后，队友的辅助配置带入他的实际模组和装备', () => {
  const ally = {
    ...rosterMember('chess_char_6_12_a', ['chess_item_6_03_e_a', 'chess_item_3_02_e_a']),
    skillId: 'skchr_cetsyr_2', moduleId: 'uniequip_002_cetsyr',
  }
  const [record] = garrison.readGarrisonRecords({ activityId: 'act3autochess', records: [{
    squad: [wisdel, ally], bonds: [{ id: 'preciShip', active: true, layer: 100 }],
  }] }).records
  const output = record.members[0].loadout
  const choices = garrison.garrisonSupportOptions(record, [output])
  assert.deepEqual(asJson(choices.map(choice => choice.id)), ['civilight'])
  const scenario = calculator.createScenario()
  garrison.applyGarrisonLoadout(scenario, record, output, choices)
  assert.deepEqual(asJson(scenario.supports), ['civilight'])
  assert.deepEqual(asJson(scenario.civilightLoadout), { elite: true, moduleId: ally.moduleId, gear: ally.equips })
  assert.equal(calculator.civilightSupportAttack(scenario).attack, 863)
  scenario.civilightLoadout.gear[0] = 'none'
  assert.equal(record.members[1].loadout.gear[0], ally.equips[0])

  const self = calculator.createScenario()
  garrison.applyGarrisonLoadout(self, record, record.members[1].loadout, choices)
  assert.equal(self.civilightLoadout, null)
  assert.equal(self.supports.includes('civilight'), false)

  const [unknown] = garrison.readGarrisonRecords({ activityId: 'act3autochess', records: [{
    squad: [wisdel, { ...ally, skillId: undefined }],
  }] }).records
  assert.equal(garrison.garrisonSupportOptions(unknown, [unknown.members[0].loadout]).length, 0)
  const withoutSkill = calculator.createScenario()
  garrison.applyGarrisonLoadout(withoutSkill, unknown, unknown.members[0].loadout)
  assert.equal(withoutSkill.supports.includes('civilight'), false)
  assert.deepEqual(asJson(withoutSkill.civilightLoadout.gear), ally.equips)

  const [hammers] = garrison.readGarrisonRecords({ activityId: 'act3autochess', records: [{
    squad: [{ ...wisdel, equips: ['chess_item_4_05_e_a'] }, { ...ally, equips: ['chess_item_6_11_e_a'] }],
  }] }).records
  const withHammer = calculator.createScenario()
  garrison.applyGarrisonLoadout(withHammer, hammers, hammers.members[0].loadout)
  assert.equal(calculator.civilightSupportAttack(withHammer).attack, 450)
})

test('战绩仅识别冻河二技能，按同局卡片状态加速可受益的方案', () => {
  const tocka = rosterMember('chess_char_5_25_a')
  const passive = rosterMember('chess_char_3_21_a')
  for (const elite of [false, true]) {
    const [record] = garrison.readGarrisonRecords({ activityId: 'act3autochess', records: [{
      squad: [wisdel, passive, tocka, { ...tocka, skillId: 'skchr_tocka_2', charLevel: elite ? 60 : 1 }],
    }] }).records
    const [output, other] = record.members.map(member => member.loadout)
    const choices = garrison.garrisonSupportOptions(record, [output, other])
    assert.deepEqual(asJson(choices.map(item => item.id)), ['tocka'])
    assert.equal(garrison.garrisonSupportOptions(record, [other]).length, 0)
    const target = calculator.createScenario()
    garrison.applyGarrisonLoadout(target, record, output, choices)
    assert.equal(target.tockaElite, elite)
    const base = calculator.calculate({ ...target, supports: [] })
    assert.equal(calculator.calculate(target).speed - base.speed, elite ? 35 : 25)
    garrison.applyGarrisonLoadout(target, record, other, choices)
    assert.equal(target.supports.length, 0)
  }
})

test('只列出能给所选方案使用的实际辅助技能，并按勾选结果加入各套方案', () => {
  const skadi = rosterMember('chess_char_6_03_a')
  const correctReed = { ...rosterMember('char_1020_reed2'), skillId: 'skchr_reed2_3' }
  const [record] = garrison.readGarrisonRecords({ activityId: 'act3autochess', records: [{
    squad: [wisdel, { ...skadi, skillId: 'skchr_skadi2_2' }, { ...skadi, skillId: 'skchr_skadi2_3' },
      { ...correctReed, skillId: 'skchr_reed2_2' }, correctReed],
  }] }).records
  const [damage, skadiOutput] = record.members.map(member => member.loadout)
  const options = garrison.garrisonSupportOptions(record, [damage, skadiOutput])
  assert.deepEqual(asJson(options.map(choice => choice.id)), ['skadiS2', 'skadiS3', 'reed'])
  assert.deepEqual(asJson(garrison.garrisonSupportOptions(record, [skadiOutput]).map(choice => choice.id)), ['reed'])

  const withSupport = calculator.createScenario()
  garrison.applyGarrisonLoadout(withSupport, record, damage, options.slice(1))
  assert.deepEqual(asJson(withSupport.supports), ['skadiS3', 'reed'])
  const another = calculator.createScenario()
  garrison.applyGarrisonLoadout(another, record, skadiOutput, options.slice(1))
  assert.deepEqual(asJson(another.supports), ['reed'])

  const skipped = calculator.createScenario()
  garrison.applyGarrisonLoadout(skipped, record, damage, [])
  assert.deepEqual(asJson(skipped.supports), [])
})

test('战绩按整局阵容计入转职与调和，调和共享效果不再增加一次人数', () => {
  const roster = Object.entries(catalog.operators)
  const nativeBonds = ([, operator]) => operator.tiers[operator.defaultTier][1].bondIds
  const [first, second, third, fourth] = roster
    .filter(entry => nativeBonds(entry).includes('yanShip') && entry[1].tiers[entry[1].defaultTier][1].equipmentSlots >= 2)
    .map(([id]) => id)
  const [converted] = roster.find(entry => !nativeBonds(entry).some(id => id === 'yanShip' || id === 'maniShip')
    && entry[1].tiers[entry[1].defaultTier][1].equipmentSlots >= 2)
  const [morph] = Object.entries(catalog.equipment).find(([, item]) => item.model === 'morph')
  const [yanGear] = Object.entries(catalog.equipment).find(([, item]) => item.kind === 'EQUIP' && item.bond === 'yanShip')
  const conversion = [morph, yanGear]
  const native = rosterMember(first, conversion)
  const members = [native, native, rosterMember(second), rosterMember('chess_char_6_12_a')]
  const bonds = [{ id: 'yanShip', active: true, layer: 180 }, { id: 'maniShip', active: true }]
  const [basic, advanced] = garrison.readGarrisonRecords({ activityId: 'act3autochess', records: [
    { squad: members, bonds },
    { squad: [...members, rosterMember(third), rosterMember(fourth), rosterMember(converted, conversion)], bonds },
  ] }).records

  assert.equal(basic.bondTiers.yanShip.count, 3)
  assert.deepEqual(asJson(basic.bondSettings.yanShip), { count: 3, stacks: 180 })
  assert.equal(advanced.bondTiers.yanShip.count, 6)
  assert.deepEqual(asJson(advanced.bondSettings.yanShip), { count: 6, stacks: 180 })
  assert.equal(advanced.activeBondKinds, 2)
})

test('阵容缺少信息时保留基础档，并允许统一手动选进阶档', () => {
  const [record] = garrison.readGarrisonRecords({ activityId: 'act3autochess', records: [{
    squad: [{ ...wisdel, equips: [null] }],
    bonds: [{ id: 'victoriaShip', active: true, layer: 123 }, { id: 'steadShip', active: true, layer: 10 }],
  }] }).records
  assert.equal(record.bondTiers.victoriaShip.count, null)
  assert.equal(record.bondSettings.victoriaShip.count, 3)
  assert.equal(record.bondSettings.steadShip, undefined)
  const corrected = garrison.resolveGarrisonBonds(record, new Map([['victoriaShip', true], ['steadShip', true]]))
  assert.deepEqual(asJson(corrected.victoriaShip), { count: 6, stacks: 123 })
  assert.equal(corrected.steadShip.count, 3)
  assert.equal(record.bondSettings.victoriaShip.count, 3)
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
