import './style.css'
import githubMark from './github-mark.svg?url'
import { isAttackCycle } from './basic-attacks'
import {
  activeBondKinds, bondNumberFields, bossFps, calculate, civilightSupportAttack, clamp, createScenario, defaultBond, hasBond, maxActiveBondKinds, numberFields,
  profile, readDrumDefeatTimes, recoveryWindowSeconds, selectedModule, selectedSkill, selectOperator, slotCount, sourceLinks, unavailable, updateProfile, worn,
  type BondSetting, type Result, type Scenario,
} from './calculator'
import { bonds, bosses, carrionStrategy, catalog, equipment, hasOutputModel, modeledBonds, modeledStrategies, modules, operators, solidarityStrategy, strategies, type Profile, type Skill } from './catalog'
import { mountChart, type ChartLine } from './chart'
import { coreBondSettings, type CoreBondSetting } from './core-bonds'
import { bossDamageLimit } from './damage'
import { mountGarrisonSync } from './garrison-import'
import { applyGarrisonLoadout } from './garrison-records'
import { mountGarrisonView } from './garrison-view'
import { advancedScopeEquipment, combineEquipment, conversionEquipment, conversionLoadout, gearHammerKinds, hammerOptions, scopeBonuses } from './gear-model'
import { escapeHtml as escape } from './html'
import { icon } from './icons'
import { lapplandLimits, lapplandSkillIds } from './lappland'
import { lemuenLimits, lemuenSkillIds } from './lemuen'
import { morphsLimits, morphsTokenLimit } from './morphs'
import { clearNumber, easeOutTransition, interpolate, resultTransitionDuration, stageNumber, type ResultTransition } from './result-motion'
import { pickerScrollButton, updatePickerScrollHint } from './picker-scroll'
import { mountHoverTooltips } from './tooltip'
import { isShareCode } from './share-protocol'
import { fetchSharedScenario, publishShare } from './share-service'
import { hasTimelineModel } from './tier-six'
import { fixedTierParameters } from './tier-four-five'
import { mountScreenshotImport } from './screenshot-import'
import { canUseSupport, civilightAttackFields, civilightOperatorId, civilightProfile, createCivilightLoadout, defaultSkadiAttack, isSupportId, skadiOperatorId, supportAttackRange, supportIds, supports, tockaSupport, type CivilightAttackField, type SupportId, type SupportSkill } from './support'
import {
  activePlan, addPlans, availablePlans, batchOperatorOptions, firstWorkspace, maxChartPlans, maxPlans, planName,
  readWorkspaceState, removePlan, restorePlan, setChartPlan, type WorkspacePlan, type WorkspaceState,
} from './workspace-state'

const workspaceStorageKey = 'stronghold-dps:workspace:v1'

function readSavedWorkspace(): WorkspaceState | null {
  try {
    return readWorkspaceState(localStorage.getItem(workspaceStorageKey))
  } catch {
    return null
  }
}

let state = readSavedWorkspace() ?? firstWorkspace(createScenario())
let lastWorkspace = JSON.stringify(state)
function saveWorkspace() {
  const serialized = JSON.stringify(state)
  if (serialized === lastWorkspace) return
  try {
    localStorage.setItem(workspaceStorageKey, serialized)
    lastWorkspace = serialized
    const hash = new URLSearchParams(location.hash.slice(1))
    if (hash.has('s')) {
      // 分享方案编辑后转为本地方案，刷新时即可恢复这一版。
      hash.delete('s')
      const url = new URL(location.href)
      url.hash = hash.toString()
      history.replaceState(history.state, '', url)
    }
  } catch {
    // 浏览器关闭本地存储时，当前页面仍可计算。
  }
}

const bondErrorTimers = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>()
const current = () => activePlan(state).scenario
const integer = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 0 })
const number = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 })
const bossLimitText = `${number.format(bossDamageLimit / 10000)} 万`
const dps = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const sectionHighlight = '<svg class="section-highlight" aria-hidden="true"><rect width="100%" height="100%" rx="7" fill="#f5f5f5" shape-rendering="crispEdges"/></svg>'

const app = document.querySelector<HTMLDivElement>('#app')!
app.innerHTML = `
  <header class="site-header">
    <h1 class="heading">
      <a class="brand" href="./">${icon('mark')}卫戍演算<small lang="en">STRONGHOLD CALC</small></a>
    </h1>
    <div class="header-actions" role="group" aria-label="页眉操作">
      <div class="header-nav" role="tablist" aria-label="主视图">
        <button class="header-action" id="calculator-tab" type="button" role="tab" aria-selected="true" aria-controls="workbench">计算器</button>
        <button class="header-action" id="records-tab" type="button" role="tab" aria-selected="false" aria-controls="records-panel" tabindex="-1">卫戍战绩</button>
      </div>
      <button id="share-toggle" class="header-action" type="button" data-action="share" aria-expanded="false" aria-controls="share-panel">分享与导入</button>
      <div id="share-panel" class="share-panel header-detail" role="region" aria-labelledby="share-toggle" hidden inert>
        <div class="share-row share-copy-actions" id="share-copy-actions" role="group" aria-labelledby="share-copy-title">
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
            <input id="import-code" type="text" placeholder="粘贴 16 位方案码" aria-label="导入方案码" aria-describedby="import-error"
              autocomplete="off" spellcheck="false" autocapitalize="off">
          </label>
          <button class="share-import-submit" id="import-submit" type="submit" disabled>
            <span>导入${icon('arrowRight')}</span>
            <span>查询中</span>
          </button>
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
        <dt>计算范围</dt>
        <dd>计算所选干员对单个 Boss 或测试目标的理论输出。总伤害计入干员本体、归属于该干员的技能召唤物与附伤，以及方案触发的元素爆发。队友和独立战场单位的伤害各归其来源。</dd>
        <dt>DPS 与统计窗口</dt>
        <dd>
          <p><strong>DPS = 窗口内计入的总伤害 ÷ 窗口时长</strong>。窗口随技能机制确定。</p>
          <ul>
            <li>持续爆发通常从开技算起，使用技能生效的时段。</li>
            <li>回技、充能和永续技能常用 30 秒观察窗口，按技能从部署或生效开始，逐次结算普攻与技能。</li>
            <li>弹药和短连击按出手次数与命中时点结算，计入模型覆盖的尾伤。</li>
          </ul>
        </dd>
        <dt>逐击结算</dt>
        <dd>按 ${bossFps} 逻辑帧/秒安排出手和命中，逐段处理防御、法抗、血线与生效中的增减伤。对领袖本体的单段伤害超过 ${bossLimitText} 时整段作废，恰好 ${bossLimitText} 仍计入。概率分支分别判定限伤，再计算期望。元素损伤独立累计，达到阈值后结算爆发。部分动画和弹道使用估计时点。</dd>
        <dt>方案条件</dt>
        <dd>初始或精锐面板、模组、装备、盟约档位与层数、策略和辅助都取当前方案。距离、阻挡、已在场时间和预叠层等条件可在对应的「可改参数」中设置。辅助默认在统计窗口开始时开技。冻河 S2 默认在输出干员技能首次就绪或开启时触发一次，被动技能无法获得此效果。</dd>
        <dt>读图与对比</dt>
        <dd>累计伤害图显示窗口内的伤害进度，DPS 曲线显示最近一秒的平滑输出。展开「伤害明细」中的「逐击记录」可核对命中时点和计入值。对比时先核对目标、方案条件、起算时点和窗口时长。计算暂未覆盖的项目会标注「待建模」。</dd>
        <dt>数据版本与来源</dt>
        <dd class="source-list">
          <p>各类数据分别随国服客户端快照更新，链接对应本站实际使用的版本。</p>
          ${sourceLinks.map(([label, href]) => `<a href="${escape(href)}" target="_blank" rel="noopener noreferrer">${escape(label)}</a>`).join('')}
        </dd>
      </dl>
    </div>
    <a class="header-action github-link" href="https://github.com/Asuka01124/stronghold-dps" target="_blank" rel="noopener noreferrer"
      aria-label="在 GitHub 上查看源码（新标签页打开）" data-tooltip="在 GitHub 上查看源码">
      <img src="${githubMark}" width="20" height="20" alt="">
    </a>
  </header>
  <main>
    <section id="workbench" class="page" role="tabpanel" aria-labelledby="calculator-tab" tabindex="0">
      <div class="toolbar">
        <span class="current-plan" id="current-plan"></span>
        <button type="button" id="copy-plan" data-action="copy-plan">复制当前方案</button>
        <button type="button" id="batch-add" data-action="batch-add" aria-haspopup="dialog">批量添加干员</button>
        <button type="button" id="show-comparison" data-action="show-comparison" hidden>查看对比 ↓</button>
      </div>
      <div class="workbench">
        <section class="configuration" aria-label="作战配置">
          <div id="form-controls"></div>
        </section>
        <details class="output" id="result-panel" open>
          <summary class="section-trigger" id="result-title">${sectionHeading('理论输出')}<i class="chevron" aria-hidden="true"></i></summary>
          <div id="result-content">
            <div class="summary" id="summary">
              <span class="visually-hidden" id="result-reading" aria-live="polite"></span>
              <p class="dps-value" id="dps-value" aria-hidden="true"><span id="dps-number"></span> <small>DPS</small></p>
              <p class="result-note" id="result-unavailable" hidden></p>
              <p class="result-note" id="damage-limit-note" role="status" hidden>${icon('info')}<span></span></p>
              <div class="metrics" id="result-metrics">
                ${['total', 'shots', 'cadence'].map(key => `<div id="result-metric-${key}"><span></span>
                  <strong><span></span><small></small></strong>
                </div>`).join('')}
              </div>
            </div>
            <section class="comparison" id="result-comparison" aria-labelledby="comparison-title" hidden>
              <div class="subheading"><h3 id="comparison-title" tabindex="-1">方案对比</h3><span id="comparison-count"></span></div>
              <div class="comparison-notes">
                <p id="comparison-common" hidden><span>共同条件</span><b id="comparison-shared-target"></b></p>
                <p id="comparison-window-note" hidden>${icon('info')}<span id="comparison-window-note-text"></span></p>
              </div>
              <div class="comparison-scroll" id="comparison-scroll" role="region" aria-label="方案对比表" tabindex="0">
                <table class="comparison-table" role="table" aria-labelledby="comparison-title">
                  <colgroup><col class="comparison-plan-col"><col class="comparison-window-col"><col class="comparison-dps-col">
                    <col class="comparison-total-col"><col class="comparison-curve-col"><col class="comparison-actions-col"></colgroup>
                  <thead role="rowgroup"><tr role="row"><th scope="col">方案</th><th scope="col">统计窗口</th><th scope="col">DPS</th><th scope="col">总伤</th>
                    <th scope="col">曲线</th><th scope="col"><span class="visually-hidden">操作</span></th></tr></thead>
                  <tbody id="comparison-rows" role="rowgroup"></tbody>
                  <tbody id="comparison-extra-rows" role="rowgroup" hidden></tbody>
                </table>
              </div>
              <button type="button" class="comparison-fold" id="comparison-fold" data-action="comparison-fold"
                aria-expanded="false" aria-controls="comparison-extra-rows" hidden><span id="comparison-fold-label"></span><i class="chevron" aria-hidden="true"></i></button>
            </section>
            <div class="result-size-area" id="result-chart-area"><div class="result-charts" id="result-charts">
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
            </div></div>
            <span id="chart-keyboard" hidden>用左右方向键查看各时点数值。</span>
            <div class="result-size-area" id="result-breakdown-area"><details class="result-section breakdown">
              <summary><span class="section-heading-label">伤害明细<span id="damage-caption"></span></span><i class="chevron" aria-hidden="true"></i></summary>
              <div id="damage-rows">
                <table aria-label="伤害明细" id="damage-summary-table">
                  <thead><tr><th scope="col">来源</th><th scope="col">类型</th><th scope="col">命中段数</th><th scope="col">伤害合计</th></tr></thead>
                  <tbody id="damage-summary-rows"></tbody>
                </table>
                <p class="empty" id="damage-summary-empty" hidden>这个窗口没有计入伤害。</p>
              </div>
              <p class="result-note" id="result-note"></p>
              <p class="result-note" id="element-bursts" hidden></p>
              <details id="damage-events">
                <summary>逐击记录<i class="chevron" aria-hidden="true"></i></summary>
                <div id="damage-event-rows"><div class="damage-event-scroll" id="damage-event-scroll" role="region" aria-label="逐击记录" tabindex="0">
                  <table aria-label="逐击伤害">
                    <thead><tr><th scope="col">时点</th><th scope="col">来源</th><th scope="col">原始</th><th scope="col">防抗后</th><th scope="col">计入</th></tr></thead>
                    <tbody id="damage-event-body"></tbody>
                  </table>
                </div></div>
              </details>
            </details></div>
          </div>
        </details>
      </div>
    <div class="mobile-result"><span><i class="dot"></i><strong id="mobile-dps" aria-hidden="true"></strong><span id="mobile-dps-reading" class="visually-hidden"></span> DPS</span><button data-action="result">查看结果 ↓</button></div>
    </section>
    <section id="records-panel" role="tabpanel" aria-labelledby="records-tab" tabindex="0" hidden></section>
  </main>
  <dialog class="dialog-panel batch-dialog" id="batch-dialog" aria-labelledby="batch-title">
    <form class="dialog-form" id="batch-form">
      <header class="dialog-header">
        <h2 id="batch-title">批量添加干员</h2>
        <button class="target-stat-tip" type="button" aria-label="批量添加说明" data-tooltip-on-click
          data-tooltip="沿用当前目标、盟约、策略和辅助。&#10;仅显示有输出模型的干员和阶级。使用默认模组和技能，默认技能未建模时改用首个已建模技能。">${icon('info')}</button>
        <button class="dialog-button dialog-close" type="button" data-action="close-batch" aria-label="关闭"><span aria-hidden="true">×</span></button>
      </header>
      <div class="batch-body inline-picker--plain">
        ${pickerSearch('<input id="batch-search" type="search" data-picker-search aria-label="搜索要添加的干员" placeholder="搜索干员名称或简称" aria-controls="batch-operators" autocomplete="off">')}
        <div class="selection-tags removable-tags" id="batch-selected" role="group" aria-label="已选干员" hidden></div>
        <div class="selection-tags" id="batch-tiers" role="group" aria-label="按阶级筛选">
          ${catalog.roman.map((roman, tier) => `<button class="selection-tag" type="button" data-action="batch-tier"
            data-tier="${tier}" aria-controls="batch-operators" aria-pressed="${!tier}">${tier ? `${roman} 阶` : '全部'}</button>`).join('')}
        </div>
        <div class="picker-list-frame picker-list-frame--with-footer">
          <div class="picker-list batch-operators" id="batch-operators" role="group" aria-label="要添加的干员"></div>
          ${pickerScrollButton('干员')}
        </div>
      </div>
      <footer class="dialog-footer"><span id="batch-count" role="status"></span><button class="dialog-button dialog-primary" type="submit" id="batch-submit" disabled>添加方案</button></footer>
    </form>
  </dialog>
  <div class="notice" id="notice" hidden>
    <span id="notice-icon" aria-hidden="true"></span>
    <span id="notice-text" role="status" aria-atomic="true"></span>
    <button class="dialog-button" id="notice-undo" type="button" data-action="undo-remove-plan" hidden>撤销</button>
  </div>
  <div class="tooltip hover-tooltip" id="hover-tooltip" role="tooltip" hidden></div>
`

function element<T extends HTMLElement = HTMLElement>(id: string): T {
  return document.getElementById(id) as T
}

const renderDamageChart = mountChart(element<HTMLCanvasElement>('damage-chart'), element('chart-tooltip'), element('chart-reading'), 'damage')
const renderDpsChart = mountChart(element<HTMLCanvasElement>('dps-chart'), element('dps-chart-tooltip'), element('dps-chart-reading'), 'dps')
mountHoverTooltips(app, element('hover-tooltip'))
const resultSizeAreas = ['summary', 'result-chart-area', 'result-breakdown-area'].map(id => element(id))
const allowMotion = matchMedia('(prefers-reduced-motion: no-preference)')
let lastOutputKey: string | undefined
let cancelResultTransition: (() => void) | undefined
let moduleExitAnimation: Animation | undefined
allowMotion.addEventListener('change', () => {
  if (!allowMotion.matches) {
    moduleExitAnimation?.cancel()
    document.getElementById('operator-parameters')?.getAnimations().forEach(animation => animation.cancel())
    finishComparisonFold()
    if (lastOutputKey !== undefined) renderResult()
  }
})
type FieldChoice = { id: string; name: string; code?: string; detail?: string }

function fieldChoiceText({ name, code, detail }: FieldChoice) {
  return `<span class="field-choice">
    ${code ? `<span class="field-choice-meta">${escape(code)}</span>` : ''}
    <span class="field-choice-name">${escape(name)}</span>
    ${detail ? `<span class="field-choice-meta field-choice-detail">${escape(detail)}</span>` : ''}
  </span>`
}

