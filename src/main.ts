import './style.css'
import {
  bondNumberFields, bossFps, calculate, clamp, defaultBond, example, numberFields,
  profile, selectedSkill, selectOperator, slotCount, sourceLinks, unavailable, updateProfile,
  type BondSetting, type Result, type Scenario,
} from './calculator'
import { bonds, bosses, catalog, equipment, modeledBonds, modeledSkills, modeledStrategy, modules, operators, strategies } from './catalog'
import { mountChart } from './chart'
import { mountHoverTooltips } from './tooltip'
import { readScenarioCode, writeScenarioCode } from './scenario-share'

type NumericKey = keyof typeof numberFields
type BooleanKey = 'arcaneMember' | 'owned' | 'trackHp' | 'talulahTrail' | 'surtrBlocked' | 'degenbrecherBlocked'
type State = { a: Scenario; b: Scenario | null; editing: 'a' | 'b' }

function restoreState(): State | null {
  const code = new URLSearchParams(location.hash.slice(1)).get('s')
  const scenario = code ? readScenarioCode(code) : null
  return scenario ? { a: scenario, b: null, editing: 'a' } : null
}

let state: State = restoreState() ?? { a: example(), b: null, editing: 'a' }
let noticeTimer: ReturnType<typeof setTimeout> | undefined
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
      </div>
      <button id="rules-toggle" class="header-action" type="button" data-action="rules" aria-expanded="false" aria-controls="rules-panel">计算说明与来源</button>
      <dl id="rules-panel" class="rules header-detail" hidden>
        <dt>伤害窗口</dt><dd>本页按 ${bossFps} 逻辑帧/秒估算出手和命中。火山每轮对单个目标计一发，霍尔海雅二技能每轮九发，默认同帧结算，可在进阶参数设定弹间隔。</dd>
        <dt>维什戴尔</dt><dd>一技能统计 30 秒内的普攻和技力充满后的强化攻击，二技能统计 25 秒内命中的伤害，三技能打完六发并计入末发余震。首轮按一个理论出手间隔起算。一、三技能的主弹按出手即命中，二技能主弹在发射后 0.10 秒命中。结果统计本体伤害，概率触发的残影爆炸按期望结算。</dd>
        <dt>塔露拉 · 日冕重烈</dt><dd>开场和过载开始时各立即生成一波簇火，随后按固定节奏生成。同波首发按完整倍率，后续每发按 15% 倍率。默认每波一发命中、飞行 0 帧，从零怒火和零灼燃损伤起算。可在进阶参数指定命中数、飞行时间和目标是否停留在足迹上。</dd>
        <dt>判决、归于宁静与黄昏</dt><dd>艾丽妮和锏的斩击、轰击时间按固定动画和段间隔估算。判决按目标的浮空状态和重量结算防御穿透。黄昏从满血启动算至余烬结束，生命变化按技能自身流失结算。Y 模组的法术脆弱取决于进阶参数中的阻挡状态。</dd>
        <dt>裂潮、无声的嘲笑与熔核巨影</dt><dd>裂潮和无声的嘲笑按单次释放的动画窗口估算。无声的嘲笑对被阻挡的目标斩击三段，其他情况两段。熔核巨影按全程攻击当前一个目标计算。</dd>
        <dt>目标血量</dt><dd>默认固定目标血量。开启「随伤害推进血量」后逐段扣血，胄会按血量应用减伤。DPS 用完整计算窗口作分母。其他领袖采用面板防抗。</dd>
        <dt>计算范围</dt><dd>已接入大丑一技能、维什戴尔三个技能、霍尔海雅二技能、艾雅法拉和塔露拉三技能，以及艾丽妮、史尔特尔和锏的二、三技能。伤害按当前面板、已选模组和盟约结算。精准狙击镜按全部触发计算。莱塔尼亚只计本体加攻，乐部提供的攻速可填入额外攻速。</dd>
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
                <div class="chart-legend"><span>最近 1 秒</span><div class="chart-legend" id="dps-legend" hidden></div></div>
              </div>
              <div class="chart">
                <canvas id="dps-chart" role="img" aria-label="最近一秒的 DPS 随时间变化" aria-describedby="chart-keyboard" tabindex="0"></canvas>
                <span class="tooltip chart-tooltip" id="dps-chart-tooltip" aria-hidden="true" hidden></span>
                <span class="chart-accessible" id="dps-chart-reading" role="status"></span>
              </div>
            </section>
          </div>
          <span id="chart-keyboard" hidden>用左右方向键查看各时点数值。</span>
          <details class="result-section breakdown">
            <summary>伤害明细<span id="damage-caption"></span><i class="chevron"></i></summary>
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

