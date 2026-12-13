import { catalog, equipment, type Gear, type HammerKind, type ModulePhase, type Profile, type Skill } from './catalog'

// 全场索敌和无限直线没有对应的有限格表。
const unlimitedRange = new Set(['skchr_gdglow_3', 'skchr_whitw2_1', 'skchr_whitw2_3', 'skchr_fartth_3', 'skchr_aphris_2'])

function reachSquared(profile: Profile, module?: ModulePhase, skill?: Skill) {
  if (skill && unlimitedRange.has(skill.id)) return Infinity
  const grids = catalog.ranges[skill?.rangeId ?? profile.rangeId]
  const extend = Number(module?.traitEffects?.[0]?.params.ability_range_forward_extend ?? 0)
    + (skill?.params.ability_range_forward_extend ?? 0)
  // 突进、贯穿箭和塔露拉的火浪用技能给出的最远距离。
  const distance = skill?.params.max_dist ?? skill?.params.wave_exit_distance ?? 0
  let furthest = distance ** 2
  for (const [row, col] of grids) {
    const forward = col > 0 ? Math.max(0, col + extend) : col
    furthest = Math.max(furthest, row ** 2 + forward ** 2)
  }
  return furthest
}

export function scopeBonuses(items: readonly Gear[], profile: Profile, module?: ModulePhase, skill?: Skill) {
  const scopes = items.filter(item => item.model === 'scope')
  if (!scopes.length) return undefined
  const multiplier = (reach: number) => scopes.reduce((scale, item) =>
    reach > (item.radius ?? 0) ** 2 ? scale * (item.multiplier ?? 1) : scale, 1)
  return { normal: multiplier(reachSquared(profile, module)), skill: multiplier(reachSquared(profile, module, skill)) }
}

export const defaultGearConditions = {
  gearPriorCasts: 0, gearRedeploys: 0, gearKineticStacks: 0, gearHammerMask: 0, gearPalsy: false, gearBossAttackInterval: 0,
  gearFlagFieldSeconds: null as number | null,
}
export type GearConditions = typeof defaultGearConditions

export const hammerOptions: readonly { kind: HammerKind; label: string }[] = [
  { kind: 'burn', label: '灼燃' }, { kind: 'sturdy', label: '坚固' }, { kind: 'speed', label: '加速' },
  { kind: 'tremble', label: '战栗' }, { kind: 'electric', label: '电流' },
]

const recipes = [
  ['chess_item_6_01_e_a', 'chess_item_5_05_e_a', 'chess_item_6_12_e_a'],
  ['chess_item_6_07_e_a', 'chess_item_4_13_e_a', 'chess_item_6_08_e_a'],
  ['chess_item_6_09_e_a', 'chess_item_4_14_e_a', 'chess_item_6_10_e_a'],
] as const

export function combineEquipment(ids: string[]) {
  const result = [...ids]
  const combinedIds: string[] = []
  for (const [partA, partB, combined] of recipes) {
    let a = result.indexOf(partA)
    let b = result.indexOf(partB)
    while (a >= 0 && b >= 0) {
      result[Math.min(a, b)] = combined
      result.splice(Math.max(a, b), 1)
      combinedIds.push(combined)
      a = result.indexOf(partA)
      b = result.indexOf(partB)
    }
  }
  return { wornIds: result, combinedIds }
}

export function equipmentBondIds(gear: Gear[]) {
  return gear.some(item => item.model === 'morph') ? gear.flatMap(item => item.bond ? [item.bond] : []) : []
}

const morphEquipment = 'chess_item_6_03_e_a'
export const advancedScopeEquipment = 'chess_item_3_02_e_b'

export const conversionEquipment = new Map<string, string>()
for (const [id, item] of Object.entries(equipment)) {
  if (item.kind === 'EQUIP' && item.bond && item.bond !== 'docShip' && !item.advanced && !conversionEquipment.has(item.bond)) {
    conversionEquipment.set(item.bond, id)
  }
}

export function conversionLoadout(currentGear: readonly (string | null)[], slots: number, bond: string) {
  const companion = conversionEquipment.get(bond)
  if (slots < 2 || !companion) return null
  const gear = Array.from({ length: slots }, (_, i) => currentGear[i] === undefined ? 'none' : currentGear[i])
  const morph = gear.indexOf(morphEquipment)
  const donor = gear.findIndex(id => id !== null && equipment[id]?.bond === bond)
  const available = gear.map((_, i) => i).filter(i => i !== morph && i !== donor)
  const empty = available.filter(i => gear[i] === 'none' || gear[i] === null)
  const used = available.filter(i => !empty.includes(i)).reverse()
  const replacements = [...empty, ...used]
  if (morph < 0) gear[replacements.shift()!] = morphEquipment
  if (donor < 0) gear[replacements.shift()!] = companion
  return gear
}

export function gearHammerKinds(gear: Gear[], mask = 0) {
  return new Set(hammerOptions.filter(({ kind }, index) => (mask & (1 << index)) !== 0
    || gear.some(item => item.hammer === kind)).map(({ kind }) => kind))
}

