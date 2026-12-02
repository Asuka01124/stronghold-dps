import './style.css'
import {
  bondNumberFields, bossFps, calculate, clamp, defaultBond, example, numberFields,
  profile, selectedSkill, selectOperator, slotCount, sourceLinks, unavailable, updateProfile,
  type BondSetting, type Result, type Scenario,
} from './calculator'
import { bonds, bosses, carrionStrategy, catalog, equipment, modeledBonds, modeledSkills, modeledStrategies, modules, operators, strategies, type BondTiers } from './catalog'
import { mountChart } from './chart'
import { mountHoverTooltips } from './tooltip'
import { readScenarioCode, writeScenarioCode } from './scenario-share'
import { mountScreenshotImport } from './screenshot-import'
import { defaultSupportAttack, isSupportId, supportAttackRange, supports } from './support'

type State = { a: Scenario; b: Scenario | null; editing: 'a' | 'b' }

function restoreState(): State | null {
  const code = new URLSearchParams(location.hash.slice(1)).get('s')
  const scenario = code ? readScenarioCode(code) : null
  return scenario ? { a: scenario, b: null, editing: 'a' } : null
}

let state: State = restoreState() ?? { a: example(), b: null, editing: 'a' }
let noticeTimer: ReturnType<typeof setTimeout> | undefined
const bondErrorTimers = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>()
const current = () => state.editing === 'b' && state.b ? state.b : state.a
const integer = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 0 })
const number = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 })
const dps = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const signed = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2, signDisplay: 'exceptZero' })

const paths = {
  mark: '<path d="M10 10H6a4 4 0 1 1 4-4v4Zm4 0V6a4 4 0 1 1 4 4h-4ZM10 14v4a4 4 0 1 1-4-4h4Zm4 0h4a4 4 0 1 1-4 4v-4Z"/>',
  folder: '<path d="M3 6h6l2 2h10v12H3z"/><path d="M3 10h18"/>',
  search: '<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 4 4"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>',
  link: '<path d="M10 13a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7l-1.7 1.7m.4 4.6a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7l1.7-1.7"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  clipboard: '<rect x="8" y="3" width="8" height="4" rx="1"/><path d="M16 5h3v15H5V5h3m1 7h6m-6 4h6"/>',
  arrowRight: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
}
function icon(name: keyof typeof paths) {
  return `<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</svg>`
}

const app = document.querySelector<HTMLDivElement>('#app')!
app.innerHTML = `
  <header class="site-header">
    <h1 class="heading"><a class="brand" href="./">${icon('mark')}卫戍伤害实验室</a></h1>
    <div class="header-actions" role="group" aria-label="页眉操作">
      ${inlinePicker('examples', '示例', '载入示例', 'header-action')}
      ${inlinePicker('reference', '赛季资料', '赛季资料', 'header-action')}
      <button id="share-toggle" class="header-action" type="button" data-action="share" aria-expanded="false" aria-controls="share-panel">分享与导入</button>
      <div id="share-panel" class="share-panel header-detail" role="region" aria-labelledby="share-toggle" hidden inert>
        <div class="share-row share-copy-actions" role="group" aria-labelledby="share-copy-title">
          <span id="share-copy-title">方案分享</span>
          <button class="share-icon-button" type="button" data-action="copy-scenario-link" aria-label="复制链接" data-tooltip="复制链接">${icon('link')}</button>
          <button class="share-icon-button" type="button" data-action="copy-scenario-code" aria-label="复制方案码" data-tooltip="复制方案码">${icon('copy')}</button>
        </div>
        <label id="share-fallback" class="field" hidden>
          <span id="share-fallback-label"></span><textarea id="share-value" readonly rows="3"></textarea>
        </label>
        <form class="share-import" id="import-form">
          <label>
            ${icon('clipboard')}
            <input id="import-code" type="text" placeholder="粘贴方案码" aria-label="导入方案码" aria-describedby="import-error"
              autocomplete="off" spellcheck="false" autocapitalize="off">
          </label>
          <button class="share-import-submit" id="import-submit" type="submit" disabled>导入${icon('arrowRight')}</button>
        </form>
        <p class="share-error" id="import-error" role="status"></p>
        <div class="share-preview" id="import-preview" hidden>
          <p id="import-summary" aria-live="polite"></p>
          <div class="share-row">
            <button class="share-button" type="button" data-action="import-current">载入当前方案</button>
            <button class="share-button" id="import-compare" type="button" data-action="import-compare">作为对比方案</button>
          </div>
        </div>
        <div class="share-row share-scan">
          <button class="share-scan-button" type="button" id="screenshot-import-button" aria-haspopup="dialog">
            <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg>
            从战绩截图识别<span class="share-scan-hint">拖入图片或 Ctrl + V</span>
          </button>
        </div>
      </div>
      <button id="rules-toggle" class="header-action" type="button" data-action="rules" aria-expanded="false" aria-controls="rules-panel">计算说明与来源</button>
      <dl id="rules-panel" class="rules header-detail" hidden>
        <dt>伤害窗口</dt><dd>本页按 ${bossFps} 逻辑帧/秒估算出手和命中。火山每轮对单个目标计一发，霍尔海雅二技能每轮九发，默认同帧结算。</dd>
        <dt>维什戴尔</dt><dd>一技能统计 30 秒内的普攻和技力充满后的强化攻击，二技能统计 25 秒内命中的伤害，三技能打完六发并计入末发余震。首轮按一个理论出手间隔起算。一、三技能的主弹按出手即命中，二技能主弹在发射后 0.10 秒命中。结果统计本体伤害，概率触发的残影爆炸按期望结算。</dd>
        <dt>塔露拉 · 日冕重烈</dt><dd>开场和过载开始时各立即生成一波簇火，随后按固定节奏生成。同波首发按完整倍率，后续每发按 15% 倍率。默认每波一发命中、飞行 0 帧，从零怒火和零灼燃损伤起算。</dd>
        <dt>判决、归于宁静与黄昏</dt><dd>艾丽妮和锏的斩击、轰击时间按固定动画和段间隔估算。判决按目标的浮空状态和重量结算防御穿透。黄昏从满血启动算至余烬结束，生命变化按技能自身流失结算。Y 模组的法术脆弱取决于目标是否被史尔特尔阻挡。</dd>
        <dt>裂潮、无声的嘲笑与熔核巨影</dt><dd>裂潮和无声的嘲笑按单次释放的动画窗口估算。无声的嘲笑对被阻挡的目标斩击三段，其他情况两段。熔核巨影按全程攻击当前一个目标计算。</dd>
        <dt>目标血量</dt><dd>默认固定目标血量。逐段扣血的方案中，胄按当前血量应用减伤。DPS 用完整计算窗口作分母。其他领袖采用面板防抗。</dd>
        <dt>计算范围</dt><dd>已接入大丑一技能、维什戴尔三个技能、霍尔海雅二技能、艾雅法拉和塔露拉三技能，以及艾丽妮、史尔特尔和锏的二、三技能。伤害按当前面板、已选模组和盟约结算。精准狙击镜按全部触发计算。莱塔尼亚只计本体加攻。</dd>
        <dt>食腐之蝶</dt><dd>按主输出开技能时已经获得的层数计算，加攻覆盖整个计算窗口。</dd>
        <dt>辅助干员</dt><dd>按赛季精锐技能结算。默认辅助与主输出同时开技能，站位满足生效条件。鼓舞按主输出取攻击力时的技能覆盖结算，易伤按命中时的覆盖结算。铃兰和坚守的通用脆弱取较高值，只影响物理和法术伤害。</dd>
        <dt>参考资料 · ${catalog.version.clientVersion}</dt><dd class="source-list">${sourceLinks.map(([label, href]) => `<a href="${href}" target="_blank" rel="noopener noreferrer">${label}</a>`).join('')}</dd>
      </dl>
    </div>
  </header>
  <main id="workbench" class="page">
    <div class="toolbar"><div id="scenario-tabs"></div><button id="compare-button" data-action="compare"></button></div>
    <div class="workbench">
      <section class="configuration" aria-label="作战配置">
        <div id="form-controls"></div>
      </section>
      <section class="output" aria-labelledby="result-title">
        <h2 id="result-title">${icon('folder')}理论输出</h2>
        <div id="result-content">
          <div class="summary" id="summary" aria-live="polite"></div>
          <div class="result-charts" id="result-charts">
            <section class="result-section" aria-labelledby="trend-title">
              <div class="subheading"><h3 id="trend-title">累计伤害</h3><div class="chart-legend" id="legend"></div></div>
              <div class="chart">
                <canvas id="damage-chart" role="img" aria-label="计算窗口内的累计伤害趋势" aria-describedby="chart-keyboard" tabindex="0"></canvas>
                <span class="tooltip chart-tooltip" id="chart-tooltip" aria-hidden="true" hidden></span>
                <span class="chart-accessible" id="chart-reading" role="status"></span>
              </div>
            </section>
            <section class="result-section" aria-labelledby="dps-trend-title">
              <div class="subheading">
                <h3 id="dps-trend-title">DPS 变化</h3>
                <div class="chart-legend"><span>最近 1 秒 · 平滑</span><div class="chart-legend" id="dps-legend" hidden></div></div>
              </div>
              <div class="chart">
                <canvas id="dps-chart" role="img" aria-label="最近一秒的 DPS 随时间变化（已平滑）" aria-describedby="chart-keyboard" tabindex="0"></canvas>
                <span class="tooltip chart-tooltip" id="dps-chart-tooltip" aria-hidden="true" hidden></span>
                <span class="chart-accessible" id="dps-chart-reading" role="status"></span>
              </div>
            </section>
          </div>
          <span id="chart-keyboard" hidden>用左右方向键查看各时点数值。</span>
          <details class="result-section breakdown">
            <summary><span class="section-heading-label">伤害明细<span id="damage-caption"></span></span><i class="chevron" aria-hidden="true"></i></summary>
            <div id="damage-rows"></div>
            <p class="result-note" id="result-note"></p>
          </details>
        </div>
      </section>
    </div>
  </main>
  <div class="mobile-result"><span><i class="dot"></i><strong id="mobile-dps"></strong> DPS</span><button data-action="result">查看结果 ↓</button></div>
  <div class="notice" id="notice" role="status" hidden></div>
  <div class="tooltip hover-tooltip" id="hover-tooltip" role="tooltip" hidden></div>
`

