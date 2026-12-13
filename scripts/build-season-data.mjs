import assert from 'node:assert/strict'
import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const [, , input, mode, operatorId] = process.argv
assert(input, '请提供卫戍赛季整理数据目录')
assert(mode === undefined || ['--boss-only', '--operator-only', '--core-bonds-only', '--tier-six-only', '--tier-four-five-only', '--equipment-only', '--potentials-only', '--ranges-only'].includes(mode),
  `无法识别的更新选项 ${mode}`)
if (mode === '--operator-only') assert(operatorId, '请提供干员 ID')
const read = name => JSON.parse(readFileSync(join(input, name + '.json'), 'utf8'))
const outputPath = new URL('../src/data/season.json', import.meta.url)
const version = read('manifest').source

const enemies = read('enemies')
const { bossTargets, targetGroups } = buildBossTargets(read('encounters'), enemies)

if (mode === '--boss-only') {
  const current = JSON.parse(readFileSync(outputPath, 'utf8'))
  const targets = { ...current.targets, ...bossTargets }
  for (const [id, target] of Object.entries(current.targets)) {
    if (Object.hasOwn(bossTargets, id)) assert.equal(target.kind, 'boss', `领袖 ID 与既有目标冲突 ${id}`)
    else if (target.kind === 'boss') delete targets[id]
  }
  save({ ...current, targets, targetGroups, bossVersion: version })
  console.log(`已更新 ${Object.keys(bossTargets).length} 个领袖配置，国服 ${version.clientVersion}`)
  process.exit(0)
}

const { shop, traits } = read('operators')
const characters = read('characters')
const ranges = Object.fromEntries(Object.entries(read('ranges')).map(([id, range]) =>
  [id, range.grids.map(({ row, col }) => [row, col])]))
const skillData = read('skills')
const { equipment: modules, attributes: moduleData } = read('modules')
const loadouts = read('operator-loadouts')
const diy = read('diy-operators')
const { effects, buffs } = read('effects')
const bonds = read('bonds')
const coreBondIds = ['yanShip', 'sargonShip', 'victoriaShip', 'kjeragShip', 'egirShip', 'siracusaShip',
  'kazimierzShip', 'ursusShip', 'iberiaShip', 'lethaniaShip']
const coreBondDescriptions = {
  kjeragShip: '【谢拉格】干员造成的伤害提升，对寒冷、冻结敌人获得额外提升（受层数影响）\n<每叠加100层>获得1件谢拉格不融冰\n<在场6名不同【谢拉格】干员>每隔一段时间吹过寒风，使敌人寒冷一定时间（受层数影响）',
  siracusaShip: '【叙拉古】干员部署后攻击速度提升，持续一定时间（受层数影响）\n<在场6名不同【叙拉古】干员>部署后进入等时长的隐匿状态，隐匿期间及脱离隐匿后10秒内，攻击时有概率造成真实伤害（受层数影响）并恐惧目标',
}
function seasonBond(id, row) {
  const values = Object.assign({}, ...(buffs[row.effectId] ?? []).map(buff => params(buff.blackboard)))
  const updated = id === 'kjeragShip' ? 'bond_eff_kjerag[storm].interval' in values
    : id === 'siracusaShip' && 'end_duration' in values
  return {
    name: row.name, count: row.activeCount,
    description: updated ? coreBondDescriptions[id] : clean(row.desc), values,
  }
}
if (mode === '--core-bonds-only') {
  const current = JSON.parse(readFileSync(outputPath, 'utf8'))
  const updated = Object.fromEntries(coreBondIds.map(id => {
    assert(bonds[id] && buffs[bonds[id].effectId], `缺少主盟约 ${id} 的数据`)
    return [id, seasonBond(id, bonds[id])]
  }))
  save({ ...current, bonds: { ...current.bonds, ...updated }, bondVersion: version })
  console.log(`已更新 ${coreBondIds.length} 个主盟约，国服 ${version.clientVersion}`)
  process.exit(0)
}
const equipment = read('equipment')
const { bands, commands } = read('strategies')
const roman = ['', 'Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ', 'Ⅵ']
const summonsByOperator = {
  char_4055_bgsnow: { typewriter: 'token_10026_bgsnow_subbow' },
  char_003_kalts: { mon3tr: 'token_10002_kalts_mon3tr' },
  char_248_mgllan: { drone2: 'token_10005_mgllan_drone2', drone3: 'token_10005_mgllan_drone3' },
  char_250_phatom: { phantom: 'token_10007_phatom_twin' },
  char_2015_dusk: { dragon: 'token_10015_dusk_drgn' },
  char_2023_ling: { soul1: 'token_10020_ling_soul1', soul2: 'token_10020_ling_soul2', soul3: 'token_10020_ling_soul3' },
  char_4195_radian: { tower1: 'token_10051_radian_tower1', tower2: 'token_10052_radian_tower2', tower3: 'token_10053_radian_tower3' },
  char_4230_mcnist: { machine: 'token_10069_mcnist_mcgraf' },
  char_450_necras: { skeleton: 'token_10043_necras_skeltn' },
}

