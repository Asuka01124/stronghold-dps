import './screenshot-import.css'
import type { BondSetting, Scenario } from './calculator'
import { bonds, modeledBonds, operators } from './catalog'
import { planScreenshotBonds } from './screenshot-bonds'
import type { ScreenshotBond, ScreenshotCard } from './screenshot-layout'

export type ScreenshotSelection = {
  operator: string
  tier: number
  elite: boolean
  bonds: Record<string, BondSetting>
}
type PortraitUrl = typeof import('./screenshot-portraits').portraitUrl
type MatchedCard = ScreenshotCard & { operatorId: string }
type SelectedCard = Omit<ScreenshotSelection, 'bonds'> & { slot: number }
const bondIcons = import.meta.glob<string>('./data/ocr/bond-icons/*.png', { eager: true, query: '?url&no-inline', import: 'default' })

async function readImageBytes(file: File) {
  if (file.size > 20 * 1024 * 1024) throw new Error('图片超过 20 MB，请缩小后再试。')
  const bytes = await file.arrayBuffer().catch(() => {
    throw new Error('浏览器读取不到选中的文件。若来自微信临时目录，请先另存到本机再重新选取。')
  })
  if (!bytes.byteLength) throw new Error('选中的文件内容为空。请先将图片另存到本机，再重新选取。')
  return new Blob([bytes], { type: file.type })
}