export function createGearModel(gear: Gear[], scenario: GearConditions, fps: number) {
  const hammerKinds = gearHammerKinds(gear, scenario.gearHammerMask)
  const ultimates = gear.flatMap(item => item.ultimateHammer ? [item.ultimateHammer] : [])
  const casts = gear.flatMap(item => item.castAttack ? [item.castAttack] : [])
  const skillStats = gear.flatMap(item => item.skillStats ? [item.skillStats] : [])
  const deploymentDamage = gear.flatMap(item => item.deploymentDamage ? [item.deploymentDamage] : [])
  const kinetic = gear.flatMap(item => item.kinetic ? [{ label: item.name, ...item.kinetic }] : [])
  const splashes = kinetic.flatMap(item => item.splash ? [{ ...item.splash, label: `${item.label} · 溅射（期望）`, cap: item.cap, next: 0 }] : [])
  const paralysis = gear.flatMap(item => item.paralysis && (item.hammer === 'electric' || hammerKinds.has('electric')) ? [item.paralysis] : [])
  const penetration = paralysis.length > 0 ? {
    defense: Math.max(...paralysis.map(item => item.defense)), resistance: Math.max(...paralysis.map(item => item.resistance)),
  } : undefined
  const noPalsyChance = paralysis.reduce((chance, item) => chance * (1 - item.chance), 1)
  const bossActionFrames = scenario.gearBossAttackInterval > 0 ? Math.max(1, Math.round(scenario.gearBossAttackInterval * fps)) : 0
  // 用麻痹层数的概率分布计算穿透。设置 Boss 行动间隔时，每次行动消耗一层。
  let palsyLayers = scenario.gearPalsy ? [0, 1] : [1]
  let bossActions = 0
  let castFrames: number[] = []
  const baseAttack = gear.reduce((sum, item) => sum + (item.attack ?? 0) + (item.redeployAttack
    ? item.redeployAttack.step * Math.min(item.redeployAttack.cap, 1 + scenario.gearRedeploys) : 0), 0)
    + ultimates.reduce((sum, item) => sum + item.attack * hammerKinds.size, 0)
  const skillAttack = skillStats.reduce((sum, item) => sum + item.attack, 0)
  const skillSpeed = skillStats.reduce((sum, item) => sum + item.speed, 0)
  return {
    baseAttack,
    baseSpeed: gear.reduce((sum, item) => sum + (item.speed ?? 0), 0)
      + (hammerKinds.has('speed') ? ultimates.reduce((sum, item) => sum + item.speed, 0) : 0),
    burnRatio: gear.reduce((sum, item) => sum + (item.burnRatio ?? 0), 0)
      + (hammerKinds.has('burn') ? ultimates.reduce((sum, item) => sum + item.burnRatio, 0) : 0),
    weakness: gear.some(item => item.model === 'weakness'),
    procs: gear.flatMap(item => item.damageProc ? [item.damageProc] : []),
    extraDamage: gear.flatMap(item => item.extraDamage ? [{ label: item.label, ...item.extraDamage }] : []),
    changingSpeed: kinetic.some(item => scenario.gearKineticStacks < item.cap) || skillSpeed > 0,
    setCasts(frames: number[]) { castFrames = frames },
    cast(frame: number) { if (casts.length > 0) castFrames.push(frame) },
    attackAt(frame: number, skillActive: boolean) {
      const used = casts.length > 0 ? scenario.gearPriorCasts + castFrames.filter(cast => cast <= frame).length : 0
      return casts.reduce((sum, item) => sum + item.step * Math.min(item.cap, used), 0) + (skillActive ? skillAttack : 0)
    },
    speedAt(attacks: number, skillActive: boolean) {
      return kinetic.reduce((sum, item) => sum + item.step * Math.min(item.cap, scenario.gearKineticStacks + attacks), 0)
        + (skillActive ? skillSpeed : 0)
    },
    deploymentDamageAt(deployedFrames: number) {
      return deploymentDamage.reduce((multiplier, item) => {
        const decayStart = Math.round(item.fullSeconds * fps)
        const decayFrames = Math.max(1, Math.round(item.decayInterval * fps))
        const steps = Math.max(0, Math.floor((deployedFrames - decayStart) / decayFrames))
        return multiplier * Math.max(1, item.multiplier - steps * item.decay)
      }, 1)
    },
    penetrationAt(frame: number) {
      if (!penetration) return undefined
      if (bossActionFrames > 0) {
        const actions = Math.floor(frame / bossActionFrames)
        const consumed = Math.min(palsyLayers.length - 1, actions - bossActions)
        bossActions = actions
        if (consumed > 0) {
          const depleted = palsyLayers.slice(0, consumed + 1).reduce((sum, layer) => sum + layer, 0)
          palsyLayers = [depleted, ...palsyLayers.slice(consumed + 1)]
        }
      }
      return { ...penetration, chance: Math.max(0, Math.min(1, 1 - palsyLayers[0])) }
    },
    applyPalsy(weight: number) {
      if (paralysis.length === 0) return
      const hitChance = Math.min(1, weight)
      if (bossActionFrames === 0) {
        palsyLayers[0] *= 1 - (1 - noPalsyChance) * hitChance
        return
      }
      let whenHit = palsyLayers
      for (const { chance } of paralysis) {
        const next = Array.from({ length: whenHit.length + 1 }, () => 0)
        whenHit.forEach((probability, layer) => {
          next[layer] += probability * (1 - chance)
          next[layer + 1] += probability * chance
        })
        whenHit = next
      }
      palsyLayers = whenHit.map((probability, layer) => probability * hitChance + (palsyLayers[layer] ?? 0) * (1 - hitChance))
    },
    splashAt(frame: number, attacks: number) {
      return splashes.filter(item => {
        if (scenario.gearKineticStacks + attacks < item.cap || frame < item.next) return false
        item.next = frame + Math.round(item.cooldown * fps)
        return true
      })
    },
  }
}
