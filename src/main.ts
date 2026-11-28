import './style.css'
import {
  arcaneEnabled, bossFps, calculate, clamp, example, hasArcane, hasBond, numberFields,
  profile, readScenario, selectedSkill, selectOperator, slotCount, sourceLinks, unavailable, updateProfile,
  type Result, type Scenario,
} from './calculator'
import { bonds, bosses, catalog, equipment, modeledSkills, modeledStrategy, modules, operators, strategies } from './catalog'
import { mountChart } from './chart'

type NumericKey = keyof typeof numberFields
type BooleanKey = 'agileOn' | 'arcaneOn' | 'arcaneMember' | 'owned' | 'trackHp'
type State = { a: Scenario; b: Scenario | null; editing: 'a' | 'b' }

const initialState = (): State => ({ a: example(), b: null, editing: 'a' })

function restoreState(): State {
  try {
    const encoded = new URLSearchParams(location.hash.slice(1)).get('s')
    if (!encoded) return initialState()
    const parsed = JSON.parse(atob(encoded))
    if (parsed.v !== 1) return initialState()
    const a = readScenario(parsed.a)
    const b = readScenario(parsed.b)
    return a ? { a, b, editing: b && parsed.editing === 'b' ? 'b' : 'a' } : initialState()
  } catch {
    return initialState()
  }
}

let state = restoreState()
let noticeTimer: ReturnType<typeof setTimeout> | undefined
const current = () => state.editing === 'b' && state.b ? state.b : state.a
const integer = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 0 })
const number = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 })
const dps = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const signed = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2, signDisplay: 'exceptZero' })

const paths = {
  mark: '<path d="M10 10H6a4 4 0 1 1 4-4v4Zm4 0V6a4 4 0 1 1 4 4h-4ZM10 14v4a4 4 0 1 1-4-4h4Zm4 0h4a4 4 0 1 1-4 4v-4Z"/>',
  more: '<circle cx="4" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="20" cy="12" r="1" />',
  folder: '<path d="M3 6h6l2 2h10v12H3z"/><path d="M3 10h18"/>',
}
function icon(name: keyof typeof paths) {
  return `<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</svg>`
}