export function mountScreenshotImport(host: HTMLElement, triggers: HTMLElement[], getTarget: () => Scenario,
  apply: (target: Scenario, value: ScreenshotSelection) => void) {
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
            <h3 id="ocr-operator-title">选择主输出</h3>
            <div class="ocr-cards" role="group" aria-label="通关干员卡片"></div>
            <div class="ocr-profile" aria-live="polite" hidden>
              <span><i class="dot" aria-hidden="true"></i><span class="ocr-phase"></span></span>
              <span><i class="dot" aria-hidden="true"></i><span class="ocr-tier"></span></span>
            </div>
          </section>
          <section aria-labelledby="ocr-bond-title">
            <h3 id="ocr-bond-title">应用后的盟约</h3>
            <label class="ocr-keep-bonds"><input type="checkbox">保留原方案中的其他盟约</label>
            <div class="ocr-bond-preview" aria-live="polite">
              <dl class="ocr-bonds bond-parameters bond-parameter-list"></dl>
              <p class="ocr-bond-empty" hidden>应用后无已启用的盟约。</p>
              <p class="ocr-bond-skipped" hidden></p>
            </div>
          </section>
        </div>
      </div>
      <footer class="dialog-footer" hidden>
        <button class="dialog-button dialog-primary" type="submit" disabled>应用配置</button>
      </footer>
    </form>`
  host.append(dialog)

  // 整页拖拽提示层：把战绩图拖到页面任何位置都能触发识别。
  const veil = document.createElement('div')
  veil.className = 'ocr-drop-veil'
  veil.hidden = true
  veil.textContent = '松开即可识别战绩图'
  host.append(veil)

  const form = dialog.querySelector<HTMLFormElement>('form')!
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
  const phaseLabel = profile.querySelector<HTMLElement>('.ocr-phase')!
  const tierLabel = profile.querySelector<HTMLElement>('.ocr-tier')!
  const footer = dialog.querySelector<HTMLElement>('.dialog-footer')!
  const submit = dialog.querySelector<HTMLButtonElement>('[type=submit]')!
  let sequence = 0
  let lastTrigger: HTMLElement | undefined
  let target: Scenario
  let cards: MatchedCard[] = []
  let activeCard: SelectedCard | undefined
  let recognizedBonds: ScreenshotBond[] = []
  let appliedBonds: ScreenshotSelection['bonds'] = {}

  function showMessage(text: string, error = false) {
    message.textContent = text
    message.hidden = !text
    message.classList.toggle('ocr-error', error)
  }

  function resetResults() {
    results.hidden = footer.hidden = profile.hidden = submit.disabled = true
    cardList.replaceChildren()
    bondList.replaceChildren()
    keepBonds.checked = false
    phaseLabel.textContent = tierLabel.textContent = ''
    cards = []
    activeCard = undefined
    recognizedBonds = []
    appliedBonds = {}
  }

  function drawCards(portraitUrl: PortraitUrl) {
    cardList.replaceChildren(...cards.map(({ slot, operatorId }) => {
      const choice = document.createElement('button')
      choice.className = 'ocr-card'
      choice.type = 'button'
      choice.dataset.slot = String(slot)
      choice.setAttribute('aria-pressed', 'false')
      const portrait = new Image(180, 180)
      portrait.className = 'ocr-card-portrait'
      portrait.alt = ''
      portrait.decoding = 'async'
      portrait.src = portraitUrl(operatorId)
      const label = document.createElement('span')
      label.className = 'ocr-card-name'
      label.textContent = operators[operatorId].name
      choice.append(portrait, label)
      return choice
    }))
  }

  function drawBonds() {
    const { settings, retained, skipped } = planScreenshotBonds(recognizedBonds, target.bondSettings, keepBonds.checked)
    appliedBonds = settings
    const entries = Object.entries(settings)
    bondEmpty.hidden = entries.length > 0
    const skippedNames = [...new Set(skipped.map(id => (id && bonds[id]?.name) || '未识别盟约'))]
    bondSkipped.hidden = skippedNames.length === 0
    bondSkipped.textContent = skippedNames.length ? `未从截图应用（${skippedNames.join('、')}）` : ''
    bondList.replaceChildren(...entries.map(([id, { stacks, count }]) => {
      const row = document.createElement('div')
      row.className = 'ocr-bond-row bond-parameter'
      const name = document.createElement('dt')
      name.className = 'ocr-bond-name bond-name'
      const icon = bondIcons[`./data/ocr/bond-icons/${id}.png`]
      if (icon) {
        const image = new Image(24, 24)
        image.src = icon
        image.alt = ''
        name.append(image)
      }
      name.append(bonds[id].name)
      if (retained.has(id)) {
        const source = document.createElement('small')
        source.textContent = '沿用'
        name.append(source)
      }
      const values = document.createElement('dd')
      values.className = 'ocr-bond-values'
      const { stacks: defaultStacks, upgrade, toggle } = modeledBonds.get(id)!
      const labels = []
      if (defaultStacks !== undefined || toggle?.stacks !== undefined) labels.push(`${stacks} 层`)
      if (upgrade) labels.push(count >= upgrade.count ? upgrade.label ?? `${upgrade.count} 人进阶` : '基础')
      if (toggle?.count !== undefined) labels.push(`${count} 人档`)
      for (const label of labels) {
        const badge = document.createElement('span')
        badge.className = 'bond-control'
        badge.textContent = label
        values.append(badge)
      }
      row.append(name, values)
      return row
    }))
  }

  async function read(file: File) {
    const job = ++sequence
    resetResults()
    choose.hidden = true
    change.hidden = false
    showMessage('正在读取图片…')
    try {
      // 先拷贝文件内容，再等待识别模块加载。剪贴板和临时文件的引用可能失效。
      const image = await readImageBytes(file)
      if (job !== sequence) return
      showMessage('正在定位盟约和干员卡片…')
      const { readScreenshotLayout } = await import('./screenshot-layout').catch(() => {
        throw new Error('截图识别组件加载失败，请刷新页面后重试。')
      })
      const report = await readScreenshotLayout(image)
      if (job !== sequence) return
      if (!report.cards.length) throw new Error('未识别到可导入的干员，请更换截图。')
      showMessage('正在识别干员和盟约层数…')
      const [digits, portraits] = await Promise.allSettled([
        import('./screenshot-recognition').then(({ readBondDigits }) => readBondDigits(report)),
        import('./screenshot-portraits').then(async ({ matchScreenshotOperators, portraitUrl }) => {
          if (job === sequence) await matchScreenshotOperators(report)
          return portraitUrl
        }),
      ])
      if (job !== sequence) return
      if (portraits.status === 'rejected') throw new Error('干员头像加载失败，请刷新页面后重试。')
      cards = report.cards.filter((card): card is MatchedCard => Boolean(card.operatorId))
      if (!cards.length) throw new Error('未识别到可导入的干员，请更换截图。')
      recognizedBonds = report.bonds
      drawCards(portraits.value)
      drawBonds()
      showMessage(digits.status === 'rejected' ? '盟约层数识别未完成，请核对应用预览。' : '', digits.status === 'rejected')
      results.hidden = footer.hidden = false
      dialog.querySelector('.ocr-body')?.scrollTo(0, 0)
    } catch (error) {
      if (job !== sequence) return
      choose.hidden = false
      change.hidden = true
      showMessage(error instanceof Error && error.name === 'Error' ? error.message : '处理图片时出错，请刷新页面后重试。', true)
    }
  }

  function open(file?: File) {
    if (dialog.open) {
      if (file) void read(file)
      return
    }
    if (document.activeElement instanceof HTMLElement) lastTrigger = document.activeElement
    target = getTarget()
    dialog.showModal()
    if (file) void read(file)
    else choose.focus()
  }

  for (const trigger of triggers) trigger.addEventListener('click', () => open())
  dialog.addEventListener('close', () => {
    sequence++
    resetResults()
    input.value = ''
    choose.hidden = false
    change.hidden = true
    showMessage('')
    lastTrigger?.focus()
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
  dialog.addEventListener('dragover', event => { if (event.dataTransfer?.types.includes('Files')) event.preventDefault() })
  dialog.addEventListener('drop', event => {
    const file = event.dataTransfer?.files[0]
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
    if (!next || activeCard?.slot === next.slot) return
    const operator = next.operatorId
    const tier = next.tier ?? operators[operator].defaultTier
    const elite = next.elite ?? target.elite
    activeCard = { slot: next.slot, operator, tier, elite }
    for (const card of cardList.querySelectorAll('button')) card.setAttribute('aria-pressed', String(card === selected))
    phaseLabel.textContent = elite ? '精锐' : '初始'
    tierLabel.textContent = `${tier}阶`
    profile.hidden = false
    submit.disabled = false
  })
  keepBonds.addEventListener('change', drawBonds)
  form.addEventListener('submit', event => {
    event.preventDefault()
    if (submit.disabled || !activeCard) return
    const { operator, tier, elite } = activeCard
    apply(target, { operator, tier, elite, bonds: appliedBonds })
    dialog.close()
  })

  function hideVeil() {
    veil.hidden = true
  }

  function droppedImage(transfer: DataTransfer | null) {
    return Array.from(transfer?.files ?? []).find(file => file.type.startsWith('image/'))
  }

  // 页面级的拖拽与粘贴入口：弹窗没开时，任何位置丢进一张战绩图都会直接开始识别。
  document.addEventListener('dragenter', event => {
    if (dialog.open || !event.dataTransfer?.types.includes('Files')) return
    veil.hidden = false
  })
  document.addEventListener('dragover', event => {
    if (dialog.open || !event.dataTransfer?.types.includes('Files')) return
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
