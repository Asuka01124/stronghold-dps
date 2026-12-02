import './screenshot-import.css'
import { bondNumberFields, defaultBond, type BondSetting, type Scenario } from './calculator'
import { bonds, catalog, modeledBonds, operators } from './catalog'
import type { ScreenshotBond, ScreenshotCard } from './screenshot-layout'

type ImportTarget = { name: string; scenario: Scenario }
export type ScreenshotSelection = {
  operator: string
  tier: number
  elite: boolean
  bonds: Record<string, BondSetting>
}
type ReviewRow = {
  root: HTMLElement
  bond: HTMLSelectElement
  stacks: HTMLInputElement
  count: HTMLInputElement
  skip: HTMLInputElement
  detail: HTMLElement
}

const collator = new Intl.Collator('zh-CN')
const bondOptions = Object.keys(bonds).sort((a, b) => collator.compare(bonds[a].name, bonds[b].name))
const operatorOptions = Object.keys(operators).sort((a, b) => collator.compare(operators[a].name, operators[b].name))

function options(select: HTMLSelectElement, ids: string[], name: (id: string) => string, selected: string, placeholder?: string) {
  const values = ids.map(id => new Option(name(id), id))
  if (placeholder) values.unshift(new Option(placeholder, ''))
  select.replaceChildren(...values)
  select.value = ids.includes(selected) ? selected : placeholder ? '' : ids[0] ?? ''
}

