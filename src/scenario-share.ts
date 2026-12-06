import { readScenario, type Scenario } from './calculator'
import { decodeScenarioPayload, encodeScenarioPayload } from './scenario-payload'

export function writeScenarioCode(scenario: Scenario) {
  return encodeScenarioPayload(scenario)
}

export function readScenarioCode(value: string) {
  try {
    return readScenario(decodeScenarioPayload(value.replace(/\s/g, '')))
  } catch {
    return null
  }
}