function clean(value = '') {
  return (value ?? '').replaceAll('\\n', '\n')
    .replace(/<[@$][\w.-]+>|<\/>/g, '').trim()
}

function params(list) {
  return Object.fromEntries((list ?? []).map(item => [item.key, item.valueStr ?? item.value]))
}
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

const potentialAttributes = { ATK: 'attack', DEF: 'defense', MAX_HP: 'hp', MAGIC_RESISTANCE: 'resistance', ATTACK_SPEED: 'speed' }
const talulahParameters = {
  burnRatio: 'ep_damage_ratio', idleDelay: 'arcane_idle_delay', rageInterval: 'arcane_step_interval',
  rageStep: 'arcane_step', maxRage: 'arcane_max', trailInterval: 'field_interval',
  trailDuration: 'field_duration', trailScale: 'field_atk_scale',
}

function potentialOverrides(maxRank, atRank, base) {
  const overrides = {}
  let previous = base
  for (let rank = 1; rank <= maxRank; rank++) {
    const current = atRank(rank)
    if (JSON.stringify(current) === JSON.stringify(previous)) continue
    const delta = {}
    for (const key of new Set([...Object.keys(current), ...Object.keys(base)])) {
      if (JSON.stringify(current[key]) === JSON.stringify(base[key])) continue
      assert(Object.hasOwn(current, key), `潜能 ${rank + 1} 缺少基础字段 ${key}`)
      delta[key] = current[key]
    }
    overrides[rank] = delta
    previous = current
  }
  return Object.keys(overrides).length ? overrides : undefined
}

function activeTalentsAt(actor, phase, level, potentialRank) {
  return (actor.talents ?? []).flatMap(group => {
    const talent = (group.candidates ?? []).filter(row => {
      const condition = row.unlockCondition
      const requiredPhase = condition ? Number(condition.phase.at(-1)) : 0
      return !row.isHideTalent && row.requiredPotentialRank <= potentialRank &&
        (requiredPhase < phase || requiredPhase === phase && (condition?.level ?? 0) <= level)
    }).at(-1)
    return talent?.description ? [talent] : []
  })
}

function describeTalent(talent) {
  return { id: talent.prefabKey, name: talent.name, description: clean(talent.description), params: params(talent.blackboard) }
}

function profilePotentialOverrides(actor, base) {
  const steps = actor.potentialRanks ?? []
  const baseTalents = activeTalentsAt(actor, base.phase, base.level, 0)
  return potentialOverrides(steps.length, rank => {
    const result = { ...base }
    for (const potential of steps.slice(0, rank)) {
      for (const modifier of potential.buff?.attributes?.attributeModifiers ?? []) {
        const key = potentialAttributes[modifier.attributeType]
        if (!key) continue
        assert(modifier.formulaItem === 'ADDITION' && !modifier.loadFromBlackboard && !modifier.fetchBaseValueFromSourceEntity,
          `未知潜能面板修正 ${actor.name} ${modifier.attributeType}`)
        result[key] += modifier.value
      }
    }
    const active = activeTalentsAt(actor, base.phase, base.level, rank)
    const changed = active.filter(talent => talent !== baseTalents.find(entry => entry.prefabKey === talent.prefabKey))
    if (changed.length) {
      const talents = new Map(base.talents.map(talent => [talent.id, talent]))
      for (const talent of changed) talents.set(talent.prefabKey, describeTalent(talent))
      result.talents = [...talents.values()]
      const first = changed.find(talent => talent.prefabKey === '1')
      if (first && base.wisdelTalent) result.wisdelTalent = wisdelTalent(first)
      if (first && base.volcano) result.volcano = { ...base.volcano, talentAttack: params(first.blackboard).atk }
      if (base.talulah) {
        const values = Object.assign({}, ...changed.map(talent => params(talent.blackboard)))
        result.talulah = { ...base.talulah }
        for (const [key, param] of Object.entries(talulahParameters)) {
          if (Object.hasOwn(values, param)) result.talulah[key] = values[param]
        }
      }
    }
    return result
  }, base)
}

