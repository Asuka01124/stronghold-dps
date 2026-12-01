import { bosses, catalog } from './catalog'
import type { EncounterLevel } from './encounter-model'
import { encounterTicksPerSecond, replayEncounter } from './encounter-replay'

const secondsLabel = (seconds: number) => `${Number(seconds.toFixed(2))} 秒`
const motionLabels = { WALK: '地面', FLY: '飞行', E_NUM: '未指定' }
const number = new Intl.NumberFormat('zh-CN')

export function mountEncounterView(panel: HTMLDetailsElement) {
  const label = panel.querySelector<HTMLElement>('#encounter-round')!
  const time = panel.querySelector<HTMLInputElement>('#encounter-time')!
  const seed = panel.querySelector<HTMLInputElement>('#encounter-seed')!
  const branch = panel.querySelector<HTMLSelectElement>('#encounter-branch')!
  const triggerTime = panel.querySelector<HTMLInputElement>('#encounter-trigger-time')!
  const stamp = panel.querySelector<HTMLOutputElement>('#encounter-stamp')!
  const totals = panel.querySelector<HTMLElement>('#encounter-totals')!
  const map = panel.querySelector<HTMLElement>('#encounter-map')!
  const tiles = panel.querySelector<HTMLElement>('#encounter-tiles')!
  const marks = panel.querySelector<HTMLElement>('#encounter-marks')!
  const rows = panel.querySelector<HTMLTableSectionElement>('#encounter-rows')!
  const controls = panel.querySelector<HTMLElement>('#encounter-controls')!
  let current = ''
  let level: EncounterLevel | undefined
  let replay: ReturnType<typeof replayEncounter> | undefined

  function renderMap() {
    const grid = level?.map
    map.hidden = !grid
    tiles.replaceChildren()
    if (!grid) return
    const width = grid[0].length
    map.style.aspectRatio = `${width} / ${grid.length}`
    tiles.style.gridTemplateColumns = `repeat(${width}, 1fr)`
    const cells = grid.flatMap(row => row.map(tile => {
      const cell = document.createElement('span')
      cell.classList.toggle('encounter-wall', !tile.walkable)
      cell.classList.toggle('encounter-deploy', tile.deployable)
      cell.classList.toggle('encounter-entrance', tile.key === 'tile_start')
      cell.classList.toggle('encounter-exit', tile.key === 'tile_end')
      return cell
    }))
    tiles.replaceChildren(...cells)
  }

  function renderTime() {
    if (!replay || !level) return
    const { tick, spawned } = replay.at(time.valueAsNumber)
    const grid = level.map
    const markers: HTMLElement[] = []
    let visible = 0
    let concealed = 0
    let finished = 0
    let unresolved = 0
    for (const item of spawned) {
      if (item.state === 'visible') visible++
      if (item.state === 'hidden') concealed++
      if (item.state === 'finished') finished++
      if (item.state === 'unresolved') unresolved++
      if (!grid || !item.position || item.state !== 'visible') continue
      const dot = document.createElement('span')
      dot.className = 'encounter-dot'
      dot.dataset.motion = item.spawn.route.motion
      dot.dataset.rank = item.spawn.enemy.rank
      const width = grid[0].length
      dot.style.left = `${(item.position.col + 0.5) / width * 100}%`
      dot.style.top = `${(grid.length - item.position.row - 0.5) / grid.length * 100}%`
      dot.title = item.spawn.enemy.name
      markers.push(dot)
    }
    marks.replaceChildren(...markers)
    stamp.value = secondsLabel(tick / encounterTicksPerSecond)
    time.setAttribute('aria-valuetext', stamp.value)
    totals.textContent = [
      `已出怪 ${spawned.length} / ${replay.spawns.length}`, `在途 ${visible}`, `到达终点 ${finished}`,
      ...(concealed ? [`暂时离图 ${concealed}`] : []), ...(unresolved ? [`位置待核 ${unresolved}`] : []),
    ].join(' · ')
    for (const row of rows.rows) row.classList.toggle('encounter-future', Number(row.dataset.tick) > tick)
  }

  function renderReplay() {
    const target = catalog.encounterTargets[current]
    if (!level || !target) return
    triggerTime.disabled = !branch.value
    const triggers = branch.value ? [{ id: branch.value, seconds: triggerTime.valueAsNumber }] : []
    replay = replayEncounter(level, {
      seed: seed.valueAsNumber, triggers, boss: { key: target.bossKey, hp: bosses[current].hp },
    })
    const records = new Map<string, { spawn: typeof replay.spawns[number]; count: number }>()
    for (const spawn of replay.spawns) {
      const key = `${spawn.tick}/${spawn.key}/${spawn.route.motion}`
      const record = records.get(key)
      if (record) record.count++
      else records.set(key, { spawn, count: 1 })
    }
    rows.replaceChildren()
    for (const { spawn, count } of records.values()) {
      const row = rows.insertRow()
      row.dataset.tick = String(spawn.tick)
      const hp = spawn.enemy.hp === null ? '—' : number.format(spawn.enemy.hp)
      for (const value of [
        secondsLabel(spawn.tick / encounterTicksPerSecond),
        spawn.enemy.name + (count > 1 ? ` × ${count}` : ''),
        motionLabels[spawn.route.motion], hp,
      ]) row.insertCell().textContent = value
    }
    controls.hidden = !replay.controls.length
    controls.textContent = replay.controls.map(action =>
      `${secondsLabel(action.tick / encounterTicksPerSecond)} · 激活 ${action.key}`,
    ).join('，')
    renderTime()
  }

  time.addEventListener('input', renderTime)
  seed.addEventListener('change', renderReplay)
  branch.addEventListener('change', renderReplay)
  triggerTime.addEventListener('change', renderReplay)
  panel.addEventListener('toggle', () => {
    if (panel.open && level && !replay) renderReplay()
  })

  return (targetId: string) => {
    if (targetId === current) return
    current = targetId
    const target = catalog.encounterTargets[targetId]
    level = target && catalog.encounterLevels[target.level]
    panel.hidden = !level
    replay = undefined
    if (!target || !level) return
    label.textContent = `第 ${target.round} 轮`
    time.max = String(level.timeLimit)
    time.value = '0'
    triggerTime.max = time.max
    triggerTime.value = '0'
    seed.value = '1'
    seed.parentElement!.hidden = !level.waves.some(wave =>
      wave.fragments.some(fragment => fragment.actions.some(action => action.group)),
    )
    const branches = Object.keys(level.branches)
    branch.parentElement!.hidden = !branches.length
    triggerTime.parentElement!.hidden = !branches.length
    branch.replaceChildren(new Option('不触发', ''), ...branches.map(id => new Option(id, id)))
    renderMap()
    if (panel.open) renderReplay()
  }
}
