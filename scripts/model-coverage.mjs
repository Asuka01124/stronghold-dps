import { loadModel } from './load-model.mjs'

const { catalog: runtime } = await loadModel('catalog')
const { encounterTargets, encounterLevels } = runtime.catalog
const stages = Object.entries(encounterLevels).map(([id, level]) => ({
  id, hasMap: Boolean(level.map), branchIds: Object.keys(level.branches),
  bossTargets: Object.entries(encounterTargets).filter(([, target]) => target.level === id).map(([target]) => target),
}))
const summary = {
  '领袖配置': { '刷怪回放': Object.keys(encounterTargets).length },
  '关卡模板': { '刷怪回放': stages.length, '地形': stages.filter(stage => stage.hasMap).length },
  '条件分支': { '手动触发': stages.reduce((sum, stage) => sum + stage.branchIds.length, 0) },
}

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ dataVersion: runtime.catalog.version, summary, stages }, null, 2))
} else {
  console.log("赛季数据修订 " + runtime.catalog.version.revision)
  console.table(summary)
}