function profile(actorId, status, mode) {
  const actor = characters[actorId]
  const phase = Number(status.evolvePhase.at(-1))
  const frames = actor.phases[phase].attributesKeyFrames
  const atLevel = name => interpolate(frames, status.charLevel, name)
  const deviceSkill = actorId === 'char_4072_ironmn' ? skillData.sktok_ironmn_pile3?.[status.skillLevel - 1] : undefined
  const device = deviceSkill ? params(deviceSkill.blackboard) : undefined
  const token = actorId === 'char_4152_morphs' ? characters.token_10073_morphs_ghost : undefined
  const tokenStat = key => interpolate(token.phases[phase].attributesKeyFrames, status.charLevel, key)
  const summons = Object.fromEntries(Object.entries(summonsByOperator[actorId] ?? {}).flatMap(([name, id]) => {
    const summon = characters[id]
    if (!summon) return []
    const summonFrames = summon.phases[phase].attributesKeyFrames
    return [[name, { name: summon.name, attack: Math.round(interpolate(summonFrames, status.charLevel, 'atk')),
      interval: interpolate(summonFrames, status.charLevel, 'baseAttackTime') }]]
  }))
  const lapplandDrones = actorId === 'char_1038_whitw2'
    ? params(actor.trait.candidates[0].blackboard) : undefined
  const traitsInMode = (mode.garrisonIds ?? []).map(id => traits[id])
  const operatorTrait = actorId === 'char_4211_snhunt'
    ? params(actor.trait.candidates.find(entry => entry.unlockCondition.phase === status.evolvePhase).blackboard)
    : /^char_\d+_(mlynar|ebnhlz|veen|rosmon|thorns)$/.test(actorId)
      ? params(actor.trait?.candidates?.at(-1)?.blackboard) : undefined
  const bondGrowth = traitsInMode.flatMap(trait => {
    const values = params(trait.blackboard)
    if (!['act1autochess_gar_eff_attrByBond', 'act2autochess_gar_eff_attrByBond_add_onstart',
      'act3autochess_gar_effect_attrbybond_inrange'].includes(values.key)
      || !values.bond_id || !(values.divide_num ?? values.denominator)) return []
    return [{ bonds: values.bond_id.split(','), per: values.divide_num ?? values.denominator,
      attack: values.key === 'act1autochess_gar_eff_attrByBond' ? values.atk ?? 0 : values.atk_base ?? 0,
      baseAttack: values.key === 'act2autochess_gar_eff_attrByBond_add_onstart' ? values.atk ?? 0 : 0,
      speed: values.attack_speed ?? 0, sp: values.sp_recovery_per_sec ?? 0,
      duration: values.duration ?? values.attr_duration ?? 0 }]
  })
  const logosTrait = actorId === 'char_4133_logos'
    ? (mode.garrisonIds ?? []).find(id => /^garrison_92_[ab]$/.test(id)) : undefined
  const logos = logosTrait ? params(traits[logosTrait].blackboard) : undefined
  const lemuenTrait = actorId === 'char_4193_lemuen'
    ? (mode.garrisonIds ?? []).find(id => /^garrison_234_[ab]$/.test(id)) : undefined
  const lemuen = lemuenTrait ? params(traits[lemuenTrait].blackboard) : undefined
  const garrisonMultiplier = traitsInMode.find(x => x.battleRuneKey === 'char_attribute_mul')
  const unlocked = condition => !condition || (Number(condition.phase.at(-1)) <= phase
    && (condition.phase !== status.evolvePhase || condition.level <= status.charLevel))
  const activeTalents = activeTalentsAt(actor, phase, status.charLevel, 0)
  const talents = activeTalents.map(describeTalent)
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
      skillType: entry.skillType, durationType: entry.durationType, rangeId: entry.rangeId,
      spCost: entry.spData?.spCost, initSp: entry.spData?.initSp, spType: entry.spData?.spType,
      spIncrement: entry.spData?.increment, maxCharges: entry.spData?.maxChargeTime, params: params(entry.blackboard),
    }]
  })
  return {
    phase, rangeId: actor.phases[phase].rangeId, level: status.charLevel, bondIds: mode.bondIds, equipmentSlots: mode.equipSlotNum, position: actor.position,
    ...(actor.subProfessionId === 'instructor' ? {
      instructorAttackScale: params(actor.trait?.candidates.find(candidate => unlocked(candidate.unlockCondition))?.blackboard).atk_scale,
    } : {}),
    ...(token ? { morphsToken: { attack: Math.round(tokenStat('atk')), interval: tokenStat('baseAttackTime') } } : {}),
    ...(Object.keys(summons).length ? { summons } : {}),
    ...(device ? { prototypeDevice: { spCost: deviceSkill.spData.spCost, attackScale: device.atk_scale,
      splashScale: device.atk_scale_2, hpLoss: device.hp_ratio } } : {}),
    ...(operatorTrait ? { operatorTrait } : {}),
    ...(bondGrowth.length ? { bondGrowth } : {}),
    ...(lapplandDrones ? { lapplandDrones } : {}),
    ...(logos ? { logos: { bondIds: logos.bond_id.split(','), stacksPerBonus: logos.divide_num, speedPerBonus: logos.attack_speed } } : {}),
    ...(lemuen ? { lemuen: { stacksPerBonus: lemuen.divide_num, attackPerBonus: lemuen.atk } } : {}),
    attack: Math.round(atLevel('atk')), defense: Math.round(atLevel('def')), hp: Math.round(atLevel('maxHp')),
    resistance: atLevel('magicResistance'), interval: atLevel('baseAttackTime'), speed: atLevel('attackSpeed'),
    attackMultiplier: garrisonMultiplier ? params(garrisonMultiplier.blackboard).atk ?? 1 : 1,
    ...(goodGift ? { wisdelTalent: wisdelTalent(goodGift) } : {}),
    ...(talulah ? { talulah: Object.fromEntries(Object.entries(talulahParameters).map(([key, param]) => [key, talulah[param]])) } : {}),
    ...(volcano ? { volcano: {
      talentAttack: params(activeTalents.find(talent => talent.prefabKey === '1')?.blackboard).atk,
      bonds: volcano.bond_id.split(','), stacksPerBonus: volcano.divide_num, attackPerBonus: volcano.atk,
    } } : {}),
    trait: [...new Set(traitsInMode.flatMap(trait => clean(trait.garrisonDesc).split('\n')))].join('\n'), talents, skillOptions,
    defaultSkill: mode.defaultSkill ?? skillOptions[0]?.id ?? '',
    moduleLevel: status.equipLevel, defaultModule: mode.defaultModule ?? '',
    moduleIds: status.equipLevel > 0 ? moduleIds.filter(id => moduleData[id]?.phases.some(p => p.equipLevel === status.equipLevel)) : [],
  }
}