const app = document.querySelector<HTMLDivElement>('#app')!
app.innerHTML = `
  <header class="site-header">
    <div class="heading"><a class="brand" href="./">${icon('mark')}卫戍伤害实验室</a><h1>伤害计算</h1></div>
    <button class="round-button" data-action="more" aria-label="更多操作" aria-haspopup="dialog">${icon('more')}</button>
  </header>
  <main id="workbench" class="page">
    <div class="toolbar"><div id="scenario-tabs"></div><button id="compare-button" data-action="compare"></button></div>
    <div class="workbench">
      <section class="configuration" aria-label="作战配置">
        <div id="form-controls"></div>
      </section>
      <section class="output" aria-labelledby="result-title">
        <h2 id="result-title">${icon('folder')}理论输出</h2>
        <div class="summary" id="summary" aria-live="polite"></div>
        <section class="result-section trend" aria-labelledby="trend-title">
          <div class="subheading"><h3 id="trend-title">累计伤害</h3><div id="legend"></div></div>
          <div class="chart">
            <canvas id="damage-chart" role="img" aria-label="技能窗口内的累计伤害趋势"></canvas>
            <span class="chart-tooltip" id="chart-tooltip" aria-hidden="true" hidden></span>
          </div>
        </section>
        <details class="result-section breakdown">
          <summary>伤害明细<span id="damage-caption"></span><i class="chevron"></i></summary>
          <div id="damage-rows"></div>
          <p class="result-note" id="result-note"></p>
        </details>
      </section>
    </div>
  </main>
  <div class="mobile-result"><span><i class="dot"></i><strong id="mobile-dps"></strong> DPS</span><button data-action="result">查看结果 ↓</button></div>
  <dialog class="dialog" id="more-dialog" aria-labelledby="more-title">
    <div class="dialog-body"><div class="dialog-header"><h2 id="more-title">更多操作</h2><button class="close-button" data-action="close" aria-label="关闭">×</button></div>
      <div class="action-list"><button data-action="examples">载入示例</button><button data-action="reference">赛季资料</button><button data-action="share">复制配置链接</button><button data-action="rules">计算说明与来源</button></div>
    </div>
  </dialog>
  <dialog class="dialog" id="operator-dialog" aria-labelledby="picker-title">
    <div class="dialog-body">
      <div class="dialog-header"><h2 id="picker-title"></h2><button class="close-button" type="button" data-action="close" aria-label="关闭">×</button></div>
      <label class="field picker-search"><span>搜索名称或简称</span><input id="operator-search" type="search" autocomplete="off" /></label>
      <label class="field picker-filter" id="picker-filter"><span id="picker-filter-label"></span><select id="picker-group"></select></label>
      <div id="operator-list" class="operator-list"></div>
    </div>
  </dialog>
  <dialog class="dialog" id="rules-dialog" aria-labelledby="rules-title">
    <div class="dialog-body">
      <div class="dialog-header"><h2 id="rules-title">计算说明</h2><button class="close-button" type="button" data-action="close" aria-label="关闭">×</button></div>
      <dl class="rules">
        <dt>伤害窗口</dt><dd>本页按 20 帧/秒的固定节奏估算出手间隔。霍尔海雅一轮计九发，维什戴尔过载命中数可设定。弹体在各轮出手时统一结算。</dd>
        <dt>目标血量</dt><dd>默认固定目标血量。开启「随伤害推进血量」后逐段扣血，胄会按血量应用减伤。DPS 用完整技能窗口作分母。其他领袖采用面板防抗。</dd>
        <dt>计算范围</dt><dd>已接入大丑一技能、维什戴尔二技能和霍尔海雅二技能。已建模的装备、盟约与策略会参与结算，选择待建模项时可查看资料。伤害按干员当前面板、已选模组和单目标命中假设计入。</dd>
        <dt>参考资料 · ${catalog.version.clientVersion}</dt><dd class="source-list">${sourceLinks.map(([label, href]) => `<a href="${href}" target="_blank" rel="noopener noreferrer">${label}</a>`).join('')}</dd>
      </dl>
    </div>
  </dialog>
  <dialog class="dialog" id="share-dialog" aria-labelledby="share-title">
    <div class="dialog-body">
      <div class="dialog-header"><h2 id="share-title">分享配置</h2><button class="close-button" type="button" data-action="close" aria-label="关闭">×</button></div>
      <label class="field"><span>配置链接</span><textarea id="share-value" readonly rows="3"></textarea></label>
    </div>
  </dialog>
  <div class="notice" id="notice" role="status" hidden></div>
`

function element<T extends HTMLElement = HTMLElement>(id: string): T {
  return document.getElementById(id) as T
}

const renderChart = mountChart(element<HTMLCanvasElement>('damage-chart'), element('chart-tooltip'))
type Choice = [string, string]

function escape(value: string) {
  return value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!)
}

function selectField(key: string, label: string, value: string, choices: Choice[]) {
  return `<label class="field"><span>${label}</span><select data-select="${key}">${choices.map(([id, name]) =>
    `<option value="${escape(id)}"${id === value ? ' selected' : ''}>${escape(name)}</option>`).join('')}</select></label>`
}

function pickerField(key: string, label: string, value: string) {
  return `<button class="picker-trigger" type="button" data-action="choose" data-key="${key}" aria-haspopup="dialog">
    ${icon('folder')}${label}<span>${escape(value)}</span><i class="chevron"></i></button>`
}

function numberInput(key: NumericKey, value: number, label: string, suffix = '', step = 1) {
  const [min, max] = numberFields[key]
  return `<label class="number-input"><input type="number" data-number="${key}" min="${min}" max="${max}" step="${step}" value="${value}" aria-label="${label}" />${suffix ? `<span>${suffix}</span>` : ''}</label>`
}

function switchField(key: BooleanKey, checked: boolean, label: string) {
  return `<label class="switch"><input type="checkbox" data-toggle="${key}" aria-label="${label}"${checked ? ' checked' : ''} /><span aria-hidden="true"></span></label>`
}

