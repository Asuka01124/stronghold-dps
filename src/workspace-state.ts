import { readScenario, type Scenario } from './calculator'

export const maxPlans = 10
export const maxChartPlans = 4
const planIds = Array.from({ length: maxPlans }, (_, id) => id)

export type WorkspacePlan = { id: number; scenario: Scenario }
export type WorkspaceState = { plans: WorkspacePlan[]; editing: number; baseline: number; chartPlans: number[] }

export function planName(id: number) {
  return `方案 ${String.fromCharCode(65 + id)}`
}

export function firstWorkspace(scenario: Scenario): WorkspaceState {
  return { plans: [{ id: 0, scenario }], editing: 0, baseline: 0, chartPlans: [0] }
}

export function availablePlans(state: WorkspaceState) {
  return maxPlans - state.plans.length + Number(!state.plans[0].scenario.operator)
}

export function activePlan(state: WorkspaceState) {
  return state.plans.find(plan => plan.id === state.editing) ?? state.plans[0]
}

export function addPlans(state: WorkspaceState, scenarios: Scenario[]) {
  const added: WorkspacePlan[] = []
  for (const scenario of scenarios.slice(0, availablePlans(state))) {
    const draft = state.plans.length === 1 && !state.plans[0].scenario.operator
    const id = draft ? state.plans[0].id : planIds.find(candidate => !state.plans.some(plan => plan.id === candidate))!
    const plan = { id, scenario }
    if (draft) state.plans[0] = plan
    else state.plans.push(plan)
    if (state.chartPlans.length < maxChartPlans && !state.chartPlans.includes(id)) state.chartPlans.push(id)
    added.push(plan)
  }
  if (added.length) state.editing = added[0].id
  return added
}

export function removePlan(state: WorkspaceState, id: number) {
  if (state.plans.length === 1) return
  state.plans = state.plans.filter(plan => plan.id !== id)
  const fallback = state.plans[0].id
  if (state.editing === id) state.editing = fallback
  if (state.baseline === id) state.baseline = fallback
  state.chartPlans = state.chartPlans.filter(value => value !== id)
}

export function setChartPlan(state: WorkspaceState, id: number, show: boolean) {
  if (!show) state.chartPlans = state.chartPlans.filter(value => value !== id)
  else if (!state.chartPlans.includes(id)) {
    if (state.chartPlans.length >= maxChartPlans) return false
    state.chartPlans.push(id)
  }
  return true
}

export function readWorkspaceState(serialized: string | null): WorkspaceState | null {
  if (!serialized) return null
  try {
    const data: unknown = JSON.parse(serialized)
    if (!data || typeof data !== 'object') return null
    const saved = data as Record<string, unknown>
    if (!Array.isArray(saved.plans)) {
      const a = readScenario(saved.a, true)
      if (!a) return null
      const state = firstWorkspace(a)
      const b = a.operator ? readScenario(saved.b) : null
      if (b) {
        addPlans(state, [b])
        state.editing = saved.editing === 'b' ? 1 : 0
      }
      return state
    }
    const plans: WorkspacePlan[] = []
    for (const entry of saved.plans.slice(0, maxPlans)) {
      if (!entry || !planIds.includes(entry.id) || plans.some(plan => plan.id === entry.id)) continue
      const scenario = readScenario(entry.scenario, plans.length === 0)
      if (!scenario) continue
      plans.push({ id: entry.id, scenario })
      if (!scenario.operator) break
    }
    if (!plans.length) return null
    const ids = plans.map(plan => plan.id)
    const findId = (value: unknown) => ids.find(id => id === value)
    const savedCharts = Array.isArray(saved.chartPlans) ? saved.chartPlans : undefined
    const chartPlans = savedCharts
      ? ids.filter(id => savedCharts.includes(id)).slice(0, maxChartPlans)
      : ids.slice(0, maxChartPlans)
    return { plans, editing: findId(saved.editing) ?? ids[0], baseline: findId(saved.baseline) ?? ids[0], chartPlans }
  } catch {
    return null
  }
}