type PickerFilter = 'target-group' | 'strategy-group' | 'reference-group'

function isPickerFilter(key: string): key is PickerFilter {
  return key === 'target-group' || key === 'strategy-group' || key === 'reference-group'
}

function selectField(key: 'tier' | 'skill' | 'module' | PickerFilter, label: string, value: string, choices: FieldChoice[]) {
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
  return key === 'operator' || key === 'boss' || key === 'strategy' || key.startsWith('gear-')
}

function inlinePicker(key: string, label: string, content: string, className = 'picker-trigger') {
  const headerAction = className === 'header-action'
  const plain = isPlainPicker(key)
  const gear = key.startsWith('gear-')
  const filter = key === 'boss' || key === 'strategy' || key === 'reference'
  const searchInPanel = headerAction || gear
  const placeholder = key === 'operator' ? '搜索名称或简称' : gear ? '搜索装备' : '搜索'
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
      ${plain && !gear ? `<div class="picker-list-frame">${list}
        <button class="picker-scroll-next" type="button" data-action="picker-scroll-next" aria-label="查看更多${label}" hidden><i class="chevron" aria-hidden="true"></i></button>
      </div>` : list}
    </div>
  </div>`
}

function pickerField(key: string, label: string, value: string) {
  const title = key.startsWith('gear-') ? `<span class="gear-slot-name">${label}</span>` : `${icon('folder')}${label}`
  return inlinePicker(key, label, `${title}<span>${escape(value)}</span>`)
}

function advancedNumber(key: NumericKey, value: number, label: string, suffix = '', step = 1) {
  const [min, max] = numberFields[key]
  return `<label class="advanced-row"><span class="advanced-label">${label}</span>
    <span class="number-input advanced-number"><input type="number" data-number="${key}" min="${min}" max="${max}" step="${step}" value="${value}" aria-label="${label}" /><span aria-hidden="true">${suffix}</span></span>
  </label>`
}

function advancedTag(key: BooleanKey, selected: boolean, label: string) {
  return `<button class="bond-tag" type="button" data-action="advanced-toggle" data-toggle="${key}" aria-pressed="${selected}"><span class="bond-tag-mark" aria-hidden="true"></span>${label}</button>`
}

function bondInput(id: string, key: keyof BondSetting, value: number) {
  const [min, max] = bondNumberFields[key]
  const label = `${bonds[id].name}${key === 'count' ? '在场人数' : '层数'}`
  return `<label class="number-input bond-value bond-value--${key}"><input type="number" data-bond="${id}" data-bond-field="${key}" min="${min}" max="${max}" step="1" value="${value}" aria-label="${escape(label)}" /><span>${key === 'count' ? '人' : '层'}</span></label>`
}

const bondIds = [...modeledBonds.keys(), ...Object.keys(bonds).filter(id => !modeledBonds.has(id))]

function bondTag(id: string, selected: boolean) {
  const { name, description } = bonds[id]
  if (!modeledBonds.has(id)) {
    return `<span class="bond-tag bond-tag--pending" tabindex="0" data-tooltip="${escape(`待建模\n${description}`)}">${escape(name)}</span>`
  }
  return `<button class="bond-tag" type="button" data-action="bond-toggle" data-id="${id}"
    aria-pressed="${selected}" aria-controls="bond-parameter-${id}" data-tooltip="${escape(description)}"><span class="bond-tag-mark" aria-hidden="true"></span>${escape(name)}</button>`
}

function bondParameters(id: string, setting?: BondSetting) {
  const values = setting ?? defaultBond(id)
  return `<div class="bond-parameter" id="bond-parameter-${id}"${setting ? '' : ' hidden'}>
    <span class="bond-name">${escape(bonds[id].name)}</span>
    ${modeledBonds.get(id)?.stacks !== undefined ? bondInput(id, 'stacks', values.stacks) : ''}
    ${bondInput(id, 'count', values.count)}
  </div>`
}

function renderControls() {
  const scenario = current()
  const op = operators[scenario.operator]
  const stats = profile(scenario)
  const bondNames = stats.bondIds.map(id => bonds[id]?.name).filter(Boolean).join(' / ')
  const skill = selectedSkill(scenario)
  const boss = bosses[scenario.boss]
  const slots = slotCount(scenario)
  const controls = element('form-controls')
  const bondsOpen = controls.querySelector<HTMLDetailsElement>('#bond-group')?.open ?? true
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
      <summary>${icon('folder')}盟约<i class="chevron" aria-hidden="true"></i></summary>
      <div class="bond-body">
        <div class="bond-tags" role="group" aria-label="盟约列表">
          ${bondIds.map(id => bondTag(id, Boolean(scenario.bondSettings[id]))).join('')}
        </div>
        <section class="bond-parameters" id="bond-parameters" aria-labelledby="bond-parameters-title">
          <h4 id="bond-parameters-title">生效参数</h4>
          <div class="bond-parameter-list">
            ${Array.from(modeledBonds.keys(), id => bondParameters(id, scenario.bondSettings[id])).join('')}
          </div>
        </section>
      </div>
    </details>
    <details class="gear-group" id="gear">
      <summary>${icon('folder')}装备<span>${Array.from({ length: slots }, (_, i) => scenario.gear[i]).filter(id => id && id !== 'none').length} / ${slots} 件</span><i class="chevron"></i></summary>
      <div class="gear-grid">
        ${Array.from({ length: slots }, (_, i) => pickerField(`gear-${i}`, `装备栏 ${i + 1}`, equipment[scenario.gear[i] ?? 'none'].label)).join('')}
      </div>
    </details>
    <details id="advanced" class="advanced">
      <summary>${icon('folder')}进阶参数<i class="chevron" aria-hidden="true"></i></summary>
      <div class="advanced-body">
        <div class="advanced-group">
          ${advancedNumber('hp', scenario.hp, 'Boss 起始血量', '%', 0.1)}
          ${advancedNumber('extraSpeed', scenario.extraSpeed, '额外攻速')}
          ${skill?.id === 'skchr_wisdel_2' ? advancedNumber('overloadHits', scenario.overloadHits, '过载每轮命中', '发') : ''}
          ${skill?.id === 'skchr_heyak_2' ? advancedNumber('heyakHitGapFrames', scenario.heyakHitGapFrames, '连发命中间隔', '帧') : ''}
          ${skill?.id === 'skchr_oxi_3' ? `
            ${advancedNumber('talulahWaveHits', scenario.talulahWaveHits, '簇火每波命中', '发')}
            ${advancedNumber('talulahFlightFrames', scenario.talulahFlightFrames, '簇火飞行时间', '帧')}
          ` : ''}
        </div>
        <div class="advanced-group advanced-status bond-tags" role="group" aria-label="状态">
          ${advancedTag('trackHp', scenario.trackHp, '随伤害推进血量')}
          ${advancedTag('arcaneMember', scenario.arcaneMember, '本局已有奥术归属')}
          ${advancedTag('owned', scenario.owned, '自持有加攻 10%')}
          ${skill?.id === 'skchr_oxi_3' ? advancedTag('talulahTrail', scenario.talulahTrail, '目标停留在足迹上') : ''}
          ${skill?.id === 'skchr_blkkgt_2' ? advancedTag('degenbrecherBlocked', scenario.degenbrecherBlocked, '目标已被我方阻挡') : ''}
          ${(skill?.id === 'skchr_surtr_2' || skill?.id === 'skchr_surtr_3') && scenario.moduleId === 'uniequip_003_surtr'
            ? advancedTag('surtrBlocked', scenario.surtrBlocked, '史尔特尔阻挡当前目标') : ''}
        </div>
        <div class="advanced-group">
          ${pickerField('strategy', '策略', strategies[scenario.strategy]?.name ?? '未选择')}
          ${scenario.strategy === modeledStrategy ? advancedNumber('eliteCount', scenario.eliteCount, '在场精锐干员', '人') : ''}
        </div>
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

function updateResult() {
  const scenario = current()
  const a = calculate(state.a)
  const b = state.b ? calculate(state.b) : null
  const result = state.editing === 'b' ? b : a
  const skill = selectedSkill(scenario)
  for (const id of modeledBonds.keys()) {
    element(`bond-parameter-${id}`).hidden = !scenario.bondSettings[id]
  }
  element('bond-parameters').hidden = Object.keys(scenario.bondSettings).length === 0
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
  closePicker()
  renderControls()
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
const strategyGroups: FieldChoice[] = [
  { id: 'all', name: '全部策略' }, { id: 'modeled', name: '可计算' }, { id: 'pending', name: '待建模' },
]
type Picker = {
  key: string; root: HTMLElement; button: HTMLButtonElement; panel: HTMLElement
  search: HTMLInputElement; group: string; list: HTMLElement; scrollNext: HTMLButtonElement | null
}
let activePicker: Picker | undefined
type PickerRow = { id: string; name: string; description?: string; keyword?: string; tag?: string }

function operatorRow(id: string) {
  const actor = operators[id]
  return { id, name: actor.name, keyword: actor.alias, description: `${catalog.roman[actor.defaultTier]} 阶 · ${actor.source}` }
}

function pickerRows(key: string, group: string): PickerRow[] {
  if (key === 'operator') return operatorIds.map(operatorRow)
  if (key === 'examples') return ['acrbot', 'wisdel', 'heyak', 'chess_char_4_02_a', 'chess_char_6_16_a',
    'chess_char_5_03_a', 'chess_char_6_13_a', 'chess_char_6_14_a'].map(operatorRow)
  if (key === 'boss') {
    const ids = group === 'enemy' ? enemyIds : catalog.targetGroups[group]?.targets ?? []
    return ['trainingDummy', ...ids].map(id => {
      const target = bosses[id]
      return { id, name: target.label, description: `防御 ${target.defense} · 法抗 ${target.resistance}` }
    })
  }
  if (key === 'strategy') {
    const available = strategies[modeledStrategy]
    const rows: PickerRow[] = [{ id: 'none', name: '未选择' }]
    if (group !== 'pending') rows.push({ id: modeledStrategy, name: available.name, description: available.description })
    if (group !== 'modeled') {
      for (const [id, item] of Object.entries(strategies)) {
        if (id !== modeledStrategy) rows.push({ id, name: item.name, description: `待建模\n${item.description}` })
      }
    }
    return rows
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

function updatePickerScrollHint({ list, scrollNext }: Picker) {
  if (!scrollNext) return
  const atEnd = list.scrollHeight - list.clientHeight - list.scrollTop <= 1
  if (atEnd && scrollNext === document.activeElement) list.querySelector<HTMLElement>('.picker-row:last-child')?.focus({ preventScroll: true })
  scrollNext.hidden = atEnd
}

function renderPicker(picker: Picker) {
  const { key, search, group, list } = picker
  const query = search.value.trim().toLowerCase()
  const scenario = current()
  const selection = key === 'operator' ? scenario.operator : key === 'boss' ? scenario.boss
    : key === 'strategy' ? scenario.strategy || 'none' : key.startsWith('gear-') ? scenario.gear[Number(key.slice(5))] ?? 'none' : ''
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
  updatePickerScrollHint(picker)
}

function closePicker(restoreFocus = false) {
  if (!activePicker) return
  const { button, panel, search } = activePicker
  const field = openedFieldSelect()
  if (field && panel.contains(field)) closeFieldSelect(field)
  activePicker = undefined
  button.setAttribute('aria-expanded', 'false')
  panel.inert = true
  panel.hidden = search.hidden = true
  if (restoreFocus) button.focus({ preventScroll: true })
}

function renderPickerFilter(picker: Picker) {
  const filter = picker.panel.querySelector('[data-picker-filter]')
  if (!filter) return
  filter.innerHTML = picker.key === 'boss' ? selectField('target-group', '模拟难度', picker.group, targetGroups)
    : picker.key === 'reference' ? selectField('reference-group', '资料分类', picker.group, referenceGroups)
    : selectField('strategy-group', '策略状态', picker.group, strategyGroups)
}

function togglePicker(button: HTMLButtonElement) {
  if (activePicker?.button === button) {
    closePicker(true)
    return
  }
  closePicker()
  const root = button.closest<HTMLElement>('.inline-picker')!
  if (root.closest('.header-actions')) {
    setHeaderPanel('rules', false)
    setHeaderPanel('share', false)
  }
  const key = button.dataset.key!
  const search = root.querySelector<HTMLInputElement>('[data-picker-search]')!
  const panel = root.querySelector<HTMLElement>('[data-picker-panel]')!
  const list = root.querySelector<HTMLElement>('[data-picker-list]')!
  const scrollNext = root.querySelector<HTMLButtonElement>('.picker-scroll-next')
  let group = ''
  if (key === 'reference') group = referenceGroups[0].id
  else if (key === 'boss') {
    const boss = current().boss
    group = bosses[boss].kind === 'enemy' ? 'enemy'
      : boss === 'trainingDummy' ? 'mode_multi_abyss' : boss.split(':')[0]
  } else if (key === 'strategy') group = 'all'
  activePicker = { key, root, button, panel, search, group, list, scrollNext }
  renderPickerFilter(activePicker)
  button.setAttribute('aria-expanded', 'true')
  panel.inert = false
  panel.hidden = search.hidden = false
  search.value = ''
  renderPicker(activePicker)
  if (panelIsGear(activePicker)) placeGearPicker(activePicker)
  search.focus({ preventScroll: true })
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
  if (!activePicker?.panel.contains(trigger)) closePicker()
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
  if (option.getAttribute('aria-selected') === 'true') return
  const key = trigger.dataset.selectField!
  const value = option.dataset.fieldOption!
  if (isPickerFilter(key)) {
    if (!activePicker?.panel.contains(trigger)) return
    activePicker.group = value
    renderPickerFilter(activePicker)
    renderPicker(activePicker)
    activePicker.panel.querySelector<HTMLElement>(`[data-select-field="${key}"]`)?.focus({ preventScroll: true })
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
  if (activePicker && panelIsGear(activePicker) && !activePicker.root.contains(event.target)) closePicker()
  if (headerActions.contains(event.target)) return
  if (activePicker && headerActions.contains(activePicker.root)) closePicker()
  if (!element('rules-panel').hidden) setHeaderPanel('rules', false)
  if (!element('share-panel').hidden) setHeaderPanel('share', false)
}

document.addEventListener('pointerdown', dismissOutsideDropdowns)
document.addEventListener('focusin', dismissOutsideDropdowns)
app.addEventListener('scroll', event => {
  if (activePicker && event.target === activePicker.list) updatePickerScrollHint(activePicker)
}, true)
window.addEventListener('resize', () => {
  const field = openedFieldSelect()
  if (field) placeFieldMenu(field)
  if (activePicker) {
    if (panelIsGear(activePicker)) placeGearPicker(activePicker)
    updatePickerScrollHint(activePicker)
  }
})

app.addEventListener('pointermove', event => {
  if (event.pointerType !== 'mouse' || !(event.target instanceof Element)) return
  const option = event.target.closest<HTMLElement>('[data-field-option]')
  const field = option && openedFieldSelect()
  if (field && fieldMenu(field).contains(option)) highlightFieldOption(field, option)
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
  element('import-error').textContent = invalid ? '无法读取方案码，请确认已完整复制。' : ''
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
      if (activePicker) closePicker()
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
      if (activePicker?.root.closest('.header-actions')) closePicker()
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
    if (activePicker?.scrollNext === button) {
      const { list } = activePicker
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
    case 'advanced-toggle': {
      const key = button.dataset.toggle as BooleanKey
      scenario[key] = !scenario[key]
      button.setAttribute('aria-pressed', String(scenario[key]))
      renderResult()
      return
    }
    case 'bond-toggle': {
      const id = button.dataset.id!
      const selected = !scenario.bondSettings[id]
      const parameter = element(`bond-parameter-${id}`)
      for (const animation of parameter.getAnimations()) animation.cancel()
      if (selected) {
        const setting = defaultBond(id)
        for (const field of parameter.querySelectorAll<HTMLInputElement>('[data-bond-field]')) {
          if (Number.isFinite(field.valueAsNumber)) setting[field.dataset.bondField as keyof BondSetting] = field.valueAsNumber
        }
        scenario.bondSettings[id] = setting
      } else {
        delete scenario.bondSettings[id]
      }
      button.setAttribute('aria-pressed', String(selected))
      renderResult()
      if (selected && allowMotion.matches) {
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
      if (!activePicker || !activePicker.list.contains(button)) return
      const { key } = activePicker
      const id = button.dataset.id!
      if (key === 'operator' && id === scenario.operator) {
        closePicker(true)
        return
      }
      if (key === 'examples') {
        if (state.editing === 'b') state.b = example(id)
        else state.a = example(id)
        showNotice('已载入示例')
      } else if (key === 'operator') selectOperator(scenario, id)
      else if (key === 'boss') scenario.boss = id
      else if (key === 'strategy') scenario.strategy = id === 'none' ? '' : id
      else scenario.gear[Number(key.slice(5))] = id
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

function updateBondInput(input: HTMLInputElement, commit = false) {
  const id = input.dataset.bond
  const key = input.dataset.bondField as keyof BondSetting
  if (!id || !key) return false
  const setting = current().bondSettings[id]
  const [min, max] = bondNumberFields[key]
  if (Number.isFinite(input.valueAsNumber)) setting[key] = Math.round(clamp(input.valueAsNumber, min, max))
  if (commit) input.value = String(setting[key])
  renderResult()
  return true
}

app.addEventListener('input', event => {
  const input = event.target
  if (activePicker && input === activePicker.search) {
    renderPicker(activePicker)
    return
  }
  if (!(input instanceof HTMLInputElement) || updateBondInput(input) || !input.dataset.number || !Number.isFinite(input.valueAsNumber)) return
  const key = input.dataset.number as NumericKey
  const [min, max] = numberFields[key]
  const value = clamp(input.valueAsNumber, min, max)
  current()[key] = key === 'hp' ? value : Math.round(value)
  renderResult()
})

app.addEventListener('change', event => {
  const input = event.target
  const scenario = current()
  if (input instanceof HTMLInputElement && updateBondInput(input, true)) return
  if (input instanceof HTMLInputElement && input.dataset.number) {
    const key = input.dataset.number as NumericKey
    if (key !== 'hp') scenario[key] = Math.round(scenario[key])
    input.value = String(scenario[key])
    renderResult()
  }
})

app.addEventListener('keydown', event => {
  const target = event.target
  if (!(target instanceof HTMLElement) || event.isComposing) return
  if (target instanceof HTMLButtonElement && target.dataset.selectField && handleFieldSelectKey(event, target)) return
  const picker = activePicker?.root.contains(target) ? activePicker : undefined
  if (event.key === 'Escape') {
    if (picker) closePicker(true)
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

refresh()
