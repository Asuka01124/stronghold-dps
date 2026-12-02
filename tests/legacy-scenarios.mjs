import { createHash } from 'node:crypto'

const legacySkills = new Set([
  'skchr_acrbot_1', 'skchr_wisdel_1', 'skchr_wisdel_2', 'skchr_wisdel_3', 'skchr_heyak_2', 'skchr_amgoat_3', 'skchr_oxi_3',
  'skchr_irene_2', 'skchr_irene_3', 'skchr_surtr_2', 'skchr_surtr_3', 'skchr_blkkgt_2', 'skchr_blkkgt_3',
])

export function legacyScenarios(calculator, catalog) {
  const scenarios = []
  for (const [id, op] of Object.entries(catalog.operators)) {
    for (const [tier, profiles] of Object.entries(op.tiers)) {
      for (const [elite, profile] of profiles.entries()) {
        for (const skill of profile.skillOptions.filter(skill => legacySkills.has(skill.id))) {
          const scenario = calculator.readScenario({ operator: id, tier: Number(tier), elite: Boolean(elite), skill: skill.id })
          scenarios.push([`${id}/${tier}/${elite}/${skill.code}`, scenario])
        }
      }
    }
  }
  const combinations = [
    ['土偶与旧版方案', 'acrbot', 'skchr_acrbot_1', { boss: 'trainingDummy', trackHp: true }],
    ['胄的动态低血线', 'acrbot', 'skchr_acrbot_1', { hp: 21, trackHp: true }],
    ['铃兰与坚守脆弱叠加', 'acrbot', 'skchr_acrbot_1', { support: 'suzuran', bondSettings: { steadShip: { count: 6 } } }],
    ['攻击回技与绝技减耗', 'wisdel', 'skchr_wisdel_1', { bondSettings: { suntShip: { count: 8 } } }],
    ['鼓舞到期、过载弹体延迟', 'wisdel', 'skchr_wisdel_2', { support: 'civilight', supportAttack: 1011, overloadHits: 3 }],
    ['奥术减抗与铳炮爆炸', 'wisdel', 'skchr_wisdel_3', { arcaneMember: true, bondSettings: { arcaneShip: { count: 6, stacks: 111 } } }],
    ['群星逶迤分帧弹体', 'heyak', 'skchr_heyak_2', { heyakHitGapFrames: 4, support: 'saria' }],
    ['灼燃、延迟和足迹', 'chess_char_6_16_a', 'skchr_oxi_3', { talulahWaveHits: 7, talulahFlightFrames: 13, talulahTrail: true }],
    ['阻挡期间的法术脆弱', 'chess_char_6_13_a', 'skchr_surtr_3', { surtrBlocked: true, moduleId: 'uniequip_003_surtr' }],
    ['阻挡时三段斩击', 'chess_char_6_14_a', 'skchr_blkkgt_2', { degenbrecherBlocked: true }],
  ]
  return [...scenarios, ...combinations.map(([name, operator, skill, setup]) => [name, calculator.readScenario({ operator, skill, ...setup })])]
}

export function resultDigest(result) {
  const { damageEvents: _trace, elementalBursts: _bursts, ...calculation } = result
  return createHash('sha256').update(JSON.stringify(calculation)).digest('hex')
}