export function mountScreenshotImport(button: HTMLButtonElement, getTarget: () => ImportTarget, apply: (target: ImportTarget, value: ScreenshotSelection) => void) {
  const dialog = document.createElement('dialog')
  dialog.className = 'ocr-dialog'
  dialog.setAttribute('aria-labelledby', 'ocr-title')
  dialog.innerHTML = `
    <form class="ocr-form">
      <header class="ocr-header">
        <div><h2 id="ocr-title">从截图导入</h2><span class="ocr-destination"></span></div>
        <div class="ocr-actions">
          <button class="ocr-button" type="button" data-ocr="upload" hidden>更换图片</button>
          <button class="ocr-button" type="button" data-ocr="close">关闭</button>
        </div>
      </header>
      <div class="ocr-body">
        <input class="ocr-file" type="file" accept="image/*" aria-label="战绩截图" hidden>
        <button class="ocr-drop" type="button">
          <strong>选择森空岛战绩图</strong>
          <span>也可拖入或粘贴图片</span>
        </button>
        <p class="ocr-message" role="status" hidden></p>
        <div class="ocr-columns" hidden>
          <section aria-labelledby="ocr-operator-title">
            <h3 id="ocr-operator-title">选择主输出</h3>
            <div class="ocr-cards" role="group" aria-label="通关干员卡片"></div>
            <div class="ocr-operator">
              <p class="ocr-card-context"></p>
              <label for="ocr-search">搜索干员</label>
              <input id="ocr-search" type="search" autocomplete="off" placeholder="输入名称或简称">
              <select class="ocr-operator-select" aria-label="确认干员名称" required></select>
              <div class="ocr-profile" hidden>
                <label>阶级<select class="ocr-tier"></select></label>
                <label>干员状态<select class="ocr-phase"><option value="1">精锐</option><option value="0">初始</option></select></label>
              </div>
            </div>
          </section>
          <section aria-labelledby="ocr-bond-title">
            <h3 id="ocr-bond-title">校对盟约</h3>
            <p class="ocr-hint">在场人数取当前方案或默认值，请按实际阵容核对。</p>
            <div class="ocr-bond-head"><span>盟约</span><span>层数</span><span>人数</span><span>跳过</span></div>
            <div class="ocr-bonds"></div>
          </section>
        </div>
      </div>
      <footer class="ocr-footer" hidden>
        <p class="ocr-summary" aria-live="polite"></p>
        <button class="ocr-button ocr-primary" type="submit" disabled></button>
      </footer>
    </form>`
  document.body.append(dialog)

  const form = dialog.querySelector<HTMLFormElement>('form')!
  const input = dialog.querySelector<HTMLInputElement>('.ocr-file')!
  const choose = dialog.querySelector<HTMLButtonElement>('.ocr-drop')!
  const change = dialog.querySelector<HTMLButtonElement>('[data-ocr="upload"]')!
  const message = dialog.querySelector<HTMLElement>('.ocr-message')!
  const columns = dialog.querySelector<HTMLElement>('.ocr-columns')!
  const cardList = dialog.querySelector<HTMLElement>('.ocr-cards')!
  const cardContext = dialog.querySelector<HTMLElement>('.ocr-card-context')!
  const search = dialog.querySelector<HTMLInputElement>('#ocr-search')!
  const operator = dialog.querySelector<HTMLSelectElement>('.ocr-operator-select')!
  const profile = dialog.querySelector<HTMLElement>('.ocr-profile')!
  const tier = dialog.querySelector<HTMLSelectElement>('.ocr-tier')!
  const phase = dialog.querySelector<HTMLSelectElement>('.ocr-phase')!
  const bondList = dialog.querySelector<HTMLElement>('.ocr-bonds')!
  const footer = dialog.querySelector<HTMLElement>('.ocr-footer')!
  const summary = dialog.querySelector<HTMLElement>('.ocr-summary')!
  const submit = dialog.querySelector<HTMLButtonElement>('[type=submit]')!
  let sequence = 0
  let target: ImportTarget
  let cards: ScreenshotCard[] = []
  let activeCard: ScreenshotCard | undefined
  let rows: ReviewRow[] = []

  function showMessage(text: string, error = false) {
    message.textContent = text
    message.hidden = !text
    message.classList.toggle('ocr-error', error)
  }

  function showProfile() {
    const selected = operators[operator.value]
    profile.hidden = !selected
    if (!selected) return
    const tiers = Object.keys(selected.tiers)
    const suggested = activeCard?.tier ?? selected.defaultTier
    options(tier, tiers, value => `${catalog.roman[Number(value)]} 阶`, String(selected.tiers[suggested] ? suggested : selected.defaultTier))
    phase.value = String(Number(activeCard?.elite ?? target.scenario.elite))
  }

  function filterOperators() {
    const query = search.value.trim().toLocaleLowerCase()
    const matches = operatorOptions.filter(id => !query || [operators[id].name, operators[id].alias].some(name => name.toLocaleLowerCase().includes(query)))
    const exact = matches.filter(id => query && [operators[id].name, operators[id].alias].some(name => name.toLocaleLowerCase() === query))
    options(operator, matches, id => `${operators[id].name} · ${catalog.roman[operators[id].defaultTier]} 阶`, exact.length === 1 ? exact[0] : operator.value,
      matches.length ? '请选择干员' : '没有匹配的干员')
    showProfile()
    updateReview()
  }

  function fillCount(row: ReviewRow) {
    const id = row.bond.value
    const current = target.scenario.bondSettings[id]
    row.count.value = modeledBonds.has(id) ? String(current?.count ?? defaultBond(id).count) : ''
  }

  function updateReview() {
    const selected = new Set<string>()
    let pending = 0
    let ready = 0
    for (const row of rows) {
      const id = row.bond.value
      const skipped = row.skip.checked
      const modeled = modeledBonds.has(id)
      row.bond.disabled = skipped
      row.stacks.disabled = skipped || Boolean(id && !modeled)
      row.count.disabled = skipped || !modeled
      row.count.hidden = !modeled
      const duplicate = modeled && selected.has(id)
      const needsAttention = !skipped && (!id || modeled && (duplicate || !row.stacks.validity.valid || !row.count.validity.valid))
      row.root.classList.toggle('ocr-pending', needsAttention)
      row.detail.textContent = skipped ? '已跳过' : !id ? '请选择盟约' : !modeled ? '待建模' : duplicate ? '盟约重复' :
        !row.stacks.validity.valid ? '请核对层数' : !row.count.validity.valid ? '请核对人数' : ''
      if (needsAttention) pending++
      if (!skipped && modeled) {
        selected.add(id)
        if (!needsAttention) ready++
      }
    }
    submit.disabled = !operator.value || pending > 0
    summary.textContent = [operator.value ? operators[operator.value].name : '请选择主输出',
      pending ? `${pending} 项待确认` : ready ? `${ready} 项盟约可应用` : '已选择干员时可应用'].join(' · ')
  }

  function drawRow(shot: ScreenshotBond, index: number): ReviewRow {
    const root = document.createElement('div')
    root.className = 'ocr-bond-row'
    root.innerHTML = `
      <div class="ocr-bond-name"><img alt=""><select aria-label="第 ${index + 1} 项盟约"></select></div>
      <input class="ocr-stacks" type="number" inputmode="numeric" min="${bondNumberFields.stacks[0]}" max="${bondNumberFields.stacks[1]}" step="1" required placeholder="未读到" aria-label="第 ${index + 1} 项盟约层数">
      <input class="ocr-count" type="number" inputmode="numeric" min="${bondNumberFields.count[0]}" max="${bondNumberFields.count[1]}" step="1" required aria-label="第 ${index + 1} 项在场人数">
      <label class="ocr-skip"><input type="checkbox" aria-label="跳过第 ${index + 1} 项盟约"></label>
      <div class="ocr-row-bottom"><span class="ocr-row-detail" role="status"></span><details><summary>原图</summary><img alt="截图中的层数"></details></div>`
    const [icon, digit] = root.querySelectorAll<HTMLImageElement>('img')
    icon.src = shot.preview
    digit.src = shot.digitPreview
    const row: ReviewRow = {
      root, bond: root.querySelector('select')!, stacks: root.querySelector('.ocr-stacks')!,
      count: root.querySelector('.ocr-count')!, skip: root.querySelector('[type=checkbox]')!, detail: root.querySelector('.ocr-row-detail')!,
    }
    options(row.bond, bondOptions, id => bonds[id].name, shot.id ?? '', '未匹配盟约')
    row.stacks.value = shot.stacks === null ? '' : String(shot.stacks)
    row.bond.addEventListener('change', () => { fillCount(row); updateReview() })
    fillCount(row)
    return row
  }

  function drawCards() {
    cardList.replaceChildren(...cards.map(card => {
      const choice = document.createElement('button')
      choice.className = 'ocr-card'
      choice.type = 'button'
      choice.dataset.slot = String(card.slot)
      choice.setAttribute('aria-pressed', 'false')
      const img = new Image()
      img.src = card.preview
      img.alt = ''
      const label = document.createElement('span')
      label.textContent = card.tier ? `第 ${card.slot} 张 · ${catalog.roman[card.tier]}` : `第 ${card.slot} 张`
      choice.append(img, label)
      return choice
    }))
    cardContext.textContent = cards.length ? '点选卡片后确认干员名称，也可直接搜索。' : '截图中未找到干员卡片，可直接搜索。'
  }

  async function read(file: File) {
    const job = ++sequence
    choose.hidden = true
    change.hidden = false
    columns.hidden = footer.hidden = true
    showMessage('正在定位盟约和干员卡片…')
    try {
      if (file.size > 20 * 1024 * 1024) throw new Error('图片超过 20 MB，请缩小后再试。')
      const { readScreenshotLayout } = await import('./screenshot-layout')
      const report = await readScreenshotLayout(file)
      if (job !== sequence) return
      showMessage('正在读取盟约层数…')
      try {
        const { readBondDigits } = await import('./screenshot-recognition')
        await readBondDigits(report)
        if (job !== sequence) return
        showMessage('')
      } catch {
        if (job !== sequence) return
        showMessage('数字模型未能加载，可以在下方按原图补填层数。', true)
      }
      cards = report.cards
      activeCard = undefined
      drawCards()
      rows = report.bonds.map(drawRow)
      bondList.replaceChildren(...rows.map(row => row.root))
      search.value = ''
      operator.value = ''
      filterOperators()
      columns.hidden = footer.hidden = false
      dialog.querySelector('.ocr-body')?.scrollTo(0, 0)
    } catch (error) {
      if (job !== sequence) return
      choose.hidden = false
      change.hidden = true
      showMessage(error instanceof Error && error.name === 'Error' ? error.message : '无法读取图片，请换一张战绩图。', true)
    }
  }

  button.addEventListener('click', () => {
    target = getTarget()
    dialog.querySelector('.ocr-destination')!.textContent = target.name
    submit.textContent = `应用到${target.name}`
    dialog.showModal()
    choose.focus()
  })
  dialog.addEventListener('close', () => {
    sequence++
    input.value = ''
    choose.hidden = false
    columns.hidden = footer.hidden = change.hidden = true
    cardList.replaceChildren()
    bondList.replaceChildren()
    cards = rows = []
    activeCard = undefined
    showMessage('')
    button.focus()
  })
  dialog.querySelector('[data-ocr=close]')!.addEventListener('click', () => dialog.close())
  for (const picker of [choose, change]) picker.addEventListener('click', () => input.click())
  input.addEventListener('change', () => {
    const image = input.files?.[0]
    input.value = ''
    if (image) void read(image)
  })
  dialog.addEventListener('dragover', event => { if (event.dataTransfer?.types.includes('Files')) event.preventDefault() })
  dialog.addEventListener('drop', event => {
    const file = event.dataTransfer?.files[0]
    if (!file) return
    event.preventDefault()
    void read(file)
  })
  dialog.addEventListener('paste', event => {
    const image = Array.from(event.clipboardData?.files ?? []).find(file => file.type.startsWith('image/'))
    if (!image) return
    event.preventDefault()
    void read(image)
  })
  cardList.addEventListener('click', event => {
    const selected = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-slot]')
    if (!selected) return
    const next = cards.find(card => card.slot === Number(selected.dataset.slot))
    if (!next) return
    const switched = activeCard && activeCard !== next
    activeCard = next
    if (switched) {
      search.value = ''
      operator.value = ''
      filterOperators()
    }
    for (const card of cardList.querySelectorAll('button')) card.setAttribute('aria-pressed', String(card === selected))
    cardContext.textContent = `已选第 ${activeCard.slot} 张卡片，请确认干员名称。`
    showProfile()
    search.focus()
  })
  search.addEventListener('input', filterOperators)
  operator.addEventListener('change', () => { showProfile(); updateReview() })
  bondList.addEventListener('input', updateReview)
  form.addEventListener('submit', event => {
    event.preventDefault()
    updateReview()
    if (submit.disabled) return
    const settings = Object.fromEntries(rows.filter(row => !row.skip.checked && modeledBonds.has(row.bond.value))
      .map(row => [row.bond.value, { stacks: row.stacks.valueAsNumber, count: row.count.valueAsNumber }]))
    apply(target, { operator: operator.value, tier: Number(tier.value), elite: phase.value === '1', bonds: settings })
    dialog.close()
  })
}
