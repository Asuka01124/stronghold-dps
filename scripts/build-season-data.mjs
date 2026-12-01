import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { buildEncounters } from './build-encounter-data.mjs'

const input = process.argv[2]
assert(input, '请提供卫戍赛季整理数据目录')
const read = name => JSON.parse(readFileSync(join(input, name + '.json'), 'utf8'))
const version = read('manifest').source
const { shop, traits } = read('operators')
const characters = read('characters')
const skillData = read('skills')
const { equipment: modules, attributes: moduleData } = read('modules')
const loadouts = read('operator-loadouts')
const diy = read('diy-operators')
const enemies = read('enemies')
const encounters = read('encounters')
const { effects, buffs } = read('effects')
const bonds = read('bonds')
const equipment = read('equipment')
const { bands, commands } = read('strategies')
const roman = ['', 'Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ', 'Ⅵ']

function clean(value = '') {
  return (value ?? '').replaceAll('\\n', '\n')
    .replace(/<[@$][\w.-]+>|<\/>/g, '').trim()
}

const params = list => Object.fromEntries((list ?? []).map(item => [item.key, item.valueStr ?? item.value]))
const fmt = (number, places) => Number(number.toFixed(places ?? 2)).toString()
function wisdelTalent(candidate) {
  const values = params(candidate.blackboard)
  return {
    mainScale: values['attack@main_atk_scale'],
    explosionChance: values['attack@prob'],
    explosionScale: values['attack@bomb_atk_scale'],
  }
}

function skillDescription(level) {
  const values = params(level.blackboard)
  return clean(level.description).replace(/\{([^}:]+)(?::([^}]+))?\}/g, (match, key, format) => {
    const value = values[key]
    if (typeof value !== 'number') return value ?? match
    if (format?.endsWith('%')) return fmt(value * 100, format.split('.')[1]?.replace('%', '').length ?? 0) + '%'
    return fmt(value)
  })
}

function interpolate(frames, level, key) {
  const i = frames.findIndex(frame => frame.level >= level)
  assert(i >= 0, `等级无法读取 ${level}`)
  const end = frames[i]
  const start = frames[Math.max(i - 1, 0)]
  if (level === end.level || i === 0) return end.data[key]
  return start.data[key] + (end.data[key] - start.data[key]) * (level - start.level) / (end.level - start.level)
}

