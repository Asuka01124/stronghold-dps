import { loadModel } from './load-model.mjs'

const { catalog: runtime, support } = await loadModel('catalog', 'support')
const { operators, bonds, bosses, modules, strategies, equipment, modeledBonds, modeledStrategies, hasOutputModel } = runtime
const skillVariants = new Map()
const availableModules = new Set()
const operatorProfiles = []
const args = process.argv.slice(2)
const tierArgument = args.indexOf('--tier')
const tierValue = args.find(argument => argument.startsWith('--tier='))?.slice(7)
  ?? (tierArgument === -1 ? undefined : args[tierArgument + 1] ?? '')
  ?? args.find(argument => /^\d+$/.test(argument))
const tierFilter = tierValue === undefined ? null : Number(tierValue)
const operatorSkills = new Map()

if (tierFilter !== null && (!Number.isInteger(tierFilter) || tierFilter < 1 || tierFilter > 6)) {
  throw new Error('请为 --tier 指定 1 至 6 阶')
}

for (const [id, operator] of Object.entries(operators)) {
  for (const [tier, profiles] of Object.entries(operator.tiers)) {
    if (tierFilter !== null && Number(tier) !== tierFilter) continue
    for (const [elite, profile] of profiles.entries()) {
      const profileId = `${id}/${tier}/${elite}`
      const skills = profile.skillOptions.map(skill => {
        const key = `${skill.id}@${skill.level}`
        const variant = skillVariants.get(key) ?? {
          id: skill.id, level: skill.level, name: skill.name, spType: skill.spType, profileIds: [],
          modeledProfileIds: [],
        }
        variant.profileIds.push(profileId)
        const registered = hasOutputModel(id, skill.id, Number(tier))
        if (registered) variant.modeledProfileIds.push(profileId)
        skillVariants.set(key, variant)
        const operatorSkillKey = `${id}/${tier}/${skill.id}`
        operatorSkills.set(operatorSkillKey, {
          operator: id, name: operator.name, tier: Number(tier), id: skill.id, skill: skill.name, outputRegistered: registered,
        })
        return key
      })
      const moduleVariants = profile.moduleIds.map(moduleId => `${moduleId}@${profile.moduleLevel}`)
      for (const variant of moduleVariants) availableModules.add(variant)
      operatorProfiles.push({ id: profileId, name: operator.name, skills, modules: moduleVariants,
        talentIds: profile.talents.map(talent => talent.id), seasonTrait: profile.trait || null })
    }
  }
}

const skills = [...skillVariants.values()].map(skill => ({
  ...skill, outputRegistered: skill.modeledProfileIds.length === skill.profileIds.length,
}))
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
const activeOperators = new Set(operatorProfiles.map(profile => profile.id.split('/')[0]))
const registeredIds = new Set([...skillIds].filter(id => skills.every(skill => skill.id !== id || skill.outputRegistered)))
const operatorSkillRows = [...operatorSkills.values()]
const remaining = operatorSkillRows.filter(row => !row.outputRegistered)
const summary = {
  '干员条目': { '目录': activeOperators.size, '输出入口': activeOperators.size - new Set(remaining.map(row => row.operator)).size },
  '干员面板': { '目录': operatorProfiles.length },
  '技能 ID': { '目录': skillIds.size, '输出入口': registeredIds.size },
  '技能等级': { '目录': skills.length, '输出入口': registered(skills) },
  '干员与技能组合': { '目录': operatorSkillRows.length, '输出入口': registered(operatorSkillRows) },
  '模组等级': { '目录': moduleEntries.length, '可选': availableModules.size },
  '装备与法术': { '目录': gear.length, '输出入口': registered(gear) },
  '盟约': { '目录': bondEntries.length, '输出入口': registered(bondEntries) },
  '策略与指令效果': { '目录': strategyEntries.length, '输出入口': registered(strategyEntries) },
  '目标配置': { '目录': targets.length },
  '辅助预设': { '输出入口': supports.length },
}

const dataVersion = (tierFilter === 6 ? runtime.catalog.tierSixVersion
  : tierFilter === 4 || tierFilter === 5 ? runtime.catalog.tierFourFiveVersion : undefined) ?? runtime.catalog.version
if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ dataVersion,
    tier: tierFilter, summary, remaining, operatorProfiles, skills,
    modules: moduleEntries, gear, bonds: bondEntries, strategies: strategyEntries, targets, supports }, null, 2))
} else {
  console.log(`赛季数据修订 ${dataVersion.revision}`)
  console.log('输出入口统计当前能参与计算的条目。机制覆盖和实战验证需单独核对。')
  console.table(summary)
}
