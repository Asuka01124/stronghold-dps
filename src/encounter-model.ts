export type GridPoint = { row: number; col: number }
export type EncounterTile = { key: string; walkable: boolean; deployable: boolean; high: boolean }
export type EncounterRoute = {
  motion: 'WALK' | 'FLY' | 'E_NUM'
  diagonal: boolean
  start: GridPoint
  end: GridPoint
  checkpoints: { type: string; time: number; position: GridPoint }[]
}
export type EncounterEnemy = {
  name: string
  rank: 'NORMAL' | 'ELITE' | 'BOSS'
  hp: number | null
  attack: number | null
  defense: number | null
  resistance: number | null
  speed: number | null
}
export type EncounterAction = {
  type: string; key: string; count: number; delay: number; interval: number; route: number
  group?: string; pack?: string; weight?: number
}
export type EncounterPhase = { delay: number; actions: EncounterAction[] }
export type EncounterLevel = {
  timeLimit: number
  moveMultiplier: number
  enemies: Record<string, EncounterEnemy>
  routes: EncounterRoute[]
  extraRoutes: EncounterRoute[]
  waves: { delay: number; postDelay: number; fragments: EncounterPhase[] }[]
  branches: Record<string, EncounterPhase[]>
  map: EncounterTile[][] | null
}
export type EncounterTarget = { level: string; round: number; bossKey: string }