function profile(actorId, status, mode) {
  const actor = characters[actorId]
  const phase = Number(status.evolvePhase.at(-1))
  const frames = actor.phases[phase].attributesKeyFrames
  const atLevel = name => interpolate(frames, status.charLevel, name)
  const traitsInMode = (mode.garrisonIds ?? []).map(id => traits[id])
  const garrisonMultiplier = traitsInMode.find(x => x.battleRuneKey === 'char_attribute_mul')
  const unlocked = condition => !condition || (Number(condition.phase.at(-1)) <= phase
    && (condition.phase !== status.evolvePhase || condition.level <= status.charLevel))
  const activeTalents = (actor.talents ?? []).flatMap(group => {
    const talent = (group.candidates ?? []).filter(row =>
      !row.isHideTalent && row.requiredPotentialRank === 0 && unlocked(row.unlockCondition),
    ).at(-1)
    return talent?.description ? [talent] : []
  })
  const talents = activeTalents.map(talent => ({ name: talent.name, description: clean(talent.description) }))
  const goodGift = actorId === 'char_1035_wisdel' ? activeTalents.find(talent => talent.prefabKey === '1') : undefined
  const talulah = actorId === 'char_4247_oxi'
    ? Object.assign({}, ...activeTalents.map(talent => params(talent.blackboard))) : undefined
  const volcanoTrait = actorId === 'char_180_amgoat'
    ? traitsInMode.find(trait => /^garrison_09_[ab]$/.test(params(trait.blackboard).garrison_key)) : undefined
  const volcano = volcanoTrait ? params(volcanoTrait.blackboard) : undefined
  const moduleIds = mode.moduleIds ?? Object.keys(modules).filter(id =>
    modules[id].type === 'ADVANCED' && modules[id].typeName2 !== 'A' && modules[id].typeName2 !== 'B'
    && (modules[id].tmplId ?? modules[id].charId) === actorId)
  const skillOptions = actor.skills.flatMap(({ skillId, unlockCond }, index) => {
    if (mode.allowedSkills && !mode.allowedSkills.includes(skillId)) return []
    if (!unlocked(unlockCond)) return []
    const entry = skillData[skillId]?.[status.skillLevel - 1]
    if (!entry) return []
    return [{
      id: skillId, code: `S${index + 1}`, name: entry.name, level: status.skillLevel,
      description: skillDescription(entry), duration: entry.duration,
      spCost: entry.spData?.spCost, initSp: entry.spData?.initSp, params: params(entry.blackboard),
    }]
  })
  return {
    phase, level: status.charLevel, bondIds: mode.bondIds, equipmentSlots: mode.equipSlotNum, position: actor.position,
    attack: Math.round(atLevel('atk')), defense: Math.round(atLevel('def')), hp: Math.round(atLevel('maxHp')),
    resistance: atLevel('magicResistance'), interval: atLevel('baseAttackTime'), speed: atLevel('attackSpeed'),
    attackMultiplier: garrisonMultiplier ? params(garrisonMultiplier.blackboard).atk ?? 1 : 1,
    ...(goodGift ? { wisdelTalent: wisdelTalent(goodGift) } : {}),
    ...(talulah ? { talulah: {
      burnRatio: talulah.ep_damage_ratio, idleDelay: talulah.arcane_idle_delay, rageInterval: talulah.arcane_step_interval,
      rageStep: talulah.arcane_step, maxRage: talulah.arcane_max, trailInterval: talulah.field_interval,
      trailDuration: talulah.field_duration, trailScale: talulah.field_atk_scale,
    } } : {}),
    ...(volcano ? { volcano: {
      talentAttack: params(activeTalents.find(talent => talent.prefabKey === '1')?.blackboard).atk,
      bonds: volcano.bond_id.split(','), stacksPerBonus: volcano.divide_num, attackPerBonus: volcano.atk,
    } } : {}),
    trait: traitsInMode.map(t => clean(t.garrisonDesc)).join('\n'), talents, skillOptions,
    defaultSkill: mode.defaultSkill ?? skillOptions[0]?.id ?? '',
    moduleLevel: status.equipLevel, defaultModule: mode.defaultModule ?? '',
    moduleIds: status.equipLevel > 0 ? moduleIds.filter(id => moduleData[id]?.phases.some(p => p.equipLevel === status.equipLevel)) : [],
  }
}

const operators = {}
const preferredIds = {
  char_618_acrbot: ['acrbot', '大丑'],
  char_1035_wisdel: ['wisdel', '维神 EW'],
  char_4027_heyak: ['heyak', '雅雅 海雅'],
  char_180_amgoat: ['chess_char_4_02_a', '小羊'],
}
for (const slot of Object.values(shop).filter(row => row.charId)) {
  const formId = slot.tmplId ?? slot.charId
  const actor = characters[formId]
  const [id, alias] = preferredIds[slot.charId] ?? [slot.chessId, '']
  const tier = slot.chessLevel
  operators[id] = {
    name: actor.name, alias, source: slot.isHidden ? '隐藏卡位' : '固定卡池', defaultTier: tier,
    tiers: { [tier]: [slot.chessId, slot.goldenChessId].map(id => {
      const row = loadouts[id]
      return profile(formId, row.status, { ...row, defaultSkill: row.default.skillId, defaultModule: row.default.moduleId })
    }) },
  }
}
for (const [actorId, row] of Object.entries(diy.operators)) {
  const [id, alias] = preferredIds[actorId] ?? [actorId, '']
  const tiers = {}
  for (const tier of row.tiers) {
    tiers[tier] = ['initial', 'elite'].map(state => {
      const info = diy.tiers[tier][state]
      const defaultSkill = actorId === 'char_1035_wisdel' ? 'skchr_wisdel_2' : row.skillIds[0]
      return profile(actorId, info, {
        ...row, equipSlotNum: info.equipSlotNum, defaultSkill, allowedSkills: row.skillIds,
        defaultModule: row.source === 'system' || actorId === 'char_1035_wisdel' ? row.standardAdvancedModuleIds[0] : '',
        moduleIds: row.standardAdvancedModuleIds,
      })
    })
  }
  operators[id] = {
    name: row.name, alias, source: row.source === 'system' ? '系统原型' : '自选卡池', defaultTier: row.tiers[0], tiers,
  }
}