function renderControls() {
  const scenario = current()
  const op = operators[scenario.operator]
  const stats = profile(scenario)
  const skill = selectedSkill(scenario)
  const boss = bosses[scenario.boss]
  const currentModule = modules[scenario.moduleId]?.phases[stats.moduleLevel]
  const slots = slotCount(scenario)
  const controls = element('form-controls')
  const openGroups = Array.from(controls.querySelectorAll('details[open]'), group => group.id)
  element('scenario-tabs').innerHTML = state.b
    ? `<div class="segments small" aria-label="正在编辑的方案">
        <button type="button" data-action="scenario-a" aria-pressed="${state.editing === 'a'}">方案 A</button>
        <button type="button" data-action="scenario-b" aria-pressed="${state.editing === 'b'}">方案 B</button>
      </div>` : '<span class="current-plan">方案 A</span>'
  element('compare-button').innerHTML = state.b ? '结束对比' : '<span aria-hidden="true">＋</span> 对比方案'
  controls.innerHTML = `
    <section class="form-group">
      ${pickerField('operator', '干员', op.name)}
      <div class="state-row">
        <div class="segments" aria-label="干员状态">
          <button type="button" data-action="normal" aria-pressed="${!scenario.elite}">初始</button>
          <button type="button" data-action="elite" aria-pressed="${scenario.elite}">精锐</button>
        </div>
        <span>${catalog.roman[scenario.tier]} 阶 · ${op.source}</span>
      </div>
      <div class="training">${['精零', '精一', '精二'][stats.phase]} Lv.${stats.level} · 基础攻击 ${stats.attack} · 攻击间隔 ${stats.interval} 秒</div>
      <div class="target-meta"><span>生命 <b>${integer.format(stats.hp)}</b></span><span>防御 <b>${stats.defense}</b></span><span>法抗 <b>${stats.resistance}</b></span></div>
      ${stats.bondIds.length ? `<div class="training">固有盟约 · ${stats.bondIds.map(id => bonds[id]?.name).filter(Boolean).map(escape).join(' / ')}</div>` : ''}
      ${Object.keys(op.tiers).length > 1 ? selectField('tier', '自选阶级', String(scenario.tier),
        Object.keys(op.tiers).map(tier => [tier, `${catalog.roman[Number(tier)]} 阶`])) : ''}
      ${selectField('skill', '技能', scenario.skill, stats.skillOptions.length ? stats.skillOptions.map(item =>
        [item.id, `${item.code} · ${item.name} · ${item.level} 级${modeledSkills.has(item.id) ? '' : ' · 待建模'}`]) : [['', '无可用技能']])}
      ${stats.moduleIds.length ? selectField('module', `模组 · ${stats.moduleLevel} 级`, scenario.moduleId,
        [['', '未装备'], ...stats.moduleIds.map((id): Choice => [id, modules[id].name])]) : ''}
      ${skill || stats.trait || stats.talents.length || currentModule ? `<details class="config-detail" id="profile-detail">
        <summary>技能与特质<i class="chevron"></i></summary>
        ${skill ? `<p>${escape(skill.description)}</p><p class="training">${skill.duration > 0 ? `持续 ${skill.duration} 秒 · ` : ''}初始技力 ${skill.initSp ?? '—'} · 消耗技力 ${skill.spCost ?? '—'}</p>` : ''}
        ${stats.trait ? `<p>${escape(stats.trait)}</p>` : ''}
        ${stats.talents.map(talent => `<p><strong>${escape(talent.name)}</strong> · ${escape(talent.description)}</p>`).join('')}
        ${currentModule?.effects.map(effect => `<p>${escape(effect)}</p>`).join('') ?? ''}
      </details>` : ''}
    </section>
    <section class="form-group">
      ${pickerField('boss', '目标', boss.mode ? `${boss.label} · ${boss.mode}` : boss.label)}
      <div class="target-meta"><span>防御 <b>${integer.format(boss.defense)}</b></span><span>法抗 <b>${boss.resistance}</b></span><span>最大生命 <b>${boss.hp > 0 ? integer.format(boss.hp) : '—'}</b></span></div>
    </section>
    <section class="form-group covenant-group">
      <div class="subheading"><h3>${icon('folder')}盟约</h3></div>
      <div class="covenant"><div><strong>灵巧</strong><span id="agile-status"></span></div>${numberInput('agile', scenario.agile, '灵巧层数', '层')}${switchField('agileOn', scenario.agileOn, '灵巧覆盖')}</div>
      <div class="covenant"><div><strong>奥术</strong><span id="arcane-status"></span></div>${numberInput('arcane', scenario.arcane, '奥术层数', '层')}${switchField('arcaneOn', scenario.arcaneOn, '奥术已激活')}</div>
      ${hasBond(scenario, 'preciShip') ? `<div class="covenant"><div><strong>精准</strong><span>按在场人数激活</span></div>${numberInput('precise', scenario.precise, '精准层数', '层')}${numberInput('preciseCount', scenario.preciseCount, '在场精准干员', '人')}</div>` : ''}
    </section>
    <details class="gear-group" id="gear">
      <summary>${icon('folder')}装备<span>${Array.from({ length: slots }, (_, i) => scenario.gear[i]).filter(id => id && id !== 'none').length} / ${slots} 件</span><i class="chevron"></i></summary>
      <div class="gear-grid">
        ${Array.from({ length: slots }, (_, i) => pickerField(`gear-${i}`, `装备栏 ${i + 1}`, equipment[scenario.gear[i] ?? 'none'].label)).join('')}
      </div>
    </details>
    <details id="advanced" class="advanced">
      <summary>${icon('folder')}进阶参数<i class="chevron" aria-hidden="true"></i></summary>
      <div class="advanced-body">
        <div class="advanced-grid">
          <div class="field"><span>Boss 起始血量</span>${numberInput('hp', scenario.hp, 'Boss 起始血量', '%', 0.1)}</div>
          <div class="field"><span>与目标的距离</span>${numberInput('distance', scenario.distance, '与目标的距离', '格', 0.1)}</div>
          <div class="field"><span>额外攻速</span>${numberInput('extraSpeed', scenario.extraSpeed, '额外攻速')}</div>
          ${skill?.id === 'skchr_wisdel_2' ? `<div class="field"><span>过载每轮命中</span>${numberInput('overloadHits', scenario.overloadHits, '过载每轮命中', '发')}</div>` : ''}
          <div class="field"><span>在场奥术干员</span>${numberInput('arcaneCount', scenario.arcaneCount, '在场奥术干员', '人')}</div>
        </div>
        <div class="setting-line"><span>随伤害推进血量</span>${switchField('trackHp', scenario.trackHp, '随伤害推进血量')}</div>
        <div class="setting-line"><span>本局已有奥术归属</span>${switchField('arcaneMember', scenario.arcaneMember, '本局已有奥术归属')}</div>
        <div class="setting-line"><span>自持有加攻 10%</span>${switchField('owned', scenario.owned, '自持有加攻 10%')}</div>
        ${pickerField('strategy', '策略', strategies[scenario.strategy]?.name ?? '未选择')}
        ${scenario.strategy === modeledStrategy ? `<div class="field"><span>在场精锐干员</span>${numberInput('eliteCount', scenario.eliteCount, '在场精锐干员', '人')}</div>` : ''}
      </div>
    </details>
  `
  for (const id of openGroups) {
    const group = document.getElementById(id)
    if (group instanceof HTMLDetailsElement) group.open = true
  }
}

