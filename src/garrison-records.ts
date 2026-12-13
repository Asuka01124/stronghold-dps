import { bondNumberFields, maxActiveBondKinds, normalizeBondSetting, selectOperator, updateProfile, type Scenario } from './calculator'
import { bonds, equipment, harmonyBond, modeledBonds, modules, operators } from './catalog'
import { combineEquipment, equipmentBondIds, gearHammerKinds, hammerOptions } from './gear-model'
import { rosterBondCounts, rosterBondCount, type RosterBondTier } from './roster-bonds'
import { canUseSupport, civilightOperatorId, civilightProfile, supportIds, supports, type SupportId } from './support'
import { readPotentialRank } from './potential'

type Fields = Record<string, unknown>
type Loadout = Pick<Scenario, 'operator' | 'tier' | 'elite' | 'skill' | 'moduleId' | 'gear'> & { potentialRank?: number }
type Member = { name: string; loadout?: Loadout; notes: string[]; equipmentKnown?: boolean; skillKnown?: boolean }
export type GarrisonSupport = { id: SupportId; member: Member }

export type GarrisonRecord = {
  startedAt: number | null
  round: number | null
  cleared: boolean | null
  members: Member[]
  bondSettings: Scenario['bondSettings']
  bondTiers: Record<string, RosterBondTier>
  activeBondKinds: number | null
  skippedBonds: string[]
}

function fields(value: unknown): Fields | undefined {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value as Fields
}

function scalarFields(source: Fields, keys: string[]) {
  const result: Fields = {}
  for (const key of keys) {
    const value = source[key]
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') result[key] = value
  }
  return result
}

function snapshotRecord(record: Fields) {
  const bonds = Array.isArray(record.bonds) ? record.bonds.flatMap(entry => {
    const bond = fields(entry)
    return bond ? [scalarFields(bond, ['id', 'layer', 'active'])] : []
  }) : []
  const squad = (Array.isArray(record.squad) ? record.squad : []).flatMap(entry => {
    const member = fields(entry)
    if (!member) return [{}]
    return [{
      ...scalarFields(member, ['charId', 'name', 'chessLevel', 'charLevel', 'evolvePhase', 'skillId', 'moduleId', 'potentialRank']),
      ...(Array.isArray(member.equips) ? { equips: member.equips.map(id => typeof id === 'string' ? id : null) } : {}),
    }]
  })
  return { ...scalarFields(record, ['startedAt', 'round', 'cleared']), bonds, squad }
}

function integer(value: unknown) {
  const number = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value
  return typeof number === 'number' && Number.isSafeInteger(number) && number >= 0 ? number : null
}

function memberFrom(value: Fields): Member {
  const name = typeof value.name === 'string' ? value.name.trim() : ''
  const tier = integer(value.chessLevel)
  const charId = typeof value.charId === 'string' ? value.charId : ''
  const label = name || charId || '未知干员'
  if (!tier) return { name: label, notes: ['战绩缺少干员阶位'] }

  const byId = Object.hasOwn(operators, charId) && operators[charId].tiers[tier] ? charId : undefined
  const matches = name ? Object.keys(operators).filter(id => operators[id].name === name && operators[id].tiers[tier]) : []
  const operator = byId ?? (matches.length === 1 ? matches[0] : undefined)
  if (!operator) return { name: label, notes: ['当前赛季的计算器无法匹配这名干员和阶位'] }

  const profiles = operators[operator].tiers[tier]
  const phaseValue = value.evolvePhase
  const phase = integer(typeof phaseValue === 'string' ? phaseValue.replace(/^PHASE_/, '') : phaseValue)
  const charLevel = integer(value.charLevel)
  let profileMatches = profiles.filter(profile => phase === null || profile.phase === phase)
  if (profileMatches.length > 1) profileMatches = profileMatches.filter(profile => profile.level === charLevel)
  if (profileMatches.length !== 1) return { name: label, notes: ['战绩缺少可匹配的精英化阶段'] }
  const profile = profileMatches[0]
  const notes: string[] = []
  const potentialRank = integer(value.potentialRank)

  const availableSkill = profile.skillOptions.find(skill => skill.id === value.skillId)
  const skill = availableSkill?.id ?? profile.defaultSkill
  if (!availableSkill) notes.push('技能使用当前赛季默认值')

  const moduleId = typeof value.moduleId === 'string' && profile.moduleIds.includes(value.moduleId) ? value.moduleId : ''
  // 初始卡的战绩也可能附带精锐时才能使用的模组。
  if (typeof value.moduleId === 'string' && value.moduleId && !moduleId &&
      (profile.moduleLevel > 0 || !Object.hasOwn(modules, value.moduleId))) notes.push('战绩中的模组无法导入')

  const gear: string[] = []
  let equipmentKnown = false
  if (Array.isArray(value.equips)) {
    let skipped = value.equips.length > profile.equipmentSlots
    for (const id of value.equips.slice(0, profile.equipmentSlots)) {
      if (typeof id === 'string' && Object.hasOwn(equipment, id) && ['EQUIP', 'none'].includes(equipment[id].kind)) gear.push(id)
      else {
        skipped = true
        gear.push('none')
      }
    }
    equipmentKnown = !skipped
    if (skipped) notes.push('部分装备无法导入')
  }
  return {
    name: operators[operator].name, notes, equipmentKnown, skillKnown: Boolean(availableSkill),
    loadout: { operator, tier, elite: profile === profiles[1], skill, moduleId, gear,
      ...(potentialRank !== null && potentialRank <= 5 ? { potentialRank: readPotentialRank(operators[operator], potentialRank) } : {}) },
  }
}


