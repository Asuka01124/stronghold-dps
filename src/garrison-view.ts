import './garrison-view.css'
import markup from './garrison-view.html?raw'
import { bonds, catalog, equipment, modeledBonds, modules, operators } from './catalog'
import { clearGarrisonCache, readGarrisonCache } from './garrison-cache'
import { garrisonSupportOptions, resolveGarrisonBonds, type GarrisonRecord, type GarrisonSupport, type readGarrisonRecords } from './garrison-records'
import { escapeHtml } from './html'
import { icon } from './icons'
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
    <button type="button" class="ocr-card" data-member="${index}" aria-pressed="${selected}" aria-controls="record-preview">
      <span class="records-avatar">
        ${portrait ? `<img class="ocr-card-portrait" src="${portrait}" loading="lazy" decoding="async" draggable="false" width="180" height="180" alt="">`
          : `<span class="ocr-card-portrait records-portrait-placeholder" aria-hidden="true">${escapeHtml(Array.from(member.name)[0] ?? '·')}</span>`}
        ${loadout ? `<span class="records-tier">${catalog.roman[loadout.tier] ?? loadout.tier}<span class="visually-hidden">阶</span></span>` : ''}
        <span class="records-check">${icon('check')}</span>
      </span>
      <span class="ocr-card-name">${name}${loadout ? '' : '<small>无法导入</small>'}</span>
    </button>`
}

function loadoutDetails(member: Member, loadout: Loadout) {
  const profile = operators[loadout.operator].tiers[loadout.tier][Number(loadout.elite)]
  const stage = `${catalog.roman[loadout.tier] ?? loadout.tier} 阶 · ${loadout.elite ? '精锐' : '初始'}`
  const skill = profile.skillOptions.find(option => option.id === loadout.skill)?.name ?? '无可用技能'
  const module = modules[loadout.moduleId]?.name ?? '未装备'
  const gear = loadout.gear.filter(id => id !== 'none').map(id => equipment[id].name).join('、') || '未装备'
  return `<p class="ocr-profile">
      <span>${escapeHtml(member.name)}</span>
      <span class="records-note">${stage}</span>
    </p>
    <dl class="records-loadout-fields">
      <div><dt>技能</dt><dd>${escapeHtml(skill)}</dd></div>
      <div><dt>模组</dt><dd>${escapeHtml(module)}</dd></div>
      ${loadout.potentialRank === undefined ? '' : `<div><dt>潜能</dt><dd>${loadout.potentialRank + 1} 潜</dd></div>`}
      <div><dt>装备</dt><dd>${escapeHtml(gear)}</dd></div>
    </dl>`
}

function bondHint(estimate: number | null, manual: boolean) {
  if (estimate === null) return manual ? '无法从阵容推算人数，已采用手动选择的档位。' : '无法从阵容推算人数，请核对是否进阶。'
  return `根据本局干员和装备推算为 ${estimate} 人。${manual ? '已采用手动选择的档位。' : ''}`
}

function bondDetails(record: GarrisonRecord, overrides: ReadonlyMap<string, boolean>) {
  const ids = new Set([...Object.keys(record.bondSettings), ...Object.keys(record.bondTiers)])
  if (!ids.size) return '<p class="ocr-bond-empty">无可导入的盟约</p>'
  return `<dl class="ocr-bonds bond-parameter-list">${[...ids].map(id => {
    const image = bondIconUrl(id)
    const name = escapeHtml(bonds[id].name)
    const model = modeledBonds.get(id)
    const tier = record.bondTiers[id]
    const setting = record.bondSettings[id]
    const layer = tier?.layer ?? setting?.stacks
    const layers = model?.stacks !== undefined || model?.toggle?.stacks !== undefined
    const label = model?.upgrade?.label ?? (tier ? `${tier.advancedAt} 人进阶` : '')
    const checked = tier ? (overrides.get(id) ?? (tier.count !== null && tier.count >= tier.advancedAt)) : false
    const hint = tier && bondHint(tier.count, overrides.has(id))
    return `<div class="ocr-bond-row bond-parameter">
      <dt class="ocr-bond-name bond-name">
        ${image ? `<img src="${image}" width="24" height="24" loading="lazy" alt="">` : ''}${name}
        ${hint ? `<button type="button" class="target-stat-tip" aria-label="${name}进阶说明" data-tooltip-on-click data-tooltip="${hint}">
          ${icon('info')}<span class="visually-hidden" id="record-bond-status-${id}">${hint}</span>
        </button>` : ''}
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
  const get = <T extends HTMLElement = HTMLElement>(selector: string) => panel.querySelector<T>(selector)!
  const syncTrigger = get<HTMLButtonElement>('#sync-open')
  const actions = get('.records-actions')
  const more = get('.records-more')
  const moreToggle = get<HTMLButtonElement>('.records-more > button')
  const clear = get('#clear-records')
  const status = get('[data-records-status]')
  const empty = get('.records-empty')
  const workbench = get('.records-workbench')
  const matchToggle = get<HTMLButtonElement>('#records-match-toggle')
  const matches = get('#records-matches')
  const list = get('#records-match-list')
  const count = get('#match-count')
  const filters = get('#records-filters')
  const detail = get('#records-detail')
  const crew = get('.records-crew .ocr-cards')
  const preview = get('#record-preview')
  const bondList = get('#record-bond-list')
  const bondSection = get<HTMLDetailsElement>('#record-bonds')
  const applyButton = get<HTMLButtonElement>('#apply-config')
  const selectionStatus = get('.records-apply [role="status"]')
  const supportDialog = get<HTMLDialogElement>('#records-support-dialog')
  const supportForm = get<HTMLFormElement>('#records-support-dialog form')
  const supportChoices = get('.records-support-choices')
  const confirmSupports = get<HTMLButtonElement>('#records-support-dialog button[value="apply"]')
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

  function renderMatchTitle() {
    const record = records[selected]
    matchToggle.querySelector('span')!.textContent = record
      ? [matchTitle(record, selected), record.round === null ? '' : `第 ${record.round} 回合`, outcome(record)].filter(Boolean).join(' · ')
      : '选择对局'
  }

  function renderList() {
    const shown = records.flatMap((record, index) =>
      filter === 'all' || record.cleared === (filter === 'won') ? [{ record, index }] : [])
    if (!shown.some(({ index }) => index === selected)) selectRecord(shown[0]?.index ?? -1)
    list.innerHTML = shown.map(({ record, index }) => `
      <button type="button" class="picker-row" data-match="${index}" aria-current="${index === selected}">
        <span>${matchTitle(record, index)}</span>
        <span class="records-note">${record.round === null ? '' : `${record.round} 回合`}</span>
        <span>${outcome(record)}</span>
      </button>`).join('')
    updatePickerScrollHint(list)
    count.textContent = `共 ${shown.length} 局${careerTotal === null ? '' : ` · 生涯累计 ${careerTotal} 局`}`
    for (const button of filters.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.dataset.filter === filter))
    }
  }

  function renderPreview(index: number) {
    const member = records[selected]?.members[index]
    crew.querySelector('[data-preview]')?.removeAttribute('data-preview')
    crew.children[index]?.setAttribute('data-preview', '')
    if (!member) {
      preview.innerHTML = '<p class="records-note">选择干员查看配置。</p>'
      return
    }
    const notes = member.notes.length ? `<p class="records-note">${escapeHtml(member.notes.join('。'))}</p>` : ''
    preview.innerHTML = (member.loadout ? loadoutDetails(member, member.loadout)
      : `<p>${escapeHtml(member.name)} · 无法导入</p>`) + notes
  }

  function renderSelection() {
    const chosen = selectedMembers.size
    const remaining = remainingPlans()
    selectionStatus.textContent = !remaining ? '方案已满，请先移除方案'
      : chosen > remaining ? `已选 ${chosen} 名，最多可选 ${remaining} 名`
      : selectionNotice || `已选 ${chosen} / ${remaining} 名`
    applyButton.disabled = !chosen || chosen > remaining
    applyButton.textContent = chosen ? `计算 ${chosen} 名` : '计算'
  }

  function renderDetail() {
    renderMatchTitle()
    const record = records[selected]
    detail.hidden = !record
    get('#records-no-match').hidden = Boolean(record)
    if (!record) {
      crew.replaceChildren()
      preview.replaceChildren()
      bondList.replaceChildren()
      return
    }
    crew.innerHTML = record.members.map((member, index) => operatorCard(member, index, selectedMembers.has(index))).join('')
    get('.records-crew p').hidden = Boolean(record.members.length)
    renderPreview(memberIndex)
    bondList.innerHTML = bondDetails(record, bondOverrides) + (record.skippedBonds.length
      ? `<p class="records-note">未导入盟约：${escapeHtml(record.skippedBonds.join('、'))}</p>` : '')
    renderSelection()
  }

  function update(result: Records | null, cached: boolean) {
    const previous = records[selected]
    records = result?.records ?? []
    careerTotal = result?.careerTotalBattles ?? null
    const sameMatch = previous?.startedAt != null
      ? records.findIndex(record => record.startedAt === previous.startedAt && record.round === previous.round) : -1
    selectRecord(sameMatch >= 0 ? sameMatch : 0)
    more.hidden = !cached
    empty.hidden = records.length > 0
    workbench.hidden = !empty.hidden
    if (empty.hidden && empty.contains(syncTrigger)) actions.prepend(syncTrigger)
    if (!empty.hidden) empty.append(syncTrigger)
    renderList()
    renderDetail()
  }

  // 窄屏和桌面共用筛选与对局列表，只切换其展示方式。
  const compact = matchMedia('(max-width: 1000px)')
  function setExpanded(trigger: HTMLButtonElement, open: boolean) {
    trigger.setAttribute('aria-expanded', String(open))
    get('#' + trigger.getAttribute('aria-controls')).hidden = !open
    if (open && trigger === matchToggle) revealCurrent()
  }
  function revealCurrent() {
    const row = list.querySelector<HTMLElement>('[aria-current="true"]')
    if (row && !matches.hidden) {
      const top = row.getBoundingClientRect().top - list.getBoundingClientRect().top
      if (top < 0) list.scrollTop += top
      else if (top + row.offsetHeight > list.clientHeight) list.scrollTop += top + row.offsetHeight - list.clientHeight
    }
    updatePickerScrollHint(list)
  }
  function setLayout() {
    setExpanded(matchToggle, false)
    matchToggle.hidden = !compact.matches
    matches.classList.toggle('gear-popover', compact.matches)
    matches.hidden = compact.matches
    bondSection.open = !compact.matches
    if (!compact.matches) revealCurrent()
  }
  compact.addEventListener('change', setLayout)
  setLayout()

  for (const trigger of [matchToggle, moreToggle]) {
    const root = trigger.closest<HTMLElement>('.records-dropdown')!
    trigger.addEventListener('click', () => setExpanded(trigger, trigger.getAttribute('aria-expanded') !== 'true'))
    const dismiss = (event: Event) => {
      if (trigger.getAttribute('aria-expanded') === 'true' && !root.contains(event.target as Node)) setExpanded(trigger, false)
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    root.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || trigger.getAttribute('aria-expanded') !== 'true') return
      event.preventDefault()
      setExpanded(trigger, false)
      trigger.focus({ preventScroll: true })
    })
  }

  filters.addEventListener('click', event => {
    const button = (event.target as Element).closest<HTMLButtonElement>('[data-filter]')
    if (!button || button.dataset.filter === filter) return
    filter = button.dataset.filter!
    list.scrollTop = 0
    renderList()
    renderDetail()
    revealCurrent()
  })
  list.addEventListener('click', event => {
    const button = (event.target as Element).closest<HTMLButtonElement>('[data-match]')
    if (!button) return
    if (Number(button.dataset.match) !== selected) {
      list.querySelector('[aria-current="true"]')?.setAttribute('aria-current', 'false')
      button.setAttribute('aria-current', 'true')
      selectRecord(Number(button.dataset.match))
      renderDetail()
    }
    if (compact.matches) {
      setExpanded(matchToggle, false)
      matchToggle.focus({ preventScroll: true })
    }
  })
  list.addEventListener('keydown', event => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    const row = event.target as HTMLButtonElement
    const next = event.key === 'ArrowDown' ? row.nextElementSibling : row.previousElementSibling
    if (!(next instanceof HTMLButtonElement)) return
    event.preventDefault()
    next.focus()
  })

  // 预览只替换配置，保留卡片焦点、已选阵容和手动选择的盟约档位。
  crew.addEventListener('pointerover', event => {
    if (event.pointerType !== 'mouse') return
    const card = (event.target as Element).closest<HTMLButtonElement>('[data-member]')
    if (card && !card.contains(event.relatedTarget as Node | null)) renderPreview(Number(card.dataset.member))
  })
  crew.addEventListener('pointerleave', event => {
    if (event.pointerType !== 'mouse') return
    const focused = crew.querySelector<HTMLButtonElement>('[data-member]:focus-visible')
    renderPreview(focused ? Number(focused.dataset.member) : memberIndex)
  })
  crew.addEventListener('focusin', event => {
    const card = event.target
    if (card instanceof HTMLButtonElement && card.matches(':focus-visible')) renderPreview(Number(card.dataset.member))
  })
  crew.addEventListener('focusout', event => {
    if (!crew.contains(event.relatedTarget as Node | null)) renderPreview(memberIndex)
  })
  crew.addEventListener('click', event => {
    const card = (event.target as Element).closest<HTMLButtonElement>('[data-member]')
    if (!card) return
    const index = Number(card.dataset.member)
    selectionNotice = ''
    if (selectedMembers.delete(index)) {
      memberIndex = [...selectedMembers].at(-1) ?? -1
    } else if (!records[selected].members[index].loadout) {
      memberIndex = index
    } else if (selectedMembers.size >= remainingPlans()) {
      selectionNotice = `最多可选 ${remainingPlans()} 名，请先取消其他选择`
    } else {
      selectedMembers.add(index)
      memberIndex = index
    }
    card.setAttribute('aria-pressed', String(selectedMembers.has(index)))
    renderPreview(memberIndex)
    renderSelection()
  })

  function importMatch(record: GarrisonRecord, loadouts: Loadout[], choices: GarrisonSupport[]) {
    if (!apply(record, loadouts, choices)) return false
    selectedMembers.clear()
    memberIndex = -1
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

  applyButton.addEventListener('click', () => {
    const record = records[selected]
    if (!record || !selectedMembers.size || selectedMembers.size > remainingPlans()) return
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
    const badge = get(`#record-bond-status-${id}`)
    const hint = bondHint(records[selected].bondTiers[id].count, true)
    badge.textContent = hint
    badge.parentElement!.dataset.tooltip = hint
  })
  clear.addEventListener('click', () => {
    setExpanded(moreToggle, false)
    if (!clearGarrisonCache()) {
      status.textContent = '未能清除本地战绩。'
      moreToggle.focus()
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
    refreshSelection() {
      selectionNotice = ''
      renderDetail()
    },
    showSyncedRecords(result: Records, savedAt: number | null) {
      status.textContent = savedAt === null ? '本次战绩仅在当前页面可用。' : ''
      update(result, savedAt !== null || readGarrisonCache() !== null)
    },
  }
}
