import './screenshot-import.css'
import type { BondSetting, Scenario } from './calculator'
import { bonds, catalog, modeledBonds, modules, operators } from './catalog'
import { createDialogResize } from './dialog-motion'
import { icon } from './icons'
import { bondIconUrl } from './ocr-image-assets'
import { planScreenshotBonds, screenshotRosterCounts } from './screenshot-bonds'
import type { ScreenshotBond, ScreenshotCard } from './screenshot-layout'
import { civilightOperatorId, civilightProfile, createCivilightLoadout, type CivilightLoadout } from './support'

export type ScreenshotSelection = {
  operator: string
  tier: number
  elite: boolean
}
type PortraitUrl = typeof import('./screenshot-portraits').portraitUrl
type MatchedCard = ScreenshotCard & { operatorId: string }
const pageDragType = 'application/x-stronghold-dps-page-drag'

function canDropImage(transfer: DataTransfer | null): transfer is DataTransfer {
  if (!transfer?.types.includes('Files') || transfer.types.includes(pageDragType)) return false
  const files = Array.from(transfer.items).filter(item => item.kind === 'file')
  return !files.length || files.some(item => !item.type || item.type.startsWith('image/'))
}

function droppedImage(transfer: DataTransfer | null) {
  if (!canDropImage(transfer)) return undefined
  return Array.from(transfer.files).find(file => file.type.startsWith('image/'))
}

async function readImageBytes(file: File) {
  if (file.size > 20 * 1024 * 1024) throw new Error('图片超过 20 MB，请缩小后再试。')
  const bytes = await file.arrayBuffer().catch(() => {
    throw new Error('浏览器读取不到选中的文件。若来自微信临时目录，请先另存到本机再重新选取。')
  })
  if (!bytes.byteLength) throw new Error('选中的文件内容为空。请先将图片另存到本机，再重新选取。')
  return new Blob([bytes], { type: file.type })
}