function profileWithPotentials(actorId, status, mode) {
  const base = profile(actorId, status, mode)
  const levels = profilePotentialOverrides(characters[actorId], base)
  return levels ? { ...base, potentialOverrides: levels } : base
}

function potentialLabels(actor) {
  const labels = actor.potentialRanks?.map(row => clean(row.description)) ?? []
  return labels.length ? { potentialLabels: labels } : {}
}

const operators = {}
const operatorActors = new Map()
const preferredIds = {
  char_618_acrbot: ['acrbot', '大丑'],
  char_1035_wisdel: ['wisdel', '维神 EW'],
  char_4027_heyak: ['heyak', '雅雅 海雅'],
  char_180_amgoat: ['chess_char_4_02_a', '小羊'],
  char_4152_morphs: ['char_4152_morphs', '墨菲丝'],
  char_4078_bdhkgt: ['char_4078_bdhkgt', ''],
  char_308_swire: ['char_308_swire', ''],
  char_1038_whitw2: ['chess_char_6_06_a', '异拉 狼拉 拉狗'],
  char_4133_logos: ['chess_char_6_08_a', '罗格斯 Logos'],
}
for (const slot of Object.values(shop).filter(row => row.charId)) {
  const formId = slot.tmplId ?? slot.charId
  const actor = characters[formId]
  const [id, alias] = preferredIds[slot.charId] ?? [slot.chessId, '']
  const tier = slot.chessLevel
  operatorActors.set(id, formId)
  operators[id] = {
    name: actor.name, alias, source: slot.isHidden ? '隐藏卡位' : '固定卡池', defaultTier: tier,
    ...potentialLabels(actor),
    tiers: { [tier]: [slot.chessId, slot.goldenChessId].map(id => {
      const row = loadouts[id]
      return profileWithPotentials(formId, row.status, { ...row, defaultSkill: row.default.skillId, defaultModule: row.default.moduleId })
    }) },
  }
}
for (const [actorId, row] of Object.entries(diy.operators)) {
  const [id, alias] = preferredIds[actorId] ?? [actorId, '']
  operatorActors.set(id, actorId)
  const tiers = {}
  for (const tier of row.tiers) {
    tiers[tier] = ['initial', 'elite'].map(state => {
      const info = diy.tiers[tier][state]
      const defaultSkill = actorId === 'char_1035_wisdel' ? 'skchr_wisdel_2'
        : actorId === 'char_4152_morphs' ? 'skchr_morphs_3' : row.skillIds[0]
      return profileWithPotentials(actorId, info, {
        ...row, equipSlotNum: info.equipSlotNum, defaultSkill, allowedSkills: row.skillIds,
        defaultModule: row.source === 'system' || actorId === 'char_1035_wisdel' ? row.standardAdvancedModuleIds[0] : '',
        moduleIds: row.standardAdvancedModuleIds,
      })
    })
  }
  operators[id] = {
    name: row.name, alias, source: row.source === 'system' ? '系统原型' : '自选卡池',
    ...potentialLabels(characters[actorId]),
    ...(row.source === 'system' ? { fixedPotentialRank: row.presetPotentialRank ?? 0 } : {}),
    defaultTier: actorId === 'char_4152_morphs' ? Math.max(...row.tiers) : row.tiers[0], tiers,
  }
}

const targets = {
  trainingDummy: { name: '零防抗木桩', label: '零防抗木桩', kind: 'dummy', hp: 0, defense: 0, resistance: 0, lowHp: false },
  ...bossTargets,
}

function save(data) {
  const temporary = new URL(outputPath.href + '.' + process.pid + '.local')
  try {
    writeFileSync(temporary, JSON.stringify(data) + '\n')
    try {
      renameSync(temporary, outputPath)
    } catch (error) {
      if (error.code !== 'EPERM' || process.platform !== 'win32' || !['--equipment-only', '--potentials-only'].includes(mode)) throw error
      writeFileSync(outputPath, readFileSync(temporary))
    }
  } finally {
    rmSync(temporary, { force: true })
  }
}