function metric(label: string, value: string, unit = '') {
  return `<div><span>${label}</span><strong>${value}${unit ? ` <small>${unit}</small>` : ''}</strong></div>`
}

function comparison(a: Result, b: Result) {
  const change = b.dps - a.dps
  const percent = a.dps > 0 ? `（${signed.format(change / a.dps * 100)}%）` : ''
  return `<div class="comparison">
    <div class="comparison-head"><span>方案差值 · B − A</span><strong class="${change < 0 ? 'decrease' : 'increase'}">${signed.format(change)} DPS ${percent}</strong></div>
    <div class="comparison-values"><span>方案 A <b>${dps.format(a.dps)}</b></span><span>方案 B <b>${dps.format(b.dps)}</b></span><span>出手 ${signed.format(b.shots - a.shots)} 次</span></div>
  </div>`
}

function renderResult() {
  const scenario = current()
  const a = calculate(state.a)
  const b = state.b ? calculate(state.b) : null
  const result = state.editing === 'b' ? b : a
  const op = operators[scenario.operator]
  const skill = selectedSkill(scenario)
  const boss = bosses[scenario.boss]
  element('agile-status').textContent = scenario.agileOn ? '攻速加成生效' : '已关闭'
  element('arcane-status').textContent = arcaneEnabled(scenario) ? '奥术附伤已生效'
    : hasArcane(scenario) ? '盟约未激活' : '需奥术归属'
  element('mobile-dps').textContent = result ? dps.format(result.dps) : '—'
  const trend = element('trend-title').closest<HTMLElement>('section')!
  const breakdown = element('damage-caption').closest('details')!
  trend.hidden = breakdown.hidden = result === null
  const context = `${escape(op.name)} · ${escape(skill?.name ?? '无可用技能')} <span>→</span> ${escape(boss.label)}`
  if (!result) {
    const reasons = unavailable(scenario).join('、')
    element('summary').innerHTML = `<p class="dps-value">— <small>DPS</small></p><p class="result-context">${context}</p>
      <p class="result-note">${escape(reasons)}的伤害机制待建模。</p>`
    element('legend').textContent = ''
    renderChart([])
    element('damage-caption').textContent = '待建模'
    element('damage-rows').innerHTML = '<p class="empty">当前配置暂无伤害明细。</p>'
    element('result-note').textContent = ''
    return
  }
  const comparing = a !== null && b !== null
  element('summary').innerHTML = `
    <p class="dps-value" id="dps-value">${dps.format(result.dps)} <small>DPS</small></p>
    <p class="result-context">${context}</p>
    <div class="metrics">
      ${metric('技能总伤', integer.format(result.total))}
      ${metric('出手次数', integer.format(result.shots), '次')}
      ${metric('出手间隔', `${result.frames} 帧`, `${(result.frames / bossFps).toFixed(2)}s`)}
    </div>
    ${comparing ? comparison(a, b) : ''}
  `
  element('legend').innerHTML = comparing ? '<span class="legend-item"><i></i>方案 A</span><span class="legend-item alt"><i></i>方案 B</span>' : `<span>${result.window} 秒</span>`
  renderChart(comparing ? [a, b] : [result])
  element('damage-caption').textContent = `${result.window} 秒 · ${bossFps} 逻辑帧/秒`
  element('damage-rows').innerHTML = result.rows.length ? `<table aria-label="伤害明细">
    <thead><tr><th scope="col">来源</th><th scope="col">类型</th><th scope="col">命中段数</th><th scope="col">伤害合计</th></tr></thead>
    <tbody>${result.rows.map(row => `<tr><th scope="row">${row.label}</th><td>${row.type}</td><td>${integer.format(row.hits)}</td><td>${number.format(row.total)}</td></tr>`).join('')}</tbody>
  </table>` : '<p class="empty">这个窗口没有计入伤害。</p>'
  const next = result.nextSpeed === null ? '当前已达模型最快档' : `下个出手档还差 ${number.format(result.nextSpeed - result.speed)} 攻速`
  element('result-note').textContent = `局内攻速 ${number.format(result.speed)} · ${next}${result.phaseReduction ? ' · 已计入低血量减伤' : ''}`
}

