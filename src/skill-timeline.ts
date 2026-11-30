export type TimelineHit = {
  frame: number
  label: string
  type: '物理' | '法术'
  scale: number
  defenseIgnore?: number
  defenseIgnoreChance?: number
  fixedDefenseIgnore?: number
  damageMultiplier?: number
}

export type SkillTimeline = {
  lastFrame: number
  attackFrames: number[]
  hits: TimelineHit[]
  fixedTiming?: boolean
  resistanceIgnore?: number
  magicVulnerability?: number
}