const targets = { trainingDummy: { name: '零防抗木桩', label: '零防抗木桩', kind: 'dummy', hp: 0, defense: 0, resistance: 0, lowHp: false } }
const targetGroups = {}
function attribute(data, key) {
  return data[key]?.m_defined ? data[key].m_value : null
}
function targetCombatData(entry, base, override = {}) {
  const enemyAttribute = key => attribute(override.attributes ?? {}, key)
    ?? attribute(entry.attributes, key) ?? attribute(base.attributes, key)
  const motion = attribute(override, 'motion') ?? attribute(entry, 'motion') ?? attribute(base, 'motion')
  const tags = attribute(override, 'enemyTags') ?? attribute(entry, 'enemyTags') ?? attribute(base, 'enemyTags')
  const weight = enemyAttribute('massLevel')
  return {
    ...(motion === 'FLY' ? { airborne: true } : {}),
    ...(enemyAttribute('levitateImmune') ? { levitateImmune: true } : {}),
    ...(enemyAttribute('disarmedCombatImmune') ? { trembleImmune: true } : {}),
    ...(weight === null ? {} : { weight }),
    ...(tags?.includes('seamonster') ? { seaMonster: true } : {}),
  }
}
for (const row of encounters.encounters) {
  if (row.hp == null || row.isSpPrepare) continue
  const [ref] = encounters.bossRefsByLevel[row.levelPath]
  const entries = enemies.database[ref.id]
  const entry = entries.find(item => item.level === ref.level)
  const stats = { ...entry.enemyData.attributes }
  for (const [key, value] of Object.entries(ref.overwrittenData?.attributes ?? {})) {
    if (value.m_defined) stats[key] = value
  }
  const id = `${row.modeId}:${row.bossId}`
  const name = enemies.handbook[ref.id].name
  const hidden = encounters.bosses[row.bossId].isHidingBoss
  const target = targets[id] = {
    name, kind: 'boss', label: name + (hidden ? ' · 隐秘核心' : ''),
    mode: encounters.modes[row.modeId].name, hp: row.hp, defense: attribute(stats, 'def'),
    resistance: attribute(stats, 'magicResistance'), lowHp: ref.id.startsWith('enemy_9013_acstmk'),
    ...targetCombatData(entry.enemyData, entries[0].enemyData, ref.overwrittenData ?? undefined),
  }
  assert(Number.isFinite(target.defense) && Number.isFinite(target.resistance), ref.id)
  targetGroups[row.modeId] ??= { name: target.mode, targets: [] }
  if (!targetGroups[row.modeId].targets.includes(id)) targetGroups[row.modeId].targets.push(id)
}
for (const [key, entries] of Object.entries(enemies.database)) {
  const info = enemies.handbook[key]
  if (!info || info.enemyLevel === 'BOSS') continue
  for (const entry of entries) {
    const stats = entry.enemyData.attributes
    const hp = attribute(stats, 'maxHp')
    const defense = attribute(stats, 'def')
    const resistance = attribute(stats, 'magicResistance')
    if (![hp, defense, resistance].every(Number.isFinite)) continue
    const label = info.name + (entry.level ? ` · 等级 ${entry.level}` : '')
    targets[`${key}:${entry.level}`] = {
      name: info.name, label, kind: 'enemy', hp, defense, resistance, lowHp: false,
      ...targetCombatData(entry.enemyData, entries[0].enemyData),
    }
  }
}