function attribute(data, key) {
  return data[key]?.m_defined ? data[key].m_value : null
}
function targetCombatData(entry, base, override = {}) {
  const enemyAttribute = key => attribute(override.attributes ?? {}, key)
    ?? attribute(entry.attributes, key) ?? attribute(base.attributes, key)
  const motion = attribute(override, 'motion') ?? attribute(entry, 'motion') ?? attribute(base, 'motion')
  const tags = attribute(override, 'enemyTags') ?? attribute(entry, 'enemyTags') ?? attribute(base, 'enemyTags')
  const weight = enemyAttribute('massLevel')
  const epResistance = enemyAttribute('epResistance') ?? 0
  const epDamageResistance = enemyAttribute('epDamageResistance') ?? 0
  return {
    ...(motion === 'FLY' ? { airborne: true } : {}),
    ...(enemyAttribute('levitateImmune') ? { levitateImmune: true } : {}),
    ...(enemyAttribute('sleepImmune') ? { sleepImmune: true } : {}),
    ...(enemyAttribute('disarmedCombatImmune') ? { trembleImmune: true } : {}),
    ...(enemyAttribute('stunImmune') ? { stunImmune: true } : {}),
    ...(weight === null ? {} : { weight }),
    ...(tags?.includes('seamonster') ? { seaMonster: true } : {}),
    ...(epResistance ? { epResistance } : {}),
    ...(epDamageResistance ? { epDamageResistance } : {}),
  }
}
function buildBossTargets(encounters, enemies) {
  const bossTargets = {}
  const targetGroups = {}
  for (const row of encounters.encounters) {
    if (row.hp == null || row.isSpPrepare) continue
    const id = `${row.modeId}:${row.bossId}`
    assert(Number.isFinite(row.hp) && row.hp > 0 && !Object.hasOwn(bossTargets, id), `领袖配置无效 ${id}`)
    const references = encounters.bossRefsByLevel[row.levelPath]
    assert(references?.length === 1, `关卡未找到唯一领袖 ${row.levelPath}`)
    const [ref] = references
    const entries = enemies.database[ref.id]
    const entry = entries?.find(item => item.level === ref.level)
    assert(entry, `找不到领袖等级 ${ref.id}:${ref.level}`)
    const base = entries[0].enemyData
    const stat = key => attribute(ref.overwrittenData?.attributes ?? {}, key)
      ?? attribute(entry.enemyData.attributes, key) ?? attribute(base.attributes, key)
    const name = enemies.handbook[ref.id].name
    const hidden = encounters.bosses[row.bossId].isHidingBoss
    const target = bossTargets[id] = {
      name, kind: 'boss', label: name + (hidden ? ' · 隐秘核心' : ''),
      mode: encounters.modes[row.modeId].name, hp: row.hp, defense: stat('def'),
      resistance: stat('magicResistance'), lowHp: ref.id.startsWith('enemy_9013_acstmk'),
      ...targetCombatData(entry.enemyData, base, ref.overwrittenData ?? undefined),
    }
    assert(Number.isFinite(target.defense) && Number.isFinite(target.resistance), ref.id)
    targetGroups[row.modeId] ??= { name: target.mode, targets: [] }
    targetGroups[row.modeId].targets.push(id)
  }
  assert(Object.keys(bossTargets).length > 0, '未读到可用的领袖配置')
  return { bossTargets, targetGroups }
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
      ...(info.enemyLevel === 'ELITE' ? { eliteEnemy: true } : {}),
      ...targetCombatData(entry.enemyData, entries[0].enemyData),
    }
  }
}

