import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

function point(position, offset) {
  return { row: position.row + (offset?.y ?? 0), col: position.col + (offset?.x ?? 0) }
}

function routeInfo(route) {
  return {
    motion: route.motionMode, diagonal: route.allowDiagonalMove,
    start: point(route.startPosition, route.spawnOffset), end: point(route.endPosition),
    checkpoints: (route.checkpoints ?? []).map(checkpoint => ({
      type: checkpoint.type, time: checkpoint.time,
      position: point(checkpoint.position, checkpoint.reachOffset),
    })),
  }
}

function actionsFor(actions, routes, definitions, context) {
  return actions.map(action => {
    const { actionType: type, key, count, preDelay: delay, interval, routeIndex: route } = action
    if (type === 'SPAWN') {
      assert(definitions.has(key), `${context} 缺少敌人 ${key}`)
      assert(routes[route], `${context} 缺少路线 ${route}`)
    }
    return {
      type, key, count, delay, interval, route,
      ...(action.randomSpawnGroupKey ? {
        group: action.randomSpawnGroupKey, pack: action.randomSpawnGroupPackKey, weight: action.weight,
      } : {}),
    }
  })
}

export function buildEncounters(levels, encounters, enemies, targets, rawDirectory) {
  const encounterTargets = Object.fromEntries(encounters.encounters.flatMap(row => {
    const id = `${row.modeId}:${row.bossId}`
    if (row.hp == null || row.isSpPrepare || !targets[id]) return []
    assert(levels[row.levelPath], `缺少关卡模板 ${row.levelPath}`)
    return [[id, {
      level: row.levelPath, round: Number(row.round),
      bossKey: encounters.bossRefsByLevel[row.levelPath][0].id,
    }]]
  }))

  const encounterLevels = Object.fromEntries(Object.entries(levels).map(([id, level]) => {
    const raw = rawDirectory && JSON.parse(readFileSync(join(rawDirectory, id.split('/').at(-1) + '.json'), 'utf8'))
    if (raw) assert.deepEqual(raw.waves, level.waves, `原始与整理关卡的刷怪表不一致 ${id}`)
    const definitions = new Map(level.enemyDbRefs.map(ref => {
      const variants = enemies.database[ref.id]
      const data = variants.find(variant => variant.level === ref.level).enemyData
      const read = key => [ref.overwrittenData, data, variants[0].enemyData].find(
        source => source?.attributes?.[key]?.m_defined,
      )?.attributes[key].m_value ?? null
      const handbook = enemies.handbook[ref.id]
      return [ref.id, {
        name: handbook.name, rank: handbook.enemyLevel,
        hp: read('maxHp'), attack: read('atk'), defense: read('def'),
        resistance: read('magicResistance'), speed: read('moveSpeed'),
      }]
    }))
    const routes = level.routes.map(routeInfo)
    const extraRoutes = (level.extraRoutes ?? []).map(routeInfo)
    const waves = level.waves.map(wave => ({
      delay: wave.preDelay, postDelay: wave.postDelay,
      fragments: wave.fragments.map(fragment => ({
        delay: fragment.preDelay,
        actions: actionsFor(fragment.actions, routes, definitions, id),
      })),
    }))
    const branches = Object.fromEntries(Object.entries(raw?.branches ?? {}).map(([key, branch]) => [
      key, branch.phases.map(phase => ({
        delay: phase.preDelay, actions: actionsFor(phase.actions, extraRoutes, definitions, `${id} / ${key}`),
      })),
    ]))
    const map = raw?.mapData?.map.map(row => row.map(index => {
      const tile = raw.mapData.tiles[index]
      return {
        key: tile.tileKey, walkable: tile.passableMask === 'ALL',
        deployable: tile.buildableType !== 'NONE', high: tile.heightType === 'HIGHLAND',
      }
    })) ?? null
    return [id, {
      timeLimit: level.options.maxPlayTime, moveMultiplier: level.options.moveMultiplier,
      enemies: Object.fromEntries(definitions), routes, extraRoutes, waves, branches, map,
    }]
  }))
  return { encounterTargets, encounterLevels }
}
