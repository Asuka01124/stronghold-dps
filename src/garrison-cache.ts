import { readGarrisonRecords } from './garrison-records'

const key = 'stronghold-dps:garrison-records:v1'
type Snapshot = ReturnType<typeof readGarrisonRecords>['snapshot']

export function readGarrisonCache() {
  try {
    const value = localStorage.getItem(key)
    if (!value) return null
    const { savedAt, snapshot } = JSON.parse(value)
    if (typeof savedAt !== 'number' || !Number.isFinite(new Date(savedAt).getTime())) return null
    return { savedAt, result: readGarrisonRecords(snapshot) }
  } catch {
    return null
  }
}

export function saveGarrisonCache(snapshot: Snapshot) {
  try {
    const savedAt = Date.now()
    localStorage.setItem(key, JSON.stringify({ savedAt, snapshot }))
    return savedAt
  } catch {
    return null
  }
}

export function clearGarrisonCache() {
  try {
    localStorage.removeItem(key)
    return true
  } catch {
    return false
  }
}
