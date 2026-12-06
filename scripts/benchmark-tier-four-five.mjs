import { loadModel } from './load-model.mjs'

const { calculator, catalog, 'tier-four-five': models } = await loadModel('calculator', 'catalog', 'tier-four-five')
const targets = ['trainingDummy', 'mode_multi_abyss:boss_1', 'mode_multi_abyss:boss_2']
const gear = ['chess_item_6_09_e_a', 'chess_item_6_01_e_a']
const mandatory = {
  skchr_siege2_3: { sixBlocked: true },
  skchr_rosmon_3: { sixBlocked: true, sixContacts: 1 },
  skchr_monstr_3: { sixBlocked: true, sixCompanion: true },
  skchr_kalts_3: { sixCompanion: true },
  skchr_reed2_2: { sixContacts: 1 },
}
const prepared = {
  skchr_archet_3: { sixSpecial: true },
  skchr_fartth_3: { targetDistance: 4.5, sixSpecial: true },
  skchr_ironmn_3: { sixContacts: 2, sixIncomingInterval: 0.5 },
  skchr_heyak_3: { targetDistance: 3, sixSpecial: true },
  skchr_ebnhlz_1: { sixContacts: 3 },
  skchr_headb2_3: { sixContacts: 2 },
  skchr_tocka_3: { sixCompanion: true },
  skchr_ulpia_2: { sixContacts: 9 },
  skchr_angel2_2: { sixCompanion: true },
  skchr_angel2_3: { sixSpecial: true },
  skchr_reed2_2: { sixCompanion: true, sixContacts: 3 },
  skchr_ela_3: { sixContacts: 3 },
  skchr_mlynar_3: { sixSpecial: true },
  skchr_qiubai_3: { sixSpecial: true },
  skchr_vvana_3: { sixSpecial: true },
  skchr_thorns_3: { sixSpecial: true, targetDistance: 2 },
  skchr_siege2_3: { sixContacts: 3, sixCompanion: true },
  skchr_veen_3: { sixContacts: 3, sixCompanion: true },
  skchr_ebnhlz_3: { sixContacts: 3 },
  skchr_etlchi_3: { sixCompanion: true },
  skchr_bgsnow_3: { sixSpecial: true, sixCompanion: true, sixBlocked: true },
  skchr_sbell2_3: { sixCompanion: true },
  skchr_rosmon_3: { sixBlocked: true, sixCompanion: true, sixContacts: 2 },
}
const integer = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 0 })
const decimal = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 })
const format = n => n === undefined ? '—' : integer.format(n)
const seconds = n => n === undefined ? '—' : decimal.format(n) + ' 秒'
const damageThrough = (result, seconds) => result.damageEvents
  .filter(hit => hit.frame <= seconds * calculator.bossFps)
  .reduce((sum, hit) => sum + hit.applied, 0)

function configuration(operator, tier, skill, elite, boss, built) {
  const profile = catalog.operators[operator].tiers[tier][Number(elite)]
  const bondSettings = Object.fromEntries(profile.bondIds.filter(id => catalog.modeledBonds.has(id)).map(id => {
    const model = catalog.modeledBonds.get(id)
    return [id, { count: model.upgrade?.count ?? calculator.defaultBond(id).count, stacks: 100 }]
  }))
  return calculator.readScenario({ operator, tier, skill, elite, boss, trackHp: true,
    gear: built ? gear : [], moduleId: built ? profile.moduleIds[0] ?? '' : '',
    bondSettings: built ? bondSettings : {},
    ...mandatory[skill], ...(built ? prepared[skill] : {}),
  })
}

function deploymentDamage(scenario, result) {
  if (result.windowStart === '部署起算') return damageThrough(result, 30)
  if (!models.preparationRules.has(scenario.skill)) return undefined
  const opening = result.openingSeconds
  const pre = opening > 0 ? calculator.calculate(scenario, Math.min(30, opening)) : undefined
  const preDamage = pre?.damageEvents.filter(hit => hit.frame < opening * calculator.bossFps)
    .reduce((sum, hit) => sum + hit.applied, 0) ?? 0
  const active = opening <= 30 ? damageThrough(result, 30 - opening) : 0
  return preDamage + active
}

const cases = [...models.fixedTierRules.keys(), ...models.sharedTierFiveSkills].map(key => {
  const [operator, skill] = key.split('/')
  const entry = catalog.operators[operator]
  const tier = models.sharedTierFiveSkills.has(key) ? 5 : entry.defaultTier
  return { operator, skill, tier, name: entry.name, code: entry.tiers[tier][1].skillOptions.find(s => s.id === skill).code }
})

console.log('# 卫戍技能横比 · Ⅲ阶空弦与Ⅳ、Ⅴ阶干员')
console.log()
console.log('单 Boss 模型数据来自国服 2.8.01。胄与铳使用终极模拟配置，按满血开场并追踪生命。')
console.log('裸装只开启技能必需的阻挡或重构体条件。成型场景选用首个合法模组，装备汲取者之心和天马之枪，启用该干员已建模的原生盟约并输入 100 层。')
console.log('成型场景允许蓄满、二次启动或额外命中，具体条件见本脚本。裸装跑初始和精锐两种状态、三类目标，成型跑精锐对胄与铳。')
console.log()
console.log('## 完整统计窗口 DPS')
console.log()
console.log('| 阶位 | 干员 | 技能 | 初始木桩 | 初始胄 | 初始铳 | 精锐木桩 | 精锐胄 | 精锐铳 | 成型胄 | 成型铳 |')
console.log('| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |')
for (const { operator, skill, tier, name, code } of cases) {
  const bare = [false, true].flatMap(elite => targets.map(boss =>
    calculator.calculate(configuration(operator, tier, skill, elite, boss, false)).dps))
  const built = targets.slice(1).map(boss => calculator.calculate(configuration(operator, tier, skill, true, boss, true)).dps)
  console.log('| ' + [catalog.catalog.roman[tier], name, code, ...[...bare, ...built].map(format)].join(' | ') + ' |')
}

console.log()
console.log('## 首批技能的启动与爆发')
console.log()
console.log('使用精锐面板对胄验算。部署 30 秒包含开技前估算普攻和截至第 30 秒的技能命中。')
console.log('两个阶段分别以场景初始血线启动，开技时重算敌方减益与元素损伤。首批这些场景的技能结束时点均在部署 30 秒之后。')
console.log()
console.log('| 干员 | 技能 | 配置 | 首次就绪 | 模拟开技 | 前 10 秒伤害 | 窗口时长 | 完整技能总伤 | 部署 30 秒累计 |')
console.log('| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |')
for (const { operator, skill, tier, name, code } of cases.filter(entry => models.preparationRules.has(entry.skill))) {
  for (const built of [false, true]) {
    const scenario = configuration(operator, tier, skill, true, targets[1], built)
    const result = calculator.calculate(scenario)
    console.log('| ' + [name, code, built ? '成型' : '裸装', seconds(result.firstReadySeconds), seconds(result.openingSeconds),
      format(damageThrough(result, 10)), seconds(result.window), format(result.total), format(deploymentDamage(scenario, result))].join(' | ') + ' |')
  }
}