const gear = { none: { name: '未装备', label: '未装备', description: '', kind: 'none', modeled: true } }
const specialHammers = { '042': 'burn', '043': 'sturdy', '044': 'speed', '045': 'tremble', '140': 'electric' }
for (const row of Object.values(equipment.cards)) {
  const effect = effects[row.effectId]
  if (!effect) continue
  const effectBuffs = buffs[row.effectId] ?? []
  const values = Object.assign({}, ...effectBuffs.map(buff => params(buff.blackboard)))
  const number = row.effectId.match(/(\d{3})$/)?.[1]
  const proc = ['150', '151'].includes(number)
    ? effectBuffs.map(buff => params(buff.blackboard)).find(p => p.atk_scale > 1) : undefined
  const acceleration = params(effectBuffs.find(buff => buff.blackboard.some(param => param.key === 'layer_max'))?.blackboard)
  const model = { '040': 'skill-casts', '041': 'stats', '042': 'burn-hammer', '043': 'stats', '044': 'hammer',
    '045': 'stats', '046': 'stats', '047': 'stats', '048': 'arcane',
    '050': 'sp-rate', '051': 'deployment-sp', '062': 'bond-only', '063': 'scope', '073': 'morph',
    '067': 'weakness', '117': 'stats', '118': 'component', '119': 'deployment-damage', '121': 'stats', '125': 'stats', '133': 'on-damage',
    '134': 'defeat-sp', '138': 'redeployments', '140': 'paralysis', '141': 'active-bonds', '149': 'kinetic', '150': 'damage-proc',
    '151': 'kinetic', '152': 'component', '153': 'stats', '154': 'during-skill', '155': 'ultimate-hammer',
    '156': 'on-damage', '158': 'elemental-reaction' }[number]
  const speed = number === '121'
    ? params(effectBuffs.find(buff => buff.key === 'env_gbuff_new_with_verify')?.blackboard).attack_speed
    : values.attack_speed
  const label = effect.effectName + (row.isGolden ? ' · 进阶' : '')
  gear[row.chessId] = {
    name: effect.effectName, label,
    description: model === 'scope'
      ? `理论射程超过 ${values.radius} 格时，伤害提高 ${fmt((values.damage_scale - 1) * 100)}%。按普攻和技能范围自动判断，多件独立乘算。`
      : model === 'bond-only' ? '仅用于转职，搭配变形同构体获得谢拉格盟约归属。' : clean(effect.effectDesc),
    kind: row.itemType, ...(row.isGolden ? { advanced: true } : {}),
    modeled: Boolean(model), model, bond: row.giveBondId || undefined,
    ...(['hammer', 'stats', 'weakness', 'paralysis', 'during-skill', 'on-damage'].includes(model)
      ? { speed, attack: values.atk } : {}),
    ...(specialHammers[number] ? { hammer: specialHammers[number] } : {}),
    ...(model === 'skill-casts' ? { castAttack: { step: values.atk, cap: values.atk_buff_cnt } } : {}),
    ...(model === 'redeployments' ? { redeployAttack: { step: values.atk_cell, cap: values.layer_max } } : {}),
    ...(model === 'during-skill' ? { skillStats: { attack: values.atk, speed: values.attack_speed } } : {}),
    ...(model === 'on-damage' ? { extraDamage: { type: number === '156' ? '真实' : '法术',
      scale: values.atk_scale, count: 1 + (values.double_damage ?? 0) } } : {}),
    ...(['paralysis', 'ultimate-hammer'].includes(model) ? { paralysis: {
      chance: values.palsy_prob, defense: values.def_penetrate, resistance: values.magic_resist_penetrate,
    } } : {}),
    ...(model === 'ultimate-hammer' ? { ultimateHammer: { attack: values.atk_per_hammer, speed: values.attack_speed,
      burnRatio: values.damage_scale } } : {}),
    ...(model === 'kinetic' ? { kinetic: { step: acceleration.attack_speed, cap: acceleration.layer_max,
      ...(acceleration.have_splash_damage ? { splash: { chance: acceleration.prob, scale: acceleration.atk_scale,
        cooldown: acceleration.splash_cd } } : {}),
    } } : {}),
    ...(proc ? { damageProc: { chance: proc.prob, scale: proc.atk_scale } } : {}),
    ...(model === 'active-bonds' ? { attackPerActiveBond: values.atk, maxBondKinds: values.max_layer } : {}),
    ...(model === 'sp-rate' ? { naturalSpRate: values.sp_recovery_per_sec } : {}),
    ...(model === 'deployment-sp' ? { deploymentSpEach: values.sp_each_person } : {}),
    ...(model === 'defeat-sp' ? { defeatSp: values.sp } : {}),
    ...(model === 'burn-hammer' ? { attack: values.atk, burnRatio: values.damage_scale } : {}),
    ...(model === 'elemental-reaction' ? { burstMultiplier: values.damage_scale } : {}),
    ...(model === 'scope' ? { radius: values.radius, multiplier: values.damage_scale } : {}),
    ...(model === 'deployment-damage' ? { deploymentDamage: { multiplier: values.damage_scale, fullSeconds: values.interval,
      decayInterval: values.ex_interval, decay: -values.damage_scale_minus } } : {}),
  }
}

if (mode === '--equipment-only') {
  const current = JSON.parse(readFileSync(outputPath, 'utf8'))
  assert.deepEqual(Object.keys(gear).sort(), Object.keys(current.gear).sort(), '装备 ID 已变化，需先核对方案码迁移')
  save({ ...current, gear, equipmentVersion: version })
  console.log(`已更新 ${Object.keys(gear).length - 1} 条装备及法术，国服 ${version.clientVersion}`)
  process.exit(0)
}

function potentialModuleCandidates(candidates, rank) {
  const available = (candidates ?? []).filter(entry => entry.requiredPotentialRank <= rank)
  const highest = new Map()
  for (const entry of available) {
    highest.set(entry.prefabKey, Math.max(highest.get(entry.prefabKey) ?? 0, entry.requiredPotentialRank))
  }
  return available.filter(entry => entry.requiredPotentialRank === highest.get(entry.prefabKey))
}

