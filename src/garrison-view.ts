import './garrison-view.css'
import markup from './garrison-view.html?raw'
import { bonds, catalog, equipment, modeledBonds, modules, operators } from './catalog'
import { clearGarrisonCache, readGarrisonCache } from './garrison-cache'
import { garrisonSupportOptions, resolveGarrisonBonds, type GarrisonRecord, type GarrisonSupport, type readGarrisonRecords } from './garrison-records'
import { escapeHtml } from './html'
import { bondIconUrl, portraitUrl } from './ocr-image-assets'
import { pickerScrollButton, updatePickerScrollHint } from './picker-scroll'
import { supports } from './support'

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
      ${portrait ? `<img class="ocr-card-portrait" src="${portrait}" loading="lazy" decoding="async" draggable="false" width="180" height="180" alt="">`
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
      ${loadout.potentialRank === undefined ? '' : `<div><dt>潜能</dt><dd>${loadout.potentialRank + 1} 潜</dd></div>`}
      <div><dt>装备</dt><dd>${escapeHtml(gear)}</dd></div>
    </dl>`
}

function bondDetails(record: GarrisonRecord, overrides: ReadonlyMap<string, boolean>) {
  const ids = new Set([...Object.keys(record.bondSettings), ...Object.keys(record.bondTiers)])
  if (!ids.size) return '<p class="ocr-bond-empty">无可导入的盟约</p>'
  return `<dl class="ocr-bonds bond-parameter-list">${[...ids].map(id => {
    const icon = bondIconUrl(id)
    const name = escapeHtml(bonds[id].name)
    const model = modeledBonds.get(id)
    const tier = record.bondTiers[id]
    const setting = record.bondSettings[id]
    const layer = tier?.layer ?? setting?.stacks
    const layers = model?.stacks !== undefined || model?.toggle?.stacks !== undefined
    const label = model?.upgrade?.label ?? (tier ? `${tier.advancedAt} 人进阶` : '')
    const checked = tier ? (overrides.get(id) ?? (tier.count !== null && tier.count >= tier.advancedAt)) : false
    const estimate = tier?.count ?? null
    return `<div class="ocr-bond-row bond-parameter">
      <dt class="ocr-bond-name bond-name">
        ${icon ? `<img src="${icon}" width="24" height="24" loading="lazy" alt="">` : ''}${name}
        ${tier ? `<small id="record-bond-status-${id}">${overrides.has(id) ? '手动选档' : estimate === null ? '进阶待确认' : `${estimate} 人 · 阵容推算`}</small>` : ''}
      </dt>
      <dd class="ocr-bond-values">
        ${layers && layer !== undefined ? `<span class="bond-control">${layer} 层</span>` : ''}
        ${tier ? `<label class="bond-tier">
          <input type="checkbox" data-record-bond="${id}" aria-label="${name} ${escapeHtml(label)}"
            aria-describedby="record-bond-status-${id}"${checked ? ' checked' : ''}>
          <span class="bond-control"><span class="bond-tier-mark" aria-hidden="true">✓</span>${escapeHtml(label)}</span>
        </label>` : ''}
      </dd>
    </div>`
  }).join('')}</dl>`
}

export function mountGarrisonView(
  panel: HTMLElement,
  remainingPlans: () => number,
  apply: (record: GarrisonRecord, loadouts: Loadout[], chosenSupports: GarrisonSupport[]) => boolean,
) {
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
  const supportDialog = panel.querySelector<HTMLDialogElement>('#records-support-dialog')!
  const supportForm = supportDialog.querySelector<HTMLFormElement>('form')!
  const supportChoices = supportDialog.querySelector<HTMLElement>('.records-support-choices')!
  const confirmSupports = supportDialog.querySelector<HTMLButtonElement>('button[value="apply"]')!
  let pendingImport: { record: GarrisonRecord; loadouts: Loadout[]; options: GarrisonSupport[] } | null = null
  list.insertAdjacentHTML('afterend', pickerScrollButton('对局'))
  new ResizeObserver(() => updatePickerScrollHint(list)).observe(list)
  let records: GarrisonRecord[] = []
  let careerTotal: number | null = null
  let filter = 'all'
  let selected = -1
  let memberIndex = -1
  const selectedMembers = new Set<number>()
  const bondOverrides = new Map<string, boolean>()
  let selectionNotice = ''

  function selectRecord(index: number) {
    selected = index
    selectedMembers.clear()
    bondOverrides.clear()
    selectionNotice = ''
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
    if (record.skippedBonds.length) notes.push(`未导入盟约：${record.skippedBonds.join('、')}`)
    const chosen = selectedMembers.size
    const remaining = remainingPlans()
    const ready = chosen > 0 && chosen <= remaining
    detail.innerHTML = `
      <section class="form-group records-crew" aria-labelledby="crew-title">
        <h3 id="crew-title">本局阵容</h3>
        ${record.members.length
          ? `<div class="ocr-cards" role="group" aria-label="选择干员">${record.members.map((entry, index) => operatorCard(entry, index, selectedMembers.has(index))).join('')}</div>`
          : '<p class="records-note">这局没有阵容数据。</p>'}
      </section>
      <section class="ocr-results records-loadout" aria-labelledby="loadout-title">
        <div>
          <h3 id="loadout-title">当局配置</h3>
          ${member && loadout ? loadoutDetails(member, loadout) : '<p class="records-note">没有可带入计算器的配置。</p>'}
        </div>
        <div>
          <h3>本局盟约</h3>
          ${bondDetails(record, bondOverrides)}
        </div>
      </section>
      <footer class="records-apply">
        <div>
          <p class="records-note" role="status">${escapeHtml(selectionNotice || `已选 ${chosen} 名 · 可新增 ${remaining} 套方案`)}</p>
          ${notes.length ? `<p class="records-note">${escapeHtml(notes.join('。'))}</p>` : ''}
        </div>
        <button class="dialog-button dialog-primary" id="apply-config" type="button"${ready ? '' : ' disabled'}>${chosen ? `计算 ${chosen} 名` : '计算'}</button>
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
  function importMatch(record: GarrisonRecord, loadouts: Loadout[], choices: GarrisonSupport[]) {
    if (!apply(record, loadouts, choices)) return false
    selectedMembers.clear()
    selectionNotice = ''
    return true
  }

  supportDialog.querySelector('[data-record-support-close]')!.addEventListener('click', () => supportDialog.close())
  supportDialog.addEventListener('close', () => {
    if (!supportDialog.open) pendingImport = null
  })
  supportChoices.addEventListener('change', event => {
    const input = event.target
    if (!(input instanceof HTMLInputElement)) return
    if (input.checked) {
      for (const other of supportChoices.querySelectorAll<HTMLInputElement>('input:checked')) {
        if (other !== input && other.dataset.operator === input.dataset.operator) other.checked = false
      }
    }
    confirmSupports.disabled = !supportChoices.querySelector('input:checked')
  })
  supportForm.addEventListener('submit', event => {
    event.preventDefault()
    if (!pendingImport) return
    const { record, loadouts, options } = pendingImport
    const chosen = event.submitter === confirmSupports
      ? new FormData(supportForm).getAll('supporter').map(value => options[Number(value)]) : []
    if (importMatch(record, loadouts, chosen)) supportDialog.close()
  })

  detail.addEventListener('click', event => {
    const record = records[selected]
    if (!record || !(event.target instanceof Element)) return
    const card = event.target.closest<HTMLButtonElement>('[data-member]')
    if (card) {
      memberIndex = Number(card.dataset.member)
      selectionNotice = ''
      if (selectedMembers.has(memberIndex)) {
        selectedMembers.delete(memberIndex)
      } else if (record.members[memberIndex]?.loadout) {
        if (selectedMembers.size < remainingPlans()) selectedMembers.add(memberIndex)
        else selectionNotice = `当前只可新增 ${remainingPlans()} 套方案`
      }
      renderDetail()
      detail.querySelector<HTMLButtonElement>(`[data-member="${memberIndex}"]`)?.focus({ preventScroll: true })
      return
    }
    if (!event.target.closest('#apply-config') || !selectedMembers.size || selectedMembers.size > remainingPlans()) return
    const loadouts = [...selectedMembers].flatMap(index => {
      const loadout = record.members[index]?.loadout
      return loadout ? [loadout] : []
    })
    if (loadouts.length !== selectedMembers.size) return
    const imported = { ...record, bondSettings: resolveGarrisonBonds(record, bondOverrides) }
    const options = garrisonSupportOptions(imported, loadouts)
    if (!options.length) {
      importMatch(imported, loadouts, [])
      return
    }

    const checked = new Set<string>()
    supportChoices.innerHTML = options.map(({ id, member }, index) => {
      const { name, skill, operatorId } = supports[id]
      const selected = !checked.has(operatorId)
      checked.add(operatorId)
      const position = options.filter(option => option.id === id).length > 1
        ? `（阵容第 ${record.members.indexOf(member) + 1} 名）` : ''
      return `<label class="bond-tier">
        <input type="checkbox" name="supporter" value="${index}" data-operator="${escapeHtml(operatorId)}"${selected ? ' checked' : ''}>
        <span class="bond-control"><span class="bond-tier-mark" aria-hidden="true">✓</span>${escapeHtml(name)} · ${skill.code}${id === 'tocka' ? member.loadout?.elite ? ' · 精锐' : ' · 初始' : ''}${position}</span>
      </label>`
    }).join('')
    pendingImport = { record: imported, loadouts, options }
    confirmSupports.disabled = false
    supportDialog.showModal()
  })
  detail.addEventListener('change', event => {
    const input = event.target
    if (!(input instanceof HTMLInputElement) || !input.dataset.recordBond) return
    const id = input.dataset.recordBond
    if (!records[selected]?.bondTiers[id]) return
    bondOverrides.set(id, input.checked)
    const badge = detail.querySelector(`#record-bond-status-${id}`)
    if (badge) badge.textContent = '手动选档'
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
    refreshSelection: renderDetail,
    showSyncedRecords(result: Records, savedAt: number | null) {
      status.textContent = savedAt === null ? '本次战绩仅在当前页面可用。' : ''
      update(result, savedAt !== null || readGarrisonCache() !== null)
    },
  }
}
