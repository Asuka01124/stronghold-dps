import { loadModel } from './load-model.mjs'

const { catalog: runtime, support } = await loadModel('catalog', 'support')
const { operators, bonds, bosses, modules, strategies, equipment, modeledBonds, modeledStrategies, modeledSkills } = runtime
const skillVariants = new Map()
const availableModules = new Set()
const operatorProfiles = []

for (const [id, operator] of Object.entries(operators)) {
  for (const [tier, profiles] of Object.entries(operator.tiers)) {
    for (const [elite, profile] of profiles.entries()) {
      const profileId = `${id}/${tier}/${elite}`
      const skills = profile.skillOptions.map(skill => {
        const key = `${skill.id}@${skill.level}`
        const variant = skillVariants.get(key) ?? {
          id: skill.id, level: skill.level, name: skill.name, spType: skill.spType, profileIds: [],
          outputRegistered: modeledSkills.has(skill.id),
        }
        variant.profileIds.push(profileId)
        skillVariants.set(key, variant)
        return key
      })
      const moduleVariants = profile.moduleIds.map(moduleId => `${moduleId}@${profile.moduleLevel}`)
      for (const variant of moduleVariants) availableModules.add(variant)
      operatorProfiles.push({ id: profileId, name: operator.name, skills, modules: moduleVariants,
        talentIds: profile.talents.map(talent => talent.id), seasonTrait: profile.trait || null })
    }
  }
}

const skills = [...skillVariants.values()]
const gear = Object.entries(equipment).filter(([id]) => id !== 'none').map(([id, value]) => ({
  id, name: value.label, outputRegistered: value.modeled,
}))
const bondEntries = Object.entries(bonds).map(([id, value]) => ({ id, name: value.name, outputRegistered: modeledBonds.has(id) }))
const strategyEntries = Object.entries(strategies).map(([id, value]) => ({ id, name: value.name, outputRegistered: modeledStrategies.has(id) }))
const moduleEntries = Object.entries(modules).flatMap(([id, value]) => Object.entries(value.phases).map(([level, phase]) => ({
  id, level: Number(level), name: value.name, selectable: availableModules.has(`${id}@${level}`),
  importedStats: Object.keys(phase.stats), describedEffects: phase.effects,
})))
const targets = Object.entries(bosses).map(([id, value]) => ({ id, name: value.label, kind: value.kind, mode: value.mode }))
const supports = Object.entries(support.supports).map(([id, value]) => ({ id, name: value.name, skillId: value.skill.id }))
const skillIds = new Set(skills.map(skill => skill.id))
const registered = rows => rows.filter(row => row.outputRegistered).length
const summary = {
  '干员条目': { '目录': Object.keys(operators).length },
  '干员面板': { '目录': operatorProfiles.length },
  '技能 ID': { '目录': skillIds.size, '输出入口': new Set(skills.filter(skill => skill.outputRegistered).map(skill => skill.id)).size },
  '技能等级': { '目录': skills.length, '输出入口': registered(skills) },
  '模组等级': { '目录': moduleEntries.length, '可选': availableModules.size },
  '装备与法术': { '目录': gear.length, '输出入口': registered(gear) },
  '盟约': { '目录': bondEntries.length, '输出入口': registered(bondEntries) },
  '策略与指令效果': { '目录': strategyEntries.length, '输出入口': registered(strategyEntries) },
  '目标配置': { '目录': targets.length },
  '辅助预设': { '输出入口': supports.length },
}

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ dataVersion: runtime.catalog.version, summary, operatorProfiles, skills,
    modules: moduleEntries, gear, bonds: bondEntries, strategies: strategyEntries, targets, supports }, null, 2))
} else {
  console.log(`赛季数据修订 ${runtime.catalog.version.revision}`)
  console.log('输出入口统计当前能参与计算的条目。机制覆盖和实战验证需单独核对。')
  console.table(summary)
}
