import './garrison-view.css'
import markup from './garrison-view.html?raw'
import { bonds, catalog, equipment, modeledBonds, modules, operators } from './catalog'
import { clearGarrisonCache, readGarrisonCache } from './garrison-cache'
import type { GarrisonRecord, readGarrisonRecords } from './garrison-records'
import { escapeHtml } from './html'
import { bondIconUrl, portraitUrl } from './ocr-image-assets'
import { pickerScrollButton, updatePickerScrollHint } from './picker-scroll'

type Records = ReturnType<typeof readGarrisonRecords>
type Member = GarrisonRecord['members'][number]
type Loadout = NonNullable<Member['loadout']>

const matchTime = new Intl.DateTimeFormat('zh-CN', {
  month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

function matchTitle(record: GarrisonRecord, index: number) {
  return record.startedAt === null ? `对局 ${index + 1}` : matchTime.format(record.startedAt)
}

function outcome(record: GarrisonRecord) {
  return record.cleared === null ? '结果未知' : record.cleared ? '已通关' : '未通关'
}

function operatorCard(member: Member, index: number, selected: boolean) {
  const loadout = member.loadout
  const portrait = loadout ? portraitUrl(loadout.operator) : undefined
  const name = escapeHtml(member.name)
  return `
    <button type="button" class="ocr-card" data-member="${index}" aria-pressed="${selected}">
      ${portrait ? `<img class="ocr-card-portrait" src="${portrait}" loading="lazy" decoding="async" width="180" height="180" alt="">`
        : `<span class="ocr-card-portrait records-portrait-placeholder" aria-hidden="true">${escapeHtml(Array.from(member.name)[0] ?? '·')}</span>`}
      <span class="ocr-card-name">
        ${name}
        <small>${loadout ? `${catalog.roman[loadout.tier] ?? loadout.tier} 阶` : '无法导入'}</small>
      </span>
    </button>`
}

function loadoutDetails(member: Member, loadout: Loadout) {
  const profile = operators[loadout.operator].tiers[loadout.tier][Number(loadout.elite)]
  const stage = `${catalog.roman[loadout.tier] ?? loadout.tier} 阶 · ${loadout.elite ? '精锐' : '初始'}`
  const skill = profile.skillOptions.find(option => option.id === loadout.skill)?.name ?? '无可用技能'
  const module = modules[loadout.moduleId]?.name ?? '未装备'
  const gear = loadout.gear.filter(id => id !== 'none').map(id => equipment[id].name).join('、') || '未装备'
  return `<p class="ocr-profile">
      <span><i class="dot" aria-hidden="true"></i>${escapeHtml(member.name)}</span>
      <span><i class="dot" aria-hidden="true"></i>${stage}</span>
    </p>
    <dl class="records-loadout-fields">
      <div><dt>技能</dt><dd>${escapeHtml(skill)}</dd></div>
      <div><dt>模组</dt><dd>${escapeHtml(module)}</dd></div>
      <div><dt>装备</dt><dd>${escapeHtml(gear)}</dd></div>
    </dl>`
}

function bondDetails(record: GarrisonRecord) {
  const entries = Object.entries(record.bondSettings)
  if (!entries.length) return '<p class="ocr-bond-empty">无可导入的盟约</p>'
  return `<dl class="ocr-bonds bond-parameter-list">${entries.map(([id, setting]) => {
    const icon = bondIconUrl(id)
    const model = modeledBonds.get(id)
    const layers = model?.stacks !== undefined || model?.toggle?.stacks !== undefined
    return `<div class="ocr-bond-row bond-parameter">
      <dt class="ocr-bond-name bond-name">${icon ? `<img src="${icon}" width="24" height="24" loading="lazy" alt="">` : ''}${escapeHtml(bonds[id].name)}</dt>
      <dd class="ocr-bond-values">${layers ? `<span class="bond-control">${setting.stacks} 层</span>` : ''}</dd>
    </div>`
  }).join('')}</dl>`
}

export function mountGarrisonView(panel: HTMLElement, apply: (record: GarrisonRecord, loadout: Loadout) => void) {
  panel.innerHTML = markup
  const syncTrigger = panel.querySelector<HTMLButtonElement>('#sync-open')!
  const clear = panel.querySelector<HTMLButtonElement>('#clear-records')!
  const status = panel.querySelector<HTMLElement>('[data-records-status]')!
  const empty = panel.querySelector<HTMLElement>('.records-empty')!
  const workbench = panel.querySelector<HTMLElement>('.workbench')!
  const list = panel.querySelector<HTMLElement>('#records-match-list')!
  const count = panel.querySelector<HTMLElement>('#match-count')!
  const detail = panel.querySelector<HTMLElement>('#records-detail')!
  const detailsLink = panel.querySelector<HTMLButtonElement>('#records-details-link')!
  const filters = panel.querySelector<HTMLElement>('#records-filters')!
  list.insertAdjacentHTML('afterend', pickerScrollButton('对局'))
  new ResizeObserver(() => updatePickerScrollHint(list)).observe(list)
  let records: GarrisonRecord[] = []
  let careerTotal: number | null = null
  let filter = 'all'
  let selected = -1
  let memberIndex = -1

  function selectRecord(index: number) {
    selected = index
    const members = records[index]?.members ?? []
    const match = members.findIndex(member => member.loadout)
    memberIndex = match < 0 ? 0 : match
  }

  function renderList() {
    const shown = records.flatMap((record, index) =>
      filter === 'all' || record.cleared === (filter === 'won') ? [{ record, index }] : [])
    if (!shown.some(({ index }) => index === selected)) selectRecord(shown[0]?.index ?? -1)
    list.innerHTML = shown.map(({ record, index }) => `
      <button type="button" class="picker-row" data-match="${index}" aria-current="${index === selected}">
        <span class="picker-row-label">
          <strong>${matchTitle(record, index)}</strong>
          ${record.round === null ? '' : `<small>第 ${record.round} 回合</small>`}
        </span>
        <span class="picker-tag">${outcome(record)}</span>
        <span class="picker-check" aria-hidden="true">${index === selected ? '✓' : ''}</span>
      </button>`).join('')
    updatePickerScrollHint(list)
    count.textContent = `显示 ${shown.length} 局${careerTotal === null ? '' : ` · 生涯累计 ${careerTotal} 局`}`
    for (const button of filters.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.dataset.filter === filter))
    }
  }

  function renderDetail() {
    const record = records[selected]
    detailsLink.hidden = !record
    if (!record) {
      detail.innerHTML = '<p class="records-note">当前筛选下没有对局。</p>'
      return
    }
    const member = record.members[memberIndex]
    const loadout = member?.loadout
    const notes = [...(member?.notes ?? [])]
    if (loadout && Object.keys(record.bondSettings).length) notes.push('盟约人数档位采用默认值')
    if (record.skippedBonds.length) notes.push(`未导入盟约：${record.skippedBonds.join('、')}`)
    detail.innerHTML = `
      <section class="form-group records-crew" aria-labelledby="crew-title">
        <h3 id="crew-title">本局阵容</h3>
        ${record.members.length
          ? `<div class="ocr-cards" role="group" aria-label="选择干员">${record.members.map((entry, index) => operatorCard(entry, index, index === memberIndex)).join('')}</div>`
          : '<p class="records-note">这局没有阵容数据。</p>'}
      </section>
      <section class="ocr-results records-loadout" aria-labelledby="loadout-title">
        <div>
          <h3 id="loadout-title">当局配置</h3>
          ${member && loadout ? loadoutDetails(member, loadout) : '<p class="records-note">没有可带入计算器的配置。</p>'}
        </div>
        <div>
          <h3>本局盟约</h3>
          ${bondDetails(record)}
        </div>
      </section>
      <footer class="records-apply">
        <p class="records-note">${escapeHtml(notes.join('。'))}</p>
        <button class="dialog-button dialog-primary" id="apply-config" type="button"${loadout ? '' : ' disabled'}>带入计算器</button>
      </footer>`
  }

  function render() {
    empty.hidden = records.length > 0
    workbench.hidden = !empty.hidden
    renderList()
    renderDetail()
  }

  function update(result: Records | null, cached: boolean) {
    const previous = records[selected]
    records = result?.records ?? []
    careerTotal = result?.careerTotalBattles ?? null
    const sameMatch = previous?.startedAt != null
      ? records.findIndex(record => record.startedAt === previous.startedAt && record.round === previous.round) : -1
    selectRecord(sameMatch >= 0 ? sameMatch : 0)
    syncTrigger.textContent = result ? '同步最新战绩' : '同步战绩'
    clear.hidden = !cached
    render()
  }

  filters.addEventListener('click', event => {
    const button = (event.target as Element).closest<HTMLButtonElement>('[data-filter]')
    if (!button || button.dataset.filter === filter) return
    filter = button.dataset.filter!
    list.scrollTop = 0
    render()
    const current = list.querySelector('[aria-current="true"]')
    if (current) {
      list.scrollTop = Math.max(0, current.getBoundingClientRect().bottom - list.getBoundingClientRect().bottom)
    }
  })
  list.addEventListener('click', event => {
    const button = (event.target as Element).closest<HTMLButtonElement>('[data-match]')
    if (!button || Number(button.dataset.match) === selected) return
    const previous = list.querySelector<HTMLButtonElement>('[aria-current="true"]')
    previous?.setAttribute('aria-current', 'false')
    if (previous) previous.querySelector('.picker-check')!.textContent = ''
    button.setAttribute('aria-current', 'true')
    button.querySelector('.picker-check')!.textContent = '✓'
    selectRecord(Number(button.dataset.match))
    renderDetail()
  })
  list.addEventListener('keydown', event => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    const row = event.target as HTMLButtonElement
    const next = event.key === 'ArrowDown' ? row.nextElementSibling : row.previousElementSibling
    if (!(next instanceof HTMLButtonElement)) return
    event.preventDefault()
    next.focus()
  })
  detailsLink.addEventListener('click', () => {
    detail.focus({ preventScroll: true })
    detail.scrollIntoView({ block: 'start' })
  })
  detail.addEventListener('click', event => {
    const target = event.target as Element
    const card = target.closest<HTMLButtonElement>('[data-member]')
    if (card) {
      memberIndex = Number(card.dataset.member)
      renderDetail()
      detail.querySelector<HTMLButtonElement>(`[data-member="${memberIndex}"]`)?.focus({ preventScroll: true })
    } else if (target.closest('#apply-config')) {
      const record = records[selected]
      const loadout = record?.members[memberIndex]?.loadout
      if (loadout) apply(record, loadout)
    }
  })
  clear.addEventListener('click', () => {
    if (!clearGarrisonCache()) {
      status.textContent = '未能清除本地战绩。'
      return
    }
    filter = 'all'
    update(null, false)
    status.textContent = '已清除本地战绩。'
    syncTrigger.focus()
  })

  const cached = readGarrisonCache()
  update(cached?.result ?? null, cached !== null)
  return {
    syncTrigger,
    showSyncedRecords(result: Records, savedAt: number | null) {
      status.textContent = savedAt === null ? '本次战绩仅在当前页面可用。' : ''
      update(result, savedAt !== null || readGarrisonCache() !== null)
    },
  }
}