function refresh() {
  renderControls()
  renderResult()
}

const operatorDialog = element<HTMLDialogElement>('operator-dialog')
const search = element<HTMLInputElement>('operator-search')
const pickerGroup = element<HTMLSelectElement>('picker-group')
const byName = new Intl.Collator('zh-CN')
const operatorIds = Object.keys(operators).sort((a, b) => byName.compare(operators[a].name, operators[b].name))
const enemyIds = Object.keys(bosses).filter(id => bosses[id].kind === 'enemy')
let pickerKey = ''
type PickerRow = { id: string; name: string; description?: string; keyword?: string; tag?: string }

function pickerRows(): PickerRow[] {
  if (pickerKey === 'operator' || pickerKey === 'examples') {
    const ids = pickerKey === 'examples' ? ['acrbot', 'wisdel', 'heyak'] : operatorIds
    return ids.map(id => {
      const actor = operators[id]
      return { id, name: actor.name, keyword: actor.alias, description: `${catalog.roman[actor.defaultTier]} 阶 · ${actor.source}` }
    })
  }
  if (pickerKey === 'boss') {
    const ids = pickerGroup.value === 'enemy' ? enemyIds : catalog.targetGroups[pickerGroup.value]?.targets ?? []
    return ['trainingDummy', ...ids].map(id => {
      const target = bosses[id]
      return { id, name: target.label, description: `防御 ${target.defense} · 法抗 ${target.resistance}` }
    })
  }
  if (pickerKey === 'strategy') {
    return [{ id: 'none', name: '未选择' }, ...Object.entries(strategies).map(([id, item]) =>
      ({ id, name: item.name, description: item.description, tag: id === modeledStrategy ? '可计算' : '待建模' }))]
  }
  if (pickerKey === 'reference') {
    switch (pickerGroup.value) {
      case 'bonds': return Object.entries(bonds).map(([id, item]) => ({
        id, name: item.name, description: `激活人数 ${item.count}\n${item.description}`,
      }))
      case 'equipment': return Object.entries(equipment).filter(([id]) => id !== 'none').map(([id, item]) =>
        ({ id, name: item.label, description: item.description }))
      case 'strategy': return catalog.strategies.map((item, index) => ({
        id: String(index), name: item.name, description: item.description,
      }))
      default: return catalog.commands.map((item, index) => ({
        id: String(index), name: item.name, description: item.description,
      }))
    }
  }
  return Object.entries(equipment).filter(([, item]) => ['EQUIP', 'none'].includes(item.kind)).map(([id, item]) => ({
    id, name: item.label, description: item.description, tag: item.modeled ? '' : '待建模',
  }))
}