function element<T extends HTMLElement = HTMLElement>(id: string): T {
  return document.getElementById(id) as T
}

const renderDamageChart = mountChart(element<HTMLCanvasElement>('damage-chart'), element('chart-tooltip'), element('chart-reading'), 'damage')
const renderDpsChart = mountChart(element<HTMLCanvasElement>('dps-chart'), element('dps-chart-tooltip'), element('dps-chart-reading'), 'dps')
mountHoverTooltips(app, element('hover-tooltip'))
const resultContent = element('result-content')
const allowMotion = matchMedia('(prefers-reduced-motion: no-preference)')
let resultAnimation: Animation | undefined
allowMotion.addEventListener('change', () => resultAnimation?.cancel())
type FieldChoice = { id: string; name: string; code?: string; detail?: string }

function escape(value: string) {
  return value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!)
}

function fieldChoiceText({ name, code, detail }: FieldChoice) {
  return `<span class="field-choice">
    ${code ? `<span class="field-choice-meta">${escape(code)}</span>` : ''}
    <span class="field-choice-name">${escape(name)}</span>
    ${detail ? `<span class="field-choice-meta field-choice-detail">${escape(detail)}</span>` : ''}
  </span>`
}

type PickerFilter = 'target-group' | 'reference-group'

function isPickerFilter(key: string): key is PickerFilter {
  return key === 'target-group' || key === 'reference-group'
}

function selectField(key: string, label: string, value: string, choices: FieldChoice[]) {
  const chosen = choices.find(item => item.id === value) ?? choices[0] ?? { id: '', name: '未选择' }
  const menuId = `field-options-${key}`
  const filter = isPickerFilter(key)
  const name = filter ? `aria-label="${escape(label)}"` : `aria-labelledby="field-label-${key}"`
  return `<div class="field field-select${filter ? '' : ' field-select--borderless'}">
    ${filter ? '' : `<span id="field-label-${key}">${escape(label)}</span>`}
    <div class="field-select-control">
      <button class="field-select-trigger" type="button" data-action="field-select" data-select-field="${key}" role="combobox"
        ${name} aria-controls="${menuId}" aria-expanded="false" aria-haspopup="listbox"${key === 'skill' && !value ? ' disabled' : ''}>
        ${fieldChoiceText(chosen)}<i class="chevron" aria-hidden="true"></i>
      </button>
      <div class="field-select-options" id="${menuId}" role="listbox" ${name} hidden inert>
        ${filter ? `<div class="field-select-menu-heading" aria-hidden="true">${escape(label)}</div>` : ''}
        ${choices.map((item, index) => `<div class="field-select-option" id="${menuId}-${index}" role="option" aria-selected="${item.id === value}" data-field-option="${escape(item.id)}">
          ${fieldChoiceText(item)}<span class="field-select-check" aria-hidden="true">${item.id === value ? '✓' : ''}</span>
        </div>`).join('')}
      </div>
    </div>
  </div>`
}

function isPlainPicker(key: string) {
  return key === 'operator' || key === 'boss' || key === 'support' || key.startsWith('gear-')
}

function pickerScrollButton(label: string) {
  return `<button class="picker-scroll-next" type="button" data-action="picker-scroll-next" aria-label="查看更多${label}" hidden><i class="chevron" aria-hidden="true"></i></button>`
}

function inlinePicker(key: string, label: string, content: string, className = 'picker-trigger') {
  const headerAction = className === 'header-action'
  const plain = isPlainPicker(key)
  const gear = key.startsWith('gear-')
  const filter = key === 'boss' || key === 'reference'
  const searchInPanel = headerAction || gear
  const placeholder = key === 'operator' ? '搜索名称或简称' : gear || key === 'support' ? '搜索' + label : '搜索'
  const searchInput = `<input type="search" data-picker-search aria-label="搜索${label}" placeholder="${placeholder}" aria-controls="picker-${key}" autocomplete="off" hidden />`
  const search = plain ? `<label class="picker-search">${icon('search')}${searchInput}</label>` : searchInput
  const list = `<div class="picker-list" data-picker-list role="group" aria-label="${label}列表"></div>`
  return `<div class="inline-picker${plain ? ' inline-picker--plain' : ''}">
    <div class="picker-heading">
      <button class="${className}" type="button" data-action="choose" data-key="${key}" aria-expanded="false" aria-controls="picker-${key}">${content}${headerAction ? '' : '<i class="chevron" aria-hidden="true"></i>'}</button>
      ${searchInPanel ? '' : search}
    </div>
    <div id="picker-${key}" class="picker-panel${gear ? ' gear-popover' : ''}" data-picker-panel hidden>
      ${searchInPanel ? search : ''}
      ${filter ? `<div class="picker-list-heading"><span>${key === 'reference' ? '资料列表' : label + '列表'}</span><div data-picker-filter></div></div>` : ''}
      ${plain && !gear ? `<div class="picker-list-frame">${list}${pickerScrollButton(label)}</div>` : list}
    </div>
  </div>`
}

const sectionHighlight = '<svg class="section-highlight" aria-hidden="true"><rect width="100%" height="100%" rx="7" fill="#f5f5f5" shape-rendering="crispEdges"/></svg>'

