import type { EncounterAction, EncounterEnemy, EncounterLevel, EncounterPhase, EncounterRoute } from './encounter-model'
import { locateOnRoute, routeSteps } from './encounter-route'

export const encounterTicksPerSecond = 20
const toTick = (seconds: number) => Math.round(seconds * encounterTicksPerSecond)

type BranchTrigger = { id: string; seconds: number }
type ReplayOptions = { seed?: number; triggers?: BranchTrigger[]; boss?: { key: string; hp: number } }
export type EncounterSpawn = {
  id: number; tick: number; key: string; enemy: EncounterEnemy
  route: EncounterRoute; wave: number | null; branch?: string; group?: string
}
export type EncounterControl = { tick: number; key: string; type: string; branch?: string }

function chooseActions(actions: EncounterAction[], random: () => number) {
  const groups = new Map<string, EncounterAction[]>()
  for (const action of actions) {
    if (!action.group) continue
    const candidates = groups.get(action.group) ?? []
    candidates.push(action)
    groups.set(action.group, candidates)
  }
  const selected = new Set<EncounterAction>()
  for (const candidates of groups.values()) {
    if (candidates.length === 1) {
      selected.add(candidates[0])
      continue
    }
    const total = candidates.reduce((sum, action) => sum + Math.max(0, action.weight ?? 0), 0)
    let draw = random() * total
    const chosen = candidates.find(action => {
      draw -= Math.max(0, action.weight ?? 0)
      return draw < 0
    })
    selected.add(chosen ?? candidates[0])
  }
  return actions.filter(action => !action.group || selected.has(action))
}

export function replayEncounter(level: EncounterLevel, options: ReplayOptions = {}) {
  let seed = (options.seed ?? 1) >>> 0
  const random = () => {
    seed = (seed + 0x6d2b79f5) >>> 0
    let mixed = Math.imul(seed ^ (seed >>> 15), seed | 1)
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61)
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 0x100000000
  }

  const spawns: EncounterSpawn[] = []
  const controls: EncounterControl[] = []
  function schedule(phases: EncounterPhase[], start: number, wave: number | null, branch?: string) {
    let cursor = start
    const routes = branch === undefined ? level.routes : level.extraRoutes
    for (const phase of phases) {
      cursor += phase.delay
      let end = cursor
      for (const action of chooseActions(phase.actions, random)) {
        const initial = cursor + action.delay
        for (let index = 0; index < action.count; index++) {
          const seconds = initial + index * action.interval
          const tick = toTick(seconds)
          end = Math.max(end, seconds)
          if (action.type !== 'SPAWN') {
            controls.push({ tick, key: action.key, type: action.type, branch })
            continue
          }
          const definition = level.enemies[action.key]
          const enemy = options.boss?.key === action.key ? { ...definition, hp: options.boss.hp } : definition
          spawns.push({ id: spawns.length, tick, key: action.key, enemy, route: routes[action.route],
            wave, branch, group: action.group })
        }
      }
      cursor = end
    }
    return cursor
  }

  let cursor = 0
  for (const [index, wave] of level.waves.entries()) {
    cursor = schedule(wave.fragments, cursor + wave.delay, index + 1) + wave.postDelay
  }
  for (const trigger of options.triggers ?? []) {
    const phases = Object.hasOwn(level.branches, trigger.id) && level.branches[trigger.id]
    if (phases && Number.isFinite(trigger.seconds) && trigger.seconds >= 0 && trigger.seconds <= level.timeLimit) {
      schedule(phases, trigger.seconds, null, trigger.id)
    }
  }
  spawns.sort((a, b) => a.tick - b.tick || a.id - b.id)
  controls.sort((a, b) => a.tick - b.tick)
  const paths = new Map<EncounterRoute, ReturnType<typeof routeSteps>>()
  for (const spawn of spawns) {
    if (!paths.has(spawn.route)) paths.set(spawn.route, routeSteps(spawn.route, level.map))
  }

  const at = (seconds: number) => {
    const tick = toTick(Math.min(level.timeLimit, Math.max(0, seconds)))
    const spawned = []
    for (const spawn of spawns) {
      if (spawn.tick > tick) break
      const speed = spawn.enemy.speed === null ? null : spawn.enemy.speed * level.moveMultiplier
      const location = locateOnRoute(paths.get(spawn.route)!, (tick - spawn.tick) / encounterTicksPerSecond, speed)
      spawned.push({ spawn, ...location })
    }
    return { tick, spawned }
  }
  return { spawns, controls, at }
}