export function mountScreenshotImport(
  host: HTMLElement,
  triggers: HTMLElement[],
  getTarget: () => Scenario,
  remainingPlans: () => number,
  apply: (target: Scenario, selections: ScreenshotSelection[], bonds: Record<string, BondSetting>, civilight: CivilightLoadout | null) => boolean,
) {
  const dialog = document.createElement('dialog')
  dialog.className = 'dialog-panel ocr-dialog configuration'
  dialog.setAttribute('aria-labelledby', 'ocr-title')
  dialog.innerHTML = `
    <form class="dialog-form">
      <header class="dialog-header">
        <h2 id="ocr-title"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg><span>从截图导入</span></h2>
        <div class="ocr-actions">
          <button class="dialog-button" type="button" data-ocr="upload" data-tooltip="将战绩图拖到这里即可自动识别" hidden><span>更换图片</span></button>
          <button class="dialog-button dialog-close" type="button" data-ocr="close" aria-label="关闭"><span aria-hidden="true">×</span></button>
        </div>
      </header>
      <div class="ocr-body">
        <input class="ocr-file" type="file" accept="image/*" aria-label="战绩截图" hidden>
        <button class="ocr-drop" type="button">
          <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V4m-4 4 4-4 4 4"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/></svg>
          <strong>选择森空岛战绩图</strong>
          <span>拖入图片或 Ctrl + V 粘贴</span>
        </button>
        <p class="ocr-message" role="status" hidden></p>
        <div class="ocr-results" hidden>
          <section aria-labelledby="ocr-operator-title">
            <h3 id="ocr-operator-title">选择干员</h3>
            <div class="ocr-cards" role="group" aria-label="选择干员卡片"></div>
            <div class="ocr-profile" aria-live="polite" hidden>
              <span class="ocr-operator-name"></span>
              <span><i class="dot" aria-hidden="true"></i><span class="ocr-phase"></span></span>
              <span><i class="dot" aria-hidden="true"></i><span class="ocr-tier"></span></span>
            </div>
            <dl class="records-loadout-fields ocr-operator-config" hidden>
              <div><dt>默认技能</dt><dd class="ocr-skill"></dd></div>
              <div><dt>默认模组</dt><dd class="ocr-module"></dd></div>
            </dl>
          </section>
          <section aria-labelledby="ocr-bond-title">
            <h3 id="ocr-bond-title">应用后的盟约</h3>
            <label class="ocr-keep-bonds"><input type="checkbox">保留原方案中的其他盟约</label>
            <div class="ocr-bond-preview">
              <dl class="ocr-bonds bond-parameters bond-parameter-list"></dl>
              <p class="ocr-bond-empty" hidden>应用后无已启用的盟约。</p>
              <p class="ocr-bond-skipped" hidden></p>
            </div>
          </section>
        </div>
      </div>
      <footer class="dialog-footer ocr-selection-footer" hidden>
        <p class="records-note" role="status"></p>
        <button class="dialog-button dialog-primary" type="submit" disabled>计算</button>
      </footer>
      <div class="ocr-reading" role="status" hidden>${icon('loading')}<span></span></div>
    </form>`
  host.append(dialog)

  // 整页拖拽提示层：把战绩图拖到页面任何位置都能触发识别。
  const veil = document.createElement('div')
  veil.className = 'ocr-drop-veil'
  veil.hidden = true
  veil.textContent = '松开即可识别战绩图'
  host.append(veil)

  const form = dialog.querySelector<HTMLFormElement>('form')!
  const resizeDialog = createDialogResize(dialog)
  const reading = dialog.querySelector<HTMLElement>('.ocr-reading')!
  const progress = reading.querySelector('span')!
  const input = dialog.querySelector<HTMLInputElement>('.ocr-file')!
  const choose = dialog.querySelector<HTMLButtonElement>('.ocr-drop')!
  const change = dialog.querySelector<HTMLButtonElement>('[data-ocr="upload"]')!
  const message = dialog.querySelector<HTMLElement>('.ocr-message')!
  const results = dialog.querySelector<HTMLElement>('.ocr-results')!
  const cardList = dialog.querySelector<HTMLElement>('.ocr-cards')!
  const keepBonds = dialog.querySelector<HTMLInputElement>('.ocr-keep-bonds input')!
  const bondList = dialog.querySelector<HTMLElement>('.ocr-bonds')!
  const bondEmpty = dialog.querySelector<HTMLElement>('.ocr-bond-empty')!
  const bondSkipped = dialog.querySelector<HTMLElement>('.ocr-bond-skipped')!
  const profile = dialog.querySelector<HTMLElement>('.ocr-profile')!
  const nameLabel = profile.querySelector<HTMLElement>('.ocr-operator-name')!
  const phaseLabel = profile.querySelector<HTMLElement>('.ocr-phase')!
  const tierLabel = profile.querySelector<HTMLElement>('.ocr-tier')!
  const config = dialog.querySelector<HTMLElement>('.ocr-operator-config')!
  const skillLabel = config.querySelector<HTMLElement>('.ocr-skill')!
  const moduleLabel = config.querySelector<HTMLElement>('.ocr-module')!
  const footer = dialog.querySelector<HTMLElement>('.dialog-footer')!
  const selectionStatus = footer.querySelector<HTMLElement>('[role=status]')!
  const submit = dialog.querySelector<HTMLButtonElement>('[type=submit]')!
  let sequence = 0
  let lastTrigger: HTMLElement | undefined
  let target: Scenario
  let cards: MatchedCard[] = []
  const selectedCards = new Map<number, ScreenshotSelection>()
  const bondOverrides = new Map<string, boolean>()
  let recognizedBonds: ScreenshotBond[] = []
  let rosterCounts: ReadonlyMap<string, number> = new Map()
  let appliedBonds: Record<string, BondSetting> = {}

  function showMessage(text: string, error = false) {
    message.textContent = text
    message.hidden = !text
    message.classList.toggle('ocr-error', error)
  }

  function setReading(text: string) {
    // 识别期间保持上传区或上一张截图的尺寸，禁止操作旧结果。
    reading.hidden = !text
    progress.textContent = text
    results.inert = footer.inert = Boolean(text)
    if (text) submit.disabled = true
  }

  function resetResults() {
    results.hidden = footer.hidden = profile.hidden = config.hidden = submit.disabled = true
    cardList.replaceChildren()
    bondList.replaceChildren()
    keepBonds.checked = false
    cards = []
    selectedCards.clear()
    bondOverrides.clear()
    recognizedBonds = []
    rosterCounts = new Map()
    appliedBonds = {}
    updateSelection()
  }

  function drawCards(portraitUrl: PortraitUrl) {
    cardList.replaceChildren(...cards.map(({ slot, operatorId, tier }) => {
      const choice = document.createElement('button')
      choice.className = 'ocr-card'
      choice.type = 'button'
      choice.dataset.slot = String(slot)
      choice.setAttribute('aria-pressed', 'false')
      const portrait = new Image(180, 180)
      portrait.className = 'ocr-card-portrait'
      portrait.alt = ''
      portrait.decoding = 'async'
      portrait.draggable = false
      portrait.src = portraitUrl(operatorId)
      const label = document.createElement('span')
      label.className = 'ocr-card-name'
      label.textContent = operators[operatorId].name
      const detail = document.createElement('small')
      detail.textContent = tier === undefined ? '阶位待确认' : `${catalog.roman[tier] ?? tier} 阶`
      label.append(detail)
      choice.append(portrait, label)
      return choice
    }))
  }

  function updateSelection(notice = '') {
    const chosen = selectedCards.size
    const remaining = remainingPlans()
    submit.disabled = chosen === 0 || chosen > remaining
    submit.textContent = chosen ? `计算 ${chosen} 名` : '计算'
    selectionStatus.textContent = notice || `已选 ${chosen} 名 · 可新增 ${remaining} 套方案`
  }

  function previewCard(card: MatchedCard): ScreenshotSelection {
    const operator = operators[card.operatorId]
    const tier = card.tier ?? operator.defaultTier
    const elite = card.elite ?? target.elite
    const details = operator.tiers[tier][Number(elite)]
    nameLabel.textContent = operator.name
    phaseLabel.textContent = `${elite ? '精锐' : '初始'}${card.elite === undefined ? '（待确认）' : ''}`
    tierLabel.textContent = `${catalog.roman[tier] ?? tier} 阶${card.tier === undefined ? '（待确认）' : ''}`
    skillLabel.textContent = (details.skillOptions.find(skill => skill.id === details.defaultSkill) ?? details.skillOptions[0])?.name ?? '无可用技能'
    moduleLabel.textContent = details.moduleIds.includes(details.defaultModule) ? modules[details.defaultModule].name : '未装备'
    profile.hidden = config.hidden = false
    return { operator: card.operatorId, tier, elite }
  }

  function drawBonds() {
    const { settings, retained, skipped, tiers } =
      planScreenshotBonds(recognizedBonds, target.bondSettings, keepBonds.checked, rosterCounts, bondOverrides)
    appliedBonds = settings
    const ids = new Set([...Object.keys(settings), ...Object.keys(tiers)])
    bondEmpty.hidden = ids.size > 0
    const skippedNames = [...new Set(skipped.map(id => (id && bonds[id]?.name) || '未识别盟约'))]
    bondSkipped.hidden = skippedNames.length === 0
    bondSkipped.textContent = skippedNames.length ? `未从截图应用（${skippedNames.join('、')}）` : ''
    bondList.replaceChildren(...[...ids].map(id => {
      const setting = settings[id]
      const tier = tiers[id]
      const row = document.createElement('div')
      row.className = 'ocr-bond-row bond-parameter'
      const name = document.createElement('dt')
      name.className = 'ocr-bond-name bond-name'
      const icon = bondIconUrl(id)
      if (icon) {
        const image = new Image(24, 24)
        image.src = icon
        image.alt = ''
        name.append(image)
      }
      name.append(bonds[id].name)
      if (retained.has(id) || tier) {
        const source = document.createElement('small')
        source.id = `ocr-bond-status-${id}`
        if (retained.has(id)) source.textContent = '沿用'
        else if (bondOverrides.has(id)) source.textContent = '手动选档'
        else if (tier?.count != null) source.textContent = `至少 ${tier.count} 人 · 阵容推算`
        else source.textContent = '进阶待确认'
        name.append(source)
      }
      const values = document.createElement('dd')
      values.className = 'ocr-bond-values'
      const { stacks: defaultStacks, upgrade, toggle } = modeledBonds.get(id)!
      const labels = []
      const stacks = setting?.stacks ?? tier?.layer
      if ((defaultStacks !== undefined || toggle?.stacks !== undefined) && stacks != null) labels.push(`${stacks} 层`)
      if (!tier && setting && upgrade) labels.push(setting.count >= upgrade.count ? upgrade.label ?? `${upgrade.count} 人进阶` : '基础')
      if (!tier && setting && toggle?.count !== undefined) labels.push(`${setting.count} 人档`)
      for (const label of labels) {
        const badge = document.createElement('span')
        badge.className = 'bond-control'
        badge.textContent = label
        values.append(badge)
      }
      if (tier) {
        const label = upgrade?.label ?? `${tier.advancedAt} 人进阶`
        const control = document.createElement('label')
        control.className = 'bond-tier'
        const input = document.createElement('input')
        input.type = 'checkbox'
        input.dataset.ocrBond = id
        input.checked = (setting?.count ?? 0) >= tier.advancedAt
        input.setAttribute('aria-label', `${bonds[id].name} ${label}`)
        input.setAttribute('aria-describedby', `ocr-bond-status-${id}`)
        const badge = document.createElement('span')
        badge.className = 'bond-control'
        const mark = document.createElement('span')
        mark.className = 'bond-tier-mark'
        mark.setAttribute('aria-hidden', 'true')
        mark.textContent = '✓'
        badge.append(mark, label)
        control.append(input, badge)
        values.append(control)
      }
      row.append(name, values)
      return row
    }))
  }

  async function read(file: File) {
    const job = ++sequence
    setReading('正在读取图片…')
    try {
      // 先拷贝文件内容，再等待识别模块加载。剪贴板和临时文件的引用可能失效。
      const image = await readImageBytes(file)
      if (job !== sequence) return
      progress.textContent = '正在定位盟约和干员卡片…'
      const { readScreenshotLayout } = await import('./screenshot-layout').catch(() => {
        throw new Error('截图识别组件加载失败，请刷新页面后重试。')
      })
      const report = await readScreenshotLayout(image)
      if (job !== sequence) return
      if (!report.cards.length) throw new Error('未识别到可导入的干员，请更换截图。')
      progress.textContent = '正在识别干员和盟约层数…'
      const [digits, portraits] = await Promise.allSettled([
        import('./screenshot-recognition').then(({ readBondDigits }) => readBondDigits(report)),
        import('./screenshot-portraits').then(async ({ matchScreenshotOperators, portraitUrl }) => {
          if (job === sequence) await matchScreenshotOperators(report)
          return portraitUrl
        }),
      ])
      if (job !== sequence) return
      if (portraits.status === 'rejected') throw new Error('干员头像加载失败，请刷新页面后重试。')
      const matched = report.cards.filter((card): card is MatchedCard => Boolean(card.operatorId))
      if (!matched.length) throw new Error('未识别到可导入的干员，请更换截图。')
      resizeDialog(() => {
        resetResults()
        setReading('')
        choose.hidden = true
        change.hidden = false
        cards = matched
        recognizedBonds = report.bonds
        rosterCounts = screenshotRosterCounts(report.cards)
        drawCards(portraits.value)
        drawBonds()
        // 提前展示首名干员的详情，勾选仍由用户决定。
        previewCard(cards[0])
        const warnings = []
        if (cards.length < report.cards.length) warnings.push(`${report.cards.length - cards.length} 张干员卡片未识别`)
        if (digits.status === 'rejected') warnings.push('盟约层数识别未完成，请核对应用预览')
        showMessage(warnings.join('。'), digits.status === 'rejected')
        results.hidden = footer.hidden = false
        dialog.querySelector('.ocr-body')?.scrollTo(0, 0)
      })
    } catch (error) {
      if (job !== sequence) return
      resizeDialog(() => {
        resetResults()
        setReading('')
        choose.hidden = false
        change.hidden = true
        showMessage(error instanceof Error && error.name === 'Error' ? error.message : '处理图片时出错，请刷新页面后重试。', true)
      })
    }
  }

  function open(file?: File) {
    if (dialog.open) {
      if (file) void read(file)
      return
    }
    if (document.activeElement instanceof HTMLElement) lastTrigger = document.activeElement
    target = getTarget()
    dialog.returnValue = ''
    dialog.showModal()
    if (file) void read(file)
    else choose.focus()
  }

  for (const trigger of triggers) trigger.addEventListener('click', () => open())
  dialog.addEventListener('close', () => {
    sequence++
    setReading('')
    resetResults()
    input.value = ''
    choose.hidden = false
    change.hidden = true
    showMessage('')
    if (dialog.returnValue !== 'applied') lastTrigger?.focus()
  })
  dialog.querySelector('[data-ocr=close]')!.addEventListener('click', () => dialog.close())
  for (const picker of [choose, change]) picker.addEventListener('click', () => {
    input.value = ''
    input.click()
  })
  input.addEventListener('change', () => {
    const image = input.files?.[0]
    if (image) void read(image)
  })
  dialog.addEventListener('dragover', event => { if (canDropImage(event.dataTransfer)) event.preventDefault() })
  dialog.addEventListener('drop', event => {
    const file = droppedImage(event.dataTransfer)
    if (!file) return
    event.preventDefault()
    void read(file)
  })
  dialog.addEventListener('paste', event => {
    const clipboard = event.clipboardData
    const image = Array.from(clipboard?.files ?? []).find(file => file.type.startsWith('image/'))
      ?? Array.from(clipboard?.items ?? []).find(item => item.kind === 'file' && item.type.startsWith('image/'))?.getAsFile()
    if (!image) return
    event.preventDefault()
    void read(image)
  })
  cardList.addEventListener('click', event => {
    const selected = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-slot]')
    if (!selected) return
    const next = cards.find(card => card.slot === Number(selected.dataset.slot))
    if (!next) return
    resizeDialog(() => {
      const selection = previewCard(next)
      if (selectedCards.has(next.slot)) selectedCards.delete(next.slot)
      else if (selectedCards.size < remainingPlans()) selectedCards.set(next.slot, selection)
      else {
        updateSelection(`当前只可新增 ${remainingPlans()} 套方案`)
        return
      }
      selected.setAttribute('aria-pressed', String(selectedCards.has(next.slot)))
      updateSelection()
    })
  })
  keepBonds.addEventListener('change', () => resizeDialog(drawBonds))
  bondList.addEventListener('change', event => {
    const input = event.target
    if (!(input instanceof HTMLInputElement) || !input.dataset.ocrBond) return
    const id = input.dataset.ocrBond
    bondOverrides.set(id, input.checked)
    resizeDialog(drawBonds)
    bondList.querySelector<HTMLInputElement>(`[data-ocr-bond="${id}"]`)?.focus({ preventScroll: true })
  })
  form.addEventListener('submit', event => {
    event.preventDefault()
    if (submit.disabled || !selectedCards.size || selectedCards.size > remainingPlans()) return
    const allies = cards.filter(card => card.operatorId === civilightOperatorId)
    const elite = allies.length === 1 ? allies[0].elite : undefined
    const civilight = elite === undefined ? null : createCivilightLoadout(elite)
    if (civilight) civilight.gear = Array.from({ length: civilightProfile(civilight.elite).equipmentSlots }, () => null)
    if (apply(target, [...selectedCards.values()], appliedBonds, civilight)) dialog.close('applied')
  })

  function hideVeil() {
    veil.hidden = true
  }

  document.addEventListener('dragstart', event => {
    // Chrome 可能把网页内拖动的图片也标成文件，在拖拽开始时标记站内来源。
    event.dataTransfer?.setData(pageDragType, '1')
  }, true)

  // 页面级的拖拽与粘贴入口：弹窗没开时，拖入战绩图即可开始识别。
  document.addEventListener('dragenter', event => {
    if (dialog.open || !canDropImage(event.dataTransfer)) return
    veil.hidden = false
  })
  document.addEventListener('dragover', event => {
    if (dialog.open || !canDropImage(event.dataTransfer)) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
    veil.hidden = false
  })
  document.addEventListener('dragleave', event => {
    if (veil.hidden) return
    const outside = event.clientX <= 0 || event.clientY <= 0
      || event.clientX >= innerWidth || event.clientY >= innerHeight
    if (outside) hideVeil()
  })
  document.addEventListener('drop', event => {
    if (dialog.open) return
    const file = droppedImage(event.dataTransfer)
    hideVeil()
    if (!file) return
    event.preventDefault()
    open(file)
  })
  document.addEventListener('paste', event => {
    if (dialog.open) return
    const source = event.target
    if (source instanceof HTMLElement && source.closest('input, textarea, [contenteditable=""], [contenteditable="true"]')) return
    const clipboard = event.clipboardData
    const file = Array.from(clipboard?.files ?? []).find(item => item.type.startsWith('image/'))
      ?? Array.from(clipboard?.items ?? []).find(item => item.kind === 'file' && item.type.startsWith('image/'))?.getAsFile()
    if (!file) return
    event.preventDefault()
    open(file)
  })
  window.addEventListener('dragend', hideVeil)
  window.addEventListener('blur', hideVeil)
}