function seasonModulePhases(id, value) {
  const flatResPenetration = id === 'uniequip_002_amgoat'
    ? value.phases[0].parts.flatMap(part => part.overrideTraitDataBundle?.candidates ?? [])
      .map(candidate => params(candidate.blackboard).magic_resist_penetrate_fixed).find(Number.isFinite)
    : undefined
  return Object.fromEntries(value.phases.map(phase => {
    const effectParams = candidates => candidates
      .map(entry => ({ id: entry.prefabKey, params: params(entry.blackboard) }))
      .filter(entry => Object.keys(entry.params).length)
    const buildPhase = rank => {
      const traits = phase.parts.flatMap(part => potentialModuleCandidates(part.overrideTraitDataBundle?.candidates, rank))
      const talents = phase.parts.flatMap(part => potentialModuleCandidates(part.addOrOverrideTalentDataBundle?.candidates, rank))
      const traitEffects = effectParams(traits)
      const talentEffects = effectParams(talents)
      const wisdelTrait = id === 'uniequip_002_wisdel' ? traits.find(trait => trait.prefabKey === '-1') : undefined
      const goodGift = wisdelTrait ? talents.find(talent => talent.prefabKey === '1') : undefined
      const attackParams = params(wisdelTrait?.blackboard)
      const surtr = ['uniequip_002_surtr', 'uniequip_003_surtr'].includes(id)
      const surtrTrait = params(traits[0]?.blackboard)
      const surtrTalent = params(talents[0]?.blackboard)
      return {
        stats: { ...params(phase.attributeBlackboard), ...(flatResPenetration === undefined ? {} : { magic_resist_penetrate_fixed: flatResPenetration }) },
        ...(traitEffects.length ? { traitEffects } : {}),
        ...(talentEffects.length ? { talentEffects } : {}),
        effects: [...new Set(phase.parts.flatMap(part => [
          ...(part.overrideTraitDataBundle?.candidates ?? []).map(trait => clean(trait.overrideDescripton)),
          ...(part.addOrOverrideTalentDataBundle?.candidates ?? []).map(talent => clean(talent.upgradeDescription)),
        ]).filter(Boolean))],
        ...(wisdelTrait ? { wisdel: {
          aftershockScale: attackParams['attack@append_atk_scale'],
          extraAftershock: Boolean(attackParams['attack@enable_third_attack']),
          ...(goodGift ? { talent: wisdelTalent(goodGift) } : {}),
        } } : {}),
        ...(surtr && phase.parts.length ? { surtr: {
          attackSpeedUnblocked: surtrTrait.attack_speed,
          blockedMagicVulnerability: surtrTrait.damage_scale,
          resistanceIgnore: surtrTalent.magic_resist_penetrate_fixed,
          emberDuration: surtrTalent['surtr_t_2[withdraw].interval'],
          emberSpeed: surtrTalent['surtr_t_2[withdraw].attack_speed'],
        } } : {}),
      }
    }
    const base = buildPhase(0)
    const levels = potentialOverrides(5, buildPhase, base)
    return [phase.equipLevel, levels ? { ...base, potentialOverrides: levels } : base]
  }))
}

const seasonModules = Object.fromEntries(Object.entries(moduleData).filter(([id]) => modules[id]).map(([id, value]) =>
  [id, { name: modules[id].uniEquipName, type: modules[id].typeName2, phases: seasonModulePhases(id, value) }]))
const seasonBonds = Object.fromEntries(Object.entries(bonds).map(([id, row]) => [id, seasonBond(id, row)]))
const strategyName = desc => desc?.match(/【([^】]+)】/)?.[1]
function strategy(row, text) {
  return {
    name: strategyName(text) ?? effects[row.effectId]?.effectName ?? row.bandId,
    description: clean(text), effectId: row.effectId,
  }
}
const command = params(buffs.aceffect_band_17[0].blackboard)
const solidarity = params(buffs.aceffect_band_22[0].blackboard)
const solidarityTiers = [1, 2, 3].map(index => ({ count: solidarity[`value_${index}`], attack: solidarity[`atk_${index}`] }))
function selectableModulesFor(profiles) {
  const ids = new Set(profiles.flatMap(row => row.moduleIds))
  return Object.fromEntries([...ids].map(id => {
    assert(seasonModules[id], `找不到干员模组 ${id}`)
    return [id, seasonModules[id]]
  }))
}

if (mode === '--potentials-only') {
  const current = JSON.parse(readFileSync(outputPath, 'utf8'))
  let rawCharacters
  function originalActor(id, entry) {
    const actor = characters[operatorActors.get(id)]
    if (actor?.name === entry.name) return actor
    // 低阶卡池保留项目原有卡位，按干员身份读取潜能。
    let matching = Object.values(characters).filter(candidate => candidate.name === entry.name)
    if (!matching.length) {
      rawCharacters ??= JSON.parse(readFileSync(join(input, '..', 'raw', 'characters.json'), 'utf8'))
      matching = Object.values(rawCharacters).filter(candidate => candidate.name === entry.name)
    }
    assert.equal(matching.length, 1, `无法确认潜能所属干员 ${id} ${entry.name}`)
    return matching[0]
  }
  function addOverrides(existing, generated, id) {
    assert(generated, `潜能数据缺少 ${id}`)
    const levels = generated.potentialOverrides
    delete existing.potentialOverrides
    if (!levels) return
    const keys = new Set(Object.values(levels).flatMap(Object.keys))
    for (const key of keys) {
      assert.equal(JSON.stringify(existing[key]), JSON.stringify(generated[key]), `${id} 的一潜数据不一致 ${key}`)
    }
    existing.potentialOverrides = levels
  }
  for (const [id, existing] of Object.entries(current.operators)) {
    const actor = originalActor(id, existing)
    delete existing.potentialLabels
    delete existing.fixedPotentialRank
    Object.assign(existing, potentialLabels(actor))
    if (existing.source === '系统原型') existing.fixedPotentialRank = operators[id]?.fixedPotentialRank ?? 0
    for (const profile of Object.values(existing.tiers).flat()) {
      delete profile.potentialOverrides
      const levels = profilePotentialOverrides(actor, profile)
      if (levels) profile.potentialOverrides = levels
    }
  }
  let rawModules
  for (const [id, existing] of Object.entries(current.modules)) {
    let phases = seasonModules[id]?.phases
    if (!phases) {
      rawModules ??= JSON.parse(readFileSync(join(input, '..', 'raw', 'modules.json'), 'utf8'))
      if (rawModules[id]) phases = seasonModulePhases(id, rawModules[id])
    }
    for (const [level, phase] of Object.entries(existing.phases)) {
      addOverrides(phase, phases?.[level], `${id}/${level}`)
    }
  }
  save(current)
  console.log(`已同步 ${Object.keys(current.operators).length} 个干员条目的潜能，国服 ${version.clientVersion}`)
  process.exit(0)
}