function sectionHeading(label: string, value = '', summaryId?: string) {
  const selection = summaryId ? ` id="${summaryId}" class="section-selection"` : ''
  const detail = value || summaryId ? `<span${selection}>${escape(value)}</span>` : ''
  return `${icon('folder')}<span class="section-heading-label">${escape(label)}${detail}</span>${sectionHighlight}`
}

function pickerField(key: string, label: string, value: string) {
  if (!key.startsWith('gear-')) return inlinePicker(key, label, sectionHeading(label, value), 'picker-trigger section-trigger')
  const detail = value ? `<span>${escape(value)}</span>` : ''
  return inlinePicker(key, label, `<span class="gear-slot-name">${escape(label)}</span>${detail}`)
}

function bondInput(id: string, key: keyof BondSetting, value: number) {
  const [min, max] = bondNumberFields[key]
  const isStack = key === 'stacks'
  const label = `${bonds[id]?.name ?? '盟约'}${isStack ? `层数（上限 ${max} 层）` : '在场人数'}`
  const description = isStack ? ` aria-describedby="bond-error-${id}"` : ''
  return `<label class="bond-control bond-value bond-value--${key}">
    <input type="number" data-bond="${id}" data-bond-field="${key}" min="${min}" max="${max}" step="1" value="${value}" aria-label="${escape(label)}"${description} />
    <span>${isStack ? `/ ${max} 层` : '人'}</span>
  </label>`
}

const bondIds = [...modeledBonds.keys(), ...Object.keys(bonds).filter(id => !modeledBonds.has(id))]
const bondParameterIds = [...modeledBonds.keys()].filter(id => !modeledBonds.get(id)?.toggle)

const strategyIds = [...modeledStrategies, ...Object.keys(strategies).filter(id => !modeledStrategies.has(id))]

function selectionTag(kind: 'bond' | 'strategy', id: string, { name, description }: { name: string; description: string }, selected: boolean, modeled: boolean) {
  const toggle = kind === 'bond' ? modeledBonds.get(id)?.toggle : undefined
  const title = escape(modeled ? toggle?.tooltip ?? description : `待建模\n${description}`)
  const style = modeled ? 'selection-tag' : 'selection-tag selection-tag--pending'
  if (kind === 'bond' && !modeled) {
    return `<span class="${style}" tabindex="0" data-tooltip="${title}">${escape(name)}</span>`
  }
  const controls = kind === 'bond' && !toggle ? ` aria-controls="bond-parameter-${id}"` : ''
  return `<button class="${style}" type="button" data-action="${kind}-toggle" data-id="${id}"
    aria-pressed="${selected}"${controls} data-tooltip="${title}"><span class="selection-tag-mark" aria-hidden="true"></span>${escape(name)}</button>`
}

function bondTierCount(id: string, count: number, tiers: BondTiers) {
  return count >= tiers.enhancedCount ? tiers.enhancedCount : bonds[id].count
}

function bondTierPicker(id: string, count: number, tiers: BondTiers) {
  const selected = bondTierCount(id, count, tiers)
  const options = [
    { value: bonds[id].count, label: tiers.basicLabel },
    { value: tiers.enhancedCount, label: tiers.enhancedLabel },
  ]
  return `<div class="bond-controls" role="radiogroup" aria-label="${escape(bonds[id].name)}档位">
    ${options.map(({ value, label }) => `<label class="bond-tier">
      <input type="radio" name="bond-tier-${id}" id="bond-tier-${id}-${value}" data-bond-tier="${id}" value="${value}"${value === selected ? ' checked' : ''} />
      <span class="bond-control"><span class="bond-tier-mark" aria-hidden="true">✓</span>${value} ${label}</span>
    </label>`).join('')}
  </div>`
}

function bondParameters(id: string, setting?: BondSetting) {
  const values = setting ?? defaultBond(id)
  const model = modeledBonds.get(id)!
  const hasStacks = model.stacks !== undefined
  const fields = model.tiers ? bondTierPicker(id, values.count, model.tiers) : `<div class="bond-controls">
    ${hasStacks ? bondInput(id, 'stacks', values.stacks) : ''}
    ${bondInput(id, 'count', values.count)}
  </div>
  ${hasStacks ? `<p id="bond-error-${id}" class="bond-error" role="status"></p>` : ''}`
  return `<div class="bond-parameter" id="bond-parameter-${id}"${setting ? '' : ' hidden'}>
    <span class="bond-name">${escape(bonds[id].name)}</span>
    ${fields}
  </div>`
}

function operatorPhase(elite: boolean) {
  return `<div class="segments" aria-label="干员状态">
    <button type="button" data-action="normal" aria-pressed="${!elite}">初始</button>
    <button type="button" data-action="elite" aria-pressed="${elite}">精锐</button>
  </div>`
}

