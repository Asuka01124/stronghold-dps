import './style.css'
import {
  bossFps, bosses, calculate, clamp, equipment, example, hasArcane, numberFields,
  operators, readScenario, slotCount, sourceLinks,
  type BossId, type EquipmentId, type OperatorId, type Result, type Scenario,
} from './calculator'
import { mountChart } from './chart'

type NumericKey = keyof typeof numberFields
type BooleanKey = 'agileOn' | 'arcaneOn' | 'arcaneMember' | 'owned' | 'module' | 'command' | 'trackHp'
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
let gearOpen = false
let advancedOpen = false
let noticeTimer: ReturnType<typeof setTimeout> | undefined
let pickerMode: 'switch' | 'example' = 'switch'
const current = () => state.editing === 'b' && state.b ? state.b : state.a
const integer = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 0 })
const number = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 })
const dps = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const signed = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2, signDisplay: 'exceptZero' })

const paths = {
  mark: '<path d="M10 10H6a4 4 0 1 1 4-4v4Zm4 0V6a4 4 0 1 1 4 4h-4ZM10 14v4a4 4 0 1 1-4-4h4Zm4 0h4a4 4 0 1 1-4 4v-4Z"/>',
  more: '<circle cx="4" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="20" cy="12" r="1" />',
  user: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20v-2a7 6 0 0 1 14 0v2"/>',
  target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>',
  layers: '<path d="m3 8 9-5 9 5-9 5-9-5Zm0 5 9 5 9-5m-18 4 9 5 9-5"/>',
  gear: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8 10h8m-8 4h5"/>',
  sliders: '<path d="M3 7h6m4 0h8M3 17h11m4 0h3"/><circle cx="11" cy="7" r="2"/><circle cx="16" cy="17" r="2"/>',
}
function icon(name: keyof typeof paths) {
  return `<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</svg>`
}

