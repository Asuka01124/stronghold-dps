import { build } from 'rolldown'
import { resolve } from 'node:path'
const json = resolve('src/data/season.json')
await build({
  input: './probe.tmp.ts', platform: 'node', logLevel: 'silent',
  plugins: [{
    name: 'url',
    resolveId: id => id.endsWith('season.json?url') ? '\0season-url' : null,
    load: id => id === '\0season-url' ? `export default ${JSON.stringify(json)}` : null,
  }],
  output: { file: './probe.out.mjs', format: 'esm', codeSplitting: false },
})
