import './garrison-import.css'
import qrcode from 'qrcode-generator'
import type { Scenario } from './calculator'
import { bonds, catalog, equipment, modeledBonds, modules, operators } from './catalog'
import { applyGarrisonLoadout, readGarrisonRecords, type GarrisonRecord } from './garrison-records'
import { scanAvailable, syncFromCred, syncGarrison } from './skland-sync'

const dateTime = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'short', timeStyle: 'short' })

function recordLabel(record: GarrisonRecord, index: number) {
  const time = record.startedAt === null ? `对局 ${index + 1}` : dateTime.format(record.startedAt)
  const outcome = record.cleared === null ? '' : record.cleared ? '通关' : '未通关'
  const round = record.round === null ? '' : `第 ${record.round} 回合`
  return [time, round, outcome].filter(Boolean).join(' · ')
}

export function mountGarrisonImport(host: HTMLElement, trigger: HTMLButtonElement, syncTrigger: HTMLButtonElement | null, returnFocus: HTMLElement,
  getTarget: () => Scenario, onApply: () => void) {
  const dialog = document.createElement('dialog')
  dialog.className = 'ocr-dialog garrison-dialog'
  dialog.setAttribute('aria-labelledby', 'garrison-title')
  dialog.innerHTML = `
    <form class="ocr-form">
      <header class="ocr-header">
        <h2 id="garrison-title">导入卫戍战绩</h2>
        <button class="ocr-button ocr-close" type="button" aria-label="关闭">×</button>
      </header>
      <div class="ocr-body garrison-body">
        <p class="garrison-hint" data-file-hint>选择脚本导出的 records-act3autochess.json。文件在浏览器内读取。</p>
        <input type="file" accept=".json,application/json" aria-label="战绩文件" hidden>
        <button class="ocr-button garrison-file-button" type="button" data-pick-file>选择战绩文件</button>
        <section class="garrison-demo" aria-labelledby="garrison-sync-title" hidden>
          <div class="garrison-demo-visual">
            <img width="144" height="144" alt="森空岛扫码登录二维码" hidden>
            <button class="ocr-button" type="button" data-restart-sync hidden>重新生成</button>
          </div>
          <div class="garrison-demo-content">
            <h3 id="garrison-sync-title">扫码同步战绩</h3>
            <p data-sync-hint>用手机上的森空岛 App 扫描二维码，确认后自动读取本赛季战绩。账号凭证只在本次会话内使用，不会保存。</p>
          </div>
        </section>
        <section class="garrison-cred" aria-labelledby="garrison-cred-title" hidden>
          <h3 id="garrison-cred-title">用账号凭证读取</h3>
          <p class="garrison-hint" data-cred-hint>粘贴森空岛的 cred。签名在浏览器内计算，凭证只停留在本页，不会被保存或上传。</p>
          <div class="garrison-cred-row">
            <input type="password" data-cred-input aria-label="森空岛 cred" placeholder="粘贴 cred" autocomplete="off" spellcheck="false">
            <button class="ocr-button ocr-primary" type="button" data-cred-apply>读取</button>
          </div>
        </section>
        <p class="garrison-status" role="status"></p>
        <div class="garrison-pickers" hidden>
          <label>对局<select data-record aria-label="选择对局"></select></label>
          <label>干员<select data-member aria-label="选择干员"></select></label>
        </div>
        <p class="garrison-hint" data-unavailable hidden></p>
        <dl class="garrison-preview" hidden></dl>
        <p class="garrison-hint" data-notes hidden></p>
      </div>
      <footer class="ocr-footer">
        <button class="ocr-button ocr-primary" type="submit" disabled>应用配置</button>
      </footer>
    </form>`
  host.append(dialog)

  const form = dialog.querySelector<HTMLFormElement>('form')!
  const fileInput = dialog.querySelector<HTMLInputElement>('input[type=file]')!
  const fileHint = dialog.querySelector<HTMLElement>('[data-file-hint]')!
  const pickFile = dialog.querySelector<HTMLButtonElement>('[data-pick-file]')!
  const status = dialog.querySelector<HTMLElement>('[role=status]')!
  const pickers = dialog.querySelector<HTMLElement>('.garrison-pickers')!
  const recordSelect = dialog.querySelector<HTMLSelectElement>('[data-record]')!
  const memberSelect = dialog.querySelector<HTMLSelectElement>('[data-member]')!
  const unavailable = dialog.querySelector<HTMLElement>('[data-unavailable]')!
  const preview = dialog.querySelector<HTMLElement>('.garrison-preview')!
  const notes = dialog.querySelector<HTMLElement>('[data-notes]')!
  const submit = dialog.querySelector<HTMLButtonElement>('button[type=submit]')!
  const credPanel = dialog.querySelector<HTMLElement>('.garrison-cred')!
  const credInput = dialog.querySelector<HTMLInputElement>('[data-cred-input]')!
  const credApply = dialog.querySelector<HTMLButtonElement>('[data-cred-apply]')!
  const credHint = dialog.querySelector<HTMLElement>('[data-cred-hint]')!
  let records: GarrisonRecord[] = []
  let target: Scenario
  let request = 0
  let closeSync = () => {}

  function showCredPanel(hint: string) {
    credPanel.hidden = false
    credHint.textContent = hint
  }

  function message(value: string, error = false) {
    status.textContent = value
    status.classList.toggle('ocr-error', error)
  }

  function renderMember() {
    const record = records[recordSelect.selectedIndex]
    const member = record?.members[memberSelect.selectedIndex - 1]
    const loadout = member?.loadout
    submit.disabled = !loadout
    preview.hidden = notes.hidden = !loadout
    preview.replaceChildren()
    notes.textContent = ''
    if (!record || !member || !loadout) return

    const profile = operators[loadout.operator].tiers[loadout.tier][Number(loadout.elite)]
    const bondSummary = Object.entries(record.bondSettings).map(([id, { stacks }]) => {
      const model = modeledBonds.get(id)
      return model?.stacks !== undefined || model?.toggle?.stacks !== undefined ? `${bonds[id].name} ${stacks} 层` : bonds[id].name
    })
    const values = [
      ['阶位', `${catalog.roman[loadout.tier] ?? loadout.tier}阶 · ${loadout.elite ? '精锐' : '初始'}`],
      ['技能', profile.skillOptions.find(skill => skill.id === loadout.skill)?.name ?? '无可用技能'],
      ['模组', modules[loadout.moduleId]?.name ?? '未装备'],
      ['装备', loadout.gear.filter(id => id !== 'none').map(id => equipment[id].name).join('、') || '未装备'],
      ['盟约', bondSummary.join('、') || '无可导入的盟约'],
    ]
    for (const [label, content] of values) {
      const term = document.createElement('dt')
      const detail = document.createElement('dd')
      term.textContent = label
      detail.textContent = content
      preview.append(term, detail)
    }
    const details = [...member.notes]
    if (bondSummary.length) details.push('盟约人数档位采用默认值')
    if (record.skippedBonds.length) details.push(`未导入盟约：${record.skippedBonds.join('、')}`)
    notes.textContent = details.join('。')
    notes.hidden = !details.length
  }

  function renderRecord() {
    const record = records[recordSelect.selectedIndex]
    memberSelect.replaceChildren(new Option('请选择干员', ''))
    for (const member of record?.members ?? []) {
      const label = member.loadout ? member.name : `${member.name}（${member.notes[0]}）`
      const option = new Option(label)
      option.disabled = !member.loadout
      memberSelect.add(option)
    }
    memberSelect.disabled = !record?.members.some(member => member.loadout)
    unavailable.hidden = !record || !memberSelect.disabled
    unavailable.textContent = unavailable.hidden ? '' : '这局没有可导入的干员，请选择其他对局。'
    renderMember()
  }

  function clearRecords() {
    records = []
    recordSelect.replaceChildren()
    pickers.hidden = true
    renderRecord()
  }

  function showRecords(result: ReturnType<typeof readGarrisonRecords>, label = '已读取') {
    records = result.records
    recordSelect.replaceChildren(...records.map((record, index) => new Option(recordLabel(record, index))))
    pickers.hidden = !records.length
    const total = result.careerTotalBattles
    const count = `${records.length} 局${total === null ? '' : ` · 生涯累计 ${total} 局`}`
    message(records.length ? `${label} ${count}` : '没有读到逐局战绩。')
    renderRecord()
    if (records.length) recordSelect.focus()
  }

  trigger.addEventListener('click', () => {
    target = getTarget()
    dialog.showModal()
    pickFile.focus()
  })
  dialog.querySelector('.ocr-close')!.addEventListener('click', () => dialog.close())
  dialog.addEventListener('close', () => {
    request++
    closeSync()
    clearRecords()
    credPanel.hidden = true
    credInput.value = ''
    credApply.disabled = false
    pickFile.textContent = '选择战绩文件'
    pickFile.hidden = fileHint.hidden = false
    message('')
    returnFocus.focus()
  })
  pickFile.addEventListener('click', () => fileInput.click())
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0]
    fileInput.value = ''
    if (!file) return
    const currentRequest = ++request
    clearRecords()
    message('正在读取战绩…')
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error('战绩文件超过 5 MB。')
      const text = (await file.text()).replace(/^\uFEFF/, '')
      if (!dialog.open || currentRequest !== request) return
      showRecords(readGarrisonRecords(JSON.parse(text)))
      pickFile.textContent = '更换战绩文件'
    } catch (error) {
      if (currentRequest !== request || !dialog.open) return
      message(error instanceof SyntaxError ? '文件不是有效的 JSON。' : error instanceof Error ? error.message : '读取战绩失败。', true)
    }
  })
  recordSelect.addEventListener('change', renderRecord)
  memberSelect.addEventListener('change', renderMember)
  if (syncTrigger) {
    const panel = dialog.querySelector<HTMLElement>('.garrison-demo')!
    const image = panel.querySelector('img')!
    const restart = panel.querySelector<HTMLButtonElement>('[data-restart-sync]')!
    let session: AbortController | undefined

    closeSync = () => {
      session?.abort()
      session = undefined
      panel.hidden = restart.hidden = image.hidden = true
      image.removeAttribute('src')
    }

    async function startSync() {
      closeSync()
      const currentRequest = ++request
      const controller = new AbortController()
      session = controller
      panel.hidden = false
      restart.hidden = image.hidden = true
      message('正在生成二维码…')
      try {
        const result = await syncGarrison({
          signal: controller.signal,
          onEvent(event) {
            if (!dialog.open || request !== currentRequest) return
            if (event.kind === 'qr') {
              const code = qrcode(0, 'M')
              code.addData(event.scanUrl)
              code.make()
              image.src = code.createDataURL(5, 20)
              image.hidden = false
              message('请用森空岛 App 扫码，二维码 5 分钟内有效')
            } else if (event.kind === 'scanned') {
              message('已确认，正在验证账号…')
            } else if (event.kind === 'cred') {
              message('正在读取本赛季战绩…')
            }
          },
        })
        if (!dialog.open || request !== currentRequest) return
        closeSync()
        showRecords(readGarrisonRecords(result.normalized), result.nickname ? `已同步 ${result.nickname}` : '已同步')
      } catch (error) {
        if (!dialog.open || request !== currentRequest || controller.signal.aborted) return
        restart.hidden = false
        message(error instanceof Error ? error.message : '同步失败，请重试。', true)
        showCredPanel('扫码链路没有连上。如果这是纯静态部署，请直接粘贴 cred 读取。')
        restart.focus()
      }
    }

    syncTrigger.addEventListener('click', () => {
      target = getTarget()
      pickFile.hidden = fileHint.hidden = true
      dialog.showModal()
      if (scanAvailable) {
        void startSync()
      } else {
        showCredPanel('这个页面是纯静态部署，没有扫码需要的反向代理。粘贴 cred 一样能读到战绩。')
        message('')
        credInput.focus()
      }
    })
    restart.addEventListener('click', () => { void startSync() })

    credApply.addEventListener('click', () => { void startCred() })
    credInput.addEventListener('keydown', event => {
      if (event.key !== 'Enter') return
      event.preventDefault()
      void startCred()
    })

    async function startCred() {
      const value = credInput.value.trim()
      if (!value) {
        message('请先粘贴 cred。', true)
        credInput.focus()
        return
      }
      closeSync()
      const currentRequest = ++request
      const controller = new AbortController()
      session = controller
      credApply.disabled = true
      message('正在验证凭证…')
      try {
        const result = await syncFromCred(value, {
          signal: controller.signal,
          onEvent(event) {
            if (!dialog.open || request !== currentRequest) return
            if (event.kind === 'cred') message('正在读取本赛季战绩…')
          },
        })
        if (!dialog.open || request !== currentRequest) return
        credInput.value = ''
        credPanel.hidden = true
        showRecords(readGarrisonRecords(result.normalized), result.nickname ? `已同步 ${result.nickname}` : '已同步')
      } catch (error) {
        if (!dialog.open || request !== currentRequest || controller.signal.aborted) return
        message(error instanceof Error ? error.message : '读取失败，请重试。', true)
      } finally {
        credApply.disabled = false
      }
    }
  }

  form.addEventListener('submit', event => {
    event.preventDefault()
    const record = records[recordSelect.selectedIndex]
    const loadout = record?.members[memberSelect.selectedIndex - 1]?.loadout
    if (!loadout) return
    if (target !== getTarget()) {
      message('当前方案已更换，请重新打开导入。', true)
      return
    }
    applyGarrisonLoadout(target, record, loadout)
    onApply()
    dialog.close()
  })
}