const app = document.querySelector<HTMLDivElement>('#app')!
app.innerHTML = `
  <header class="site-header">
    <a class="brand" href="./">${icon('mark')}卫戍伤害实验室</a>
    <button class="round-button" data-action="more" aria-label="更多操作" aria-haspopup="dialog">${icon('more')}</button>
  </header>
  <main id="workbench" class="page">
    <header class="page-heading"><h1>伤害计算</h1></header>
    <div class="toolbar"><div id="scenario-tabs"></div><button id="compare-button" data-action="compare"></button></div>
    <div class="workbench">
      <section class="configuration" aria-label="作战配置">
        <div id="form-controls"></div>
      </section>
      <section class="output" aria-labelledby="result-title">
        <h2 id="result-title"><span class="dot"></span>理论 DPS</h2>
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
      <div class="action-list"><button data-action="examples">载入示例</button><button data-action="share">复制配置链接</button><button data-action="rules">计算说明与来源</button></div>
    </div>
  </dialog>
  <dialog class="dialog" id="operator-dialog" aria-labelledby="picker-title">
    <div class="dialog-body">
      <div class="dialog-header"><h2 id="picker-title">选择干员</h2><button class="close-button" type="button" data-action="close" aria-label="关闭">×</button></div>
      <label class="field picker-search"><span>搜索干员</span><input id="operator-search" type="search" placeholder="名称或简称，例如大丑" autocomplete="off" /></label>
      <div id="operator-list" class="operator-list"></div>
    </div>
  </dialog>
  <dialog class="dialog" id="rules-dialog" aria-labelledby="rules-title">
    <div class="dialog-body">
      <div class="dialog-header"><h2 id="rules-title">计算说明</h2><button class="close-button" type="button" data-action="close" aria-label="关闭">×</button></div>
      <dl class="rules">
        <dt>伤害窗口</dt><dd>按领袖轮 20 逻辑帧、理论间隔就近取整，用固定节奏估算出手。表中的累计伤害按简化命中时序绘制。</dd>
        <dt>目标血量</dt><dd>默认按所选起始血量的阶段计算完整一轮。打开「随伤害推进血量」会逐段扣血、应用胄的阶段减伤，并在归零时停止统计。DPS 始终使用完整技能窗口作分母。</dd>
        <dt>本版效果范围</dt><dd>支持两位样例干员与所列配置。灵巧按已覆盖计算，奥术按基础附伤计算。维什戴尔的过载命中数由你指定，余震并入当次出手。残影爆炸、实际前摇与弹道、额外减抗、掉帧和吞伤均待验证。</dd>
        <dt>参考资料 · 11 月 16 日热修</dt><dd class="source-list">${sourceLinks.map(([label, href]) => `<a href="${href}" target="_blank" rel="noopener noreferrer">${label}</a>`).join('')}</dd>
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
const select = (key: string, value: string, entries: [string, string][], label: string) => `
  <span class="select-wrap"><select data-select="${key}" aria-label="${label}">
    ${entries.map(([id, text]) => `<option value="${id}"${id === value ? ' selected' : ''}>${text}</option>`).join('')}
  </select></span>`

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
  const boss = bosses[scenario.boss]
  const slots = slotCount(scenario)
  element('scenario-tabs').innerHTML = state.b
    ? `<div class="segments small" aria-label="正在编辑的方案">
        <button type="button" data-action="scenario-a" aria-pressed="${state.editing === 'a'}">方案 A</button>
        <button type="button" data-action="scenario-b" aria-pressed="${state.editing === 'b'}">方案 B</button>
      </div>` : '<span class="current-plan">方案 A</span>'
  element('compare-button').innerHTML = state.b ? '结束对比' : '<span aria-hidden="true">＋</span> 对比方案'
  const gearOptions = Object.entries(equipment).map(([id, item]): [string, string] => [id, item.name])
  element('form-controls').innerHTML = `
    <section class="form-group">
      <div class="subheading"><h3>${icon('user')}干员</h3></div>
      <div class="two-up">
        <div class="field"><button class="field-button" type="button" data-action="operator" aria-label="选择干员，当前 ${op.name}">${op.name}<i class="chevron" aria-hidden="true"></i></button></div>
        <div class="field"><div class="field-static"><strong>${op.code}</strong> ${op.skill}</div></div>
      </div>
      <div class="state-row">
        <div class="segments" aria-label="干员状态">
          <button type="button" data-action="normal" aria-pressed="${!scenario.elite}">初始</button>
          <button type="button" data-action="elite" aria-pressed="${scenario.elite}">精锐</button>
        </div>
        <span>精二 Lv.${scenario.elite ? '60' : '1'} <i></i> 技能 ${scenario.elite ? '7' : '4'} 级</span>
      </div>
    </section>
    <section class="form-group">
      <div class="subheading"><h3>${icon('target')}目标</h3></div>
      ${select('boss', scenario.boss, Object.entries(bosses).map(([id, b]) => [id, b.name + (id === 'armorCore' ? ' · 隐秘核心' : '')]), '选择 Boss')}
      <div class="target-meta"><span>防御 <b>${integer.format(boss.defense)}</b></span><span>法抗 <b>${boss.resistance}</b></span><span>最大生命 <b>${boss.hp > 0 ? integer.format(boss.hp) : '—'}</b></span></div>
    </section>
    <section class="form-group covenant-group">
      <div class="subheading"><h3>${icon('layers')}盟约</h3></div>
      <div class="covenant"><div><strong>灵巧</strong><span id="agile-status"></span></div>${numberInput('agile', scenario.agile, '灵巧层数', '层')}${switchField('agileOn', scenario.agileOn, '灵巧覆盖')}</div>
      <div class="covenant"><div><strong>奥术</strong><span id="arcane-status"></span></div>${numberInput('arcane', scenario.arcane, '奥术层数', '层')}${switchField('arcaneOn', scenario.arcaneOn, '奥术已激活')}</div>
    </section>
    <details class="gear-group" id="gear"${gearOpen ? ' open' : ''}>
      <summary>${icon('gear')}装备<span>${Array.from({ length: slots }, (_, i) => scenario.gear[i]).filter(id => id && id !== 'none').length} / ${slots} 件</span><i class="chevron"></i></summary>
      <div class="gear-grid">
        ${Array.from({ length: slots }, (_, i) => select(`gear-${i}`, scenario.gear[i] ?? 'none', gearOptions, `装备栏 ${i + 1}`)).join('')}
      </div>
    </details>
    <details id="advanced" class="advanced"${advancedOpen ? ' open' : ''}>
      <summary>${icon('sliders')}进阶参数<i class="chevron" aria-hidden="true"></i></summary>
      <div class="advanced-body">
        <div class="advanced-grid">
          <div class="field"><span>Boss 起始血量</span>${numberInput('hp', scenario.hp, 'Boss 起始血量', '%', 0.1)}</div>
          <div class="field"><span>与目标的距离</span>${numberInput('distance', scenario.distance, '与目标的距离', '格', 0.1)}</div>
          <div class="field"><span>额外攻速</span>${numberInput('extraSpeed', scenario.extraSpeed, '额外攻速')}</div>
          ${scenario.operator === 'wisdel' ? `<div class="field"><span>过载每轮命中</span>${numberInput('overloadHits', scenario.overloadHits, '过载每轮命中', '发')}</div>` : ''}
        </div>
        <div class="setting-line"><span>随伤害推进血量</span>${switchField('trackHp', scenario.trackHp, '随伤害推进血量')}</div>
        <div class="setting-line"><span>本局已有奥术归属</span>${switchField('arcaneMember', scenario.arcaneMember, '本局已有奥术归属')}</div>
        <div class="setting-line"><span>自持有加攻 10%</span>${switchField('owned', scenario.owned, '自持有加攻 10%')}</div>
        ${scenario.operator === 'wisdel' && scenario.elite ? `<div class="setting-line"><span>模组「祖宗发射器」1 级</span>${switchField('module', scenario.module, '祖宗发射器 1 级')}</div>` : ''}
        <div class="setting-line"><span>策略「统御号令」</span>${switchField('command', scenario.command, '统御号令')}</div>
        ${scenario.command ? `<div class="field"><span>在场精锐干员</span>${numberInput('eliteCount', scenario.eliteCount, '在场精锐干员', '人')}</div>` : ''}
      </div>
    </details>
  `
  const gear = element<HTMLDetailsElement>('gear')
  gear.addEventListener('toggle', () => { gearOpen = gear.open })
  const advanced = element<HTMLDetailsElement>('advanced')
  advanced.addEventListener('toggle', () => { advancedOpen = advanced.open })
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
  const result = state.editing === 'b' && b ? b : a
  const op = operators[scenario.operator]
  const boss = bosses[scenario.boss]
  element('agile-status').textContent = scenario.agileOn ? '攻速加成生效' : '已关闭'
  element('arcane-status').textContent = result.arcaneActive ? '奥术附伤已生效'
    : hasArcane(scenario) ? '盟约未激活' : '需奥术归属'
  element('mobile-dps').textContent = dps.format(result.dps)
  element('summary').innerHTML = `
    <p class="dps-value" id="dps-value">${dps.format(result.dps)}</p>
    <p class="result-context">${op.name} · ${op.skill} <span>→</span> ${boss.name}${scenario.boss === 'armorCore' ? ' · 隐秘核心' : ''}</p>
    <div class="metrics">
      ${metric('技能总伤', integer.format(result.total))}
      ${metric('出手次数', integer.format(result.shots), '次')}
      ${metric('出手间隔', `${result.frames} 帧`, `${(result.frames / bossFps).toFixed(2)}s`)}
    </div>
    ${b ? comparison(a, b) : ''}
  `
  element('legend').innerHTML = b ? '<span class="legend-item"><i></i>方案 A</span><span class="legend-item alt"><i></i>方案 B</span>' : `<span>${result.window} 秒</span>`
  renderChart(b ? [a, b] : [result])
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

const operatorIds = Object.keys(operators) as OperatorId[]
const operatorDialog = element<HTMLDialogElement>('operator-dialog')
const search = element<HTMLInputElement>('operator-search')

function renderPicker() {
  const query = search.value.trim().toLowerCase()
  const filtered = operatorIds.filter(id => {
    const op = operators[id]
    return `${op.name} ${op.alias} ${op.skill}`.toLowerCase().includes(query)
  })
  element('operator-list').innerHTML = filtered.map(id => {
    const op = operators[id]
    return `<button type="button" class="operator-option" data-action="pick-operator" data-id="${id}"><span><strong>${op.name}</strong><small>${op.code} · ${op.skill}</small></span><span>${pickerMode === 'example' ? '载入' : current().operator === id ? '当前' : '选择'}</span></button>`
  }).join('') || '<p class="empty">没有匹配的干员。</p>'
}

function openPicker(mode: typeof pickerMode) {
  pickerMode = mode
  element('picker-title').textContent = mode === 'example' ? '载入示例' : '选择干员'
  search.value = ''
  renderPicker()
  operatorDialog.showModal()
  search.focus()
}

search.addEventListener('input', renderPicker)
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
  if (action === 'operator' || action === 'examples') {
    openPicker(action === 'examples' ? 'example' : 'switch')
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
    case 'normal': scenario.elite = false; break
    case 'elite': scenario.elite = true; break
    case 'pick-operator': {
      const id = button.dataset.id as OperatorId
      if (!Object.hasOwn(operators, id)) return
      if (pickerMode === 'example') {
        if (state.editing === 'b') state.b = example(id)
        else state.a = example(id)
        showNotice('已载入示例')
      } else if (scenario.operator !== id) {
        scenario.operator = id
        scenario.arcaneMember = false
        scenario.module = id === 'wisdel'
      }
      operatorDialog.close()
      refresh()
      element('form-controls').querySelector<HTMLButtonElement>('[data-action="operator"]')?.focus()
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
    if (input.dataset.select === 'boss') scenario.boss = input.value as BossId
    else scenario.gear[Number(input.dataset.select.split('-')[1])] = input.value as EquipmentId
    const key = input.dataset.select
    refresh()
    app.querySelector<HTMLSelectElement>(`[data-select="${key}"]`)?.focus()
  }
  if (input instanceof HTMLInputElement && input.dataset.toggle) {
    const key = input.dataset.toggle as BooleanKey
    scenario[key] = input.checked
    if (key === 'command' || key === 'arcaneMember') {
      refresh()
      app.querySelector<HTMLInputElement>(`[data-toggle="${key}"]`)?.focus()
    } else renderResult()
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
