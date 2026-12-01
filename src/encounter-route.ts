import type { EncounterLevel, EncounterRoute, GridPoint } from './encounter-model'

const distance = (a: GridPoint, b: GridPoint) => Math.hypot(a.row - b.row, a.col - b.col)
const cardinals = [[0, 1], [0, -1], [1, 0], [-1, 0]]
const diagonals = [[1, 1], [1, -1], [-1, 1], [-1, -1]]

function walkingPath(map: NonNullable<EncounterLevel['map']>, start: GridPoint, end: GridPoint,
  diagonal: boolean): GridPoint[] | undefined {
  const width = map[0].length
  const tileIndex = ({ row, col }: GridPoint) => Math.round(row) * width + Math.round(col)
  const pointAt = (index: number) => ({ row: Math.floor(index / width), col: index % width })
  const walkable = (row: number, col: number) => map[map.length - 1 - row]?.[col]?.walkable
  const startIndex = tileIndex(start)
  const endIndex = tileIndex(end)
  const from = pointAt(startIndex)
  const goal = pointAt(endIndex)
  if (!walkable(from.row, from.col) || !walkable(goal.row, goal.col)) return
  if (startIndex === endIndex) return [end]

  const steps = diagonal ? [...cardinals, ...diagonals] : cardinals
  const open = new Map([[startIndex, distance(from, goal)]])
  const costs = new Map([[startIndex, 0]])
  const previous = new Map<number, number>()
  while (open.size) {
    let index = startIndex
    let best = Infinity
    for (const [candidate, score] of open) {
      if (score < best) {
        index = candidate
        best = score
      }
    }
    if (index === endIndex) {
      const path = [end]
      for (let cursor = previous.get(index)!; cursor !== startIndex; cursor = previous.get(cursor)!) {
        path.push(pointAt(cursor))
      }
      return path.reverse()
    }
    open.delete(index)
    const { row, col } = pointAt(index)
    for (const [dr, dc] of steps) {
      if (!walkable(row + dr, col + dc)) continue
      if (dr && dc && (!walkable(row + dr, col) || !walkable(row, col + dc))) continue
      const neighbor = (row + dr) * width + col + dc
      const cost = costs.get(index)! + Math.hypot(dr, dc)
      if (cost >= (costs.get(neighbor) ?? Infinity)) continue
      costs.set(neighbor, cost)
      previous.set(neighbor, index)
      open.set(neighbor, cost + distance(pointAt(neighbor), goal))
    }
  }
}

type RouteStep =
  | { type: 'move'; from: GridPoint; to: GridPoint; distance: number }
  | { type: 'wait'; position: GridPoint | null; seconds: number }
  | { type: 'unresolved'; position: GridPoint | null }

export function routeSteps(route: EncounterRoute, map: EncounterLevel['map']): RouteStep[] {
  const steps: RouteStep[] = []
  let position = route.start
  let visible = true
  const moveTo = (end: GridPoint) => {
    if (!visible) {
      steps.push({ type: 'unresolved', position: null })
      return false
    }
    const path = route.motion === 'FLY' ? [end]
      : route.motion === 'WALK' && map ? walkingPath(map, position, end, route.diagonal) : undefined
    if (!path) {
      steps.push({ type: 'unresolved', position: visible ? position : null })
      return false
    }
    for (const point of path) {
      const length = distance(position, point)
      if (length) steps.push({ type: 'move', from: position, to: point, distance: length })
      position = point
    }
    return true
  }

  for (const checkpoint of route.checkpoints) {
    switch (checkpoint.type) {
      case 'MOVE':
      case 'PATROL_MOVE':
        if (!moveTo(checkpoint.position)) return steps
        break
      case 'WAIT_FOR_SECONDS':
        steps.push({ type: 'wait', position: visible ? position : null, seconds: checkpoint.time })
        break
      case 'DISAPPEAR':
        visible = false
        break
      case 'APPEAR_AT_POS':
        position = checkpoint.position
        visible = true
        break
      default:
        steps.push({ type: 'unresolved', position: visible ? position : null })
        return steps
    }
  }
  moveTo(route.end)
  return steps
}

export type RouteLocation =
  | { state: 'visible'; position: GridPoint }
  | { state: 'unresolved'; position: GridPoint | null }
  | { state: 'hidden' | 'finished'; position: null }

export function locateOnRoute(steps: RouteStep[], seconds: number, speed: number | null): RouteLocation {
  for (const step of steps) {
    switch (step.type) {
      case 'unresolved':
        return { state: 'unresolved', position: step.position }
      case 'wait':
        if (seconds < step.seconds) return step.position
          ? { state: 'visible', position: step.position } : { state: 'hidden', position: null }
        seconds -= step.seconds
        break
      case 'move': {
        if (!speed || speed < 0) return { state: 'unresolved', position: step.from }
        const duration = step.distance / speed
        if (seconds < duration) {
          const ratio = seconds / duration
          return { state: 'visible', position: {
            row: step.from.row + (step.to.row - step.from.row) * ratio,
            col: step.from.col + (step.to.col - step.from.col) * ratio,
          } }
        }
        seconds -= duration
      }
    }
  }
  return { state: 'finished', position: null }
}
