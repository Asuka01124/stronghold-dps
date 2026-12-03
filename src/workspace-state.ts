import { readScenario, type Scenario } from './calculator'

export type WorkspaceState = { a: Scenario; b: Scenario | null; editing: 'a' | 'b' }

export function readWorkspaceState(serialized: string | null): WorkspaceState | null {
  if (!serialized) return null
  try {
    const data: unknown = JSON.parse(serialized)
    if (!data || typeof data !== 'object') return null
    const saved = data as Record<string, unknown>
    const a = readScenario(saved.a, true)
    if (!a) return null
    const b = a.operator ? readScenario(saved.b) : null
    return { a, b, editing: b && saved.editing === 'b' ? 'b' : 'a' }
  } catch {
    return null
  }
}