function renderPicker() {
  const query = search.value.trim().toLowerCase()
  const filtered = pickerRows().filter(row => `${row.name} ${row.keyword ?? ''}`.toLowerCase().includes(query))
  element('operator-list').innerHTML = filtered.map(row => {
    const name = escape(row.name)
    const info = row.description ? `<small>${escape(row.description)}</small>` : ''
    return pickerKey === 'reference'
      ? `<div class="operator-option reference-item"><span><strong>${name}</strong>${info}</span></div>`
      : `<button type="button" class="operator-option" data-action="pick" data-id="${escape(row.id)}"><span><strong>${name}</strong>${info}</span><span>${row.tag ?? ''}</span></button>`
  }).join('') || '<p class="empty">没有匹配的记录。</p>'
}

function openPicker(key: string) {
  pickerKey = key
  const title = { examples: '载入示例', operator: '选择干员', boss: '选择目标', strategy: '选择策略', reference: '赛季资料' }
  element('picker-title').textContent = title[key as keyof typeof title] ?? '选择装备'
  search.value = ''
  const filter = element('picker-filter')
  filter.hidden = key !== 'boss' && key !== 'reference'
  if (!filter.hidden) {
    const choices: Choice[] = key === 'reference'
      ? [['bonds', '盟约'], ['equipment', '装备与法术'], ['strategy', '策略'], ['commands', '策略指令']]
      : [...Object.entries(catalog.targetGroups).map(([id, group]): Choice => [id, group.name]), ['enemy', '普通与精英敌人']]
    const target = bosses[current().boss]
    const currentGroup = key === 'reference' ? 'bonds' : target.kind === 'enemy' ? 'enemy'
      : current().boss.split(':')[0] === 'trainingDummy' ? 'mode_multi_abyss' : current().boss.split(':')[0]
    element('picker-filter-label').textContent = key === 'boss' ? '难度或目标类型' : '资料分类'
    pickerGroup.innerHTML = choices.map(([id, name]) => `<option value="${escape(id)}"${id === currentGroup ? ' selected' : ''}>${escape(name)}</option>`).join('')
  }
  renderPicker()
  operatorDialog.showModal()
  search.focus()
}

search.addEventListener('input', renderPicker)
pickerGroup.addEventListener('change', renderPicker)
search.addEventListener('keydown', event => {
  if (event.key === 'Enter') {
    event.preventDefault()
    element('operator-list').querySelector<HTMLButtonElement>('button')?.click()
  }
})

function showNotice(value: string) {
  const area = element('notice')
  area.textContent = value
  area.hidden = false
  clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => { area.hidden = true }, 2000)
}

