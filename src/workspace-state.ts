import { readScenario, type Scenario } from './calculator'
import { hasOutputModel, operators } from './catalog'

export const maxPlans = 10
export const maxChartPlans = 4
const planIds = Array.from({ length: maxPlans }, (_, id) => id)

export type WorkspacePlan = { id: number; scenario: Scenario }
export type WorkspaceState = { plans: WorkspacePlan[]; editing: number; chartPlans: number[] }
type RemovedPlan = {
  plan: WorkspacePlan; index: number; fallback: number
  wasEditing: boolean; chartIndex: number
}

export function planName(state: WorkspaceState, id: number) {
  const index = state.plans.findIndex(plan => plan.id === id)
  return index < 0 ? '方案' : `方案 ${String.fromCharCode(65 + index)}`
}

export function firstWorkspace(scenario: Scenario): WorkspaceState {
  return { plans: [{ id: 0, scenario }], editing: 0, chartPlans: [0] }
}

export function availablePlans(state: WorkspaceState) {
  return maxPlans - state.plans.length + Number(!state.plans[0].scenario.operator)
}

// 同一干员在不同阶级的技能建模情况可能不同，按精锐档分别选择可计算的技能。
export function batchOperatorOptions(operator: string) {
  return Object.entries(operators[operator].tiers).flatMap(([key, [, profile]]) => {
    const tier = Number(key)
    const skills = profile.skillOptions.filter(skill => hasOutputModel(operator, skill.id, tier))
    const skill = skills.find(skill => skill.id === profile.defaultSkill) ?? skills[0]
    return skill ? [{ operator, tier, skill }] : []
  })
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

export function removePlan(state: WorkspaceState, id: number): RemovedPlan | undefined {
  if (state.plans.length === 1) return
  const index = state.plans.findIndex(plan => plan.id === id)
  if (index < 0) return
  const [plan] = state.plans.splice(index, 1)
  const fallback = state.plans[0].id
  const wasEditing = state.editing === id
  const chartIndex = state.chartPlans.indexOf(id)
  if (wasEditing) state.editing = fallback
  state.chartPlans = state.chartPlans.filter(value => value !== id)
  return { plan, index, fallback, wasEditing, chartIndex }
}

export function restorePlan(state: WorkspaceState, { plan, index, fallback, wasEditing, chartIndex }: RemovedPlan) {
  if (state.plans.length >= maxPlans || state.plans.some(item => item.id === plan.id)) return false
  state.plans.splice(index, 0, plan)
  if (wasEditing && state.editing === fallback) state.editing = plan.id
  if (chartIndex >= 0 && state.chartPlans.length < maxChartPlans) state.chartPlans.splice(chartIndex, 0, plan.id)
  return true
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
    return { plans, editing: findId(saved.editing) ?? ids[0], chartPlans }
  } catch {
    return null
  }
}