function recordFrom(value: Fields): GarrisonRecord {
  const timestamp = typeof value.startedAt === 'string' ? Date.parse(value.startedAt) : NaN
  const members = (Array.isArray(value.squad) ? value.squad : []).flatMap(entry => {
    const member = fields(entry)
    return member ? [memberFrom(member)] : []
  })
  const complete = members.length > 0 && members.every(member => member.equipmentKnown)
  const counts = rosterBondCounts(members.flatMap(({ loadout }) => {
    if (!loadout) return []
    const { operator, tier, elite, gear } = loadout
    const { bondIds } = operators[operator].tiers[tier][Number(elite)]
    const worn = combineEquipment(gear).wornIds.map(id => equipment[id]).filter(Boolean)
    return [{ operator, elite, bondIds: [...bondIds, ...equipmentBondIds(worn)] }]
  }))
  const activeBonds = new Map<string, number | null>()
  for (const entry of Array.isArray(value.bonds) ? value.bonds : []) {
    const bond = fields(entry)
    if (bond?.active === true && typeof bond.id === 'string' && bond.id) activeBonds.set(bond.id, integer(bond.layer))
  }

  const bondSettings: GarrisonRecord['bondSettings'] = {}
  const bondTiers: GarrisonRecord['bondTiers'] = {}
  const skippedBonds = new Set<string>()
  for (const [id, layer] of activeBonds) {
    const model = modeledBonds.get(id)
    const usesLayers = model?.stacks !== undefined || model?.toggle?.stacks !== undefined
    const layerValid = layer !== null && layer >= bondNumberFields.stacks[0] && layer <= bondNumberFields.stacks[1]
    if (!model || (usesLayers && !layerValid)) {
      skippedBonds.add(Object.hasOwn(bonds, id) ? bonds[id].name : id)
      continue
    }

    const baseCount = bonds[id].count
    const advancedAt = model.upgrade?.count ?? model.toggle?.count
    let count = baseCount
    if (advancedAt !== undefined && advancedAt > baseCount) {
      const inferred = rosterBondCount(counts, id, activeBonds.has(harmonyBond))
      const known = complete && inferred >= baseCount
      bondTiers[id] = { count: known ? inferred : null, advancedAt, layer }
      if (known) count = inferred
    }
    const setting = normalizeBondSetting(id, count, layer)
    if (setting) bondSettings[id] = setting
    else if (!bondTiers[id]) skippedBonds.add(bonds[id].name)
  }
  return {
    startedAt: Number.isFinite(timestamp) ? timestamp : null,
    round: integer(value.round),
    cleared: typeof value.cleared === 'boolean' ? value.cleared : null,
    members,
    bondSettings,
    bondTiers,
    activeBondKinds: activeBonds.size ? Math.min(activeBonds.size, maxActiveBondKinds) : null,
    skippedBonds: [...skippedBonds],
  }
}