async function share() {
  const url = new URL(location.href)
  url.hash = new URLSearchParams({ s: btoa(JSON.stringify({ v: 1, ...state })) }).toString()
  try {
    await navigator.clipboard.writeText(url.href)
    showNotice('配置链接已复制')
  } catch {
    const field = element<HTMLTextAreaElement>('share-value')
    field.value = url.href
    element<HTMLDialogElement>('share-dialog').showModal()
    field.select()
  }
}

app.addEventListener('click', event => {
  if (!(event.target instanceof Element)) return
  const button = event.target.closest<HTMLButtonElement>('button[data-action]')
  if (!button) return
  const action = button.dataset.action
  if (action === 'close') {
    button.closest('dialog')?.close()
    return
  }
  if (action === 'more') {
    element<HTMLDialogElement>('more-dialog').showModal()
    return
  }
  if (button.closest('#more-dialog')) element<HTMLDialogElement>('more-dialog').close()
  if (action === 'share') {
    void share()
    return
  }
  if (action === 'rules') {
    element<HTMLDialogElement>('rules-dialog').showModal()
    return
  }
  if (action === 'result') {
    element('result-title').scrollIntoView({ block: 'start' })
    return
  }
  if (action === 'examples' || action === 'reference' || action === 'choose') {
    openPicker(action === 'choose' ? button.dataset.key! : action)
    return
  }
  const scenario = current()
  switch (action) {
    case 'compare':
      state = state.b ? { ...state, b: null, editing: 'a' }
        : { ...state, b: structuredClone(state.a), editing: 'b' }
      break
    case 'scenario-a': state.editing = 'a'; break
    case 'scenario-b': state.editing = 'b'; break
    case 'normal':
    case 'elite':
      scenario.elite = action === 'elite'
      updateProfile(scenario, scenario.elite)
      break
    case 'pick': {
      const id = button.dataset.id!
      if (pickerKey === 'examples') {
        if (state.editing === 'b') state.b = example(id)
        else state.a = example(id)
        showNotice('已载入示例')
      } else if (pickerKey === 'operator') selectOperator(scenario, id)
      else if (pickerKey === 'boss') scenario.boss = id
      else if (pickerKey === 'strategy') scenario.strategy = id === 'none' ? '' : id
      else scenario.gear[Number(pickerKey.slice(5))] = id
      operatorDialog.close()
      refresh()
      const focus = pickerKey === 'examples' ? '[data-action="more"]' : `[data-key="${pickerKey}"]`
      app.querySelector<HTMLButtonElement>(focus)?.focus({ preventScroll: true })
      return
    }
    default: return
  }
  refresh()
  if (action === 'scenario-a' || action === 'scenario-b' || action === 'normal' || action === 'elite') {
    app.querySelector<HTMLButtonElement>(`[data-action="${action}"]`)?.focus()
  }
})

app.addEventListener('input', event => {
  const input = event.target
  if (!(input instanceof HTMLInputElement) || !input.dataset.number || !Number.isFinite(input.valueAsNumber)) return
  const key = input.dataset.number as NumericKey
  const [min, max] = numberFields[key]
  const value = clamp(input.valueAsNumber, min, max)
  current()[key] = key === 'distance' || key === 'hp' ? value : Math.round(value)
  renderResult()
})

app.addEventListener('change', event => {
  const input = event.target
  const scenario = current()
  if (input instanceof HTMLSelectElement && input.dataset.select) {
    const key = input.dataset.select
    if (key === 'tier') scenario.tier = Number(input.value)
    else if (key === 'skill') scenario.skill = input.value
    else scenario.moduleId = input.value
    updateProfile(scenario)
    refresh()
    app.querySelector<HTMLSelectElement>(`[data-select="${key}"]`)?.focus({ preventScroll: true })
  }
  if (input instanceof HTMLInputElement && input.dataset.toggle) {
    const key = input.dataset.toggle as BooleanKey
    scenario[key] = input.checked
    renderResult()
  }
  if (input instanceof HTMLInputElement && input.dataset.number) {
    const key = input.dataset.number as NumericKey
    if (key !== 'distance' && key !== 'hp') scenario[key] = Math.round(scenario[key])
    input.value = String(scenario[key])
    renderResult()
  }
})

window.addEventListener('hashchange', () => {
  if (new URLSearchParams(location.hash.slice(1)).has('s')) {
    state = restoreState()
    refresh()
  }
})

refresh()