if (mode === '--ranges-only') {
  const current = JSON.parse(readFileSync(outputPath, 'utf8'))
  // 历史卡位可能已更换干员，按原技能核对形态，避免套用新卡位的范围。
  let raw
  for (const [id, operator] of Object.entries(current.operators)) {
    for (const profile of Object.values(operator.tiers).flat()) {
      const matches = actor => actor?.name === operator.name &&
        profile.skillOptions.every(skill => actor.skills.some(row => row.skillId === skill.id))
      let actor = characters[operatorActors.get(id)]
      if (!matches(actor)) {
        raw ??= Object.values(read('../raw/characters'))
        actor = raw.find(matches)
      }
      const rangeId = actor?.phases[profile.phase]?.rangeId
      assert(ranges[rangeId], `缺少 ${operator.name} 的攻击范围 ${rangeId}`)
      profile.rangeId = rangeId
      for (const skill of profile.skillOptions) {
        if (skill.rangeId) assert(ranges[skill.rangeId], `缺少 ${skill.id} 的攻击范围`)
      }
    }
  }
  for (const [id, item] of Object.entries(current.gear)) {
    if (item.model === 'scope') {
      assert.equal(gear[id].multiplier, item.multiplier)
      assert.equal(gear[id].radius, item.radius)
      item.description = gear[id].description
    }
  }
  save({ ...current, ranges })
  console.log(`已核对 ${Object.keys(current.operators).length} 个干员条目的攻击范围`)
  process.exit(0)
}

if (mode === '--tier-six-only' || mode === '--tier-four-five-only') {
  const current = JSON.parse(readFileSync(outputPath, 'utf8'))
  const tiers = mode === '--tier-six-only' ? [6] : [4, 5]
  const profiles = []
  for (const tier of tiers) {
    const oldRoster = Object.keys(current.operators).filter(id => current.operators[id].tiers[tier])
    const roster = Object.keys(operators).filter(id => operators[id].tiers[tier])
    assert.deepEqual([...roster].sort(), [...oldRoster].sort(), `${roman[tier]} 阶卡池名单已变化，需核对方案码迁移`)
    for (const id of roster) {
      const existing = current.operators[id]
      assert.equal(operators[id].name, existing.name, `${roman[tier]} 阶卡位 ${id} 已更换干员，需核对方案码迁移`)
      existing.tiers[tier] = operators[id].tiers[tier]
      profiles.push(...existing.tiers[tier])
    }
  }
  const importedModules = selectableModulesFor(profiles)
  const versionField = mode === '--tier-six-only' ? 'tierSixVersion' : 'tierFourFiveVersion'
  save({ ...current, ranges, modules: { ...current.modules, ...importedModules }, [versionField]: version })
  console.log(`已同步 ${profiles.length / 2} 个${tiers.map(tier => roman[tier]).join('、')}阶干员条目，国服 ${version.clientVersion}`)
  process.exit(0)
}

if (mode === '--operator-only') {
  const current = JSON.parse(readFileSync(outputPath, 'utf8'))
  const operator = Object.hasOwn(operators, operatorId) && operators[operatorId]
  assert(operator, `找不到干员 ${operatorId}`)
  const importedModules = selectableModulesFor(Object.values(operator.tiers).flat())
  save({
    ...current, ranges, operators: { ...current.operators, [operatorId]: operator },
    modules: { ...current.modules, ...importedModules },
  })
  console.log(`已更新干员 ${operator.name} 与 ${Object.keys(importedModules).length} 件可选模组`)
  process.exit(0)
}
assert(Object.keys(operators).length === 218 && Object.keys(gear).length === 117)
const output = {
  version, roman, operators, ranges, targets, targetGroups, gear, modules: seasonModules, bonds: seasonBonds,
  strategies: Object.values(bands).map(row => strategy(row, row.bandDesc)),
  commands: Object.values(commands).map(row => strategy(row, row.skillDesc)),
  commandAttack: command.atk_per_cnt, solidarityTiers,
}
save(output)
console.log(`已核对 ${Object.keys(operators).length} 名干员、${Object.keys(targets).length} 个目标配置、${Object.keys(gear).length - 1} 条装备及法术`)