export function resolveGarrisonBonds(record: GarrisonRecord, overrides: ReadonlyMap<string, boolean>) {
  const settings = { ...record.bondSettings }
  for (const [id, advanced] of overrides) {
    const tier = record.bondTiers[id]
    if (!tier) continue
    const setting = normalizeBondSetting(id, advanced ? tier.advancedAt : bonds[id].count, tier.layer)
    if (setting) settings[id] = setting
    else delete settings[id]
  }
  return settings
}

export function readGarrisonRecords(input: unknown) {
  const data = fields(input)
  if (data?.activityId !== 'act3autochess' || !Array.isArray(data.records)) {
    throw new Error('收到的战绩数据与当前赛季格式不符。')
  }
  const rows = data.records.flatMap(entry => {
    const record = fields(entry)
    return record && Array.isArray(record.squad) ? [snapshotRecord(record)] : []
  })
  if (data.records.length && !rows.length) throw new Error('战绩里没有有效的阵容数据。')
  const records = rows.map(recordFrom)
  records.sort((a, b) => (b.startedAt ?? -Infinity) - (a.startedAt ?? -Infinity))
  const careerTotalBattles = integer(fields(data.historyCoverage)?.careerTotalBattles)
  const snapshot = { activityId: data.activityId, historyCoverage: { careerTotalBattles }, records: rows }
  return { records, careerTotalBattles, snapshot }
}

export function garrisonSupportOptions(record: GarrisonRecord, loadouts: readonly Loadout[]): GarrisonSupport[] {
  return record.members.flatMap(member => {
    const { loadout, skillKnown } = member
    if (!loadout || !skillKnown) return []
    const id = supportIds.find(id => supports[id].operatorId === loadout.operator && supports[id].skill.id === loadout.skill)
    if (!id || !loadouts.some(output => output.operator !== loadout.operator && canUseSupport(id, output))) return []
    return [{ id, member }]
  })
}

export function applyGarrisonLoadout(target: Scenario, record: GarrisonRecord, loadout: Loadout,
  chosenSupports: readonly GarrisonSupport[] = []) {
  if (target.operator !== loadout.operator) selectOperator(target, loadout.operator)
  target.activeBondKinds = record.activeBondKinds
  target.bondSettings = Object.fromEntries(Object.entries(record.bondSettings).map(([id, setting]) => [id, { ...setting }]))
  Object.assign(target, loadout, { gear: [...loadout.gear], arcaneMember: false })
  updateProfile(target)

  const selected = new Map<string, GarrisonSupport>()
  for (const choice of chosenSupports) {
    const operator = supports[choice.id].operatorId
    if (operator !== target.operator && canUseSupport(choice.id, target)) selected.set(operator, choice)
  }
  target.supports = [...selected.values()].map(choice => choice.id)
  target.tockaElite = selected.get(supports.tocka.operatorId)?.member.loadout?.elite ?? true

  if (target.operator === civilightOperatorId) return
  const allies = record.members.filter(({ loadout }) => loadout?.operator === civilightOperatorId)
  const supporters = allies.filter(({ loadout, skillKnown }) => skillKnown && loadout?.skill === supports.civilight.skill.id)
  const member = selected.get(civilightOperatorId)?.member
    ?? (supporters.length === 1 ? supporters[0] : allies.length === 1 ? allies[0] : undefined)
  if (!member?.loadout) return

  const { loadout: ally, equipmentKnown } = member
  const teamGear = record.members.flatMap(entry => entry === member || !entry.loadout ? []
    : combineEquipment(entry.loadout.gear).wornIds.map(id => equipment[id]))
  const hammers = gearHammerKinds(teamGear)
  const hammerMask = hammerOptions.reduce((mask, { kind }, i) => hammers.has(kind) ? mask | (1 << i) : mask, 0)
  target.civilightLoadout = {
    elite: ally.elite, moduleId: ally.moduleId,
    ...(ally.potentialRank !== undefined ? { potentialRank: ally.potentialRank } : {}),
    gear: equipmentKnown ? [...ally.gear] : Array.from({ length: civilightProfile(ally.elite).equipmentSlots }, (_, i) =>
      ally.gear[i] === 'none' ? null : ally.gear[i] ?? null),
    ...(hammerMask ? { hammerMask } : {}),
  }
}
