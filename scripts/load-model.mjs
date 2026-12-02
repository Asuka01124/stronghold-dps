import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createContext, SourceTextModule, SyntheticModule } from 'node:vm'
import ts from 'typescript'

const source = new URL('../src/', import.meta.url)
const season = JSON.parse(readFileSync(new URL('data/season.json', source), 'utf8'))

export function loadModel(...names) {
  return load(season, names)
}

export function loadModelWithTargetOverrides(overrides, ...names) {
  const targets = { ...season.targets }
  for (const [id, fields] of Object.entries(overrides)) targets[id] = { ...targets[id], ...fields }
  return load({ ...season, targets }, names)
}

async function load(data, names) {
  const context = createContext({
    fetch: async () => ({ ok: true, json: async () => data }), TextEncoder, TextDecoder,
  })
  const catalogUrl = new SyntheticModule(['default'], function () {
    this.setExport('default', 'season.json')
  }, { context })
  const modules = new Map()
  const load = url => {
    const identifier = url.href
    if (!modules.has(identifier)) {
      const filename = fileURLToPath(url)
      const { outputText } = ts.transpileModule(readFileSync(url, 'utf8'), {
        fileName: filename, compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
      })
      modules.set(identifier, new SourceTextModule(outputText, { identifier, context }))
    }
    return modules.get(identifier)
  }

  const exports = {}
  for (const name of names) {
    const module = load(new URL(`${name}.ts`, source))
    if (module.status === 'unlinked') {
      await module.link((specifier, importer) => specifier === './data/season.json?url'
        ? catalogUrl : load(new URL(`${specifier}.ts`, importer.identifier)))
    }
    if (module.status === 'linked') await module.evaluate()
    exports[name] = module.namespace
  }
  return exports
}