function renderControls() {
  const scenario = current()
  const op = operators[scenario.operator]
  const stats = profile(scenario)
  const bondNames = stats.bondIds.map(id => bonds[id]?.name).filter(Boolean).join(' / ')
  const boss = bosses[scenario.boss]
  const slots = slotCount(scenario)
  const equipped = scenario.gear.slice(0, slots).filter(id => id && id !== 'none').length
  const support = scenario.support ? supports[scenario.support] : undefined
  const controls = element('form-controls')
  const bondsOpen = controls.querySelector<HTMLDetailsElement>('#bond-group')?.open ?? true
  const openGroups = Array.from(controls.querySelectorAll('details[open]'), group => group.id)
  const strategyScroll = controls.querySelector('#strategy-tags')?.scrollTop ?? 0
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
        ${operatorPhase(scenario.elite)}
        <span class="state-meta">
          <span>${catalog.roman[scenario.tier]} 阶 · ${op.source}</span>
          ${bondNames ? `<span>${escape(bondNames)}</span>` : ''}
        </span>
      </div>
      ${Object.keys(op.tiers).length > 1 ? selectField('tier', '自选阶级', String(scenario.tier),
        Object.keys(op.tiers).map(tier => ({ id: tier, name: `${catalog.roman[Number(tier)]} 阶` }))) : ''}
      ${selectField('skill', '技能', scenario.skill, stats.skillOptions.length ? stats.skillOptions.map(item => ({
        id: item.id, name: item.name, code: item.code,
        detail: `${item.level} 级${modeledSkills.has(item.id) ? '' : ' · 待建模'}`,
      })) : [{ id: '', name: '无可用技能' }])}
      ${stats.moduleIds.length ? selectField('module', '模组', scenario.moduleId,
        [...stats.moduleIds.map(id => ({ id, name: modules[id].name, detail: `${stats.moduleLevel} 级` })), { id: '', name: '未装备' }]) : ''}
    </section>
    <section class="form-group">
      ${pickerField('boss', '目标', boss.label)}
      <div class="target-meta">
        <span>防御 <b>${integer.format(boss.defense)}</b></span>
        <span class="target-stat-tip" tabindex="0" data-tooltip="降低受到的法术伤害。">法抗 <b>${boss.resistance}</b>${icon('info')}</span>
        <span>最大生命 <b>${boss.hp > 0 ? integer.format(boss.hp) : '—'}</b></span>
      </div>
    </section>
    <details id="bond-group"${bondsOpen ? ' open' : ''}>
      <summary class="section-trigger">${sectionHeading('盟约', '', 'bond-selection-summary')}<i class="chevron" aria-hidden="true"></i></summary>
      <div class="bond-body">
        <div class="selection-tags" role="group" aria-label="盟约列表">
          ${bondIds.map(id => selectionTag('bond', id, bonds[id], Boolean(scenario.bondSettings[id]), modeledBonds.has(id))).join('')}
        </div>
        <section class="bond-parameters" id="bond-parameters" aria-labelledby="bond-parameters-title">
          <h4 id="bond-parameters-title">可改参数</h4>
          <div class="bond-parameter-list">
            ${bondParameterIds.map(id => bondParameters(id, scenario.bondSettings[id])).join('')}
          </div>
        </section>
      </div>
    </details>
    <details class="gear-group" id="gear">
      <summary class="section-trigger">${sectionHeading('装备', `${equipped} / ${slots} 件`)}<i class="chevron"></i></summary>
      <div class="gear-grid">
        ${Array.from({ length: slots }, (_, i) => pickerField(`gear-${i}`, `装备栏 ${i + 1}`, equipment[scenario.gear[i] ?? 'none'].label)).join('')}
      </div>
    </details>
    <details id="strategy-group">
      <summary class="section-trigger">${sectionHeading('策略', strategies[scenario.strategy]?.name, 'strategy-selection-summary')}<i class="chevron" aria-hidden="true"></i></summary>
      <div class="picker-list-frame strategy-list-frame">
        <div class="selection-tags picker-list" id="strategy-tags" role="group" aria-label="策略列表" tabindex="0">
          ${strategyIds.map(id => selectionTag('strategy', id, strategies[id], scenario.strategy === id, modeledStrategies.has(id))).join('')}
        </div>
        ${pickerScrollButton('策略')}
      </div>
      <div class="effect-parameter" id="carrion-parameters" hidden>
        <label for="carrion-stacks">开技能时已叠层数</label>
        <span class="carrion-stack-input">
          <input id="carrion-stacks" type="number" min="${numberFields.carrionStacks[0]}" max="${numberFields.carrionStacks[1]}"
            step="1" value="${scenario.carrionStacks}" inputmode="numeric" />
          <span aria-hidden="true">层</span>
        </span>
        <output id="carrion-attack" for="carrion-stacks"></output>
      </div>
    </details>
    <section class="form-group">
      ${pickerField('support', '辅助干员', support ? `${support.name} · ${support.skill.code} ${support.skill.name}` : '')}
      ${support?.effect === 'inspiration' ? `<label class="effect-parameter">
        <span>魔王战斗攻击力</span>
        <input type="number" data-support-attack min="${supportAttackRange[0]}" max="${supportAttackRange[1]}"
          step="1" value="${scenario.supportAttack ?? defaultSupportAttack}" inputmode="numeric" />
      </label>` : ''}
    </section>
  `
  for (const id of openGroups) {
    const group = document.getElementById(id)
    if (group instanceof HTMLDetailsElement) group.open = true
  }
  if (openGroups.includes('strategy-group')) {
    const list = element('strategy-tags')
    list.scrollTop = strategyScroll
    updatePickerScrollHint(list)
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

function updateResult() {
  const scenario = current()
  const a = calculate(state.a)
  const b = state.b ? calculate(state.b) : null
  const result = state.editing === 'b' ? b : a
  const skill = selectedSkill(scenario)
  const enabledBonds = [...modeledBonds.keys()].filter(id => scenario.bondSettings[id])
  for (const id of bondParameterIds) {
    const setting = scenario.bondSettings[id]
    element(`bond-parameter-${id}`).hidden = !setting
    const tiers = modeledBonds.get(id)?.tiers
    if (setting && tiers) {
      const count = bondTierCount(id, setting.count, tiers)
      element<HTMLInputElement>(`bond-tier-${id}-${count}`).checked = true
    }
  }
  element('bond-selection-summary').textContent = enabledBonds.map(id => bonds[id].name).join(' · ')
  element('bond-parameters').hidden = !bondParameterIds.some(id => scenario.bondSettings[id])
  const carrionSelected = scenario.strategy === carrionStrategy.id
  element('carrion-parameters').hidden = !carrionSelected
  if (carrionSelected) {
    const bonus = scenario.carrionStacks * carrionStrategy.attackPerStack * 100
    element('carrion-attack').textContent = `攻击力 +${number.format(bonus)}%`
  }
  element('mobile-dps').textContent = result ? dps.format(result.dps) : '—'
  const breakdown = element('damage-caption').closest('details')!
  element('result-charts').hidden = breakdown.hidden = result === null
  if (!result) {
    const reasons = unavailable(scenario).join('、')
    element('summary').innerHTML = `<p class="dps-value">— <small>DPS</small></p>
      <p class="result-note">${escape(reasons)}的伤害机制待建模。</p>`
    element('legend').textContent = ''
    element('dps-legend').hidden = true
    renderDamageChart([])
    renderDpsChart([])
    element('damage-caption').textContent = '待建模'
    element('damage-rows').innerHTML = '<p class="empty">当前配置暂无伤害明细。</p>'
    element('result-note').textContent = ''
    return
  }
  const comparing = a !== null && b !== null
  element('summary').innerHTML = `
    <p class="dps-value" id="dps-value">${dps.format(result.dps)} <small>DPS</small></p>
    <div class="metrics">
      ${metric(skill?.id === 'skchr_wisdel_1' ? '30 秒总伤' : '技能总伤', integer.format(result.total))}
      ${result.waveIntervals ? metric('簇火波次', integer.format(result.shots), '波') : metric('出手次数', integer.format(result.shots), '次')}
      ${result.waveIntervals ? metric('常态 / 过载间隔', result.waveIntervals.map(time => number.format(time)).join(' / '), '秒')
        : result.fixedTiming ? metric('技能时长', number.format(result.window), '秒')
        : metric('出手间隔', `${result.frames} 帧`, `${(result.frames / bossFps).toFixed(2)}s`)}
    </div>
    ${comparing ? comparison(a, b) : ''}
  `
  const legend = comparing ? '<span class="legend-item"><i></i>方案 A</span><span class="legend-item alt"><i></i>方案 B</span>' : ''
  element('legend').innerHTML = legend || `<span>${result.window} 秒</span>`
  element('dps-legend').innerHTML = legend
  element('dps-legend').hidden = !comparing
  const results = comparing ? [a, b] : [result]
  renderDamageChart(results)
  renderDpsChart(results)
  element('damage-caption').textContent = `${result.window} 秒 · ${bossFps} 逻辑帧/秒`
  element('damage-rows').innerHTML = result.rows.length ? `<table aria-label="伤害明细">
    <thead><tr><th scope="col">来源</th><th scope="col">类型</th><th scope="col">命中段数</th><th scope="col">伤害合计</th></tr></thead>
    <tbody>${result.rows.map(row => `<tr><th scope="row">${row.label}</th><td>${row.type}</td><td>${number.format(row.hits)}</td><td>${number.format(row.total)}</td></tr>`).join('')}</tbody>
  </table>` : '<p class="empty">这个窗口没有计入伤害。</p>'
  const next = result.waveIntervals ? '簇火生成间隔固定'
    : result.fixedTiming ? '技能命中节奏固定'
    : result.nextSpeed === null ? '当前已达模型最快档' : `下个出手档还差 ${number.format(result.nextSpeed - result.speed)} 攻速`
  element('result-note').textContent = `局内攻速 ${number.format(result.speed)} · ${next}${result.phaseReduction ? ' · 已计入低血量减伤' : ''}`
}

function renderResult(animate = false) {
  const fromHeight = animate && allowMotion.matches ? resultContent.getBoundingClientRect().height : null
  resultAnimation?.cancel()
  resultAnimation = undefined
  updateResult()
  if (fromHeight === null) return

  const toHeight = resultContent.getBoundingClientRect().height
  const start: Keyframe = { opacity: .58, transform: 'translateY(4px)' }
  const end: Keyframe = { opacity: 1, transform: 'translateY(0)' }
  if (fromHeight !== toHeight) {
    Object.assign(start, { height: `${fromHeight}px`, overflow: 'clip' })
    Object.assign(end, { height: `${toHeight}px`, overflow: 'clip' })
  }
  resultAnimation = resultContent.animate([start, end], { duration: 200, easing: 'cubic-bezier(.22,.8,.32,1)' })
}

function refresh(animateResult = false) {
  const openSections = [...openPickers.values()].filter(({ key }) => isIndependentPicker(key))
    .map(({ key, group, search, list }) => ({ key, group, query: search.value, scrollTop: list.scrollTop }))
  for (const picker of openPickers.values()) closePicker(picker)
  renderControls()
  for (const view of openSections) {
    const button = app.querySelector<HTMLButtonElement>('[data-key="' + view.key + '"]')
    if (button) openPicker(button, view)
  }
  alignSectionHighlights()
  renderResult(animateResult)
}

const byName = new Intl.Collator('zh-CN')
const operatorIds = Object.keys(operators).sort((a, b) => byName.compare(operators[a].name, operators[b].name))
const enemyIds = Object.keys(bosses).filter(id => bosses[id].kind === 'enemy')
const referenceGroups: FieldChoice[] = [
  { id: 'bonds', name: '盟约' }, { id: 'equipment', name: '装备与法术' },
  { id: 'strategy', name: '策略' }, { id: 'commands', name: '策略指令' },
]
const targetGroups: FieldChoice[] = [
  ...Object.entries(catalog.targetGroups).map(([id, group]) => ({ id, name: group.name })),
  { id: 'enemy', name: '普通与精英敌人' },
]
type Picker = {
  key: string; root: HTMLElement; button: HTMLButtonElement; panel: HTMLElement
  search: HTMLInputElement; group: string; list: HTMLElement
}
type PickerView = { group: string; query: string; scrollTop: number }
const openPickers = new Map<string, Picker>()

function isIndependentPicker(key: string) {
  return key === 'support'
}

function pickerContaining(target: Node) {
  for (const picker of openPickers.values()) {
    if (picker.root.contains(target)) return picker
  }
}

function transientPicker() {
  for (const picker of openPickers.values()) {
    if (!isIndependentPicker(picker.key)) return picker
  }
}

type PickerRow = { id: string; name: string; description?: string; keyword?: string; tag?: string }

function operatorRow(id: string) {
  const actor = operators[id]
  return { id, name: actor.name, keyword: actor.alias, description: `${catalog.roman[actor.defaultTier]} 阶 · ${actor.source}` }
}

function pickerRows(key: string, group: string): PickerRow[] {
  if (key === 'operator') return operatorIds.map(operatorRow)
  if (key === 'support') return Object.entries(supports).map(([id, entry]) => {
    const { name, skill, effect, value, keyword } = entry
    const percent = number.format(value * 100) + '%'
    const description = effect === 'arts' ? '受到的法术伤害 +' + percent
      : effect === 'fragility' ? percent + ' 脆弱' : '鼓舞等于魔王攻击力的 ' + percent
    return {
      id, name: `${name} · ${skill.code} ${skill.name}`, keyword,
      description: `${description} · ${skill.duration} 秒`,
    }
  })
  if (key === 'examples') return ['acrbot', 'wisdel', 'heyak', 'chess_char_4_02_a', 'chess_char_6_16_a',
    'chess_char_5_03_a', 'chess_char_6_13_a', 'chess_char_6_14_a'].map(operatorRow)
  if (key === 'boss') {
    const ids = group === 'enemy' ? enemyIds : catalog.targetGroups[group]?.targets ?? []
    return ['trainingDummy', ...ids].map(id => {
      const target = bosses[id]
      return { id, name: target.label, description: `防御 ${target.defense} · 法抗 ${target.resistance}` }
    })
  }
  if (key === 'reference') {
    switch (group) {
      case 'bonds': return Object.entries(bonds).map(([id, item]) => ({
        id, name: item.name, description: `激活人数 ${item.count}\n${item.description}`,
        tag: modeledBonds.has(id) ? '可计算' : '待建模',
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

function updatePickerScrollHint(list: HTMLElement) {
  const scrollNext = list.nextElementSibling
  if (!(scrollNext instanceof HTMLButtonElement) || !scrollNext.matches('.picker-scroll-next')) return
  const atEnd = list.scrollHeight - list.clientHeight - list.scrollTop <= 1
  if (atEnd && scrollNext === document.activeElement) list.querySelector<HTMLButtonElement>('button:last-child')?.focus({ preventScroll: true })
  scrollNext.hidden = atEnd
}

function renderPicker(picker: Picker) {
  const { key, search, group, list } = picker
  const query = search.value.trim().toLowerCase()
  const scenario = current()
  const selection = key === 'operator' ? scenario.operator : key === 'boss' ? scenario.boss
    : key === 'support' ? scenario.support
      : key.startsWith('gear-') ? scenario.gear[Number(key.slice(5))] ?? 'none' : ''
  const reference = key === 'reference'
  const plain = isPlainPicker(key)
  const rows = pickerRows(key, group).filter(row => `${row.name} ${row.keyword ?? ''}`.toLowerCase().includes(query))
  const renderRow = (row: PickerRow) => {
    const description = escape(row.description ?? '')
    const selected = row.id === selection
    const summary = `<span class="picker-row-label"><strong>${escape(row.name)}</strong>${description && !plain ? `<small>${description}</small>` : ''}</span>`
    const tag = row.tag ? `<span class="picker-tag">${escape(row.tag)}</span>` : ''
    if (reference) return `<details class="reference-item"><summary class="picker-row">${summary}${tag}<i class="chevron" aria-hidden="true"></i></summary><p>${description}</p></details>`
    const check = plain && selected ? '<span class="picker-check" aria-hidden="true">✓</span>' : ''
    return `<button type="button" class="picker-row" data-action="pick" data-id="${escape(row.id)}"${selected ? ' aria-current="true"' : ''}${description ? ` data-tooltip="${description}"` : ''}>${summary}${tag}${check}</button>`
  }
  list.innerHTML = rows.map(renderRow).join('') || `<p class="empty" role="status">${key === 'operator' ? '没有匹配的干员' : '没有匹配的记录'}</p>`
  list.scrollTop = 0
  updatePickerScrollHint(list)
}

function closePicker(picker: Picker, restoreFocus = false) {
  const { key, button, panel, search } = picker
  const field = openedFieldSelect()
  if (field && panel.contains(field)) closeFieldSelect(field)
  openPickers.delete(key)
  button.setAttribute('aria-expanded', 'false')
  panel.inert = true
  panel.hidden = search.hidden = true
  if (restoreFocus) button.focus({ preventScroll: true })
}

function renderPickerFilter(picker: Picker) {
  const filter = picker.panel.querySelector('[data-picker-filter]')
  if (!filter) return
  filter.innerHTML = picker.key === 'boss' ? selectField('target-group', '模拟难度', picker.group, targetGroups)
    : selectField('reference-group', '资料分类', picker.group, referenceGroups)
}

function togglePicker(button: HTMLButtonElement) {
  const opened = openPickers.get(button.dataset.key!)
  if (opened) {
    closePicker(opened, true)
    return
  }
  const transient = transientPicker()
  if (transient) closePicker(transient)
  openPicker(button)
}

function openPicker(button: HTMLButtonElement, view?: PickerView) {
  const root = button.closest<HTMLElement>('.inline-picker')!
  if (root.closest('.header-actions')) {
    setHeaderPanel('rules', false)
    setHeaderPanel('share', false)
  }
  const key = button.dataset.key!
  const search = root.querySelector<HTMLInputElement>('[data-picker-search]')!
  const panel = root.querySelector<HTMLElement>('[data-picker-panel]')!
  const list = root.querySelector<HTMLElement>('[data-picker-list]')!
  let group = ''
  if (key === 'reference') group = referenceGroups[0].id
  else if (key === 'boss') {
    const boss = current().boss
    group = bosses[boss].kind === 'enemy' ? 'enemy'
      : boss === 'trainingDummy' ? 'mode_multi_abyss' : boss.split(':')[0]
  }
  const picker = { key, root, button, panel, search, group: view?.group ?? group, list }
  openPickers.set(key, picker)
  renderPickerFilter(picker)
  button.setAttribute('aria-expanded', 'true')
  panel.inert = false
  panel.hidden = search.hidden = false
  search.value = view?.query ?? ''
  renderPicker(picker)
  if (panelIsGear(picker)) placeGearPicker(picker)
  if (view) {
    list.scrollTop = view.scrollTop
    updatePickerScrollHint(list)
  } else search.focus({ preventScroll: true })
}

function showNotice(value: string) {
  const area = element('notice')
  area.textContent = value
  area.hidden = false
  clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => { area.hidden = true }, 2000)
}

function setHeaderPanel(key: 'rules' | 'share', open: boolean, restoreFocus = false) {
  const button = element(`${key}-toggle`)
  button.setAttribute('aria-expanded', String(open))
  const panel = element(`${key}-panel`)
  panel.inert = panel.hidden = !open
  if (restoreFocus) button.focus({ preventScroll: true })
}

function openedFieldSelect() {
  return app.querySelector<HTMLButtonElement>('[data-select-field][aria-expanded="true"]')
}

function fieldMenu(trigger: HTMLButtonElement) {
  return element(trigger.getAttribute('aria-controls')!)
}

function closeFieldSelect(trigger = openedFieldSelect()) {
  if (!trigger) return
  const menu = fieldMenu(trigger)
  trigger.setAttribute('aria-expanded', 'false')
  trigger.removeAttribute('aria-activedescendant')
  menu.inert = menu.hidden = true
}

function popupSpace(trigger: HTMLElement) {
  const bounds = trigger.getBoundingClientRect()
  const footer = app.querySelector<HTMLElement>('.mobile-result')!
  const bottom = footer.offsetHeight ? footer.getBoundingClientRect().top : document.documentElement.clientHeight
  return { above: bounds.top - 12, below: bottom - bounds.bottom - 12 }
}

function placeFieldMenu(trigger: HTMLButtonElement) {
  const menu = fieldMenu(trigger)
  const { above, below } = popupSpace(trigger)
  const heightLimit = isPickerFilter(trigger.dataset.selectField!) ? 204 : 260
  const opensUp = below < Math.min(heightLimit, menu.scrollHeight) && above > below
  menu.toggleAttribute('data-opens-up', opensUp)
  menu.style.maxHeight = `${Math.max(0, Math.min(heightLimit, opensUp ? above : below))}px`
}

function panelIsGear(picker: Picker) {
  return picker.panel.classList.contains('gear-popover')
}

function placeGearPicker({ button, panel, list }: Picker) {
  const { above, below } = popupSpace(button)
  list.style.removeProperty('--gear-list-limit')
  const panelHeight = panel.offsetHeight
  const opensUp = below < panelHeight && above > below
  const searchHeight = panelHeight - list.offsetHeight
  panel.toggleAttribute('data-opens-up', opensUp)
  list.style.setProperty('--gear-list-limit', `${Math.max(0, (opensUp ? above : below) - searchHeight)}px`)
}

function highlightFieldOption(trigger: HTMLButtonElement, option: HTMLElement) {
  const menu = fieldMenu(trigger)
  if (option.hasAttribute('data-highlighted') && trigger.getAttribute('aria-activedescendant') === option.id) return
  menu.querySelector('[data-highlighted]')?.removeAttribute('data-highlighted')
  option.setAttribute('data-highlighted', '')
  trigger.setAttribute('aria-activedescendant', option.id)
  const top = option.offsetTop
  const bottom = top + option.offsetHeight
  if (top < menu.scrollTop) menu.scrollTop = top
  else if (bottom > menu.scrollTop + menu.clientHeight) menu.scrollTop = bottom - menu.clientHeight
}

function toggleFieldSelect(trigger: HTMLButtonElement) {
  if (openedFieldSelect() === trigger) {
    closeFieldSelect(trigger)
    return
  }
  closeFieldSelect()
  const transient = transientPicker()
  if (transient && !transient.panel.contains(trigger)) closePicker(transient)
  trigger.focus({ preventScroll: true })
  const menu = fieldMenu(trigger)
  trigger.setAttribute('aria-expanded', 'true')
  menu.hidden = menu.inert = false
  placeFieldMenu(trigger)
  const selected = menu.querySelector<HTMLElement>('[aria-selected="true"]') ?? menu.querySelector<HTMLElement>('[role="option"]')
  if (selected) highlightFieldOption(trigger, selected)
}

function chooseFieldOption(trigger: HTMLButtonElement, option: HTMLElement) {
  closeFieldSelect(trigger)
  trigger.focus({ preventScroll: true })
  const key = trigger.dataset.selectField!
  const value = option.dataset.fieldOption!
  if (option.getAttribute('aria-selected') === 'true') return
  if (isPickerFilter(key)) {
    const picker = pickerContaining(trigger)
    if (!picker) return
    picker.group = value
    renderPickerFilter(picker)
    renderPicker(picker)
    picker.panel.querySelector<HTMLElement>(`[data-select-field="${key}"]`)?.focus({ preventScroll: true })
    return
  }
  const scenario = current()
  if (key === 'tier') scenario.tier = Number(value)
  else if (key === 'skill') scenario.skill = value
  else scenario.moduleId = value
  updateProfile(scenario)
  refresh()
  app.querySelector<HTMLButtonElement>(`[data-select-field="${key}"]`)?.focus({ preventScroll: true })
}

function handleFieldSelectKey(event: KeyboardEvent, trigger: HTMLButtonElement) {
  const open = trigger.getAttribute('aria-expanded') === 'true'
  const key = event.key
  if (open && (key === 'Tab' || key === 'Escape')) {
    closeFieldSelect(trigger)
    if (key === 'Escape') event.preventDefault()
    return true
  }
  if (open && (key === 'Enter' || key === ' ')) {
    event.preventDefault()
    const selected = fieldMenu(trigger).querySelector<HTMLElement>('[data-highlighted]')
    if (selected) chooseFieldOption(trigger, selected)
    return true
  }
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(key)) return false
  event.preventDefault()
  if (!open) {
    toggleFieldSelect(trigger)
    if (key === 'ArrowDown' || key === 'ArrowUp') return true
  }
  const options = Array.from(fieldMenu(trigger).querySelectorAll<HTMLElement>('[role="option"]'))
  const currentIndex = options.findIndex(option => option.hasAttribute('data-highlighted'))
  const next = key === 'Home' ? 0 : key === 'End' ? options.length - 1
    : clamp(currentIndex + (key === 'ArrowDown' ? 1 : -1), 0, options.length - 1)
  if (options[next]) highlightFieldOption(trigger, options[next])
  return true
}

const headerActions = app.querySelector('.header-actions')!

function dismissOutsideDropdowns(event: Event) {
  if (!(event.target instanceof Node)) return
  const field = openedFieldSelect()
  if (field && !field.closest('.field-select')!.contains(event.target)) closeFieldSelect(field)
  const transient = transientPicker()
  if (transient && panelIsGear(transient) && !transient.root.contains(event.target)) closePicker(transient)
  if (headerActions.contains(event.target)) return
  if (transient && headerActions.contains(transient.root)) closePicker(transient)
  if (!element('rules-panel').hidden) setHeaderPanel('rules', false)
  if (!element('share-panel').hidden) setHeaderPanel('share', false)
}

document.addEventListener('pointerdown', dismissOutsideDropdowns)
document.addEventListener('focusin', dismissOutsideDropdowns)
app.addEventListener('scroll', event => {
  const list = event.target
  if (list instanceof HTMLElement && list.matches('.picker-list-frame > .picker-list')) updatePickerScrollHint(list)
}, true)
app.addEventListener('toggle', event => {
  const group = event.target
  if (group instanceof HTMLDetailsElement && group.id === 'strategy-group' && group.open) {
    updatePickerScrollHint(element('strategy-tags'))
  }
}, true)
// 灰底的上下边缘落在同一组屏幕像素边界上，缩放时标题高度不会差一像素。
function alignSectionHighlights() {
  const scale = window.devicePixelRatio
  const highlights = [...element('form-controls').querySelectorAll<SVGRectElement>('.section-highlight > rect')]
  const bounds = highlights.map(rect => rect.ownerSVGElement!.parentElement!.getBoundingClientRect())
  for (const [index, rect] of highlights.entries()) {
    const { top, height } = bounds[index]
    const pixels = Math.round(height * scale)
    const alignedTop = Math.round((top + height / 2) * scale - pixels / 2) / scale
    rect.setAttribute('y', String(alignedTop - top))
    rect.setAttribute('height', String(pixels / scale))
  }
}

new ResizeObserver(alignSectionHighlights).observe(element('form-controls'))
window.addEventListener('scroll', alignSectionHighlights, { passive: true })
window.addEventListener('resize', () => {
  alignSectionHighlights()
  const field = openedFieldSelect()
  if (field) placeFieldMenu(field)
  for (const picker of openPickers.values()) {
    if (panelIsGear(picker)) placeGearPicker(picker)
    updatePickerScrollHint(picker.list)
  }
  if (element<HTMLDetailsElement>('strategy-group').open) updatePickerScrollHint(element('strategy-tags'))
})

app.addEventListener('pointermove', event => {
  if (event.pointerType !== 'mouse' || !(event.target instanceof Element)) return
  const option = event.target.closest<HTMLElement>('[data-field-option]')
  const field = option && openedFieldSelect()
  if (field && fieldMenu(field).contains(option)) highlightFieldOption(field, option)
})

app.addEventListener('mousedown', event => {
  if (event.button !== 0 || !(event.target instanceof Element)) return
  const option = event.target.closest('[data-field-option]')
  const field = option && openedFieldSelect()
  // 列表项用 aria-activedescendant 导航，点击时焦点仍留在触发按钮。
  if (field && fieldMenu(field).contains(option)) event.preventDefault()
})

const importCode = element<HTMLInputElement>('import-code')
const importSubmit = element<HTMLButtonElement>('import-submit')

function resetImportPreview() {
  importSubmit.disabled = !importCode.value.trim()
  importCode.removeAttribute('aria-invalid')
  element('import-error').textContent = ''
  element('import-preview').hidden = true
}

function renderImportPreview() {
  const imported = readScenarioCode(importCode.value)
  const invalid = !imported && importCode.value.trim() !== ''
  element('import-error').textContent = invalid
    ? `无法读取方案码。请确认已完整复制，且盟约层数未超过 ${bondNumberFields.stacks[1]} 层。`
    : ''
  importCode.setAttribute('aria-invalid', String(invalid))
  element('import-preview').hidden = !imported
  if (!imported) return

  const operator = operators[imported.operator]
  const skill = selectedSkill(imported)?.name ?? '无可用技能'
  const boss = bosses[imported.boss]
  element('import-summary').textContent = [operator.name, skill, boss.label, boss.mode].filter(Boolean).join(' · ')
  const comparison = element('import-compare')
  comparison.hidden = state.editing === 'b'
  comparison.textContent = state.b ? '替换方案 B 对比' : '作为对比方案'
}

importCode.addEventListener('input', resetImportPreview)
element('import-form').addEventListener('submit', event => {
  event.preventDefault()
  if (!importSubmit.disabled) renderImportPreview()
})

async function copyScenario(asCode: boolean) {
  const code = writeScenarioCode(current())
  const label = asCode ? '方案码' : '配置链接'
  let value = code
  if (!asCode) {
    const url = new URL(location.href)
    url.hash = new URLSearchParams({ s: code }).toString()
    value = url.href
  }

  const fallback = element('share-fallback')
  try {
    await navigator.clipboard.writeText(value)
    fallback.hidden = true
    showNotice(`${label}已复制`)
  } catch {
    if (element('share-panel').hidden) return
    const field = element<HTMLTextAreaElement>('share-value')
    element('share-fallback-label').textContent = `手动复制${label}`
    field.value = value
    fallback.hidden = false
    field.focus({ preventScroll: true })
    field.select()
  }
}

function importScenario(asComparison: boolean) {
  const imported = readScenarioCode(importCode.value)
  if (!imported) return
  const slot = asComparison ? 'b' : state.editing
  state[slot] = imported
  state.editing = slot
  importCode.value = ''
  resetImportPreview()
  setHeaderPanel('share', false, true)
  refresh(true)
  showNotice(`已载入方案 ${slot.toUpperCase()}`)
}

app.addEventListener('click', event => {
  if (!(event.target instanceof Element)) return
  const fieldOption = event.target.closest<HTMLElement>('[data-field-option]')
  if (fieldOption) {
    const field = openedFieldSelect()
    if (field && fieldMenu(field).contains(fieldOption)) chooseFieldOption(field, fieldOption)
    return
  }
  const button = event.target.closest<HTMLButtonElement>('button[data-action]')
  if (!button) return
  const action = button.dataset.action
  if (action === 'field-select') {
    toggleFieldSelect(button)
    return
  }
  if (action === 'share') {
    const open = element('share-panel').hidden
    if (open) {
      const transient = transientPicker()
      if (transient) closePicker(transient)
      setHeaderPanel('rules', false)
      element('share-fallback').hidden = true
      resetImportPreview()
    }
    setHeaderPanel('share', open)
    return
  }
  if (action === 'copy-scenario-link' || action === 'copy-scenario-code') {
    void copyScenario(action === 'copy-scenario-code')
    return
  }
  if (action === 'import-current' || action === 'import-compare') {
    importScenario(action === 'import-compare')
    return
  }
  if (action === 'rules') {
    const open = element('rules-panel').hidden
    if (open) {
      const transient = transientPicker()
      if (transient && headerActions.contains(transient.root)) closePicker(transient)
      setHeaderPanel('share', false)
    }
    setHeaderPanel('rules', open)
    return
  }
  if (action === 'result') {
    element('result-title').scrollIntoView({ block: 'start' })
    return
  }
  if (action === 'choose') {
    togglePicker(button)
    return
  }
  if (action === 'picker-scroll-next') {
    const list = button.previousElementSibling
    if (list instanceof HTMLElement && list.matches('.picker-list')) {
      list.scrollBy({ top: list.clientHeight, behavior: allowMotion.matches ? 'smooth' : 'auto' })
    }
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
    case 'strategy-toggle': {
      const id = button.dataset.id!
      const previous = element('strategy-group').querySelector('[data-action="strategy-toggle"][aria-pressed="true"]')
      const selected = scenario.strategy !== id
      scenario.strategy = selected ? id : ''
      previous?.setAttribute('aria-pressed', 'false')
      button.setAttribute('aria-pressed', String(selected))
      element('strategy-selection-summary').textContent = strategies[scenario.strategy]?.name ?? ''
      renderResult()
      return
    }
    case 'bond-toggle': {
      const id = button.dataset.id!
      const selected = !scenario.bondSettings[id]
      const parameter = document.getElementById(`bond-parameter-${id}`)
      parameter?.getAnimations().forEach(animation => animation.cancel())
      if (selected) {
        const setting = defaultBond(id)
        for (const field of parameter?.querySelectorAll<HTMLInputElement>('[data-bond-field]') ?? []) {
          const key = field.dataset.bondField as keyof BondSetting
          if (Number.isFinite(field.valueAsNumber) && (key !== 'stacks' || field.validity.valid)) {
            setting[key] = field.valueAsNumber
          }
        }
        scenario.bondSettings[id] = setting
      } else {
        delete scenario.bondSettings[id]
      }
      button.setAttribute('aria-pressed', String(selected))
      renderResult()
      if (selected && parameter && allowMotion.matches) {
        parameter.animate([
          { opacity: 0, transform: 'translateY(6px)' },
          { opacity: 1, transform: 'translateY(0)' },
        ], { duration: 200, easing: 'cubic-bezier(.22,.8,.32,1)' })
      }
      return
    }
    case 'normal':
    case 'elite':
      scenario.elite = action === 'elite'
      updateProfile(scenario, scenario.elite)
      break
    case 'pick': {
      const picker = pickerContaining(button)
      if (!picker?.list.contains(button)) return
      const { key } = picker
      const id = button.dataset.id!
      if (key === 'operator' && id === scenario.operator) {
        closePicker(picker, true)
        return
      }
      if (key === 'examples') {
        if (state.editing === 'b') state.b = example(id)
        else state.a = example(id)
        showNotice('已载入示例')
      } else if (key === 'operator') selectOperator(scenario, id)
      else if (key === 'boss') scenario.boss = id
      else if (key === 'support') {
        if (!isSupportId(id)) return
        scenario.support = scenario.support === id ? '' : id
        if (scenario.support !== 'civilight') scenario.supportAttack = null
      }
      else scenario.gear[Number(key.slice(5))] = id
      closePicker(picker)
      refresh()
      app.querySelector<HTMLElement>(`[data-key="${key}"]`)?.focus({ preventScroll: true })
      return
    }
    default: return
  }
  refresh(action === 'normal' || action === 'elite')
  if (action === 'scenario-a' || action === 'scenario-b' || action === 'normal' || action === 'elite') {
    app.querySelector<HTMLButtonElement>(`[data-action="${action}"]`)?.focus({ preventScroll: true })
  }
})

function setBondError(error: HTMLElement, message: string) {
  const hadMessage = Boolean(error.textContent)
  if (!hadMessage && !message) return

  const from = hadMessage ? Number(getComputedStyle(error).opacity) : 0
  for (const animation of error.getAnimations()) animation.cancel()

  const to = message ? 1 : 0
  if (!allowMotion.matches || from === to) {
    error.textContent = message
    return
  }

  if (message && error.textContent !== message) error.textContent = message
  const animation = error.animate([{ opacity: from }, { opacity: to }], {
    duration: 140, easing: message ? 'ease-out' : 'ease-in', fill: 'both',
  })
  animation.onfinish = () => {
    if (animation.playState !== 'finished') return
    if (!message) error.textContent = ''
    animation.cancel()
  }
}

function updateBondInput(input: HTMLInputElement, commit = false) {
  const id = input.dataset.bond
  const key = input.dataset.bondField as keyof BondSetting
  if (!id || !key) return false
  const setting = current().bondSettings[id]
  if (!setting) return true
  const [min, max] = bondNumberFields[key]
  const value = input.valueAsNumber
  if (key === 'stacks') {
    const error = element(`bond-error-${id}`)
    clearTimeout(bondErrorTimers.get(error))
    bondErrorTimers.delete(error)
    if (!input.validity.valid) {
      const reason = value > max ? `上限为 ${max} 层` : `层数须为 ${min} 至 ${max} 的整数`
      setBondError(error, `${reason}，已保留 ${setting.stacks} 层。`)
      if (commit) {
        input.value = String(setting.stacks)
        input.removeAttribute('aria-invalid')
        bondErrorTimers.set(error, setTimeout(() => {
          setBondError(error, '')
          bondErrorTimers.delete(error)
        }, 2000))
      } else {
        input.setAttribute('aria-invalid', 'true')
      }
      return true
    }
    setBondError(error, '')
    input.removeAttribute('aria-invalid')
  }
  if (Number.isFinite(value)) setting[key] = Math.round(clamp(value, min, max))
  if (commit) input.value = String(setting[key])
  renderResult()
  return true
}

function updateParameterInput(input: HTMLInputElement, commit = false) {
  if (updateBondInput(input, commit)) return
  const scenario = current()
  if (input.id === 'carrion-stacks' && scenario.strategy === carrionStrategy.id) {
    if (Number.isFinite(input.valueAsNumber)) {
      scenario.carrionStacks = Math.round(clamp(input.valueAsNumber, ...numberFields.carrionStacks))
      renderResult()
    }
    if (commit) input.value = String(scenario.carrionStacks)
    return
  }
  if (!input.hasAttribute('data-support-attack') || scenario.support !== 'civilight') return
  if (Number.isFinite(input.valueAsNumber)) {
    const value = Math.round(clamp(input.valueAsNumber, ...supportAttackRange))
    scenario.supportAttack = value === defaultSupportAttack ? null : value
    renderResult()
  }
  if (commit) input.value = String(scenario.supportAttack ?? defaultSupportAttack)
}

app.addEventListener('input', event => {
  const input = event.target
  if (!(input instanceof HTMLInputElement)) return
  if (input.matches('[data-picker-search]')) {
    const picker = pickerContaining(input)
    if (picker) renderPicker(picker)
    return
  }
  if (input.closest('.ocr-dialog')) return
  updateParameterInput(input)
})

app.addEventListener('change', event => {
  const input = event.target
  if (!(input instanceof HTMLInputElement)) return
  if (input.closest('.ocr-dialog')) return
  const tierBond = input.dataset.bondTier
  if (tierBond) {
    const setting = current().bondSettings[tierBond]
    if (setting) {
      setting.count = Number(input.value)
      renderResult()
    }
    return
  }
  updateParameterInput(input, true)
})


app.addEventListener('keydown', event => {
  const target = event.target
  if (!(target instanceof HTMLElement) || event.isComposing) return
  if (target instanceof HTMLButtonElement && target.dataset.selectField && handleFieldSelectKey(event, target)) return
  const picker = pickerContaining(target)
  if (event.key === 'Escape') {
    if (picker) closePicker(picker, true)
    else if (!element('rules-panel').hidden && target.closest('#rules-panel, #rules-toggle')) setHeaderPanel('rules', false, true)
    else if (!element('share-panel').hidden && target.closest('#share-panel, #share-toggle')) setHeaderPanel('share', false, true)
    else return
    event.preventDefault()
    return
  }
  if (!picker) return
  const { search, list } = picker
  if (event.key !== 'Enter' && event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
  const rows = Array.from(list.querySelectorAll<HTMLElement>('.picker-row'))
  if (target === search && event.key === 'Enter') {
    event.preventDefault()
    rows[0]?.click()
    return
  }
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
  const index = rows.indexOf(target)
  if (target !== search && index < 0) return
  event.preventDefault()
  const next = index + (event.key === 'ArrowDown' ? 1 : -1)
  if (next < 0) search.focus({ preventScroll: true })
  else rows[next]?.focus()
})

window.addEventListener('hashchange', () => {
  const shared = restoreState()
  if (!shared) return
  state = shared
  refresh()
})

const screenshotTrigger = element<HTMLButtonElement>('screenshot-import-button')
// 入口在分享面板里，先收起面板再弹对话框，关闭时焦点才不会被带进隐藏区域。
screenshotTrigger.addEventListener('click', () => setHeaderPanel('share', false))

mountScreenshotImport(app, [screenshotTrigger], current, (scenario, selection) => {
  if (scenario !== state.a && scenario !== state.b) {
    showNotice('原方案已更换，请重新导入截图')
    return
  }
  const changed = scenario.operator !== selection.operator
  const changedPhase = scenario.elite !== selection.elite
  scenario.elite = selection.elite
  if (changed) selectOperator(scenario, selection.operator)
  scenario.tier = selection.tier
  updateProfile(scenario, changed || changedPhase)
  Object.assign(scenario.bondSettings, selection.bonds)
  refresh()
  showNotice('已应用截图配置')
})

refresh()
