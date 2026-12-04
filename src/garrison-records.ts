import { bondNumberFields, normalizeBondSetting, selectOperator, updateProfile, type Scenario } from './calculator'
import { bonds, equipment, modeledBonds, modules, operators } from './catalog'

type Fields = Record<string, unknown>
type Loadout = Pick<Scenario, 'operator' | 'tier' | 'elite' | 'skill' | 'moduleId' | 'gear'>
type Member = { name: string; loadout?: Loadout; notes: string[] }

export type GarrisonRecord = {
  startedAt: number | null
  round: number | null
  cleared: boolean | null
  members: Member[]
  bondSettings: Scenario['bondSettings']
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
    if (!member) return []
    return [{
      ...scalarFields(member, ['charId', 'name', 'chessLevel', 'charLevel', 'evolvePhase', 'skillId', 'moduleId']),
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

  const availableSkill = profile.skillOptions.find(skill => skill.id === value.skillId)
  const skill = availableSkill?.id ?? profile.defaultSkill
  if (!availableSkill) notes.push('技能使用当前赛季默认值')

  const moduleId = typeof value.moduleId === 'string' && profile.moduleIds.includes(value.moduleId) ? value.moduleId : ''
  // 初始卡的战绩也可能附带精锐时才能使用的模组。
  if (typeof value.moduleId === 'string' && value.moduleId && !moduleId &&
      (profile.moduleLevel > 0 || !Object.hasOwn(modules, value.moduleId))) notes.push('战绩中的模组无法导入')

  const gear: string[] = []
  if (Array.isArray(value.equips)) {
    let skipped = value.equips.length > profile.equipmentSlots
    for (const id of value.equips.slice(0, profile.equipmentSlots)) {
      if (typeof id === 'string' && Object.hasOwn(equipment, id) && ['EQUIP', 'none'].includes(equipment[id].kind)) gear.push(id)
      else {
        skipped = true
        gear.push('none')
      }
    }
    if (skipped) notes.push('部分装备无法导入')
  }
  return { name: operators[operator].name, notes, loadout: { operator, tier, elite: profile === profiles[1], skill, moduleId, gear } }
}

function recordFrom(value: Fields): GarrisonRecord {
  const timestamp = typeof value.startedAt === 'string' ? Date.parse(value.startedAt) : NaN
  const bondSettings: GarrisonRecord['bondSettings'] = {}
  const skippedBonds = new Set<string>()
  if (Array.isArray(value.bonds)) {
    for (const entry of value.bonds) {
      const bond = fields(entry)
      if (!bond || bond.active !== true || typeof bond.id !== 'string') continue
      const model = modeledBonds.get(bond.id)
      const layer = integer(bond.layer)
      const usesLayers = model?.stacks !== undefined || model?.toggle?.stacks !== undefined
      const layerValid = layer !== null && layer >= bondNumberFields.stacks[0] && layer <= bondNumberFields.stacks[1]
      const setting = usesLayers && !layerValid ? undefined : normalizeBondSetting(bond.id, undefined, layer)
      if (setting) bondSettings[bond.id] = setting
      else skippedBonds.add(Object.hasOwn(bonds, bond.id) ? bonds[bond.id].name : bond.id)
    }
  }
  return {
    startedAt: Number.isFinite(timestamp) ? timestamp : null,
    round: integer(value.round),
    cleared: typeof value.cleared === 'boolean' ? value.cleared : null,
    members: Array.isArray(value.squad) ? value.squad.flatMap(entry => {
      const member = fields(entry)
      return member ? [memberFrom(member)] : []
    }) : [],
    bondSettings,
    skippedBonds: [...skippedBonds],
  }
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

export function applyGarrisonLoadout(target: Scenario, record: GarrisonRecord, loadout: Loadout) {
  if (target.operator !== loadout.operator) selectOperator(target, loadout.operator)
  target.bondSettings = Object.fromEntries(Object.entries(record.bondSettings).map(([id, setting]) => [id, { ...setting }]))
  Object.assign(target, loadout, { gear: [...loadout.gear], arcaneMember: false })
  updateProfile(target)
}