const gear = { none: { name: '未装备', label: '未装备', description: '', kind: 'none', modeled: true } }
for (const row of Object.values(equipment.cards)) {
  const effect = effects[row.effectId]
  if (!effect) continue
  const values = Object.assign({}, ...(buffs[row.effectId] ?? []).map(buff => params(buff.blackboard)))
  const number = row.effectId.match(/(\d{3})$/)?.[1]
  const model = { '041': 'stats', '044': 'hammer', '046': 'stats', '047': 'stats', '048': 'arcane', '063': 'scope', '073': 'morph' }[number]
  const label = effect.effectName + (row.isGolden ? ' · 进阶' : '')
  gear[row.chessId] = {
    name: effect.effectName, label,
    description: model === 'scope'
      ? `目标中心距离超过 ${values.radius} 格时，伤害提高 ${fmt((values.damage_scale - 1) * 100)}%，多件独立乘算。`
      : clean(effect.effectDesc),
    kind: row.itemType,
    modeled: Boolean(model), model, bond: row.giveBondId || undefined,
    ...(model === 'hammer' || model === 'stats' ? { speed: values.attack_speed, attack: values.atk } : {}),
    ...(model === 'scope' ? { radius: values.radius, multiplier: values.damage_scale } : {}),
  }
}

const seasonModules = Object.fromEntries(Object.entries(moduleData).filter(([id]) => modules[id]).map(([id, value]) => {
  const flatResPenetration = id === 'uniequip_002_amgoat'
    ? value.phases[0].parts.flatMap(part => part.overrideTraitDataBundle?.candidates ?? [])
      .map(candidate => params(candidate.blackboard).magic_resist_penetrate_fixed).find(Number.isFinite)
    : undefined
  const phases = Object.fromEntries(value.phases.map(phase => {
    const wisdelParts = id === 'uniequip_002_wisdel' ? phase.parts : []
    const wisdelTrait = wisdelParts.flatMap(part => part.overrideTraitDataBundle?.candidates ?? [])
      .find(trait => trait.prefabKey === '-1')
    const goodGift = wisdelParts.flatMap(part => part.addOrOverrideTalentDataBundle?.candidates ?? [])
      .find(talent => talent.prefabKey === '1' && talent.requiredPotentialRank === 0)
    const attackParams = params(wisdelTrait?.blackboard)
    return [phase.equipLevel, {
      stats: { ...params(phase.attributeBlackboard), ...(flatResPenetration === undefined ? {} : { magic_resist_penetrate_fixed: flatResPenetration }) },
      effects: [...new Set(phase.parts.flatMap(part => [
        ...(part.overrideTraitDataBundle?.candidates ?? []).map(trait => clean(trait.overrideDescripton)),
        ...(part.addOrOverrideTalentDataBundle?.candidates ?? []).map(talent => clean(talent.upgradeDescription)),
      ]).filter(Boolean))],
      ...(wisdelTrait ? { wisdel: {
        aftershockScale: attackParams['attack@append_atk_scale'],
        extraAftershock: Boolean(attackParams['attack@enable_third_attack']),
        ...(goodGift ? { talent: wisdelTalent(goodGift) } : {}),
      } } : {}),
    }]
  }))
  return [id, { name: modules[id].uniEquipName, type: modules[id].typeName2, phases }]
}))
const seasonBonds = Object.fromEntries(Object.entries(bonds).map(([id, row]) => [id, {
  name: row.name, count: row.activeCount, description: clean(row.desc),
  values: Object.assign({}, ...(buffs[row.effectId] ?? []).map(buff => params(buff.blackboard))),
}]))
const strategyName = desc => desc?.match(/【([^】]+)】/)?.[1]
function strategy(row, text) {
  return {
    name: strategyName(text) ?? effects[row.effectId]?.effectName ?? row.bandId,
    description: clean(text), effectId: row.effectId,
  }
}
const command = params(buffs.aceffect_band_17[0].blackboard)
assert(Object.keys(operators).length === 218 && Object.keys(gear).length === 117)
const output = {
  version, roman, operators, targets, targetGroups, gear, modules: seasonModules, bonds: seasonBonds,
  ...buildEncounters(read('levels'), encounters, enemies, targets, process.argv[3]),
  strategies: Object.values(bands).map(row => strategy(row, row.bandDesc)),
  commands: Object.values(commands).map(row => strategy(row, row.skillDesc)),
  commandAttack: command.atk_per_cnt,
}
writeFileSync(new URL('../src/data/season.json', import.meta.url), JSON.stringify(output) + '\n')
console.log(`已核对 ${Object.keys(operators).length} 名干员、${Object.keys(targets).length} 个目标配置、${Object.keys(gear).length - 1} 条装备及法术`)