function selectField(key: string, label: string, value: string, choices: FieldChoice[], disabled = key === 'skill' && !value) {
  const chosen = choices.find(item => item.id === value) ?? choices[0] ?? { id: '', name: '未选择' }
  const menuId = `field-options-${key}`
  const filter = key === 'target-group'
  const name = filter ? `aria-label="${escape(label)}"` : `aria-labelledby="field-label-${key}"`
  return `<div class="field field-select${filter ? '' : ' field-select--borderless'}">
    ${filter ? '' : `<span id="field-label-${key}">${escape(label)}</span>`}
    <div class="field-select-control">
      <button class="field-select-trigger" type="button" data-action="field-select" data-select-field="${key}" role="combobox"
        ${name} aria-controls="${menuId}" aria-expanded="false" aria-haspopup="listbox"${disabled ? ' disabled' : ''}>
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

function pickerSearch(input: string) {
  return `<label class="picker-search">${icon('search')}${input}</label>`
}

function pickerSearchField(key: string, label: string, placeholder: string) {
  return pickerSearch(`<input type="search" data-picker-search aria-label="搜索${label}" placeholder="${placeholder}" aria-controls="picker-${key}" autocomplete="off" hidden />`)
}

function pickerList(key: string, label: string) {
  return `<div class="${key === 'support' ? 'selection-tags' : 'picker-list'}" data-picker-list role="group" aria-label="${label}列表"></div>`
}

function popoverPickerPanel(key: string, label: string, placeholder = '搜索' + label) {
  return `<div id="picker-${key}" class="picker-panel gear-popover" data-picker-panel hidden>
    ${pickerSearchField(key, label, placeholder)}${pickerList(key, label)}
  </div>`
}

function inlinePicker(key: string, label: string, content: string, className = 'picker-trigger', tooltip?: string) {
  const gear = key.startsWith('gear-')
  const filter = key === 'boss'
  const placeholder = key === 'support' ? '搜索' + label : '搜索'
  const list = pickerList(key, label)
  return `<div class="inline-picker inline-picker--plain">
    <div class="picker-heading">
      <button class="${className}" type="button" data-action="choose" data-key="${key}" aria-expanded="false" aria-controls="picker-${key}"${tooltip ? ` data-tooltip="${escape(tooltip)}"` : ''}>${content}<i class="chevron" aria-hidden="true"></i></button>
      ${gear ? '' : pickerSearchField(key, label, placeholder)}
      ${key === 'support' ? '<span id="support-selection-summary" class="section-selection"></span>' : ''}
    </div>
    ${gear ? popoverPickerPanel(key, label) : `<div id="picker-${key}" class="picker-panel" data-picker-panel hidden>
      ${filter ? `<div class="picker-list-heading"><span>${label}列表</span><div data-picker-filter></div></div>` : ''}
      ${key === 'support' ? list : `<div class="picker-list-frame">${list}${pickerScrollButton(label)}</div>`}
    </div>`}
  </div>`
}

function operatorPicker(title: string, tooltip?: string) {
  return `<details id="operator-selection">
    <summary class="section-trigger" data-key="operator"${tooltip ? ` data-tooltip="${escape(tooltip)}"` : ''}>
      ${title}<i class="chevron" aria-hidden="true"></i>
    </summary>
    <div class="inline-picker inline-picker--plain operator-categories">
      <div class="selection-tags" role="group" aria-label="阶级与盟约">
        ${[...operatorGroups].map(([id, group]) => `<button class="selection-tag" type="button" data-action="choose"
          data-key="operator-group" data-picker-group="${id}" aria-expanded="false" aria-controls="picker-operator-group">
          <span class="selection-tag-mark" aria-hidden="true"></span>${escape(group.name)}</button>`).join('')}
      </div>
      ${popoverPickerPanel('operator-group', '干员', '搜索名称或简称')}
    </div>
  </details>`
}

function gearPresetControls(target: 'main' | 'civilight', slots: number) {
  if (!slots) return ''
  return `<div class="gear-preset-actions selection-tags" role="group" aria-label="${target === 'civilight' ? '魔王装备预设' : '装备预设'}">
    ${slots >= 2 ? inlinePicker(`gear-preset-${target}`, '转职盟约', '转职', 'selection-tag') : ''}
    <button class="selection-tag" type="button" id="preset-scopes-${target}" data-action="preset-scopes"
      data-gear-target="${target}">全装进阶狙击镜</button>
  </div>`
}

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

function bondStackInput(id: string, value: number) {
  const [min, max] = bondNumberFields.stacks
  const label = `${bonds[id].name}层数（上限 ${max} 层）`
  return `<label class="bond-control bond-value bond-value--stacks">
    <input type="number" data-bond="${id}" min="${min}" max="${max}" step="1" value="${value}"
      aria-label="${escape(label)}" aria-describedby="bond-error-${id}" />
    <span>/ ${max} 层</span>
  </label>`
}

const bondIds = [...modeledBonds.keys(), 'indomShip']
const coreParameterIds = Object.keys(coreBondSettings) as CoreBondSetting[]
const bondParameterIds = [...modeledBonds]
  .flatMap(([id, { stacks, upgrade }]) => {
    const mainControls = Number(stacks !== undefined) + Number(upgrade !== undefined)
    if (mainControls === 0) return []
    const extraControls = coreParameterIds.filter(key => coreBondSettings[key].bond === id).length
    return [{ id, controlCount: mainControls + extraControls }]
  })
  .sort((left, right) => left.controlCount - right.controlCount)
  .map(({ id }) => id)

const strategyIds = [...modeledStrategies]

function selectionTag(kind: 'bond' | 'strategy' | 'support', id: string, { name, description = '' }: { name: string; description?: string }, selected: boolean, modeled: boolean) {
  const tooltip = kind === 'bond' ? modeledBonds.get(id)?.toggle?.tooltip : undefined
  const title = escape(modeled ? tooltip ?? description : `待建模\n${description}`)
  const style = modeled ? 'selection-tag' : 'selection-tag selection-tag--pending'
  if (kind === 'bond' && !modeled) {
    return `<span class="${style}" tabindex="0" data-tooltip="${title}">${escape(name)}</span>`
  }
  const controls = kind === 'bond' && bondParameterIds.includes(id) ? ` aria-controls="bond-parameter-${id}"` : ''
  return `<button class="${style}" type="button" data-action="${kind}-toggle" data-id="${id}"
    aria-pressed="${selected}"${controls} data-tooltip="${title}"><span class="selection-tag-mark" aria-hidden="true"></span>${escape(name)}</button>`
}

function selectedSupports(scenario: Scenario) {
  return scenario.supports.filter(id => canUseSupport(id, scenario))
}

function supportTimeValue(scenario: Scenario, id: SupportId) {
  return String(scenario.supportStartTimes[id] ?? (id === 'tocka' ? '' : 0))
}

function supportParameters(scenario: Scenario) {
  const chosen = supportIds.map(id => {
    const { name, skill } = supports[id]
    return `<button class="selection-tag" type="button" id="support-selected-${id}" data-action="support-toggle"
      data-id="${id}" aria-label="移除${escape(name)} ${skill.code}" hidden>${escape(name)} <span>${skill.code}</span><span aria-hidden="true">×</span></button>`
  })
  const times = supportIds.map(id => {
    const { name, skill } = supports[id]
    const label = `${name} ${skill.code}${id === 'silverash' || id === 'reed' ? ' · 首次命中' : ''}`
    return `<label class="effect-parameter" id="support-time-${id}" hidden>
      <span>${escape(label)}</span>
      <input type="number" data-support-time="${id}" min="0" step="any" value="${supportTimeValue(scenario, id)}"
        ${id === 'tocka' ? 'placeholder="自动" aria-describedby="tocka-help"' : ''} inputmode="decimal">
      <span>秒</span>
    </label>`
  })
  const attackRow = (field: 'skadi-attack' | 'support-attack', value: number | null) => {
    const skadi = field === 'skadi-attack'
    return `<label class="effect-parameter" id="${field}-field">
      <span><span class="visually-hidden">${skadi ? '浊心斯卡蒂' : '魔王'}</span>战斗攻击力</span>
      <input type="number" id="${field}" min="${supportAttackRange[0]}" max="${supportAttackRange[1]}"
        step="1" value="${value ?? ''}" inputmode="numeric"${skadi ? ` placeholder="${defaultSkadiAttack}"`
          : ' aria-describedby="support-attack-help"'}>
    </label>`
  }
  const civilightFields = (Object.keys(civilightAttackFields) as CivilightAttackField[]).map(key => {
    const { label, max } = civilightAttackFields[key]
    return `<label class="effect-parameter" id="civilight-${key}-field" hidden>
      <span>${label}</span>
      <input id="civilight-${key}" type="number" min="0" max="${max}" step="1" inputmode="numeric"
        data-civilight-attack="${key}" value="${scenario.civilightAttack[key]}">
    </label>`
  })
  const slots = civilightProfile(scenario.civilightLoadout?.elite ?? true).equipmentSlots
  const chevron = '<i class="chevron" aria-hidden="true"></i>'
  return `<div class="selection-tags removable-tags" id="support-selected" role="group" aria-label="已选辅助干员" hidden>${chosen.join('')}</div>
  <div class="support-parameters">
    <details id="support-times" hidden>
      <summary>生效时间${chevron}<span class="section-selection" id="support-time-summary"></span></summary>
      <button type="button" class="selection-tag" id="reset-support-times" data-action="reset-support-times" aria-label="重置辅助生效时间">重置</button>
      <div class="support-fields">
        ${times.join('')}
        <p class="result-note" id="tocka-help" hidden>冻河留空时，技能首次就绪或开启即触发。填 0 则从窗口起点生效。</p>
      </div>
    </details>
    <details id="civilight-parameters" hidden>
      <summary>魔王 S2${chevron}<output class="result-note" id="support-inspiration" for="support-attack"></output></summary>
      <div class="support-fields">
        ${attackRow('support-attack', scenario.supportAttack)}
        ${civilightFields.join('')}
        <p class="result-note" id="support-attack-help">攻击力留空时按配置自动计算。</p>
      </div>
      <div class="gear-grid" id="civilight-gear" hidden>
        ${gearPresetControls('civilight', slots)}
        ${Array.from({ length: slots }, (_, i) => {
          const id = scenario.civilightLoadout?.gear[i]
          return pickerField(`gear-civilight-${i}`, `魔王装备 ${i + 1}`, id === null ? '待确认' : equipment[id ?? 'none'].label)
        }).join('')}
      </div>
    </details>
    <details id="skadi-parameters" hidden>
      <summary><span id="skadi-title"></span>${chevron}<output class="result-note" id="skadi-inspiration" for="skadi-attack"></output></summary>
      <div class="support-fields">${attackRow('skadi-attack', scenario.skadiAttack)}</div>
    </details>
    <details id="tocka-parameters" hidden>
      <summary>冻河 S2${chevron}<output class="result-note" id="tocka-bonus"></output></summary>
      <div class="effect-parameter" id="tocka-state">
        <span>干员状态</span>${operatorPhase(scenario.tockaElite, 'tocka')}
      </div>
    </details>
  </div>`
}

function showCoreBondParameter(key: CoreBondSetting, scenario: Scenario, advanced: boolean) {
  const field = coreBondSettings[key]
  if ('advanced' in field && !advanced) return false
  if (field.bond !== 'lethaniaShip') return true
  return hasBond(scenario, field.bond) && (key !== 'lethaniaBandSeconds' || Number(scenario.coreBonds.lethaniaBands) > 0)
}

function coreBondParameter(key: CoreBondSetting, scenario: Scenario, advanced: boolean) {
  const field = coreBondSettings[key]
  const value = scenario.coreBonds[key]
  const hidden = showCoreBondParameter(key, scenario, advanced) ? '' : ' hidden'
  const step = 'step' in field ? field.step : 1
  const label = `<span class="core-bond-label">${field.label}</span>`
  return 'max' in field
    ? `<label class="core-bond-parameter bond-control bond-value" id="bond-condition-${key}"${hidden}>
        ${label}
        <span class="core-bond-value">
          <input data-core-bond="${key}" type="number" min="0" max="${field.max}" step="${step}" inputmode="${step < 1 ? 'decimal' : 'numeric'}" value="${value}">
          <span aria-hidden="true">${field.unit}</span>
        </span>
      </label>`
    : `<label class="core-bond-parameter bond-tier" id="bond-condition-${key}"${hidden}>
        <input type="checkbox" data-core-bond="${key}"${value ? ' checked' : ''}>
        <span class="bond-control">${label}<span class="bond-tier-mark" aria-hidden="true">✓</span></span>
      </label>`
}

function bondParameters(id: string, scenario: Scenario, setting?: BondSetting) {
  const values = setting ?? defaultBond(id)
  const { stacks, upgrade } = modeledBonds.get(id)!
  const label = upgrade ? upgrade.label ?? `${upgrade.count} 人进阶` : ''
  const advanced = !!upgrade && values.count >= upgrade.count
  return `<div class="bond-parameter" id="bond-parameter-${id}"${setting ? '' : ' hidden'}>
    <span class="bond-name">${escape(bonds[id].name)}</span>
    <div class="bond-controls">
      <div class="bond-primary-controls">
        ${stacks !== undefined ? bondStackInput(id, values.stacks) : ''}
        ${upgrade ? `<label class="bond-tier">
          <input type="checkbox" id="bond-upgrade-${id}" data-bond-upgrade="${id}"
            aria-label="${escape(`${bonds[id].name} ${label}`)}"${advanced ? ' checked' : ''}>
          <span class="bond-control"><span class="bond-tier-mark" aria-hidden="true">✓</span>${escape(label)}</span>
        </label>` : ''}
      </div>
      ${coreParameterIds.filter(key => coreBondSettings[key].bond === id).map(key => coreBondParameter(key, scenario, advanced)).join('')}
    </div>
    ${stacks !== undefined ? `<p id="bond-error-${id}" class="bond-error" role="status"></p>` : ''}
  </div>`
}

function morphsParameters(skill: Skill, stats: Profile, scenario: Scenario, sleepImmune?: boolean) {
  const { morphs, moduleId } = scenario
  const tokenLimit = morphsTokenLimit(skill, stats)
  const field = (id: string, key: keyof typeof morphsLimits, label: string, unit: string, max: number = morphsLimits[key]) =>
    `<label class="bond-parameter">
      <span class="bond-name">${label}</span>
      <span class="bond-controls"><span class="bond-control bond-value bond-value--stacks">
        <input type="number" id="${id}" data-morphs-number="${key}" min="0" max="${max}" step="1"
          inputmode="numeric" value="${Math.min(max, morphs[key])}">
        <span aria-hidden="true">${unit}</span>
      </span></span>
    </label>`
  return `<section class="bond-parameters" id="morphs-parameters" aria-labelledby="morphs-parameters-title">
    <h4 id="morphs-parameters-title">可改参数</h4>
    <div class="bond-parameter-list">
      ${field('morphs-attackers', 'attackers', '参战卡尔顿', '只', tokenLimit)}
      ${field('morphs-penetration', 'penetrationStacks', '初始法穿', '层')}
      ${skill.code !== 'S2' ? field('morphs-defeats', 'defeats', '每次击倒卡尔顿', '只', tokenLimit) : ''}
      ${skill.code === 'S1' ? field('morphs-first-stacks', 'firstCastStacks', '首发增伤', '层') : ''}
      ${skill.code === 'S3' ? conditionField('morphs-splash', '其他目标的溅射命中 Boss', morphs.splash) : ''}
      ${moduleId ? `<div class="bond-parameter">
        <span class="bond-name">阻挡条件</span>
        <div class="bond-controls"><label class="bond-tier">
          <input type="checkbox" id="morphs-blocked"${morphs.blocked ? ' checked' : ''}>
          <span class="bond-control"><span class="bond-tier-mark" aria-hidden="true">✓</span>目标被卡尔顿阻挡</span>
        </label></div>
      </div>` : ''}
    </div>
    ${skill.code === 'S2' && sleepImmune ? '<p class="result-note">当前目标免疫沉睡。</p>' : ''}
  </section>`
}

function lapplandParameters(skill: Skill, { lappland }: Scenario, open: boolean) {
  return `<details class="bond-parameters" id="lappland-parameters" aria-labelledby="lappland-parameters-title"${open ? ' open' : ''}>
    <summary id="lappland-parameters-title">可改参数<i class="chevron" aria-hidden="true"></i></summary>
    <div class="bond-parameter-list">
      <label class="bond-parameter">
        <span class="bond-name">开技前在场</span>
        <span class="bond-controls"><span class="bond-control bond-value bond-value--stacks">
          <input type="number" id="lappland-field-seconds" min="0" max="${lapplandLimits.fieldSeconds}" step="1"
            inputmode="numeric" placeholder="自动" value="${lappland.fieldSeconds ?? ''}"
            aria-describedby="lappland-parameters-note">
          <span aria-hidden="true">秒</span>
        </span></span>
      </label>
      ${skill.code === 'S3' ? `<label class="bond-parameter">
        <span class="bond-name">散开后追敌</span>
        <span class="bond-controls"><span class="bond-control bond-value bond-value--stacks">
          <input type="number" id="lappland-travel-seconds" min="0" max="${lapplandLimits.travelSeconds}" step="0.1"
            inputmode="decimal" value="${lappland.travelSeconds}" aria-describedby="lappland-parameters-note">
          <span aria-hidden="true">秒</span>
        </span></span>
      </label>` : ''}
      <div class="bond-parameter">
        <span class="bond-name">攻击范围</span>
        <div class="bond-controls"><label class="bond-tier">
          <input type="checkbox" id="lappland-body-hits"${lappland.bodyHits ? ' checked' : ''}>
          <span class="bond-control"><span class="bond-tier-mark" aria-hidden="true">✓</span>本体能打到 Boss</span>
        </label></div>
      </div>
    </div>
    <p class="result-note" id="lappland-parameters-note">留空按首次技力充满估算。${skill.code === 'S3' ? '狼群先散开 1.3 秒，再按填入的时间追到 Boss。' : ''}</p>
  </details>`
}

function operatorPhase(elite: boolean | null, support?: 'tocka') {
  const disabled = elite === null ? ' disabled' : ''
  const prefix = support ? `${support}-` : ''
  return `<div class="segments" role="group" aria-label="${support ? '冻河状态' : '干员状态'}">
    <button type="button" data-action="${prefix}normal" aria-pressed="${elite === false}"${disabled}>初始</button>
    <button type="button" data-action="${prefix}elite" aria-pressed="${elite === true}"${disabled}>精锐</button>
  </div>`
}

function conditionField(id: string, label: string, checked: boolean) {
  return `<label class="bond-tier">
    <input type="checkbox" id="${id}"${checked ? ' checked' : ''}>
    <span class="bond-control"><span class="bond-tier-mark" aria-hidden="true">✓</span>${label}</span>
  </label>`
}

function gearParameters(scenario: Scenario, items: ReturnType<typeof worn>) {
  const number = (key: keyof typeof gearNumbers, label: string, max: number | null, unit: string, step: number | 'any' = 1) => `
    <label class="bond-parameter"><span class="bond-name">${label}</span>
      <span class="bond-control bond-value gear-parameter-value"><input type="number" data-gear-number="${key}" min="0"
        ${max === null ? 'placeholder="自动"' : `max="${max}"`} step="${step}" inputmode="${step === 1 ? 'numeric' : 'decimal'}"
        value="${scenario[key] ?? ''}"><span aria-hidden="true">${unit}</span></span>
    </label>`
  const hasUltimate = items.some(item => item.ultimateHammer)
  const equippedHammers = gearHammerKinds(items)
  const hasElectric = equippedHammers.has('electric') || hasUltimate && gearHammerKinds(items, scenario.gearHammerMask).has('electric')
  const fields = [
    items.some(item => item.castAttack) ? number('gearPriorCasts', '此前已开技能', numberFields.gearPriorCasts[1], '次') : '',
    items.some(item => item.redeployAttack) ? number('gearRedeploys', '此前已再部署', numberFields.gearRedeploys[1], '次') : '',
    items.some(item => item.kinetic) ? number('gearKineticStacks', '已有动能层数', numberFields.gearKineticStacks[1], '层') : '',
    items.some(item => item.deploymentDamage) ? number('gearFlagFieldSeconds', '开算时已在场', null, '秒', 'any') : '',
    items.some(item => item.defeatSp) ? `<div id="gear-drum-parameters" hidden>
      <label class="bond-parameter" for="gear-drum-times"><span class="bond-name">小鼓击倒时间</span>
        <span class="bond-control bond-value drum-defeat-input">
          <input id="gear-drum-times" type="text" placeholder="4, 8, 8"
            aria-describedby="gear-drum-help gear-drum-error" value="${scenario.gearDrumDefeatTimes.join(', ')}" autocomplete="off">
        </span>
      </label>
      <p class="gear-note" id="gear-drum-help">填写攻击范围内触发小鼓的时间，单位为秒。同一秒触发多次可重复填写。</p>
      <p class="gear-note drum-defeat-error" id="gear-drum-error" role="status" hidden></p>
    </div>` : '',
    hasUltimate && equippedHammers.size < hammerOptions.length ? `<div class="bond-parameter"><span class="bond-name">队友携带的重锤</span>
      <div class="bond-controls">${hammerOptions.map(({ kind, label }, index) =>
        equippedHammers.has(kind) ? '' : conditionField(`gear-hammer-${index}`, label, (scenario.gearHammerMask & (1 << index)) !== 0)).join('')}
      </div></div>` : '',
    hasElectric ? conditionField('gear-palsy', '开场时 Boss 已有 1 层麻痹', scenario.gearPalsy) : '',
    hasElectric ? number('gearBossAttackInterval', 'Boss 攻击间隔（0 为不攻击）', 60, '秒', 0.1) : '',
  ].filter(Boolean)
  return fields.length ? `<details class="bond-parameters" id="gear-parameters">
    <summary>可改参数<i class="chevron" aria-hidden="true"></i></summary>
    <div class="bond-parameter-list">${fields.join('')}</div>
  </details>` : ''
}

const gearNumbers = {
  gearPriorCasts: true, gearRedeploys: true, gearKineticStacks: true, gearBossAttackInterval: true, gearFlagFieldSeconds: true,
} as const

function thorn2Parameters(scenario: Scenario) {
  return `<details class="bond-parameters" id="thorn2-parameters">
    <summary>可改参数<i class="chevron" aria-hidden="true"></i></summary>
    <div class="bond-parameter-list">
      ${conditionField('thorn2-doubled-speed', '视界攻速翻倍', scenario.thorn2DoubledSpeed)}
      ${scenario.skill !== 'skchr_thorn2_1' ? `
        ${conditionField('thorn2-nearby-ally', '攻击范围内有其他干员', scenario.thorn2NearbyAlly)}
        ${conditionField('thorn2-alchemy-hits', '炼金单元持续覆盖 Boss', scenario.thorn2AlchemyHits)}
      ` : ''}
    </div>
  </details>`
}

function timelineParameters(scenario: Scenario) {
  const { skill } = scenario
  if (!hasTimelineModel(scenario.operator, skill, scenario.tier)) return ''
  const labels = scenario.tier < 6 ? fixedTierParameters[skill] : undefined
  const number = (id: string, label: string, value: number, min: number, max: number, step: number, unit: string) => `
    <label class="bond-parameter"><span class="bond-name">${label}</span>
      <span class="bond-control bond-value"><input id="${id}" type="number" min="${min}" max="${max}" step="${step}"
        value="${value}"><span aria-hidden="true">${unit}</span></span>
    </label>`
  const companion = labels?.companion ?? (skill.startsWith('skchr_cerber_') ? '周围有其他友方单位'
    : skill === 'skchr_skadi2_3' ? '周围有友方干员'
    : skill.startsWith('skchr_chen2_') ? '场上有水地形'
    : skill.startsWith('skchr_shwaz_') ? '场上有其他狙击干员'
    : skill === 'skchr_reed2_2' ? '两名干员的火球都能命中 Boss'
    : skill.startsWith('skchr_excu2_') ? '编入其他拉特兰干员'
    : skill === 'skchr_angel2_2' ? '成功偷取友方攻速'
    : skill.startsWith('skchr_aphris_') ? '中继器在场且折射命中'
    : skill.startsWith('skchr_dminon_') ? '技能结束时撤退'
    : skill.startsWith('skchr_kalts_') ? 'Mon3tr 能持续攻击 Boss'
    : skill.startsWith('skchr_mcnist_') ? '结构性原理能攻击 Boss'
    : skill.startsWith('skchr_phatom_') ? '镜中虚影能攻击 Boss'
    : skill === 'skchr_dusk_3' ? '小自在能攻击 Boss'
    : skill === 'skchr_oblvns_2' ? '使用风琴音色'
    : skill.startsWith('skchr_ray_') ? 'Boss 位于沙地兽侦察区域'
    : skill.startsWith('skchr_orchd2_') ? '部署点邻近上次部署位置'
    : skill.startsWith('skchr_mlyss_') ? '复制远程干员' : '')
  const special = labels?.special ?? (skill === 'skchr_typhon_2' ? '技能已经永久生效'
    : skill === 'skchr_chen2_2' ? '蓄力完成'
    : skill === 'skchr_ash_2' ? 'Boss 能被闪光弹晕眩'
    : skill === 'skchr_ash_3' ? '破墙弹撞到高台'
    : skill.startsWith('skchr_nymph_') ? '开技能时 Boss 已处于凋亡爆发'
    : skill.startsWith('skchr_blaze2_') ? '开技能时 Boss 已处于灼燃爆发'
    : /^skchr_thumpy_[23]$/.test(skill) ? 'Boss 始终处于技能地面区域'
    : skill === 'skchr_angel2_3' ? '投递炮击命中 Boss'
    : skill === 'skchr_hsgma2_3' ? '持续期满后结算 11 秒四连击'
    : skill === 'skchr_lin_1' ? '切换至技能状态'
    : skill === 'skchr_narant_2' ? '回旋投射物折返时命中 Boss'
    : skill === 'skchr_narant_3' ? '投射物回收时的范围伤害命中 Boss'
    : skill === 'skchr_marcil_2' ? '使魔已升级'
    : skill === 'skchr_marcil_3' ? '完成追加吟唱'
    : skill === 'skchr_dminon_2' ? '技能已经永久生效'
    : skill.startsWith('skchr_kalts_') ? '技能末结算一次结晶损毁'
    : skill === 'skchr_ling_3' ? '召唤物已合并'
    : skill === 'skchr_radian_2' ? '每轮三发子弹都命中'
    : skill === 'skchr_phenxi_2' ? 'Boss 命中最远端爆炸'
    : skill === 'skchr_phenxi_3' ? 'Boss 位于主爆点'
    : skill.startsWith('skchr_leizi2_') ? '蓄力达到上限后开技'
    : skill === 'skchr_oblvns_2' ? '处于 Fever'
    : skill === 'skchr_makoto_3' ? '切换为俄耳甫斯'
    : skill === 'skchr_necras_3' ? '特殊仆役已完成一次升级'
    : skill === 'skchr_clemnt_2' ? 'Boss 持续处于放逐舱漩涡'
    : skill === 'skchr_phatm2_2' ? '本能的召唤命中 Boss'
    : skill === 'skchr_haruka_2' ? '技能已经永久生效'
    : skill === 'skchr_mantra_3' ? 'Boss 开技前已有两层麻痹'
    : /^skchr_oxi_[12]$/.test(skill) ? '足迹持续命中 Boss'
    : skill === 'skchr_swire2_2' ? '触发前炸弹已在场满三秒'
    : skill === 'skchr_swire2_3' ? '窗口结束时主动关闭技能'
    : skill === 'skchr_titi_2' ? 'Boss 在睡眠范围内'
    : /^skchr_titi_[13]$/.test(skill) ? 'Boss 持续处于非移动状态'
    : skill.startsWith('skchr_wang_') ? '棋子连线达到三层'
    : skill.startsWith('skchr_orchd2_') ? '部署后首次开启技能'
    : skill === 'skchr_chyue_1' ? '按满充能三段释放'
    : skill === 'skchr_chyue_2' ? 'Boss 已受止戈影响'
    : skill === 'skchr_chyue_3' ? '已完成五次启动' : '')
  const contactName = labels?.contacts ?? (skill === 'skchr_cetsyr_2' ? '微尘碰撞次数'
    : /^skchr_(ela|doroth)_/.test(skill) ? 'Boss 触发陷阱数'
    : skill.startsWith('skchr_nymph_') ? '开技前天赋层数'
    : skill.startsWith('skchr_dusk_') ? '开技前天赋层数'
    : skill.startsWith('skchr_thumpy_') ? '开技前天赋层数'
    : skill === 'skchr_hsgma2_2' ? '每圈盾牌命中次数'
    : skill.startsWith('skchr_lin_') ? '琉璃璧破碎次数'
    : /^skchr_marcil_[13]$/.test(skill) ? '开技前额外魔力'
    : /^skchr_(mgllan_[23]|ling_[123]|radian_[123]|necras_[123])$/.test(skill) ? '能命中 Boss 的召唤物数量'
    : skill === 'skchr_phenxi_2' ? '命中 Boss 的灼痕次数'
    : skill === 'skchr_yato2_3' ? '空中回旋命中次数'
    : skill === 'skchr_oblvns_1' ? '音符命中数'
    : /^skchr_oblvns_[23]$/.test(skill) ? '场上音符数'
    : skill === 'skchr_haruka_2' ? '治疗后能溅射到 Boss 的友军数'
    : skill === 'skchr_mantra_3' ? '开技能的其他友军数'
    : skill === 'skchr_swire2_1' ? '转为治疗的攻击次数'
    : skill === 'skchr_swire2_2' ? '触碰的香槟炸弹数'
    : skill === 'skchr_ray_3' ? '开技前剩余子弹'
    : skill.startsWith('skchr_wang_') ? 'Boss 触发的棋子数'
    : skill === 'skchr_orchd2_1' ? '是否还有充能（0 或 1）'
    : skill === 'skchr_orchd2_3' ? '贯穿箭矢命中次数'
    : skill.startsWith('skchr_mlyss_') ? '能命中 Boss 的流形数' : '')
  const incoming = labels?.incoming ?? (skill === 'skchr_mcnist_2' ? '屏障被打破间隔'
    : skill.startsWith('skchr_wang_') ? '棋子触发间隔'
    : skill === 'skchr_haruka_2' ? '浮泡被打破间隔'
    : 'Boss 攻击间隔（0 为不攻击）')
  const flow = skill.startsWith('skchr_mlyss_')
  const fields = [
    skill === 'skchr_snhunt_2' && (selectedSkill(scenario)?.maxCharges ?? 1) > 1
      ? conditionField('six-companion', '攒满两次充能后连续释放', scenario.sixCompanion) : '',
    labels?.blocked || /^skchr_(gvial2|horn|lessng|acfend|acpion|hsgma2)_|^skchr_chen2_2$/.test(skill)
      ? conditionField('six-blocked', labels?.blocked ?? (skill === 'skchr_chen2_2' ? 'Boss 位于霰弹高伤区' : '本体持续阻挡 Boss'), scenario.sixBlocked) : '',
    skill === 'skchr_rosmon_3'
      ? conditionField('rosmontis-splash', '其他被阻挡目标的溅射命中 Boss', scenario.rosmontisSplash) : '',
    companion ? conditionField('six-companion', companion, scenario.sixCompanion) : '',
    skill === 'skchr_leizi2_3' ? `<div class="leizi-parameters">
      ${conditionField('six-special', '满蓄力开技', scenario.sixSpecial)}
      <label class="core-bond-parameter bond-control bond-value">
        <span class="core-bond-label"><span>每击</span>电流命中</span>
        <span class="core-bond-value">
          <input id="six-contacts" type="number" min="0" max="24" step="1" inputmode="numeric"
            aria-describedby="six-contacts-error" placeholder="自动" title="上限 24 次，留空或填 0 自动计算" value="${scenario.sixContacts || ''}">
          <span aria-hidden="true">次</span>
        </span>
      </label>
    </div><p id="six-contacts-error" class="bond-error" role="status"></p>` : special ? conditionField('six-special', special, scenario.sixSpecial) : '',
    labels?.incoming || /^skchr_(hsguma|hsgma2|nian|lessng|crosly|phatm2|wang)_|^skchr_(mudrok_2|rmixer_[13]|dminon_3|mcnist_2|haruka_[23]|mantra_3|oxi_2|excu2_2)$/.test(skill)
      ? number('six-incoming', incoming, scenario.sixIncomingInterval, 0, 60, 0.1, '秒') : '',
    contactName ? number('six-contacts', contactName, scenario.sixContacts, ...numberFields.sixContacts, 1, '') : '',
    skill === 'skchr_skadi2_3' ? conditionField('six-contact', '海嗣范围覆盖 Boss', scenario.sixContacts > 0) : '',
    labels?.selfHp || /^skchr_(zuole|hsgma2|phenxi|titi|chyue)_/.test(skill)
      ? number('six-self-hp', labels?.selfHp ?? '本体生命比例', scenario.sixSelfHp, ...numberFields.sixSelfHp, 1, '%') : '',
    flow ? number('six-flow-attack', '复制后的流形攻击力', scenario.sixFlowAttack, ...numberFields.sixFlowAttack, 1, '') : '',
    flow ? number('six-flow-interval', '流形攻击间隔', scenario.sixFlowInterval, 0.1, 10, 0.01, '秒') : '',
    flow ? conditionField('six-flow-arts', '流形造成法术伤害', scenario.sixFlowArts) : '',
  ].filter(Boolean)
  return fields.length ? `<details class="bond-parameters" id="tier-six-parameters">
    <summary>可改参数<i class="chevron" aria-hidden="true"></i></summary>
    <div class="bond-parameter-list">${fields.join('')}</div>
  </details>` : ''
}

function combatConditionParameters(scenario: Scenario) {
  const { skill, moduleId } = scenario
  if (lemuenSkillIds.includes(skill)) return `<details class="bond-parameters" id="lemuen-parameters">
    <summary>可改参数<i class="chevron" aria-hidden="true"></i></summary>
    <div class="bond-parameter-list">
      ${skill !== 'skchr_lemuen_1' ? `<label class="bond-parameter"><span class="bond-name">开技前在场</span>
        <span class="bond-control bond-value"><input id="lemuen-field-seconds" type="number" min="0" max="${lemuenLimits.fieldSeconds}"
          step="any" placeholder="自动" value="${scenario.lemuenFieldSeconds ?? ''}"><span aria-hidden="true">秒</span></span></label>` : ''}
      ${scenario.operator === 'chess_char_6_18_a' ? `<label class="bond-parameter"><span class="bond-name">迅捷层数</span>
        <span class="bond-control bond-value"><input id="lemuen-swift-stacks" type="number" min="0" max="${lemuenLimits.swiftStacks}"
          step="1" value="${scenario.lemuenSwiftStacks}"><span aria-hidden="true">层</span></span></label>` : ''}
      ${conditionField('lemuen-wanted', 'Boss 持续处于拉特兰攻击范围', scenario.lemuenWanted)}
    </div>
  </details>`

  const fields = [
    scenario.operator === 'wisdel' && skill === 'skchr_wisdel_2'
      ? conditionField('wisdel-full-splash', '满溅射', scenario.wisdelFullSplash) : '',
    skill === 'skchr_svrash_1' ? conditionField('silverash-melee', '使用近战攻击', scenario.silverashMelee) : '',
    moduleId === 'uniequip_002_huang' ? conditionField('huang-blocked', '本体持续阻挡 Boss', scenario.huangBlocked) : '',
    moduleId === 'uniequip_003_huang' ? conditionField('huang-above-half', '本体生命高于 50%', scenario.huangAboveHalf) : '',
    moduleId === 'uniequip_002_acguad' ? conditionField('sharp-blocked', 'Boss 处于阻挡状态', scenario.sharpBlocked) : '',
  ].filter(Boolean)
  return fields.length ? `<details class="bond-parameters" id="direct-attack-parameters">
    <summary>可改参数<i class="chevron" aria-hidden="true"></i></summary>
    <div class="bond-parameter-list">${fields.join('')}</div>
  </details>` : ''
}

const makotoSplashNote = '结城理自己的总攻击已计入。其他 S.E.E.S. 成员的总攻击也可能覆盖 Boss，需要看成员配置和站位。'
const goldenglowSplashNote = '浮游单元按集中攻击 Boss 的期望计算。分头索敌后，能有多少额外爆炸波及 Boss 取决于其他目标的位置。'
const wisdelSplashNote = '残影爆炸按当前主目标结算。切换攻击目标后，留在附近敌人身上的残影可能额外炸到 Boss。'

const operatorSkillNotes: Partial<Record<string, string>> = {
  skchr_snhunt_1: '满弹部署，统计 30 秒。每次强力击触发一次裂云一击。空弹时按基础攻击间隔装填，模组使每次空弹装填增加一发。',
  skchr_snhunt_2: '满弹部署，统计 30 秒。默认技力足够就开技，两段均按非移动目标计算。特殊子弹不消耗普通子弹，裂云一击每次开技触发一次。',
  skchr_nymph_2: '怵然震爆的直击和随后一段溅射都会命中主目标，两段分别累积凋亡损伤。',
  skchr_rosmon_3: '可开启旁边被阻挡目标的溅射。地面 Boss 自身未被阻挡时，也可由这发溅射命中。余震数适用于每个落点。',
  skchr_morphs_2: '按普通血条结算。目标进入噩梦后，6 秒内受到相当于最大生命值 40% 的伤害才会惊醒。附近敌人惊醒时也可能波及 Boss，此部分取决于站位。',
  skchr_morphs_3: '默认按单 Boss 直击计算。若第二个目标的溅射也能命中 Boss，可开启额外一段 105% 法术伤害。该段按基础溅射倍率估算。',
  skchr_leizi2_1: '目前按一道斩击计算。多方向斩击重叠时，Boss 可能吃到多道，取决于双方站位。',
  skchr_leizi2_3: '默认技力就绪即开技，模组初始蓄力自动计入。电流留空或填 0 时按静止地面目标每次吃到四道首跳估算，对空无电流。反弹时可填写总命中数，追加命中按四向均分。',
  skchr_etlchi_2: '两道血镰的路径可以重叠。Boss 能否同时吃到两道取决于落点和站位，本技能的重叠伤害暂未建模。',
  skchr_makoto_1: makotoSplashNote,
  skchr_makoto_2: makotoSplashNote,
  skchr_makoto_3: makotoSplashNote,
  skchr_reed2_3: '附近带余烬的敌人被击倒时，爆炸能波及 Boss。连锁爆炸取决于小怪的站位和击倒顺序，暂未计入。',
  skchr_clemnt_3: '炮击按 Boss 自己的侵蚀爆发触发。附近敌人爆发触发的额外炮击可能覆盖 Boss，暂未计入。',
  skchr_accast_3: '按单落点计算。第二个目标的落点与 Boss 重叠时，额外溅射的结算仍需实测。',
  skchr_gdglow_1: goldenglowSplashNote,
  skchr_gdglow_2: goldenglowSplashNote,
  skchr_gdglow_3: goldenglowSplashNote,
  skchr_thorn2_2: '按一次开技的炼金单元覆盖计算。不同次开技留下的炼金区域重叠时，额外覆盖暂未计入。',
  skchr_thorn2_3: '按一次开技的炼金单元覆盖计算。不同次开技留下的炼金区域重叠时，额外覆盖暂未计入。',
  skchr_necras_1: '按填写的参战仆役数计算。小怪倒地后生成或升级新仆役带来的额外伤害取决于战况。',
  skchr_phenxi_2: '灼痕和最远端爆炸可分别命中 Boss。请按实际站位填写灼痕命中次数和最远端爆炸是否命中。',
  skchr_headb2_3: '锤击和高台扩散可分别命中 Boss。请按站位填写每轮能覆盖 Boss 的高台波数。',
  skchr_oxi_3: '默认每波计一枚投射物命中 Boss。多枚投射物同时覆盖时可出现额外伤害，取决于 Boss 的位置和体积。',
  skchr_haruka_2: '按填写的友军数计算治疗溅射，浮泡破碎产生的溅射另按所填间隔结算。',
  skchr_mcnist_2: '屏障破碎的范围伤害按填写的破碎间隔估算。两道屏障的覆盖取决于阻挡和站位。',
  skchr_doroth_2: '按填写的陷阱数结算。请只填实际能命中 Boss 的陷阱。',
  skchr_doroth_3: '按填写的陷阱数结算。请只填能波及 Boss 的陷阱，连锁起爆顺序采用简化估算。',
  skchr_ling_3: '多只召唤物的范围覆盖可重叠。请按实际站位填写能命中 Boss 的召唤物数。',
  skchr_mgllan_2: '多台无人机的范围覆盖可重叠。请按实际站位填写能命中 Boss 的召唤物数。',
  skchr_mgllan_3: '多台无人机的范围覆盖可重叠。请按实际站位填写能命中 Boss 的召唤物数。',
  skchr_ash_3: '破墙弹的落点由高台决定。请按实际站位设置是否撞到高台。',
  skchr_orchd2_3: '贯穿命中次数取决于箭矢路径。请按实际站位填写能命中 Boss 的箭数。',
  skchr_halo2_1: '攻击可在多个敌人间来回跳跃，经其他敌人弹回 Boss 的额外命中暂未建模。',
  skchr_halo2_3: '不同目标之间的伤害传导取决于站位和索敌，此联动暂未建模。',
  skchr_narant_1: '投射物可在敌人之间弹射。经旁边敌人再次弹回 Boss 的额外伤害暂未计入。',
  skchr_wisdel_1: wisdelSplashNote,
  skchr_wisdel_3: wisdelSplashNote,
  skchr_angel2_2: '自身耗弹触发的轰炸可以计入。其他干员耗弹触发的轰炸能否覆盖 Boss，取决于该干员的攻击范围。',
  skchr_angel2_3: '可设置投递炮击和自身耗弹轰炸能否命中 Boss。其他干员耗弹触发的额外轰炸取决于队友的攻击范围。',
  skchr_lmlee_3: '统计永续生效后的 30 秒。「但思善恶」按部署后每 3 秒成功扣费叠层，假定老鲤全程在场。',
  skchr_closur_3: '援军阻挡可以提高可露希尔对 Boss 的伤害。每 9 次攻击增加可同时攻击的敌人数，单个 Boss 每次受到一段伤害。',
  skchr_kalts2_2: '按医疗单元每发都覆盖 Boss 结算真实伤害，统计至打完弹药。',
  skchr_aglna2_2: '统计从触发技能开始，包含最初 2.5 秒吟唱和之后 22 秒输出。天赋附伤按失重后的目标重量计算。',
  skchr_aglna2_3: '按持续命中单 Boss 结算，直到弹药耗尽。主击为物理伤害，另按失重后的目标重量计算天赋法伤。',
}

function renderControls(switchingPlan: boolean) {
  const scenario = current()
  const controls = element('form-controls')
  const op = operators[scenario.operator]
  const stats = op ? profile(scenario) : undefined
  const bondNames = stats?.bondIds.map(id => bonds[id]?.name).filter(Boolean).join(' / ')
  const boss = bosses[scenario.boss]
  const slots = slotCount(scenario)
  const equipped = scenario.gear.slice(0, slots).filter(id => id && id !== 'none').length
  const module = stats ? selectedModule(scenario, stats) : undefined
  const surtrModule = module?.surtr
  const pallas = scenario.skill.startsWith('skchr_pallas_')
  const nearl = scenario.skill.startsWith('skchr_nearl2_')
  const nearlS3 = scenario.skill === 'skchr_nearl2_3'
  const nearlBlockedBySun = nearlS3 && scenario.nearlBlocker === 'sun'
  const morphsSkill = stats?.morphsToken ? selectedSkill(scenario) : undefined
  const lapplandSkill = stats?.lapplandDrones ? selectedSkill(scenario) : undefined
  const items = worn(scenario)
  const combinations = [...new Set(combineEquipment(scenario.gear.slice(0, slots)).combinedIds.map(id => equipment[id].name))]
  const scope = stats ? scopeBonuses(items, stats, module, selectedSkill(scenario)) : undefined
  const moduleDistance = !!module?.traitEffects?.[0]?.params.max_dist && scenario.skill !== 'skchr_lemuen_3'
  const skillDistance = ['skchr_heyak_3', 'skchr_pasngr_3', 'skchr_thorns_3', 'skchr_qiubai_3'].includes(scenario.skill)
  const hasRations = items.some(item => item.model === 'deployment-sp')
  const bondsOpen = controls.querySelector<HTMLDetailsElement>('#bond-group')?.open ?? true
  const showBondParameters = bondParameterIds.some(id => scenario.bondSettings[id])
  const openGroups = [...controls.querySelectorAll('details[open]')]
    .filter(group => !switchingPlan || !group.closest('#operator-parameters, .support-parameters'))
    .map(group => group.id)
  const strategyScroll = controls.querySelector('#strategy-tags')?.scrollTop ?? 0
  element('current-plan').textContent = planName(state, state.editing)
  element<HTMLButtonElement>('copy-plan').disabled = !op || state.plans.length >= maxPlans
  element<HTMLButtonElement>('batch-add').disabled = !availablePlans(state)
  element('show-comparison').hidden = state.plans.length < 2
  element('share-copy-actions').hidden = !op
  const operatorTooltip = scenario.operator === 'chess_char_5_13_a'
    ? '本体血量变化对输出影响较小，模组攻速按满血档计算。'
    : scenario.operator === 'wisdel' && scenario.skill === 'skchr_wisdel_2'
      ? '「满溅射」默认开启，前半段三发主弹及余震均覆盖 Boss。关闭后，前半段每轮只计一发直击及其余震。过载每轮默认四发全中，残影爆炸按 Boss 身上的残影计算期望。'
      : scenario.tier >= 5 || scenario.operator === 'chess_char_2_05_a' ? operatorSkillNotes[scenario.skill] : undefined
  controls.innerHTML = `
    <section class="form-group">
      ${operatorPicker(op ? sectionHeading('干员', op.name) : sectionHeading('选择干员'), operatorTooltip)}
      <div class="state-row">
        ${operatorPhase(op ? scenario.elite : null)}
        ${op ? `<span class="state-meta">
          <span>${catalog.roman[scenario.tier]} 阶 · ${op.source}</span>
          ${bondNames ? `<span>${escape(bondNames)}</span>` : ''}
        </span>` : ''}
      </div>
      ${op && Object.keys(op.tiers).length > 1 ? selectField('tier', '自选阶级', String(scenario.tier),
        Object.keys(op.tiers).map(tier => ({ id: tier, name: `${catalog.roman[Number(tier)]} 阶` }))) : ''}
      ${selectField('skill', '技能', scenario.skill, stats?.skillOptions.length ? stats.skillOptions.map(item => ({
        id: item.id, name: item.name, code: item.code,
        detail: `${item.level} 级${hasOutputModel(scenario.operator, item.id, scenario.tier) ? '' : ' · 待建模'}`,
      })) : [{ id: '', name: op ? '无可用技能' : '—' }])}
      ${stats ? (stats.moduleIds.length ? selectField('module', '模组', scenario.moduleId,
        [...stats.moduleIds.map(id => ({ id, name: modules[id].name, detail: `${stats.moduleLevel} 级` })), { id: '', name: '未装备' }]) : '')
        : selectField('module', '模组', '', [{ id: '', name: '—' }], true)}
      ${op?.fixedPotentialRank !== undefined ? selectField('potential', '潜能', String(op.fixedPotentialRank),
        [{ id: String(op.fixedPotentialRank), name: `${op.fixedPotentialRank + 1} 潜`, detail: '系统预设' }], true)
        : op?.potentialLabels?.length ? selectField('potential', '潜能', String(scenario.potentialRank), [
          { id: '0', name: '1 潜' },
          ...op.potentialLabels.map((detail, index) => ({ id: String(index + 1), name: `${index + 2} 潜`, detail })),
        ]) : ''}
      ${surtrModule ? `<label class="blocked-option"><input type="checkbox" id="surtr-blocked" ${scenario.surtrBlocked ? 'checked' : ''}>目标正被史尔特尔阻挡</label>` : ''}
      ${pallas ? `
        <label class="effect-parameter">帕拉斯生命
          <input type="number" id="pallas-hp" min="0" max="100" step="1" value="${scenario.pallasHp}">%
        </label>
        <label class="blocked-option"><input type="checkbox" id="pallas-blocked" ${scenario.pallasBlocked ? 'checked' : ''}>目标正被帕拉斯阻挡</label>
        ${scenario.skill === 'skchr_pallas_3' ? `
          <label class="blocked-option"><input type="checkbox" id="pallas-front-ally" ${scenario.pallasFrontAlly ? 'checked' : ''}>三技能的精力充沛给了队友</label>` : ''}
      ` : ''}
      ${nearl && (nearlS3 || scenario.moduleId === 'uniequip_002_nearl2') ? `
        <label class="effect-parameter">阻挡目标
          <select id="nearl-blocker">
            <option value="none">未阻挡</option>
            <option value="self" ${scenario.nearlBlocker === 'self' ? 'selected' : ''}>耀骑士临光</option>
            ${nearlS3 ? `<option value="sun" ${nearlBlockedBySun ? 'selected' : ''}>耀阳</option>` : ''}
            <option value="ally" ${scenario.nearlBlocker === 'ally' ? 'selected' : ''}>其他友方</option>
          </select>
        </label>` : ''}
      ${scenario.skill === 'skchr_nearl2_2' ? `
        <label class="effect-parameter">部署命中次数
          <input type="number" id="nearl-deployment-hits" min="0" max="2" step="1" value="${scenario.nearlDeploymentHits}">
        </label>` : ''}
      ${nearlS3 ? `
        <label class="blocked-option"><input type="checkbox" id="nearl-sun-hits" ${nearlBlockedBySun || scenario.nearlSunHits ? 'checked' : ''} ${nearlBlockedBySun ? 'disabled' : ''}>耀阳召唤时命中目标</label>` : ''}
      <div id="operator-parameters" data-plan="${state.editing}">
        ${morphsSkill && stats ? morphsParameters(morphsSkill, stats, scenario, boss.sleepImmune) : ''}
        ${lapplandSkill ? lapplandParameters(lapplandSkill, scenario, openGroups.includes('lappland-parameters')) : ''}
        ${scenario.skill.startsWith('skchr_thorn2_') ? thorn2Parameters(scenario) : ''}
        ${combatConditionParameters(scenario)}
        ${timelineParameters(scenario)}
      </div>
    </section>
    <section class="form-group">
      ${pickerField('boss', '目标', boss.label)}
      <div class="target-meta">
        <span>防御 <b>${integer.format(boss.defense)}</b></span>
        <span class="target-stat-tip" tabindex="0" data-tooltip="降低受到的法术伤害。">法抗 <b>${boss.resistance}</b>${icon('info')}</span>
        <span>最大生命 <b>${boss.hp > 0 ? integer.format(boss.hp) : '—'}</b></span>
      </div>
      ${moduleDistance || skillDistance ? `<label class="effect-parameter">
        <span>目标中心距离（格）</span>
        <input id="target-distance" type="number" min="0" step="any" inputmode="decimal"
          value="${scenario.targetDistance ?? ''}" placeholder="${moduleDistance ? '默认最短距离' : scenario.skill === 'skchr_pasngr_3' ? '默认超过 4 格' : '默认 1 格'}">
      </label>` : ''}
    </section>
    <details id="bond-group"${bondsOpen ? ' open' : ''}>
      <summary class="section-trigger">${sectionHeading('盟约', '', 'bond-selection-summary')}<i class="chevron" aria-hidden="true"></i></summary>
      <div class="bond-body">
        <div class="selection-tags" role="group" aria-label="盟约列表">
          ${bondIds.map(id => selectionTag('bond', id, bonds[id], Boolean(scenario.bondSettings[id]), modeledBonds.has(id))).join('')}
        </div>
        <details class="bond-parameters" id="bond-parameters" aria-labelledby="bond-parameters-title"${showBondParameters ? '' : ' hidden'}>
          <summary id="bond-parameters-title">可改参数<i class="chevron" aria-hidden="true"></i></summary>
          <div class="bond-parameter-list">
            ${bondParameterIds.map(id => bondParameters(id, scenario, scenario.bondSettings[id])).join('')}
          </div>
        </details>
        <label class="effect-parameter" id="active-bond-parameter" hidden>
          <span>激活的盟约种数</span>
          <input id="active-bond-kinds" type="number" min="0" max="${maxActiveBondKinds}" step="1"
            inputmode="numeric" value="${scenario.activeBondKinds ?? ''}">
        </label>
      </div>
    </details>
    <details class="gear-group" id="gear">
      <summary class="section-trigger">${sectionHeading('装备', op ? `${equipped} / ${slots} 件` : '')}<i class="chevron"></i></summary>
      ${op ? `<div class="gear-grid">
        ${gearPresetControls('main', slots)}
        ${Array.from({ length: slots }, (_, i) => pickerField(`gear-${i}`, `装备栏 ${i + 1}`, equipment[scenario.gear[i] ?? 'none'].label)).join('')}
      </div>` : '<p class="gear-note">选择干员后可配置装备。</p>'}
      ${combinations.length ? `<p class="gear-note">已合成 ${combinations.map(escape).join('、')}</p>` : ''}
      ${scope?.skill === 1 ? '<p class="gear-note" role="status">精准狙击镜无法触发，当前技能攻击范围不超过 3 格。</p>' : ''}
      ${gearParameters(scenario, items)}
      ${hasRations ? `<label class="effect-parameter">
        <span>同盟约的其他干员数</span>
        <input id="same-bond-allies" type="number" min="${numberFields.sameBondAllies[0]}" max="${numberFields.sameBondAllies[1]}"
          step="1" inputmode="numeric" value="${scenario.sameBondAllies}">
      </label>` : ''}
    </details>
    <details id="strategy-group">
      <summary class="section-trigger">${sectionHeading('策略', strategies[scenario.strategy]?.name, 'strategy-selection-summary')}<i class="chevron" aria-hidden="true"></i></summary>
      <div class="picker-list-frame picker-list-frame--with-footer strategy-list-frame">
        <div class="selection-tags picker-list" id="strategy-tags" role="group" aria-label="策略列表" tabindex="0">
          ${strategyIds.map(id => selectionTag('strategy', id, strategies[id], scenario.strategy === id, true)).join('')}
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
    <section class="form-group" id="support-group">
      ${pickerField('support', '辅助干员', '')}
      ${supportParameters(scenario)}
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

function updateMetric(
  key: string, label: string, value: number | string, format: (n: number) => string,
  unit: string | ((n: number) => string), transition?: ResultTransition,
) {
  const metric = element(`result-metric-${key}`)
  const heading = metric.querySelector<HTMLElement>(':scope > span')!
  const amount = metric.querySelector('strong span') as HTMLElement
  const suffix = metric.querySelector('small')!
  heading.textContent = label
  const unitKey = typeof unit === 'string' ? unit : 'frames'
  const motion = suffix.dataset.unit === unitKey ? transition : undefined
  suffix.dataset.unit = unitKey
  if (typeof unit === 'function' && typeof value === 'number') stageNumber(suffix, value, n => ` ${unit(n)}`, motion)
  else clearNumber(suffix, unit ? ` ${unit}` : '')
  if (typeof value === 'number') stageNumber(amount, value, format, motion)
  else clearNumber(amount, value)
}

const planColors = ['#414141', '#256eaa', '#9c4d29', '#33765c', '#78538f', '#a33957', '#75631e', '#1e777c', '#525f9b', '#80513b']
const visibleComparisonPlans = 4
type EvaluatedPlan = WorkspacePlan & { result: Result | null; revision: number }
let comparisonMarkup = ''
let comparisonExpanded = false
const comparisonScroll = element('comparison-scroll')
const comparisonExtraRows = element('comparison-extra-rows')
let comparisonFoldMotion: { size: Animation; fade: Animation } | undefined

function focusComparisonPlan(id: number) {
  const row = app.querySelector<HTMLElement>(`[data-action="edit-plan"][data-plan-id="${id}"]`)
  const copy = element<HTMLButtonElement>('copy-plan')
  const target = row && !row.closest('[hidden], details:not([open])') ? row : copy.disabled ? element('result-title') : copy
  target.focus({ preventScroll: true })
}

function removeComparisonPlan(id: number, focusUndo: boolean) {
  const workspace = state
  const label = planName(workspace, id)
  const removed = removePlan(workspace, id)
  if (!removed) return
  const name = operators[removed.plan.scenario.operator]?.name
  const suffix = name ? ` · ${name}` : ''
  refresh()
  showNotice(`已移除${label}${suffix}`, 'success', () => {
    if (state !== workspace || !restorePlan(workspace, removed)) {
      showNotice('无法撤销这次移除', 'error')
      focusComparisonPlan(state.editing)
      return
    }
    refresh()
    showNotice(`已恢复${planName(workspace, id)}${suffix}`)
    focusComparisonPlan(id)
  })
  if (focusUndo) element('notice-undo').focus({ preventScroll: true })
  else focusComparisonPlan(state.editing)
}

function updateComparisonFold() {
  const extraCount = Math.max(0, state.plans.length - visibleComparisonPlans)
  if (!extraCount) {
    comparisonExpanded = false
    finishComparisonFold()
  }
  const button = element<HTMLButtonElement>('comparison-fold')
  button.hidden = !extraCount
  button.setAttribute('aria-expanded', String(comparisonExpanded))
  if (!comparisonFoldMotion) comparisonExtraRows.hidden = !comparisonExpanded
  element('comparison-fold-label').textContent = `${comparisonExpanded ? '收起' : '展开'}其余 ${extraCount} 套`
}

function finishComparisonFold() {
  if (!comparisonFoldMotion) return
  const { size, fade } = comparisonFoldMotion
  comparisonFoldMotion = undefined
  comparisonExtraRows.hidden = !comparisonExpanded
  comparisonExtraRows.inert = false
  comparisonScroll.classList.remove('comparison-folding')
  size.cancel()
  fade.cancel()
}

function toggleComparisonFold() {
  const animated = allowMotion.matches
  const fromSize = animated ? comparisonScroll.getBoundingClientRect().height : 0
  const fromOpacity = animated && !comparisonExtraRows.hidden ? Number(getComputedStyle(comparisonExtraRows).opacity) : 0
  finishComparisonFold()
  comparisonExpanded = !comparisonExpanded
  updateComparisonFold()
  if (!animated) return

  const toSize = comparisonScroll.getBoundingClientRect().height
  if (Math.abs(fromSize - toSize) < 1) return
  const style = getComputedStyle(comparisonScroll)
  const duration = Number.parseFloat(style.getPropertyValue('--panel-duration'))
  const opacityDuration = Number.parseFloat(style.getPropertyValue('--dropdown-duration'))
  const easing = style.getPropertyValue('--disclosure-easing').trim()
  comparisonExtraRows.hidden = false
  comparisonExtraRows.inert = true
  comparisonScroll.classList.add('comparison-folding')
  const size = comparisonScroll.animate([{ blockSize: `${fromSize}px` }, { blockSize: `${toSize}px` }], { duration, easing, fill: 'both' })
  const fade = comparisonExtraRows.animate([{ opacity: fromOpacity }, { opacity: comparisonExpanded ? 1 : 0 }],
    { duration: opacityDuration, easing: 'ease-out', fill: 'both' })
  comparisonFoldMotion = { size, fade }
  size.addEventListener('finish', () => {
    if (comparisonFoldMotion?.size === size) finishComparisonFold()
  }, { once: true })
}

function updateComparison(plans: EvaluatedPlan[]) {
  const comparing = plans.length > 1
  element('result-comparison').hidden = !comparing
  if (!comparing) {
    updateComparisonFold()
    return
  }
  element('comparison-count').textContent = `方案 ${plans.length}/${maxPlans} · 曲线 ${state.chartPlans.length}/${maxChartPlans}`
  const targets = new Set(plans.map(plan => plan.scenario.boss))
  const commonTarget = targets.size === 1
  const describeTarget = (id: string) => [bosses[id].label, bosses[id].mode].filter(Boolean).join(' / ')
  element('comparison-common').hidden = !commonTarget
  if (commonTarget) element('comparison-shared-target').textContent = describeTarget(plans[0].scenario.boss)
  const results = plans.flatMap(plan => plan.result ? [plan.result] : [])
  const differentStart = new Set(results.map(result => result.windowStart)).size > 1
  const differentLength = new Set(results.map(result => result.window)).size > 1
  const differences = [commonTarget ? '' : '目标', differentStart ? '统计起点' : '', differentLength ? '时长' : ''].filter(Boolean)
  element('comparison-window-note').hidden = !differences.length
  if (differences.length) element('comparison-window-note-text').textContent = `${differences.join('、')}存在差异，比较时请注意口径。`
  const rows = plans.map(({ id, scenario, result }) => {
    const label = planName(state, id)
    const actor = operators[scenario.operator]
    const operator = actor?.name ?? '未选干员'
    const potential = actor?.potentialLabels?.length || actor?.fixedPotentialRank !== undefined
      ? ` · ${scenario.potentialRank + 1} 潜` : ''
    const skill = selectedSkill(scenario)
    const graphed = state.chartPlans.includes(id)
    return `<tr role="row" data-plan="${id}"${id === state.editing ? ' class="comparison-active"' : ''}>
      <th scope="row" role="rowheader"><button type="button" class="comparison-plan" data-action="edit-plan" data-plan-id="${id}"
        aria-label="编辑${label} ${escape(operator)}" aria-pressed="${id === state.editing}">
        <i class="dot comparison-plan-marker" aria-hidden="true"></i>
        <span class="comparison-plan-name"><span class="comparison-plan-id">${label.slice(-1)}</span> <b>${escape(operator)}</b>
          <small>${skill ? escape(`${skill.code} ${skill.name}`) : '—'} · ${scenario.elite ? '精锐' : '初始'}${potential}</small>
          ${commonTarget ? '' : `<small>${escape(describeTarget(scenario.boss))}</small>`}
        </span></button></th>
      <td role="cell" class="comparison-context" data-column="统计窗口">${result ? `${number.format(result.window)}s<small>${result.windowStart}</small>` : '—'}</td>
      <td role="cell" data-column="DPS">${result ? dps.format(result.dps) : '<span class="comparison-muted">待建模</span>'}</td>
      <td role="cell" data-column="总伤">${result ? integer.format(result.total) : '—'}${result?.overLimitHits
        ? `<small>限伤 ${formatLimitHits(result.overLimitHits)}</small>` : ''}</td>
      <td role="cell" data-column="曲线"><label class="comparison-curve" style="--plan-color:${planColors[id]}">
        <input type="checkbox" data-chart-plan="${id}" aria-label="显示${label}曲线"${graphed ? ' checked' : ''}${!result && !graphed ? ' disabled' : ''}>
      </label></td>
      <td role="cell" class="comparison-actions">
        <button type="button" class="dialog-button comparison-remove" data-action="remove-plan" data-plan-id="${id}"
          aria-label="移除${label}">移除</button>
      </td></tr>`
  })
  const markup = rows.join('')
  if (markup !== comparisonMarkup) {
    finishComparisonFold()
    element('comparison-rows').innerHTML = rows.slice(0, visibleComparisonPlans).join('')
    element('comparison-extra-rows').innerHTML = rows.slice(visibleComparisonPlans).join('')
    comparisonMarkup = markup
  }
  updateComparisonFold()
}

function updateCharts(plans: EvaluatedPlan[], empty: boolean, transition?: ResultTransition) {
  const comparing = plans.length > 1
  const lines: ChartLine[] = plans.flatMap(({ id, result }) => result && (!comparing || state.chartPlans.includes(id)) ? [{
    id, result, label: comparing ? planName(state, id) : '', color: planColors[id], highlighted: id === state.editing,
    dash: [[], [6, 3], [2, 3], [7, 3, 2, 3]][id % 4],
  }] : [])
  const legend = comparing ? lines.map(({ label, color }) =>
    `<span class="legend-item"><i class="dot" style="--dot:${color}" aria-hidden="true"></i>${label}</span>`).join('') : ''
  element('legend').innerHTML = legend || (comparing ? '<span>在对比表勾选曲线</span>' : lines.length ? `${number.format(lines[0].result.window)} 秒` : '')
  element('dps-legend').innerHTML = legend
  element('dps-legend').hidden = !legend
  element('result-charts').hidden = !lines.length && !empty && !comparing
  for (const id of ['damage-chart', 'dps-chart']) element(id).tabIndex = lines.length ? 0 : -1
  renderDamageChart(lines, transition)
  renderDpsChart(lines, transition)
}

const damageEventDetails = element<HTMLDetailsElement>('damage-events')
let damageEvents: Result['damageEvents'] = []
const damageRowNodes = new Map<string, HTMLTableRowElement>()

function updateDamageRows(rows: Result['rows'], transition?: ResultTransition) {
  const body = element<HTMLTableSectionElement>('damage-summary-rows')
  let cursor = body.firstElementChild
  const remaining = new Set(damageRowNodes.keys())
  for (const { label, type, hits, total } of rows) {
    const key = `${type}\0${label}`
    let row = damageRowNodes.get(key)
    if (!row) {
      row = document.createElement('tr')
      row.innerHTML = '<th scope="row"></th><td></td><td></td><td></td>'
      row.cells[0].textContent = label
      row.cells[1].textContent = type
      damageRowNodes.set(key, row)
    }
    if (row !== cursor) body.insertBefore(row, cursor)
    cursor = row.nextElementSibling
    remaining.delete(key)
    stageNumber(row.cells[2], hits, n => number.format(n), transition, 0)
    stageNumber(row.cells[3], total, n => number.format(n), transition, 0)
  }
  for (const key of remaining) {
    damageRowNodes.get(key)?.remove()
    damageRowNodes.delete(key)
  }
  element('damage-summary-table').hidden = !rows.length
  element('damage-summary-empty').hidden = Boolean(rows.length)
}

function formatLimitHits(hits: number) {
  return hits < 0.01 ? '不足 0.01 段' : `${number.format(hits)} 段`
}

function limitLabel(chance: number) {
  if (chance >= 1 - 1e-12) return '超限作废'
  const percent = chance * 100
  const value = percent < 0.01 ? '不足 0.01' : percent > 99.99 ? '超过 99.99' : number.format(percent)
  return `${value}% 超限`
}

function renderLimitDetail({ overLimitChance, overLimitDamage }: Result['damageEvents'][number]) {
  if (!overLimitChance) return ''
  const average = number.format(overLimitDamage / overLimitChance)
  const value = average === number.format(bossDamageLimit) ? `&gt;${average}` : average
  return `<small class="damage-limit" tabindex="0" data-tooltip-on-click
    data-tooltip="超限部分在增减伤结算后平均每段 ${value}，超过 ${bossLimitText}，不计入总伤。">${limitLabel(overLimitChance)} <s>${value}</s></small>`
}

function renderDamageEvents() {
  const table = element('damage-event-body')
  const scroller = element('damage-event-scroll')
  if (!damageEventDetails.open || !damageEvents.length) {
    table.replaceChildren()
    scroller.hidden = true
    return
  }
  const scroll = scroller.scrollTop
  scroller.hidden = false
  table.innerHTML = damageEvents.map(event => `<tr>
        <td>${number.format(event.frame / bossFps)} 秒</td>
        <th scope="row">${escape(event.label)}<small>${event.type}${event.weight < 1 ? `<span>权重 ${number.format(event.weight * 100)}%</span>` : ''}${event.fixedResPenetration ? `<span>无视法抗 ${number.format(event.fixedResPenetration)}</span>` : ''}</small></th>
        <td>${number.format(event.raw)}</td><td>${number.format(event.afterMitigation)}</td>
        <td>${number.format(event.applied)}${renderLimitDetail(event)}</td>
      </tr>`).join('')
  scroller.scrollTop = scroll
}

damageEventDetails.addEventListener('toggle', renderDamageEvents)

function updateDps(value: number | null, transition?: ResultTransition) {
  element('mobile-dps-reading').textContent = value === null ? '—' : dps.format(value)
  element('result-reading').textContent = value === null ? '— DPS' : `${dps.format(value)} DPS`
  for (const id of ['dps-number', 'mobile-dps']) {
    const target = element(id)
    if (value === null) clearNumber(target, '—')
    else stageNumber(target, value, n => dps.format(n), transition)
  }
}

let resultRevision = 0
const evaluationCache = new WeakMap<Scenario, { input: string; result: Result | null; revision: number }>()

function evaluatePlan(plan: WorkspacePlan): EvaluatedPlan {
  const { scenario } = plan
  const input = JSON.stringify(scenario)
  const cached = evaluationCache.get(scenario)
  if (cached?.input === input) return { ...plan, result: cached.result, revision: cached.revision }
  const result = calculate(scenario)
  const revision = ++resultRevision
  evaluationCache.set(scenario, { input, result, revision })
  return { ...plan, result, revision }
}

function readOutput(scenario: Scenario) {
  const plans = state.plans.map(evaluatePlan)
  const result = plans.find(plan => plan.id === state.editing)?.result ?? null
  const empty = !scenario.operator
  const skill = selectedSkill(scenario)
  const approximation = skill && hasTimelineModel(scenario.operator, skill.id, scenario.tier)
    ? ' · 部分命中间隔和概率按模型估算' : ''
  return { plans, result, empty, skill, approximation, reasons: !result && !empty ? unavailable(scenario).join('、') : '' }
}

function updateCivilightSupport(scenario: Scenario) {
  const automatic = scenario.supportAttack === null
  const stats = civilightSupportAttack(scenario)
  element('civilight-gear').hidden = !automatic
  element('civilight-egirAttack-field').hidden = !automatic || !stats.egir
  const showVictoria = automatic && stats.victoria && scenario.civilightLoadout === null
  element('civilight-normalEquipment-field').hidden = !showVictoria
  element('civilight-advancedEquipment-field').hidden = !showVictoria
  const { attack, inspiration } = stats
  element<HTMLInputElement>('support-attack').placeholder = String(attack)
  element('support-inspiration').textContent = `鼓舞 +${number.format(attack * inspiration)}`
  const { normalEquipment, advancedEquipment } = scenario.civilightAttack
  element<HTMLInputElement>('civilight-normalEquipment').max = String(civilightAttackFields.normalEquipment.max - advancedEquipment)
  element<HTMLInputElement>('civilight-advancedEquipment').max = String(civilightAttackFields.advancedEquipment.max - normalEquipment)
}

function updateSupportControls(scenario: Scenario) {
  const selected = selectedSupports(scenario)
  const skadi = selected.find(id => supports[id].operatorId === skadiOperatorId)
  const hasTocka = selected.includes('tocka')
  const adjusted = selected.filter(id => scenario.supportStartTimes[id] !== undefined).length
  element('support-selection-summary').textContent = selected.length ? `已选 ${selected.length} 名` : ''
  element('support-selected').hidden = !selected.length
  for (const id of supportIds) {
    element(`support-selected-${id}`).hidden = element(`support-time-${id}`).hidden = !selected.includes(id)
  }
  const showGroup = (id: string, show: boolean) => {
    const group = element<HTMLDetailsElement>(id)
    group.hidden = !show
    if (!show) group.open = false
  }
  showGroup('support-times', !!selected.length)
  showGroup('civilight-parameters', selected.includes('civilight'))
  showGroup('skadi-parameters', !!skadi)
  showGroup('tocka-parameters', hasTocka)
  const defaultTime = !hasTocka ? '全部 0 秒' : selected.length === 1 ? '自动' : '冻河自动 · 其余 0 秒'
  element('support-time-summary').textContent = adjusted ? `已调整 ${adjusted} 项` : defaultTime
  element<HTMLButtonElement>('reset-support-times').disabled = !adjusted
  element('tocka-help').hidden = !hasTocka
  const tocka = tockaSupport(scenario.tockaElite)
  element('tocka-bonus').textContent = `攻速 +${tocka.value} · ${tocka.duration} 秒`
  if (selected.includes('civilight')) updateCivilightSupport(scenario)
  if (skadi) {
    element('skadi-title').textContent = `${supports[skadi].name} ${supports[skadi].skill.code}`
    element('skadi-inspiration').textContent = `鼓舞 +${number.format((scenario.skadiAttack ?? defaultSkadiAttack) * supports[skadi].value)}`
  }
}

function updateResultControls(scenario: Scenario) {
  updateSupportControls(scenario)
  const enabledBonds = [...modeledBonds.keys()].filter(id => scenario.bondSettings[id])
  for (const id of bondParameterIds) {
    const setting = scenario.bondSettings[id]
    element(`bond-parameter-${id}`).hidden = !setting
    const upgrade = modeledBonds.get(id)?.upgrade
    if (setting && upgrade) {
      element<HTMLInputElement>(`bond-upgrade-${id}`).checked = setting.count >= upgrade.count
    }
  }
  for (const key of coreParameterIds) {
    const field = coreBondSettings[key]
    const count = scenario.bondSettings[field.bond]?.count ?? 0
    const advanced = count >= bonds[field.bond].values!.power_bond_char_cnt
    element(`bond-condition-${key}`).hidden = !showCoreBondParameter(key, scenario, advanced)
  }
  element('bond-selection-summary').textContent = enabledBonds.map(id => bonds[id].name).join(' · ')
  const parameterPanel = element('bond-parameters')
  const showBondParameters = bondParameterIds.some(id => scenario.bondSettings[id])
  if (parameterPanel.hidden && showBondParameters) parameterPanel.setAttribute('data-animate-reveal', '')
  parameterPanel.hidden = !showBondParameters
  element('active-bond-parameter').hidden = scenario.strategy !== solidarityStrategy
    && !worn(scenario).some(item => item.model === 'active-bonds')
  element<HTMLInputElement>('active-bond-kinds').placeholder = `自动 ${activeBondKinds(scenario)}`
  const carrionSelected = scenario.strategy === carrionStrategy.id
  element('carrion-parameters').hidden = !carrionSelected
  if (carrionSelected) {
    const bonus = scenario.carrionStacks * carrionStrategy.attackPerStack * 100
    element('carrion-attack').textContent = `攻击力 +${number.format(bonus)}%`
  }
}

function updateResult({ plans, result, empty, skill, approximation, reasons }: ReturnType<typeof readOutput>, transition?: ResultTransition) {
  const burstNote = element('element-bursts')
  burstNote.hidden = !result?.elementalBursts.length
  burstNote.textContent = result?.elementalBursts.map(burst => `${burst.label} ${number.format(burst.frame / bossFps)} 秒`).join(' · ') ?? ''
  damageEventDetails.hidden = !damageEvents.length
  renderDamageEvents()
  const breakdown = element('damage-caption').closest('details')!
  breakdown.hidden = !result && !empty
  updateComparison(plans)
  updateCharts(plans, empty, transition)
  const unavailableNote = element('result-unavailable')
  unavailableNote.hidden = result !== null
  const limitNote = element('damage-limit-note')
  limitNote.hidden = !result?.overLimitHits
  if (result?.overLimitHits) {
    const expected = result.swiftSampled || result.damageEvents.some(event =>
      event.overLimitChance > 0 && (event.overLimitChance < 1 || !Number.isInteger(event.weight)))
    limitNote.querySelector('span')!.textContent =
      `领袖限伤 · 单段伤害超过 ${bossLimitText}，${expected ? '预计' : '已'}作废 ${formatLimitHits(result.overLimitHits)}`
  }
  const metrics = element('result-metrics')
  const dataMotion = metrics.hidden ? undefined : transition
  metrics.hidden = !result && !empty
  element('damage-summary-empty').textContent = empty ? '暂无伤害记录。' : '这个窗口没有计入伤害。'
  if (!result) {
    unavailableNote.textContent = empty ? '选择干员后查看理论输出。' : `${reasons || '所选技能'}的伤害机制待建模。`
    updateDps(null)
    if (empty) {
      updateMetric('total', '总伤害', '—', integer.format, '')
      updateMetric('shots', '出手次数', '—', integer.format, '')
      updateMetric('cadence', '出手间隔', '—', integer.format, '')
    }
    element('damage-caption').textContent = empty ? '' : '待建模'
    updateDamageRows([])
    element('result-note').textContent = ''
    return
  }
  updateDps(result.dps, dataMotion)
  const formatInteger = (n: number) => integer.format(n)
  const formatNumber = (n: number) => number.format(n)
  updateMetric('total', result.observationWindow || skill && isAttackCycle(skill.id)
    ? `${formatNumber(result.window)} 秒总伤` : '技能总伤', result.total, formatInteger, '', dataMotion)
  const shotsLabel = result.waveIntervals ? '簇火波次'
    : skill && lapplandSkillIds.includes(skill.id) ? '本体出手' : '出手次数'
  const expectedShots = result.swiftSampled && result.shots % 1 !== 0
  updateMetric('shots', expectedShots ? '期望出手次数' : shotsLabel, result.shots,
    expectedShots ? formatNumber : formatInteger, result.waveIntervals ? '波' : '次', dataMotion)
  if (result.waveIntervals) {
    updateMetric('cadence', '常态 / 过载间隔', result.waveIntervals.map(formatNumber).join(' / '), formatNumber, '秒', dataMotion)
  } else if (result.fixedTiming) {
    updateMetric('cadence', '技能时长', result.window, formatNumber, '秒', dataMotion)
  } else {
    updateMetric('cadence', result.changingSpeed ? '起始出手间隔' : '出手间隔', result.frames,
      n => `${formatInteger(n)} 帧`, n => `${(Math.round(n) / bossFps).toFixed(2)}s`, dataMotion)
  }
  const resultWindow = number.format(result.window)
  element('damage-caption').textContent = `${resultWindow} 秒 · ${bossFps} 逻辑帧/秒`
  updateDamageRows(result.rows, dataMotion)
  const next = skill?.id === 'skchr_lemuen_2' ? 'Boss 被通缉后逐发瞄准'
    : result.waveIntervals ? '簇火生成间隔固定'
    : result.fixedTiming ? '技能命中节奏固定'
    : result.changingSpeed ? '窗口内出手节奏会变化'
    : result.nextSpeed === null ? '当前已达模型最快档' : `下个出手档还差 ${number.format(result.nextSpeed - result.speed)} 攻速`
  const opening = result.firstReadySeconds === undefined ? '' : ` · 预计首次开技 ${number.format(result.firstReadySeconds)} 秒`
  const swift = result.swiftChance === undefined ? '' : ` · 迅捷单次概率 ${number.format(result.swiftChance * 100)}%${result.swiftSampled ? '（伤害按样本估算）' : ''}`
  const casts = result.skillUses === undefined ? ''
    : ` · ${result.swiftChance === undefined ? '' : '期望'}开技 ${number.format(result.skillUses)} 次`
  const tocka = result.tockaStartSeconds === undefined ? '' : ` · 冻河增益从第 ${number.format(result.tockaStartSeconds)} 秒生效`
  element('result-note').textContent = `局内攻速 ${number.format(result.speed)} · ${next}${opening}${casts}${swift}${tocka}${result.phaseReduction ? ' · 已计入低血量减伤' : ''}${approximation}`
}

function renderResult() {
  saveWorkspace()
  const scenario = current()
  updateResultControls(scenario)
  const output = readOutput(scenario)
  const { plans, result } = output
  const drumParameters = document.getElementById('gear-drum-parameters')
  if (drumParameters) drumParameters.hidden = result?.windowStart !== '部署起算'
  const nextEvents = result?.damageEvents ?? []
  // 输入提交时可能重复计算同一结果，保留这种情况下正在播放的动画。
  const key = JSON.stringify([plans.map(({ id, revision }) => [id, revision]), state.editing, state.chartPlans])
  const sameOutput = lastOutputKey === key
  damageEvents = nextEvents
  if (sameOutput && (allowMotion.matches || !cancelResultTransition)) return

  const transition: ResultTransition | undefined = lastOutputKey !== undefined && allowMotion.matches ? [] : undefined
  lastOutputKey = key
  const heights = transition ? resultSizeAreas.map(area => area.getBoundingClientRect().height) : []
  cancelResultTransition?.()
  cancelResultTransition = undefined
  for (const area of resultSizeAreas) {
    area.classList.remove('result-sizing')
    area.style.removeProperty('--result-height')
  }
  updateResult(output, transition)
  if (!transition) return

  const targetHeights = resultSizeAreas.map(area => area.getBoundingClientRect().height)
  for (const [index, area] of resultSizeAreas.entries()) {
    const from = heights[index]
    const to = targetHeights[index]
    if (Math.abs(from - to) < 1) continue
    transition.push(progress => {
      area.classList.toggle('result-sizing', progress < 1)
      if (progress === 1) area.style.removeProperty('--result-height')
      else area.style.setProperty('--result-height', `${interpolate(from, to, progress)}px`)
    })
  }
  if (!transition.length) return
  const render = (progress: number) => {
    for (const update of transition) update(progress)
    if (progress === 1) cancelResultTransition = undefined
  }
  render(0)
  cancelResultTransition = easeOutTransition(resultTransitionDuration, render)
}

function collapseModuleField(field: HTMLElement, height: number, marginBlockStart: string) {
  field.inert = true
  field.setAttribute('aria-hidden', 'true')
  field.style.overflow = 'clip'
  const trigger = field.querySelector('[data-select-field="module"]')
  trigger?.removeAttribute('data-select-field')
  trigger?.setAttribute('aria-expanded', 'false')
  field.querySelector('.field-select-options')?.remove()
  element('field-label-skill').parentElement?.after(field)
  const animation = field.animate([
    { height: `${height}px`, marginBlockStart, opacity: 1 },
    { height: '0px', marginBlockStart: '0px', opacity: 0 },
  ], { duration: 180, easing: 'ease-in-out', fill: 'forwards' })
  moduleExitAnimation = animation
  const removeField = () => {
    field.remove()
    if (moduleExitAnimation === animation) moduleExitAnimation = undefined
  }
  void animation.finished.then(removeField, removeField)
}

function refresh({ animateModuleExit = false } = {}) {
  calculatorPanel.removeAttribute('aria-busy')
  moduleExitAnimation?.cancel()
  const previousParameters = document.getElementById('operator-parameters')
  const switchingPlan = previousParameters !== null && previousParameters.dataset.plan !== String(state.editing)
  const parameterAnimations = previousParameters?.getAnimations() ?? []
  const parameterHeight = allowMotion.matches && (switchingPlan || parameterAnimations.length > 0)
    ? previousParameters?.getBoundingClientRect().height : undefined
  for (const animation of parameterAnimations) animation.cancel()
  const scenario = current()
  const moduleField = animateModuleExit && allowMotion.matches && scenario.operator && !profile(scenario).moduleIds.length
    ? app.querySelector('[data-select-field="module"]')?.closest<HTMLElement>('.field-select') : undefined
  const moduleHeight = moduleField?.getBoundingClientRect().height ?? 0
  const moduleMargin = moduleField ? getComputedStyle(moduleField).marginBlockStart : '0px'
  const openSections = [...openPickers.values()].filter(({ key }) => isIndependentPicker(key))
    .map(({ key, group, search, list }) => ({ key, group, query: search.value, scrollTop: list.scrollTop }))
  for (const picker of openPickers.values()) closePicker(picker)
  renderControls(switchingPlan)
  if (moduleField && moduleHeight > 0) collapseModuleField(moduleField, moduleHeight, moduleMargin)
  for (const view of openSections) {
    const button = app.querySelector<HTMLButtonElement>('[data-key="' + view.key + '"]')
    if (button) openPicker(button, view)
  }
  if (parameterHeight !== undefined) {
    const parameters = element('operator-parameters')
    const height = parameters.getBoundingClientRect().height
    if (Math.abs(height - parameterHeight) >= 1) {
      parameters.animate([
        { blockSize: `${parameterHeight}px`, overflow: 'clip' },
        { blockSize: `${height}px`, overflow: 'clip' },
      ], { duration: 160, easing: 'ease-out', fill: 'backwards' })
    }
  }
  alignSectionHighlights()
  renderResult()
}

const byName = new Intl.Collator('zh-CN')
const operatorIds = Object.keys(operators).sort((a, b) => byName.compare(operators[a].name, operators[b].name))
type OperatorGroup = { name: string; ids: string[]; tier?: number }
const operatorGroups = new Map<string, OperatorGroup>()
for (const [tier, roman] of catalog.roman.entries()) {
  if (!tier) continue
  const ids = operatorIds.filter(id => operators[id].tiers[tier])
  if (ids.length) operatorGroups.set(`tier-${tier}`, { name: `${roman} 阶`, ids, tier })
}
const nativeBondsByOperator = new Map(operatorIds.map(id => [
  id, new Set(Object.values(operators[id].tiers).flat().flatMap(profile => profile.bondIds)),
]))
for (const bond of new Set([...bondIds, ...Object.keys(bonds)])) {
  const ids = operatorIds.filter(id => nativeBondsByOperator.get(id)?.has(bond))
  if (ids.length) operatorGroups.set(`bond-${bond}`, { name: bonds[bond].name, ids })
}
const enemyIds = Object.keys(bosses).filter(id => bosses[id].kind === 'enemy')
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

function filterPickerRows<T extends PickerRow>(rows: T[], value: string) {
  const query = value.trim().toLowerCase()
  return rows.filter(row => `${row.name} ${row.keyword ?? ''}`.toLowerCase().includes(query))
}

function pickerRowLabel({ name, tag }: PickerRow, description = '') {
  const label = `<span class="picker-row-label"><strong>${escape(name)}</strong>${description ? `<small>${escape(description)}</small>` : ''}</span>`
  return tag ? `${label}<span class="picker-tag">${escape(tag)}</span>` : label
}

const pickerCheck = '<span class="picker-check" aria-hidden="true">✓</span>'

function operatorRow(id: string, tier = operators[id].defaultTier) {
  const actor = operators[id]
  const modeled = actor.tiers[tier].some(profile => profile.skillOptions.some(skill => hasOutputModel(id, skill.id, tier)))
  return {
    id, name: actor.name, keyword: actor.alias, description: `${catalog.roman[tier]} 阶 · ${actor.source}`,
    tag: modeled ? '' : '未建模',
  }
}

const batchDialog = element<HTMLDialogElement>('batch-dialog')
const batchSearch = element<HTMLInputElement>('batch-search')
const batchOperators = element('batch-operators')
const batchSelected = element('batch-selected')
const batchTiers = new Set<number>()
const batchOptions = new Map(operatorIds.flatMap(batchOperatorOptions).map(option => {
  const { operator, tier, skill } = option
  const { name, alias, source } = operators[operator]
  const id = `${operator}-${tier}`
  const description = `${source} · ${skill.code} ${skill.name}`
  return [id, { ...option, id, name, keyword: alias, description, tag: catalog.roman[tier] }]
}))
const batchSelection = new Set<string>()

function updateBatchSelection() {
  const limit = availablePlans(state)
  batchSelected.hidden = !batchSelection.size
  batchSelected.innerHTML = Array.from(batchSelection, id => {
    const { name, tag } = batchOptions.get(id)!
    return `<button type="button" class="selection-tag" data-action="batch-operator" data-id="${escape(id)}"
      aria-label="移除${escape(name)} ${tag} 阶">${escape(name)}<span>${tag}</span><span aria-hidden="true">×</span></button>`
  }).join('')
  element('batch-count').innerHTML = `已选 <strong>${batchSelection.size}</strong> / ${limit}`
  element<HTMLButtonElement>('batch-submit').disabled = !batchSelection.size
}

function syncBatchRows() {
  const full = batchSelection.size >= availablePlans(state)
  for (const button of batchOperators.querySelectorAll('button')) {
    const selected = batchSelection.has(button.dataset.id!)
    button.setAttribute('aria-pressed', String(selected))
    button.disabled = !selected && full
  }
  updatePickerScrollHint(batchOperators)
}

function renderBatchOperators() {
  for (const button of element('batch-tiers').querySelectorAll('button')) {
    const tier = Number(button.dataset.tier)
    button.setAttribute('aria-pressed', String(tier ? batchTiers.has(tier) : !batchTiers.size))
  }
  batchOperators.innerHTML = filterPickerRows([...batchOptions.values()], batchSearch.value)
    .filter(row => !batchTiers.size || batchTiers.has(row.tier))
    .map(row => `<button type="button" class="picker-row" data-action="batch-operator" data-id="${escape(row.id)}"
      aria-label="${escape(row.name)} ${row.tag} 阶" data-tooltip="${escape(row.description)}">${pickerRowLabel(row)}</button>`)
    .join('') || '<p class="empty" role="status">没有匹配的已建模干员</p>'
  batchOperators.scrollTop = 0
  syncBatchRows()
}

function openBatch() {
  if (!availablePlans(state)) return
  batchSelection.clear()
  batchTiers.clear()
  batchSearch.value = ''
  updateBatchSelection()
  renderBatchOperators()
  batchDialog.showModal()
  updatePickerScrollHint(batchOperators)
  batchSearch.focus()
}

batchSearch.addEventListener('input', renderBatchOperators)
batchDialog.addEventListener('close', () => {
  const trigger = element<HTMLButtonElement>('batch-add')
  const returnFocus = trigger.disabled ? element('show-comparison') : trigger
  returnFocus.focus({ preventScroll: true })
})
element('batch-form').addEventListener('submit', event => {
  event.preventDefault()
  const scenario = current()
  const { boss, hp, trackHp, targetDistance, bondSettings, coreBonds, activeBondKinds: kinds,
    strategy, carrionStacks, eliteCount, supports, supportAttack, civilightAttack, civilightLoadout, skadiAttack, tockaElite, supportStartTimes } = scenario
  const shared = { boss, hp, trackHp, targetDistance, bondSettings, coreBonds, activeBondKinds: kinds,
    strategy, carrionStacks, eliteCount, supports, supportAttack, civilightAttack, civilightLoadout, skadiAttack, tockaElite, supportStartTimes }
  const added = addPlans(state, Array.from(batchSelection, id => {
    const { operator, tier, skill } = batchOptions.get(id)!
    const plan = createScenario()
    selectOperator(plan, operator, tier)
    plan.skill = skill.id
    return Object.assign(plan, structuredClone(shared))
  }))
  if (!added.length) return
  batchDialog.close()
  refresh()
  showNotice(`已添加 ${added.length} 套方案`)
})

function pickerRows(key: string, group: string): PickerRow[] {
  if (key === 'operator-group') {
    const category = operatorGroups.get(group)
    const scenario = current()
    return category?.ids.map(id => operatorRow(id, category.tier ?? (id === scenario.operator ? scenario.tier : undefined))) ?? []
  }
  if (key === 'support') return supportIds.filter(id => canUseSupport(id, current())).map(id => {
    const { name, skill, effect, value, keyword, resistanceReduction, repeat }: SupportSkill = supports[id]
    const percent = number.format((id === 'civilight' ? civilightSupportAttack(current()).inspiration : value) * 100) + '%'
    const description = effect === 'attackSpeed' ? `初始攻速 +${tockaSupport(false).value}，精锐攻速 +${value}，期间技能自动开启`
      : effect === 'mitigation' ? `防御 −${percent}、法抗 −${number.format(resistanceReduction! * 100)}%`
      : effect === 'arts' ? `受到的法术伤害 +${percent}`
      : effect === 'artsFragility' ? `命中后 ${percent} 法术脆弱`
      : effect === 'fragility' ? `${repeat ? '命中后 ' : ''}${percent} 脆弱`
      : `攻击力的 ${percent} 转为鼓舞`
    const duration = effect === 'attackSpeed' ? `${skill.params.buff_duration} 秒`
      : skill.duration < 0 ? '持续生效' : `${skill.duration} 秒`
    return {
      id, name: `${name} · ${skill.code}`, keyword: `${skill.name} ${keyword}`,
      description: `${skill.name} · ${description} · ${duration}`,
    }
  })
  if (key === 'boss') {
    const ids = group === 'enemy' ? enemyIds : catalog.targetGroups[group]?.targets ?? []
    return ['trainingDummy', ...ids].map(id => {
      const target = bosses[id]
      return { id, name: target.label, description: `防御 ${target.defense} · 法抗 ${target.resistance}` }
    })
  }
  if (key.startsWith('gear-preset-')) return [...conversionEquipment]
    .filter(([id]) => Object.hasOwn(bonds, id))
    .map(([id, gear]) => ({
      id, name: `转${bonds[id].name}`, keyword: equipment[gear].name,
      description: `变形同构体＋${equipment[gear].name}`, tag: modeledBonds.has(id) ? '' : '待建模',
    }))
  return Object.entries(equipment).filter(([, item]) => ['EQUIP', 'none'].includes(item.kind)).map(([id, item]) => ({
    id, name: item.label, description: item.description, tag: item.modeled ? '' : '待建模',
  }))
}

function renderPicker(picker: Picker) {
  const { key, search, group, list } = picker
  const scenario = current()
  const tier = key === 'operator-group' ? operatorGroups.get(group)?.tier : undefined
  const selection = key === 'operator-group' ? tier === undefined || tier === scenario.tier ? scenario.operator : ''
    : key === 'boss' ? scenario.boss
    : key.startsWith('gear-civilight-') ? scenario.civilightLoadout?.gear[Number(key.slice('gear-civilight-'.length))] ?? ''
      : key.startsWith('gear-') ? scenario.gear[Number(key.slice(5))] ?? 'none' : ''
  const rows = filterPickerRows(pickerRows(key, group), search.value)
  const renderRow = (row: PickerRow) => {
    if (key === 'support') return selectionTag('support', row.id, row, scenario.supports.some(id => id === row.id), true)
    const description = escape(row.description ?? '')
    const selected = row.id === selection
    const check = selected ? pickerCheck : ''
    return `<button type="button" class="picker-row" data-action="pick" data-id="${escape(row.id)}"${selected ? ' aria-current="true"' : ''}${description ? ` data-tooltip="${description}"` : ''}>${pickerRowLabel(row)}${check}</button>`
  }
  list.innerHTML = rows.map(renderRow).join('') || `<p class="empty" role="status">${key === 'operator-group' || key === 'support' ? '没有匹配的干员' : '没有匹配的记录'}</p>`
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
  filter.innerHTML = selectField('target-group', '模拟难度', picker.group, targetGroups)
}

function togglePicker(button: HTMLButtonElement) {
  const opened = openPickers.get(button.dataset.key!)
  if (opened) {
    const sameButton = opened.button === button
    closePicker(opened, sameButton)
    if (sameButton) return
  }
  const transient = transientPicker()
  if (transient) closePicker(transient)
  openPicker(button)
}

function openPicker(button: HTMLButtonElement, view?: PickerView) {
  const root = button.closest<HTMLElement>('.inline-picker')!
  const key = button.dataset.key!
  const search = root.querySelector<HTMLInputElement>('[data-picker-search]')!
  const panel = root.querySelector<HTMLElement>('[data-picker-panel]')!
  const list = root.querySelector<HTMLElement>('[data-picker-list]')!
  let group = button.dataset.pickerGroup ?? ''
  if (key === 'boss') {
    const boss = current().boss
    group = bosses[boss].kind === 'enemy' ? 'enemy'
      : boss === 'trainingDummy' ? 'mode_multi_abyss' : boss.split(':')[0]
  }
  const picker = { key, root, button, panel, search, group: view?.group ?? group, list }
  openPickers.set(key, picker)
  renderPickerFilter(picker)
  button.setAttribute('aria-expanded', 'true')
  // 刷新配置时恢复已经展开的列表，只有用户主动展开才播放入场动画。
  panel.toggleAttribute('data-animate-reveal', !view)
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

function applyGearPreset(scenario: Scenario, civilight: boolean, bond?: string) {
  const previousLoadout = scenario.civilightLoadout
  const slots = civilight ? civilightProfile(previousLoadout?.elite ?? true).equipmentSlots : slotCount(scenario)
  if (!slots) return
  const originalGear = scenario.gear
  const original = civilight ? previousLoadout?.gear ?? [] : originalGear
  const preset = bond ? conversionLoadout(original, slots, bond) : Array.from({ length: slots }, () => advancedScopeEquipment)
  if (!preset || preset.every((id, i) => id === (original[i] === undefined ? 'none' : original[i]))) return

  const applied = [...preset, ...original.slice(slots)]
  if (civilight) scenario.civilightLoadout = { ...(previousLoadout ?? createCivilightLoadout()), gear: applied }
  else scenario.gear = applied.map(id => id ?? 'none')
  const gearSignature = () => JSON.stringify(civilight ? scenario.civilightLoadout?.gear : scenario.gear)
  const signature = gearSignature()
  refresh()
  const label = bond ? `已应用转${bonds[bond].name}配装` : '已全装进阶狙击镜'
  showNotice(civilight ? `魔王${label}` : label, 'success', () => {
    if (!state.plans.some(plan => plan.scenario === scenario) || gearSignature() !== signature) {
      showNotice('装备配置已变更，无法撤销这次预设', 'warning')
      return
    }
    if (civilight) scenario.civilightLoadout = previousLoadout
    else scenario.gear = originalGear
    refresh()
    showNotice('已撤销装备预设')
  })
}

type NoticeKind = 'success' | 'warning' | 'error' | 'loading'
const notice = element('notice')
const noticeControls = app.querySelectorAll<HTMLElement>('.brand, .header-actions, #share-panel, .github-link, .toolbar > *')
let activeNotice: { onUndo?: () => void; remaining: number; started: number; timer?: number } | undefined

// 窄屏和长消息可能挡住导航或方案操作，只在相交时让出控件所在行。
function placeNotice() {
  if (!activeNotice) return
  const { left, right, height } = notice.getBoundingClientRect()
  let top = 24
  for (const control of noticeControls) {
    if (control.hidden) continue
    const box = control.getBoundingClientRect()
    if (!box.width || box.right + 8 <= left || box.left >= right + 8) continue
    if (box.top < top + height + 8 && box.bottom + 8 > top && box.bottom + height + 16 < window.innerHeight) {
      top = box.bottom + 8
    }
  }
  notice.style.setProperty('--notice-top', `${top}px`)
}

window.addEventListener('resize', placeNotice)
window.addEventListener('scroll', placeNotice, { passive: true })

function pauseNotice() {
  if (!activeNotice?.onUndo || activeNotice.timer === undefined) return
  clearTimeout(activeNotice.timer)
  activeNotice.timer = undefined
  activeNotice.remaining = Math.max(0, activeNotice.remaining - (performance.now() - activeNotice.started))
}

function resumeNotice() {
  if (!activeNotice || activeNotice.timer !== undefined || notice.dataset.kind === 'loading') return
  if (activeNotice.onUndo && notice.matches(':hover, :focus-within')) return
  activeNotice.started = performance.now()
  activeNotice.timer = window.setTimeout(hideNotice, activeNotice.remaining)
}

function hideNotice() {
  clearTimeout(activeNotice?.timer)
  activeNotice = undefined
  notice.inert = notice.hidden = true
}

notice.addEventListener('pointerenter', pauseNotice)
notice.addEventListener('pointerleave', resumeNotice)
notice.addEventListener('focusin', pauseNotice)
notice.addEventListener('focusout', () => queueMicrotask(resumeNotice))

function showNotice(value: string, kind: NoticeKind = 'success', onUndo?: () => void) {
  clearTimeout(activeNotice?.timer)
  const remaining = onUndo ? 8000 : kind === 'success' ? 2500 : 4000
  const entry = { onUndo, remaining, started: 0 }
  activeNotice = entry
  notice.dataset.kind = kind
  element('notice-icon').innerHTML = icon(kind)
  element('notice-text').textContent = value
  element('notice-undo').hidden = !onUndo
  notice.inert = notice.hidden = false
  placeNotice()
  resumeNotice()
  // 异步请求结束时只收起自己的加载提示，保留后续操作的反馈。
  return () => {
    if (activeNotice === entry) hideNotice()
  }
}

function setHeaderPanel(key: 'rules' | 'share', open: boolean, restoreFocus = false) {
  const button = element(`${key}-toggle`)
  button.setAttribute('aria-expanded', String(open))
  const panel = element(`${key}-panel`)
  panel.inert = panel.hidden = !open
  placeNotice()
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
  const heightLimit = trigger.dataset.selectField === 'target-group' ? 204 : 260
  const opensUp = below < Math.min(heightLimit, menu.scrollHeight) && above > below
  menu.toggleAttribute('data-opens-up', opensUp)
  menu.style.maxHeight = `${Math.max(0, Math.min(heightLimit, opensUp ? above : below))}px`
}

function panelIsGear(picker: Picker) {
  return picker.panel.classList.contains('gear-popover')
}

function placeGearPicker({ key, root, button, panel, list }: Picker) {
  const { above, below } = popupSpace(button)
  list.style.removeProperty('--gear-list-limit')
  const panelHeight = panel.offsetHeight
  if (key === 'operator-group') {
    const anchor = button.getBoundingClientRect()
    const container = root.getBoundingClientRect()
    const left = clamp(anchor.left - container.left, 0, Math.max(0, root.clientWidth - panel.offsetWidth))
    panel.style.setProperty('--picker-anchor-x', `${left}px`)
    panel.style.setProperty('--picker-anchor-y', `${anchor.bottom - container.top}px`)
    if (panelHeight > below) window.scrollBy({ top: panelHeight - below, behavior: 'instant' })
    return
  }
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
  if (key === 'target-group') {
    const picker = pickerContaining(trigger)
    if (!picker) return
    picker.group = value
    renderPickerFilter(picker)
    renderPicker(picker)
    picker.panel.querySelector<HTMLElement>(`[data-select-field="${key}"]`)?.focus({ preventScroll: true })
    return
  }
  const scenario = current()
  if (!scenario.operator) return
  if (key === 'tier') scenario.tier = Number(value)
  else if (key === 'skill') scenario.skill = value
  else if (key === 'potential') scenario.potentialRank = Number(value)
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
  if (!element('rules-panel').hidden) setHeaderPanel('rules', false)
  if (!element('share-panel').hidden) setHeaderPanel('share', false)
}

document.addEventListener('pointerdown', event => {
  app.classList.remove('keyboard-navigation')
  dismissOutsideDropdowns(event)
})
document.addEventListener('keydown', event => {
  if (event.key === 'Tab') app.classList.add('keyboard-navigation')
}, true)
document.addEventListener('focusin', dismissOutsideDropdowns)
app.addEventListener('scroll', event => {
  const list = event.target
  if (list instanceof HTMLElement && list.matches('.picker-list-frame > .picker-list')) updatePickerScrollHint(list)
}, true)
app.addEventListener('toggle', event => {
  const group = event.target
  if (!(group instanceof HTMLDetailsElement)) return
  if (group.id === 'strategy-group' && group.open) {
    updatePickerScrollHint(element('strategy-tags'))
  }
  if (!group.open) {
    const picker = transientPicker()
    if (picker && group.contains(picker.root)) closePicker(picker)
  }
}, true)
// 灰底的上下边缘落在同一组屏幕像素边界上，缩放时标题高度不会差一像素。
function alignSectionHighlights() {
  const scale = window.devicePixelRatio
  const highlights = [...app.querySelectorAll<SVGRectElement>('.section-highlight > rect')]
  const bounds = highlights.map(rect => rect.ownerSVGElement!.parentElement!.getBoundingClientRect())
  for (const [index, rect] of highlights.entries()) {
    const { top, height } = bounds[index]
    const pixels = Math.round(height * scale)
    const alignedTop = Math.round((top + height / 2) * scale - pixels / 2) / scale
    rect.setAttribute('y', String(alignedTop - top))
    rect.setAttribute('height', String(pixels / scale))
  }
}

const sectionHighlightObserver = new ResizeObserver(alignSectionHighlights)
sectionHighlightObserver.observe(element('form-controls'))
sectionHighlightObserver.observe(element('result-title'))
window.addEventListener('scroll', alignSectionHighlights, { passive: true })
window.addEventListener('resize', () => {
  alignSectionHighlights()
  if (batchDialog.open) updatePickerScrollHint(batchOperators)
  finishComparisonFold()
  const field = openedFieldSelect()
  if (field) placeFieldMenu(field)
  for (const picker of openPickers.values()) {
    if (panelIsGear(picker)) placeGearPicker(picker)
    updatePickerScrollHint(picker.list)
  }
  if (document.querySelector<HTMLDetailsElement>('#strategy-group')?.open) updatePickerScrollHint(element('strategy-tags'))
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
const previewPanel = element('import-preview')
let pendingImport: AbortController | undefined
let importPreview: Scenario | null = null

function setImportBusy(busy: boolean) {
  previewPanel.inert = busy
  previewPanel.setAttribute('aria-busy', String(busy))
  importSubmit.disabled = busy || !importCode.value.trim()
  importSubmit.setAttribute('aria-busy', String(busy))
}

function resetImportPreview() {
  pendingImport?.abort()
  pendingImport = undefined
  importPreview = null
  setImportBusy(false)
  importCode.removeAttribute('aria-invalid')
  element('import-error').textContent = ''
  previewPanel.hidden = true
}

async function renderImportPreview() {
  const code = importCode.value.replace(/\s/g, '')
  const errorArea = element('import-error')
  if (!isShareCode(code)) {
    resetImportPreview()
    importCode.setAttribute('aria-invalid', 'true')
    errorArea.textContent = '请输入 16 位字母数字方案码。'
    return
  }
  // 输入变化时已清空预览，重复查询同一个码时保留原来的布局。
  errorArea.textContent = ''
  importPreview = null
  const request = new AbortController()
  pendingImport = request
  setImportBusy(true)
  try {
    const imported = await fetchSharedScenario(code, request.signal)
    if (request.signal.aborted) return
    importPreview = imported
    const operator = operators[imported.operator]
    const skill = selectedSkill(imported)?.name ?? '无可用技能'
    const boss = bosses[imported.boss]
    element('import-summary').textContent = [operator.name, skill, boss.label, boss.mode].filter(Boolean).join(' · ')
    const comparison = element('import-compare')
    comparison.hidden = !current().operator || !availablePlans(state)
    comparison.textContent = '添加为对比方案'
    previewPanel.hidden = false
  } catch (error) {
    if (request.signal.aborted) return
    previewPanel.hidden = true
    errorArea.textContent = error instanceof Error ? error.message : '无法导入方案。'
  } finally {
    if (pendingImport === request) {
      pendingImport = undefined
      setImportBusy(false)
    }
  }
}

importCode.addEventListener('input', resetImportPreview)
element('import-form').addEventListener('submit', event => {
  event.preventDefault()
  if (!importSubmit.disabled) void renderImportPreview()
})

let resetCopyFeedback: (() => void) | undefined

function confirmCopy(button: HTMLButtonElement) {
  const original = button.innerHTML
  button.innerHTML = icon('check')
  button.classList.add('is-copied')
  const reset = () => {
    clearTimeout(timer)
    button.innerHTML = original
    button.classList.remove('is-copied')
    resetCopyFeedback = undefined
  }
  const timer = setTimeout(reset, 1800)
  resetCopyFeedback = reset
}

async function copyScenario(button: HTMLButtonElement) {
  const scenario = current()
  const actions = element('share-copy-actions')
  if (!scenario.operator || actions.getAttribute('aria-busy') === 'true') return
  const asCode = button.dataset.action === 'copy-scenario-code'
  resetCopyFeedback?.()
  const buttons = actions.querySelectorAll<HTMLButtonElement>('button')
  const fallback = element('share-fallback')
  fallback.hidden = true
  actions.setAttribute('aria-busy', 'true')
  buttons.forEach(button => { button.disabled = true })
  const stopLoading = showNotice('正在生成方案码…', 'loading')
  try {
    const code = await publishShare(scenario)
    const label = asCode ? '方案码' : '配置链接'
    let value = code
    if (!asCode) {
      const url = new URL(location.href)
      url.hash = new URLSearchParams({ s: code }).toString()
      value = url.href
    }

    try {
      await navigator.clipboard.writeText(value)
      confirmCopy(button)
      showNotice(`${label}已复制`)
    } catch {
      if (element('share-panel').hidden) {
        showNotice('复制失败，请重新打开「分享与导入」', 'error')
        return
      }
      const field = element<HTMLTextAreaElement>('share-value')
      element('share-fallback-label').textContent = `手动复制${label}`
      field.value = value
      fallback.hidden = false
      field.focus({ preventScroll: true })
      field.select()
      showNotice(`请手动复制${label}`, 'warning')
    }
  } catch (error) {
    showNotice(error instanceof Error ? error.message : '无法生成方案码。', 'error')
  } finally {
    stopLoading()
    actions.removeAttribute('aria-busy')
    buttons.forEach(button => { button.disabled = false })
  }
}

function importScenario(asComparison: boolean) {
  const imported = importPreview
  if (!imported) return
  if (asComparison) {
    if (!addPlans(state, [imported]).length) return
  } else activePlan(state).scenario = imported
  importCode.value = ''
  resetImportPreview()
  setHeaderPanel('share', false, true)
  refresh()
  showNotice(`已载入${planName(state, state.editing)}`)
}

function showOutput(target: HTMLElement, focus = false) {
  const panel = element<HTMLDetailsElement>('result-panel')
  // 先恢复内容高度，让快捷入口一次就能滚动到目标位置。
  panel.classList.add('result-jump')
  panel.open = true
  target.scrollIntoView({ block: 'start' })
  if (focus) target.focus({ preventScroll: true })
  panel.classList.remove('result-jump')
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
  if (!button) {
    if (!event.target.closest('label, input')) {
      event.target.closest('.comparison-table tbody tr')?.querySelector<HTMLButtonElement>('[data-action="edit-plan"]')?.click()
    }
    return
  }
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
    void copyScenario(button)
    return
  }
  if (action === 'import-current' || action === 'import-compare') {
    importScenario(action === 'import-compare')
    return
  }
  if (action === 'rules') {
    const open = element('rules-panel').hidden
    if (open) setHeaderPanel('share', false)
    setHeaderPanel('rules', open)
    return
  }
  if (action === 'result') {
    showOutput(element('result-title'))
    return
  }
  if (action === 'batch-add') {
    const picker = transientPicker()
    if (picker) closePicker(picker)
    openBatch()
    return
  }
  if (action === 'close-batch') {
    batchDialog.close()
    return
  }
  if (action === 'batch-tier') {
    const tier = Number(button.dataset.tier)
    if (!tier) batchTiers.clear()
    else if (!batchTiers.delete(tier)) batchTiers.add(tier)
    renderBatchOperators()
    return
  }
  if (action === 'batch-operator') {
    const id = button.dataset.id!
    const fromTag = batchSelected.contains(button)
    if (!batchSelection.delete(id)) {
      if (batchSelection.size >= availablePlans(state)) return
      batchSelection.add(id)
    }
    updateBatchSelection()
    syncBatchRows()
    if (fromTag) {
      if (!event.detail) (batchSelected.querySelector('button') ?? batchSearch).focus()
    } else {
      button.scrollIntoView({ block: 'nearest' })
      batchSelected.scrollTop = batchSelected.scrollHeight
    }
    return
  }
  if (action === 'show-comparison') {
    showOutput(element('comparison-title'), true)
    return
  }
  if (action === 'comparison-fold') {
    toggleComparisonFold()
    return
  }
  if (action === 'undo-remove-plan') {
    activeNotice?.onUndo?.()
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
  if (action === 'copy-plan') {
    if (!scenario.operator || !addPlans(state, [structuredClone(scenario)]).length) return
    refresh()
    showNotice(`已复制为${planName(state, state.editing)}`)
    if (button.disabled) element('show-comparison').focus({ preventScroll: true })
    return
  }
  if (button.dataset.planId !== undefined) {
    const id = Number(button.dataset.planId)
    if (!state.plans.some(plan => plan.id === id)) return
    if (action === 'remove-plan') {
      removeComparisonPlan(id, button.matches(':focus-visible'))
      return
    }
    if (action !== 'edit-plan') return
    state.editing = id
    refresh()
    if (matchMedia('(max-width: 1000px)').matches) {
      element('form-controls').scrollIntoView({ block: 'start' })
      app.querySelector<HTMLElement>('[data-key="operator"]')?.focus({ preventScroll: true })
    } else {
      focusComparisonPlan(id)
    }
    return
  }
  if (action === 'preset-scopes') {
    applyGearPreset(scenario, button.dataset.gearTarget === 'civilight')
    document.getElementById(button.id)?.focus({ preventScroll: true })
    return
  }
  if (action === 'pick') {
    const picker = pickerContaining(button)
    if (!picker?.list.contains(button)) return
    const { key } = picker
    const id = button.dataset.id!
    if (key.startsWith('gear-preset-')) {
      closePicker(picker)
      applyGearPreset(scenario, key === 'gear-preset-civilight', id)
      app.querySelector<HTMLElement>(`[data-key="${key}"]`)?.focus({ preventScroll: true })
      return
    }
    if (key === 'operator-group') {
      const tier = operatorGroups.get(picker.group)?.tier
      if (id !== scenario.operator) selectOperator(scenario, id, tier)
      else if (tier !== undefined && tier !== scenario.tier) {
        scenario.tier = tier
        updateProfile(scenario)
      }
      element<HTMLDetailsElement>('operator-selection').open = false
    } else if (key === 'boss') scenario.boss = id
    else if (key.startsWith('gear-civilight-')) {
      scenario.civilightLoadout ??= createCivilightLoadout()
      const index = Number(key.slice('gear-civilight-'.length))
      while (scenario.civilightLoadout.gear.length < index) scenario.civilightLoadout.gear.push('none')
      scenario.civilightLoadout.gear[index] = id
    } else if (scenario.operator) scenario.gear[Number(key.slice(5))] = id
    closePicker(picker)
    refresh()
    app.querySelector<HTMLElement>(`[data-key="${key === 'operator-group' ? 'operator' : key}"]`)?.focus({ preventScroll: true })
    return
  }
  switch (action) {
    case 'reset-support-times':
      for (const id of selectedSupports(scenario)) {
        delete scenario.supportStartTimes[id]
        element(`support-time-${id}`).querySelector('input')!.value = supportTimeValue(scenario, id)
      }
      if (!event.detail) element('support-times').querySelector('summary')?.focus()
      renderResult()
      return
    case 'tocka-normal':
    case 'tocka-elite':
      scenario.tockaElite = action === 'tocka-elite'
      for (const option of element('tocka-state').querySelectorAll('button')) {
        option.setAttribute('aria-pressed', String(option === button))
      }
      renderResult()
      return
    case 'support-toggle': {
      const id = button.dataset.id
      if (!isSupportId(id) || !canUseSupport(id, scenario)) return
      const selected = !scenario.supports.includes(id)
      const other = scenario.supports.filter(item => supports[item].operatorId !== supports[id].operatorId)
      scenario.supports = selected ? [...other, id] : other
      for (const option of element('picker-support').querySelectorAll<HTMLButtonElement>('[data-action="support-toggle"]')) {
        const optionId = option.dataset.id
        option.setAttribute('aria-pressed', String(isSupportId(optionId) && scenario.supports.includes(optionId)))
      }
      if (id === 'civilight' && !selected) {
        scenario.supportAttack = null
        element<HTMLInputElement>('support-attack').value = ''
      }
      renderResult()
      if (button.hidden && !event.detail) {
        const next = element('support-selected').querySelector<HTMLButtonElement>('button:not([hidden])')
          ?? element('support-group').querySelector<HTMLButtonElement>('[data-key="support"]')
        next?.focus()
      }
      return
    }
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
        const stacks = parameter?.querySelector<HTMLInputElement>('input[data-bond]')
        if (stacks?.validity.valid && Number.isFinite(stacks.valueAsNumber)) {
          setting.stacks = stacks.valueAsNumber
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
      if (!scenario.operator) return
      if (scenario.elite === (action === 'elite')) return
      scenario.elite = action === 'elite'
      updateProfile(scenario, scenario.elite)
      break
    default: return
  }
  const switchingOperatorState = action === 'normal' || action === 'elite'
  refresh({ animateModuleExit: switchingOperatorState })
  if (switchingOperatorState) {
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

function rejectInvalidCount(input: HTMLInputElement, commit: boolean, error: HTMLElement,
  previous: string, name: string, unit: string) {
  clearTimeout(bondErrorTimers.get(error))
  bondErrorTimers.delete(error)
  if (!input.validity.valid) {
    const reason = input.validity.rangeOverflow ? `上限为 ${input.max} ${unit}` : `${name}须为 ${input.min} 至 ${input.max} 的整数`
    setBondError(error, `${reason}，已保留${previous ? ` ${previous} ${unit}` : '自动计算'}。`)
    if (commit) {
      input.value = previous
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
  return false
}

function updateBondInput(scenario: Scenario, input: HTMLInputElement, commit: boolean) {
  const id = input.dataset.bond
  if (!id) return false
  const setting = scenario.bondSettings[id]
  if (!setting) return true
  if (rejectInvalidCount(input, commit, element(`bond-error-${id}`), String(setting.stacks), '层数', '层')) return true
  const value = input.valueAsNumber
  if (Number.isFinite(value)) setting.stacks = value
  if (commit) input.value = String(setting.stacks)
  renderResult()
  return true
}

function updateParameterInput(input: HTMLInputElement, commit = false) {
  const scenario = current()
  if (updateBondInput(scenario, input, commit)) return
  if (input.id === 'gear-drum-times') {
    const values = input.value.trim().split(/[,，、\s]+/).filter(Boolean).map(Number)
    const ordered = readDrumDefeatTimes(values)
    const invalid = ordered.length !== values.length
    input.setAttribute('aria-invalid', String(invalid))
    const error = element('gear-drum-error')
    error.hidden = !invalid
    error.textContent = invalid ? `请输入 0 到 ${recoveryWindowSeconds} 秒内的时间，用逗号分隔。` : ''
    if (invalid) return
    scenario.gearDrumDefeatTimes = ordered
    if (commit) input.value = ordered.join(', ')
    renderResult()
    return
  }
  const gearKey = input.dataset.gearNumber as keyof typeof gearNumbers | undefined
  if (gearKey && Object.hasOwn(gearNumbers, gearKey)) {
    const auto = gearKey === 'gearFlagFieldSeconds' && input.value === ''
    if (input.validity.valid && (auto || Number.isFinite(input.valueAsNumber))) {
      if (gearKey === 'gearFlagFieldSeconds' && auto) scenario[gearKey] = null
      else scenario[gearKey] = input.valueAsNumber
      renderResult()
    }
    if (commit) input.value = String(scenario[gearKey] ?? '')
    return
  }
  const coreKey = input.dataset.coreBond as CoreBondSetting | undefined
  if (coreKey && Object.hasOwn(coreBondSettings, coreKey)) {
    const field = coreBondSettings[coreKey]
    if ('max' in field) {
      if (input.validity.valid && Number.isFinite(input.valueAsNumber)) {
        scenario.coreBonds[coreKey] = input.valueAsNumber
        renderResult()
      }
      if (commit) input.value = String(scenario.coreBonds[coreKey])
    } else if (commit) {
      scenario.coreBonds[coreKey] = input.checked
      renderResult()
    }
    return
  }
  const morphsKey = input.dataset.morphsNumber as keyof typeof morphsLimits | undefined
  if (morphsKey && Object.hasOwn(morphsLimits, morphsKey)) {
    if (input.validity.valid && Number.isFinite(input.valueAsNumber)) {
      scenario.morphs[morphsKey] = input.valueAsNumber
      renderResult()
    }
    if (commit) input.value = String(Math.min(Number(input.max), scenario.morphs[morphsKey]))
    return
  }
  if (input.id === 'lappland-field-seconds' || input.id === 'lappland-travel-seconds') {
    const settings = scenario.lappland
    const field = input.id === 'lappland-field-seconds'
    if (input.validity.valid && (field || Number.isFinite(input.valueAsNumber))) {
      if (field) settings.fieldSeconds = input.value === '' ? null : input.valueAsNumber
      else settings.travelSeconds = input.valueAsNumber
      renderResult()
    }
    if (commit) input.value = String((field ? settings.fieldSeconds : settings.travelSeconds) ?? '')
    return
  }
  if (input.id === 'target-distance') {
    if (input.validity.valid) {
      scenario.targetDistance = input.value === '' ? null : input.valueAsNumber
      renderResult()
    }
    if (commit) input.value = String(scenario.targetDistance ?? '')
    return
  }
  if (input.id === 'lemuen-field-seconds' || input.id === 'lemuen-swift-stacks') {
    const fieldSeconds = input.id === 'lemuen-field-seconds'
    if (input.validity.valid && (fieldSeconds || input.value !== '')) {
      if (fieldSeconds) scenario.lemuenFieldSeconds = input.value === '' ? null : input.valueAsNumber
      else scenario.lemuenSwiftStacks = input.valueAsNumber
      renderResult()
    }
    if (commit) input.value = String((fieldSeconds ? scenario.lemuenFieldSeconds : scenario.lemuenSwiftStacks) ?? '')
    return
  }
  const timedCondition = input.id === 'six-incoming' ? 'sixIncomingInterval'
    : input.id === 'six-contacts' ? 'sixContacts' : input.id === 'six-self-hp' ? 'sixSelfHp'
    : input.id === 'six-flow-attack' ? 'sixFlowAttack' : input.id === 'six-flow-interval' ? 'sixFlowInterval' : undefined
  if (timedCondition) {
    const auto = timedCondition === 'sixContacts' && scenario.skill === 'skchr_leizi2_3'
    if (auto && rejectInvalidCount(input, commit, element('six-contacts-error'), String(scenario.sixContacts || ''), '命中次数', '次')) return
    const value = auto && !input.value ? 0 : input.valueAsNumber
    if (input.validity.valid && Number.isFinite(value)) {
      scenario[timedCondition] = value
      renderResult()
    }
    if (commit) input.value = auto && !scenario[timedCondition] ? '' : String(scenario[timedCondition])
    return
  }
  if (input.id === 'active-bond-kinds') {
    if (input.validity.valid) {
      scenario.activeBondKinds = input.value === '' ? null : input.valueAsNumber
      renderResult()
    }
    if (commit) input.value = String(scenario.activeBondKinds ?? '')
    return
  }
  if (input.id === 'same-bond-allies') {
    if (input.validity.valid && Number.isFinite(input.valueAsNumber)) {
      scenario.sameBondAllies = input.valueAsNumber
      renderResult()
    }
    if (commit) input.value = String(scenario.sameBondAllies)
    return
  }
  if (input.id === 'pallas-hp' || input.id === 'nearl-deployment-hits') {
    const key = input.id === 'pallas-hp' ? 'pallasHp' : 'nearlDeploymentHits'
    if (input.validity.valid && Number.isFinite(input.valueAsNumber)) {
      scenario[key] = input.valueAsNumber
      renderResult()
    }
    if (commit) input.value = String(scenario[key])
    return
  }
  if (input.id === 'carrion-stacks' && scenario.strategy === carrionStrategy.id) {
    if (Number.isFinite(input.valueAsNumber)) {
      scenario.carrionStacks = Math.round(clamp(input.valueAsNumber, ...numberFields.carrionStacks))
      renderResult()
    }
    if (commit) input.value = String(scenario.carrionStacks)
    return
  }
  const timedSupport = input.dataset.supportTime
  if (isSupportId(timedSupport)) {
    if (input.validity.valid && (input.value === '' || Number.isFinite(input.valueAsNumber))) {
      const seconds = input.valueAsNumber
      if (seconds > 0 || timedSupport === 'tocka' && seconds === 0) scenario.supportStartTimes[timedSupport] = seconds
      else delete scenario.supportStartTimes[timedSupport]
      renderResult()
    }
    if (commit) input.value = supportTimeValue(scenario, timedSupport)
    return
  }
  if (input.id === 'skadi-attack') {
    if (!input.validity.badInput && (input.value === '' || Number.isFinite(input.valueAsNumber))) {
      scenario.skadiAttack = input.value === '' ? null : Math.round(clamp(input.valueAsNumber, ...supportAttackRange))
      renderResult()
    }
    if (commit) input.value = String(scenario.skadiAttack ?? '')
    return
  }
  if (!scenario.supports.includes('civilight')) return
  const civilightKey = input.dataset.civilightAttack as CivilightAttackField | undefined
  if (civilightKey && Object.hasOwn(civilightAttackFields, civilightKey)) {
    if (input.validity.valid && (input.value === '' || Number.isFinite(input.valueAsNumber))) {
      scenario.civilightAttack[civilightKey] = input.value === '' ? 0 : input.valueAsNumber
      renderResult()
    }
    if (commit) input.value = String(scenario.civilightAttack[civilightKey])
    return
  }
  if (input.id !== 'support-attack') return
  if (!input.validity.badInput && (input.value === '' || Number.isFinite(input.valueAsNumber))) {
    scenario.supportAttack = input.value === '' ? null : Math.round(clamp(input.valueAsNumber, ...supportAttackRange))
    renderResult()
  }
  if (commit) input.value = String(scenario.supportAttack ?? '')
}

app.addEventListener('wheel', event => {
  const input = event.target
  if (event.deltaY && input instanceof HTMLInputElement && input.matches('.support-parameters input[type="number"]:focus')) {
    input.blur()
  }
}, { passive: true })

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
  if (input instanceof HTMLInputElement && input.dataset.chartPlan !== undefined) {
    const id = Number(input.dataset.chartPlan)
    if (!state.plans.some(plan => plan.id === id)) return
    if (!setChartPlan(state, id, input.checked)) {
      input.checked = false
      showNotice(`最多同时显示 ${maxChartPlans} 条曲线`, 'warning')
      return
    }
    renderResult()
    app.querySelector<HTMLInputElement>(`[data-chart-plan="${id}"]`)?.focus({ preventScroll: true })
    return
  }
  const scenario = current()
  if (input instanceof HTMLSelectElement && input.id === 'nearl-blocker') {
    const blocker = input.value
    if (blocker !== 'none' && blocker !== 'self' && blocker !== 'sun' && blocker !== 'ally') return
    scenario.nearlBlocker = blocker
    const sunHits = document.querySelector<HTMLInputElement>('#nearl-sun-hits')
    if (sunHits) {
      sunHits.disabled = blocker === 'sun'
      sunHits.checked = sunHits.disabled || scenario.nearlSunHits
    }
    renderResult()
    return
  }
  if (!(input instanceof HTMLInputElement)) return
  if (input.closest('.ocr-dialog')) return
  if (input.id === 'lappland-body-hits') {
    scenario.lappland.bodyHits = input.checked
    renderResult()
    return
  }
  if (input.id === 'morphs-blocked' || input.id === 'morphs-splash') {
    scenario.morphs[input.id === 'morphs-blocked' ? 'blocked' : 'splash'] = input.checked
    renderResult()
    return
  }
  if (input.id === 'six-contact') {
    scenario.sixContacts = input.checked ? 1 : 0
    renderResult()
    return
  }
  const condition = input.id === 'surtr-blocked' ? 'surtrBlocked'
    : input.id === 'wisdel-full-splash' ? 'wisdelFullSplash'
    : input.id === 'rosmontis-splash' ? 'rosmontisSplash'
    : input.id === 'pallas-blocked' ? 'pallasBlocked'
    : input.id === 'pallas-front-ally' ? 'pallasFrontAlly'
    : input.id === 'nearl-sun-hits' ? 'nearlSunHits'
    : input.id === 'thorn2-nearby-ally' ? 'thorn2NearbyAlly'
    : input.id === 'thorn2-doubled-speed' ? 'thorn2DoubledSpeed'
    : input.id === 'thorn2-alchemy-hits' ? 'thorn2AlchemyHits'
    : input.id === 'silverash-melee' ? 'silverashMelee'
    : input.id === 'huang-blocked' ? 'huangBlocked'
    : input.id === 'huang-above-half' ? 'huangAboveHalf'
    : input.id === 'sharp-blocked' ? 'sharpBlocked'
    : input.id === 'lemuen-wanted' ? 'lemuenWanted'
    : input.id === 'six-blocked' ? 'sixBlocked'
    : input.id === 'six-companion' ? 'sixCompanion'
    : input.id === 'six-special' ? 'sixSpecial'
    : input.id === 'six-flow-arts' ? 'sixFlowArts' : input.id === 'gear-palsy' ? 'gearPalsy' : undefined
  if (condition) {
    scenario[condition] = input.checked
    renderResult()
    return
  }
  if (input.id.startsWith('gear-hammer-')) {
    const bit = 1 << Number(input.id.slice('gear-hammer-'.length))
    scenario.gearHammerMask = input.checked ? scenario.gearHammerMask | bit : scenario.gearHammerMask & ~bit
    const id = input.id
    refresh()
    document.getElementById(id)?.focus({ preventScroll: true })
    return
  }
  const upgradeId = input.dataset.bondUpgrade
  if (upgradeId) {
    const setting = scenario.bondSettings[upgradeId]
    const upgrade = modeledBonds.get(upgradeId)?.upgrade
    if (setting && upgrade) {
      setting.count = input.checked ? upgrade.count : bonds[upgradeId].count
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
    else if (target.closest('#operator-selection[open]')) {
      const selection = element<HTMLDetailsElement>('operator-selection')
      selection.open = false
      selection.querySelector('summary')?.focus({ preventScroll: true })
    }
    else if (!element('rules-panel').hidden && target.closest('#rules-panel, #rules-toggle')) setHeaderPanel('rules', false, true)
    else if (!element('share-panel').hidden && target.closest('#share-panel, #share-toggle')) setHeaderPanel('share', false, true)
    else return
    event.preventDefault()
    return
  }
  const navigation = picker ?? (batchDialog.contains(target) ? { search: batchSearch, list: batchOperators } : undefined)
  if (!navigation) return
  const { search, list } = navigation
  if (event.key !== 'Enter' && event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
  const rows = Array.from(list.querySelectorAll<HTMLElement>('.picker-row:not(:disabled), .selection-tag'))
  if (picker && target === search && event.key === 'Enter') {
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

let linkedShareRequest: AbortController | undefined

async function openLinkedShare() {
  linkedShareRequest?.abort()
  linkedShareRequest = undefined
  const hash = location.hash
  const code = new URLSearchParams(hash.slice(1)).get('s')
  if (code === null) {
    if (lastOutputKey === undefined) refresh()
    if (hash === '#records') selectView(recordsTab)
    return
  }
  // 分享链接首屏只渲染最终方案，失败或撤销链接时再显示本地工作区。
  if (lastOutputKey === undefined) {
    calculatorPanel.setAttribute('aria-busy', 'true')
    element('share-copy-actions').hidden = true
  }
  const request = new AbortController()
  linkedShareRequest = request
  const previousWorkspace = JSON.stringify(state)
  const stopLoading = showNotice('正在载入分享方案…', 'loading')
  try {
    const scenario = await fetchSharedScenario(code, request.signal)
    if (request.signal.aborted || location.hash !== hash || JSON.stringify(state) !== previousWorkspace) return
    state = firstWorkspace(scenario)
    lastWorkspace = JSON.stringify(state)
    selectView(calculatorTab)
    refresh()
  } catch (error) {
    if (!request.signal.aborted && location.hash === hash) {
      showNotice(error instanceof Error ? error.message : '无法打开分享链接。', 'error')
    }
  } finally {
    stopLoading()
    if (linkedShareRequest === request) {
      linkedShareRequest = undefined
      if (lastOutputKey === undefined) refresh()
    }
  }
}

window.addEventListener('hashchange', () => {
  void openLinkedShare()
})

const screenshotTrigger = element<HTMLButtonElement>('screenshot-import-button')
// 先把焦点移到页眉按钮，让对话框关闭时能回到可见的入口。
screenshotTrigger.addEventListener('click', () => setHeaderPanel('share', false, true))

mountScreenshotImport(app, [screenshotTrigger], current, () => availablePlans(state), (target, selections, bondSettings, civilightLoadout) => {
  if (!state.plans.some(plan => plan.scenario === target)) {
    showNotice('原方案已更换，请重新导入截图', 'warning')
    return false
  }
  return addImportedPlans(selections.map(selection => {
    const scenario = createImportedScenario(selection.operator, target)
    Object.assign(scenario, { tier: selection.tier, elite: selection.elite, skill: '', bondSettings: structuredClone(bondSettings) })
    updateProfile(scenario, true)
    if (civilightLoadout && scenario.operator !== civilightOperatorId) scenario.civilightLoadout = structuredClone(civilightLoadout)
    return scenario
  }), '截图')
})

const calculatorTab = element<HTMLButtonElement>('calculator-tab')
const recordsTab = element<HTMLButtonElement>('records-tab')
const calculatorPanel = element('workbench')
const recordsPanel = element('records-panel')
function createImportedScenario(operator: string, target: Scenario) {
  const { boss, hp, trackHp, targetDistance } = target
  return Object.assign(createScenario(operator), { boss, hp, trackHp, targetDistance })
}

function addImportedPlans(scenarios: Scenario[], source: '截图' | '战绩') {
  if (!scenarios.length || scenarios.length > availablePlans(state)) return false
  const added = addPlans(state, scenarios)
  if (location.hash === '#records') history.replaceState(history.state, '', location.pathname + location.search)
  selectView(calculatorTab)
  if (added.length > 1) comparisonExpanded = state.plans.length > visibleComparisonPlans
  refresh()
  queueMicrotask(() => {
    if (added.length > 1) showOutput(element('comparison-title'), true)
    else calculatorTab.focus()
  })
  showNotice(`已带入 ${added.length} 套${source}方案`)
  return true
}

const garrisonView = mountGarrisonView(recordsPanel, () => availablePlans(state), (record, loadouts, chosenSupports) => {
  const target = current()
  return addImportedPlans(loadouts.map(loadout => {
    const scenario = createImportedScenario(loadout.operator, target)
    applyGarrisonLoadout(scenario, record, loadout, chosenSupports)
    return scenario
  }), '战绩')
})
mountGarrisonSync(app, garrisonView.syncTrigger, garrisonView.showSyncedRecords)

function selectView(tab: HTMLButtonElement) {
  if (tab.getAttribute('aria-selected') === 'true') return
  closeFieldSelect()
  const picker = transientPicker()
  if (picker) closePicker(picker)
  setHeaderPanel('rules', false)
  setHeaderPanel('share', false)

  const showRecords = tab === recordsTab
  calculatorPanel.hidden = showRecords
  recordsPanel.hidden = !showRecords
  calculatorTab.setAttribute('aria-selected', String(!showRecords))
  recordsTab.setAttribute('aria-selected', String(showRecords))
  calculatorTab.tabIndex = showRecords ? -1 : 0
  recordsTab.tabIndex = showRecords ? 0 : -1
  if (showRecords) garrisonView.refreshSelection()
}

calculatorTab.addEventListener('click', () => selectView(calculatorTab))
recordsTab.addEventListener('click', () => selectView(recordsTab))
calculatorTab.parentElement!.addEventListener('keydown', event => {
  let target: HTMLButtonElement
  if (event.key === 'Home') target = calculatorTab
  else if (event.key === 'End') target = recordsTab
  else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    target = event.target === calculatorTab ? recordsTab : calculatorTab
  } else return
  event.preventDefault()
  selectView(target)
  target.focus()
})

void openLinkedShare()
