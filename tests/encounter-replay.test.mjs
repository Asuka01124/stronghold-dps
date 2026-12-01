import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadModel } from '../scripts/load-model.mjs'

const { catalog: runtime, 'encounter-replay': { replayEncounter }, 'encounter-route': routeModel } =
  await loadModel('catalog', 'encounter-replay', 'encounter-route')
const { encounterTargets, encounterLevels } = runtime.catalog
const levelByName = name => Object.entries(encounterLevels).find(([id]) => id.endsWith('/level_act3autochess_' + name))[1]

test('各领袖配置关联正确的模板与难度血量，必要时同帧刷出地面和飞行敌人', () => {
  assert.equal(Object.keys(encounterTargets).length, 364)
  assert.equal(Object.keys(encounterLevels).length, 33)
  for (const [targetId, target] of Object.entries(encounterTargets)) {
    const level = encounterLevels[target.level]
    assert.ok(level.map.length)
    const replay = replayEncounter(level, { boss: { key: target.bossKey, hp: runtime.bosses[targetId].hp } })
    const boss = replay.spawns.find(spawn => spawn.key === target.bossKey)
    assert.equal(boss?.enemy.hp, runtime.bosses[targetId].hp, targetId)
  }
  const multiplayer = replayEncounter(levelByName('h07_01'))
  assert.equal(multiplayer.spawns.length, 59)
  assert.equal(replayEncounter(levelByName('h07_01_s')).spawns.length, 54)
  assert.equal(multiplayer.at(2.95).spawned.length, 1)
  const atThreeSeconds = multiplayer.at(3).spawned.map(item => item.spawn)
  assert.equal(atThreeSeconds.length, 3)
  assert.equal(atThreeSeconds[1].route.motion, 'WALK')
  assert.equal(atThreeSeconds[2].route.motion, 'FLY')
})

test('随机候选按种子复现，同一个候选组只排入一条动作', () => {
  const level = levelByName('h08_02')
  const results = seed => Array.from(replayEncounter(level, { seed }).spawns.filter(spawn => spawn.group),
    spawn => [spawn.key, spawn.tick])
  assert.deepEqual(results(21), results(21))
  const candidates = new Set()
  for (let seed = 0; seed < 32; seed++) {
    const drawn = results(seed)
    assert.equal(drawn.length, 1)
    candidates.add(drawn[0][0])
  }
  assert.equal(candidates.size, 3)
})

test('手动触发分支使用额外路线，不把预设对象激活算作刷怪', () => {
  const level = levelByName('h07_01')
  const trigger = { id: 'boss_summon_enemy', seconds: 12 }
  const replay = replayEncounter(level, { triggers: [trigger, { id: 'unknown', seconds: 5 }] })
  const spawns = replay.spawns.filter(spawn => spawn.branch)
  assert.equal(spawns.length, 1)
  assert.equal(spawns[0].key, 'enemy_1005_yokai')
  assert.equal(spawns[0].tick, 240)
  assert.ok(level.extraRoutes.includes(spawns[0].route))
  assert.equal(replay.at(11.95).spawned.some(item => item.spawn.branch), false)
  const trap = replayEncounter(levelByName('h07_04'), { triggers: [{ id: 'dslily_dstnta', seconds: 12 }] })
  assert.ok(trap.controls.some(action => action.type === 'ACTIVATE_PREDEFINED' && action.tick === 240))
  assert.equal(trap.spawns.length, replayEncounter(levelByName('h07_04')).spawns.length)
})

test('地面路径绕开不可通行格并遵循离图、等待、重新出现的顺序', () => {
  const open = { walkable: true }
  const closed = { walkable: false }
  const map = [[open, open, open], [open, closed, open]]
  const start = { row: 0, col: 0 }
  const end = { row: 0, col: 2 }
  const route = {
    start, end, motion: 'WALK', diagonal: true,
    checkpoints: [
      { type: 'MOVE', position: end },
      { type: 'DISAPPEAR' },
      { type: 'WAIT_FOR_SECONDS', time: 2 },
      { type: 'APPEAR_AT_POS', position: { row: 1, col: 2 } },
    ],
  }
  const steps = routeModel.routeSteps(route, map)
  const midway = routeModel.locateOnRoute(steps, 2, 1)
  assert.equal(midway.position.row, 1)
  assert.equal(midway.position.col, 1)
  assert.equal(routeModel.locateOnRoute(steps, 4, 1).state, 'hidden')
  assert.equal(routeModel.locateOnRoute(steps, 6, 1).state, 'visible')
  assert.equal(routeModel.locateOnRoute(steps, 7, 1).state, 'finished')
  const disconnected = routeModel.routeSteps(route, [[closed, closed, closed], [open, closed, open]])
  assert.equal(routeModel.locateOnRoute(disconnected, 10, 1).state, 'unresolved')
})
