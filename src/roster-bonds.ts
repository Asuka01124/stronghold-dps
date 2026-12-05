import { bonds, coreBondIds, harmonyBond } from './catalog'

type RosterMember = { operator: string; bondIds: string[]; elite: boolean }

export type RosterBondTier = { count: number | null; advancedAt: number; layer: number | null }

export function rosterBondCounts(members: RosterMember[]) {
  const affiliations = new Map<string, Set<string>>()
  const elite = new Set<string>()
  for (const member of members) {
    const ids = affiliations.get(member.operator) ?? new Set<string>()
    for (const id of member.bondIds) ids.add(id)
    affiliations.set(member.operator, ids)
    if (member.elite) elite.add(member.operator)
  }
  const counts = new Map<string, number>()
  for (const ids of affiliations.values()) {
    for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1)
  }
  counts.set('suntShip', elite.size)
  return counts
}

export function rosterBondCount(counts: ReadonlyMap<string, number>, id: string, harmony: boolean) {
  // 共享盟约效果不改变干员的所属盟约，调和只对核心盟约额外贡献一次人数。
  return (counts.get(id) ?? 0) + (harmony && coreBondIds.has(id) ? bonds[harmonyBond].values!.count : 0)
}
