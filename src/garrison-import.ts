import './garrison-import.css'
import qrcode from 'qrcode-generator'
import { saveGarrisonCache } from './garrison-cache'
import { readGarrisonRecords } from './garrison-records'
import { credentialVault, VAULT_PIN_MIN, type VaultStatus } from './cred-vault'
import { scanAvailable, syncFromCred, syncGarrison } from './skland-sync'

const dayFormat = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' })

export function mountGarrisonSync(host: HTMLElement, syncTrigger: HTMLButtonElement,
  onSync: (result: ReturnType<typeof readGarrisonRecords>, savedAt: number | null) => void) {
  const dialog = document.createElement('dialog')
  dialog.className = 'dialog-panel ocr-dialog ocr-dialog--compact garrison-dialog'
  dialog.setAttribute('aria-labelledby', 'garrison-title')
  dialog.innerHTML = `
    <form class="dialog-form">
      <header class="dialog-header">
        <h2 id="garrison-title">同步卫戍战绩</h2>
        <div class="ocr-actions">
          <button class="dialog-button dialog-close" type="button" aria-label="关闭"><span aria-hidden="true">×</span></button>
        </div>
      </header>
      <div class="ocr-body garrison-body">
        <section class="garrison-scan" aria-labelledby="garrison-sync-title" hidden>
          <div class="garrison-scan-frame">
            <img width="132" height="132" alt="森空岛扫码登录二维码" hidden>
          </div>
          <div class="garrison-scan-copy">
            <h3 id="garrison-sync-title">森空岛扫码授权</h3>
            <p class="garrison-hint">打开森空岛 App 扫码并确认。</p>
            <div class="garrison-scan-progress">
              <i class="dot" aria-hidden="true"></i>
              <span data-scan-status role="status"></span>
              <span data-scan-timer aria-hidden="true" hidden></span>
            </div>
            <button class="dialog-button share-button" type="button" data-restart-sync hidden>重新生成二维码</button>
          </div>
        </section>
        <section class="garrison-cred" aria-labelledby="garrison-cred-title" hidden>
          <h3 id="garrison-cred-title">用账号凭证读取</h3>
          <p class="garrison-hint" data-cred-hint></p>
          <div class="garrison-cred-row">
            <input type="password" data-cred-input aria-label="森空岛 cred" placeholder="粘贴 cred" autocomplete="off" spellcheck="false">
            <button class="dialog-button dialog-primary" type="button" data-cred-apply>读取</button>
          </div>
        </section>
        <section class="garrison-vault" aria-label="PIN 解锁" hidden>
          <div class="garrison-cred-row">
            <input type="password" data-pin-input inputmode="numeric" autocomplete="off" aria-label="解锁 PIN" placeholder="输入 PIN">
            <button class="dialog-button dialog-primary" type="button" data-pin-unlock>解锁并同步</button>
          </div>
          <div class="garrison-vault-meta">
            <p class="garrison-hint" data-vault-expiry></p>
            <button class="dialog-button garrison-text-action garrison-vault-forget" type="button" data-vault-forget>忘记此设备</button>
          </div>
        </section>
        <section class="garrison-completion" aria-labelledby="garrison-completion-title" hidden>
          <h3 id="garrison-completion-title"><i class="dot" aria-hidden="true"></i>同步完成</h3>
          <p class="garrison-hint" data-sync-summary role="status"></p>
          <p class="garrison-hint" data-device-saved role="status" hidden></p>
        </section>
        <section class="garrison-remember" aria-labelledby="garrison-remember-title" hidden>
          <h3 id="garrison-remember-title">记住此设备</h3>
          <p class="garrison-hint" id="garrison-remember-help">设置 PIN 后，30 天内可用 PIN 同步。凭证加密保存在此浏览器。</p>
          <div class="garrison-cred-row">
            <input type="password" data-pin-new inputmode="numeric" autocomplete="new-password" aria-label="设置 PIN" aria-describedby="garrison-remember-help" placeholder="至少 ${VAULT_PIN_MIN} 位">
            <button class="dialog-button share-button" type="button" data-pin-save>保存 PIN</button>
          </div>
        </section>
        <p class="ocr-message garrison-status" data-status role="status"></p>
      </div>
      <footer class="dialog-footer garrison-footer">
        <button class="dialog-button" type="button" data-sync-retry hidden>重新同步</button>
        <button class="dialog-button dialog-primary" type="button" data-sync-finish hidden>查看战绩</button>
      </footer>
    </form>`
  host.append(dialog)

  const form = dialog.querySelector<HTMLFormElement>('form')!
  const status = dialog.querySelector<HTMLElement>('[data-status]')!
  const retry = dialog.querySelector<HTMLButtonElement>('[data-sync-retry]')!
  const finish = dialog.querySelector<HTMLButtonElement>('[data-sync-finish]')!
  const scanPanel = dialog.querySelector<HTMLElement>('.garrison-scan')!
  const scanStatus = dialog.querySelector<HTMLElement>('[data-scan-status]')!
  const scanTimer = dialog.querySelector<HTMLElement>('[data-scan-timer]')!
  const credPanel = dialog.querySelector<HTMLElement>('.garrison-cred')!
  const credInput = dialog.querySelector<HTMLInputElement>('[data-cred-input]')!
  const credApply = dialog.querySelector<HTMLButtonElement>('[data-cred-apply]')!
  const credHint = dialog.querySelector<HTMLElement>('[data-cred-hint]')!
  const vaultPanel = dialog.querySelector<HTMLElement>('.garrison-vault')!
  const vaultExpiry = dialog.querySelector<HTMLElement>('[data-vault-expiry]')!
  const pinInput = dialog.querySelector<HTMLInputElement>('[data-pin-input]')!
  const pinUnlock = dialog.querySelector<HTMLButtonElement>('[data-pin-unlock]')!
  const vaultForget = dialog.querySelector<HTMLButtonElement>('[data-vault-forget]')!
  const completion = dialog.querySelector<HTMLElement>('.garrison-completion')!
  const syncSummary = dialog.querySelector<HTMLElement>('[data-sync-summary]')!
  const deviceSaved = dialog.querySelector<HTMLElement>('[data-device-saved]')!
  const rememberPanel = dialog.querySelector<HTMLElement>('.garrison-remember')!
  const pinNew = dialog.querySelector<HTMLInputElement>('[data-pin-new]')!
  const pinSave = dialog.querySelector<HTMLButtonElement>('[data-pin-save]')!
  let request = 0
  let capturedCred = ''

  function showCredPanel(hint: string) {
    credPanel.hidden = false
    credHint.textContent = hint
  }

  function showVaultPanel(status: VaultStatus, recovering = false) {
    vaultPanel.hidden = false
    vaultExpiry.textContent = `本地凭证保存至 ${dayFormat.format(status.expiresAt)}`
    pinInput.value = ''
    retry.hidden = !recovering
    const focus = recovering ? vaultForget : pinInput
    focus.focus()
  }

  function hideVaultPanel() {
    vaultPanel.hidden = true
    pinInput.value = ''
  }

  async function vaultStatusSafe(): Promise<VaultStatus | null> {
    try {
      return await credentialVault().status()
    } catch {
      return null
    }
  }

  /** 授权成功后，如果这台设备还没保存过凭证，就邀请用户设一个 PIN */
  async function offerRemember() {
    if (!capturedCred) return
    const currentRequest = request
    const status = await vaultStatusSafe()
    if (!dialog.open || currentRequest !== request || !status || (status.exists && !status.expired)) return
    rememberPanel.hidden = false
    pinNew.value = ''
  }

  async function savePin() {
    const pin = pinNew.value.trim()
    if (pin.length < VAULT_PIN_MIN) {
      message(`PIN 至少 ${VAULT_PIN_MIN} 位，建议直接用 8 位以上。`, true)
      pinNew.focus()
      return
    }
    const currentRequest = request
    pinSave.disabled = true
    try {
      await credentialVault().save(capturedCred, pin)
      if (!dialog.open || currentRequest !== request) return
      pinNew.value = ''
      rememberPanel.hidden = true
      const status = await vaultStatusSafe()
      if (!dialog.open || currentRequest !== request) return
      deviceSaved.hidden = false
      deviceSaved.textContent = status?.exists
        ? `已记住此设备 · ${dayFormat.format(status.expiresAt)} 前可用 PIN 同步`
        : '已记住此设备'
      message('')
      finish.focus({ preventScroll: true })
    } catch (error) {
      if (!dialog.open || currentRequest !== request) return
      message(error instanceof Error ? error.message : '保存失败，请重试。', true)
      pinNew.select()
    } finally {
      if (currentRequest === request) pinSave.disabled = false
    }
  }

  function message(value: string, error = false) {
    const active = scanPanel.hidden ? status : scanStatus
    const inactive = scanPanel.hidden ? scanStatus : status
    inactive.textContent = ''
    active.textContent = value
    active.classList.toggle('ocr-error', error)
  }

  function showSyncedRecords(result: ReturnType<typeof readGarrisonRecords>, nickname?: string) {
    const savedAt = saveGarrisonCache(result.snapshot)
    onSync(result, savedAt)
    retry.hidden = true
    finish.hidden = false
    completion.hidden = false
    const count = result.records.length
      ? [nickname, `${result.records.length} 局战绩`].filter(Boolean).join(' · ')
      : '没有读到逐局战绩。'
    syncSummary.textContent = count
    message(savedAt === null ? '本次战绩仅在当前页面可用。' : '')
    finish.focus({ preventScroll: true })
  }

  dialog.querySelector('.dialog-close')!.addEventListener('click', () => dialog.close())
  finish.addEventListener('click', () => dialog.close())
  dialog.addEventListener('close', () => {
    request++
    closeSync()
    retry.hidden = finish.hidden = true
    retry.disabled = pinSave.disabled = false
    credPanel.hidden = true
    credInput.value = ''
    credApply.disabled = false
    hideVaultPanel()
    rememberPanel.hidden = true
    completion.hidden = deviceSaved.hidden = true
    syncSummary.textContent = deviceSaved.textContent = ''
    pinNew.value = ''
    capturedCred = ''
    message('')
    syncTrigger.focus({ preventScroll: true })
  })

  form.addEventListener('submit', event => event.preventDefault())

  const image = scanPanel.querySelector('img')!
  const restart = scanPanel.querySelector<HTMLButtonElement>('[data-restart-sync]')!
  let session: AbortController | undefined
  let countdown: number | undefined

  function stopCountdown() {
    window.clearInterval(countdown)
    countdown = undefined
    scanTimer.hidden = true
  }

  function startCountdown() {
    stopCountdown()
    const deadline = Date.now() + 5 * 60_000
    function displayRemaining() {
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
      const minutes = String(Math.floor(remaining / 60)).padStart(2, '0')
      const seconds = String(remaining % 60).padStart(2, '0')
      scanTimer.textContent = `${minutes}:${seconds}`
      if (remaining === 0) window.clearInterval(countdown)
    }
    displayRemaining()
    scanTimer.hidden = false
    countdown = window.setInterval(displayRemaining, 1000)
  }

  function closeSync() {
    session?.abort()
    session = undefined
    stopCountdown()
    scanPanel.hidden = restart.hidden = image.hidden = true
    image.removeAttribute('src')
  }

  async function startSync() {
    closeSync()
    const currentRequest = ++request
    const controller = new AbortController()
    session = controller
    retry.disabled = true
    credPanel.hidden = true
    credInput.value = ''
    scanPanel.hidden = false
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
            startCountdown()
            message('等待扫码')
          } else if (event.kind === 'scanned') {
            stopCountdown()
            message('已确认，正在验证账号…')
          } else if (event.kind === 'cred') {
            capturedCred = event.cred
            stopCountdown()
            message('正在读取本赛季战绩…')
          }
        },
      })
      if (!dialog.open || request !== currentRequest) return
      const records = readGarrisonRecords(result.normalized)
      closeSync()
      showSyncedRecords(records, result.nickname)
      void offerRemember()
    } catch (error) {
      if (!dialog.open || request !== currentRequest || controller.signal.aborted) return
      stopCountdown()
      image.hidden = true
      restart.hidden = false
      message(error instanceof Error ? error.message : '同步失败，请重试。', true)
      showCredPanel('扫码链路没有连上。如果这是纯静态部署，请直接粘贴 cred 读取。')
      restart.focus()
    } finally {
      if (request === currentRequest) retry.disabled = false
    }
  }

  async function syncLatest() {
    const currentRequest = ++request
    hideVaultPanel()
    retry.hidden = true
    message('正在检查设备授权…')
    const status = await vaultStatusSafe()
    if (!dialog.open || request !== currentRequest) return
    if (status?.exists && !status.expired) {
      const cred = credentialVault().peek()
      if (cred) return startCred(cred, 'vault')
      showVaultPanel(status)
      message('')
      return
    }
    if (scanAvailable) return startSync()
    showCredPanel('这个页面是纯静态部署，没有扫码需要的反向代理。粘贴 cred 一样能读到战绩。')
    message('')
    credInput.focus()
  }

  syncTrigger.addEventListener('click', () => {
    if (dialog.open) return
    dialog.showModal()
    void syncLatest()
  })
  retry.addEventListener('click', () => { void syncLatest() })
  restart.addEventListener('click', () => { void startSync() })

  credApply.addEventListener('click', () => { void startCred(credInput.value) })
  credInput.addEventListener('keydown', event => {
    if (event.key !== 'Enter') return
    event.preventDefault()
    void startCred(credInput.value)
  })

  pinUnlock.addEventListener('click', () => { void unlockVault() })
  pinInput.addEventListener('keydown', event => {
    if (event.key !== 'Enter') return
    event.preventDefault()
    void unlockVault()
  })
  pinSave.addEventListener('click', () => { void savePin() })
  pinNew.addEventListener('keydown', event => {
    if (event.key !== 'Enter') return
    event.preventDefault()
    void savePin()
  })
  vaultForget.addEventListener('click', () => { void forgetDevice() })

  async function unlockVault() {
    if (pinUnlock.disabled || vaultForget.disabled) return
    const pin = pinInput.value
    if (!pin) {
      message('请输入 PIN。', true)
      pinInput.focus()
      return
    }
    pinUnlock.disabled = true
    const currentRequest = ++request
    message('正在解锁…')
    try {
      const cred = await credentialVault().unlock(pin)
      if (!dialog.open || request !== currentRequest) return
      await startCred(cred, 'vault')
    } catch (error) {
      if (!dialog.open || request !== currentRequest) return
      message(error instanceof Error ? error.message : '解锁失败，请重试。', true)
      pinInput.select()
    } finally {
      pinUnlock.disabled = false
    }
  }

  async function forgetDevice() {
    const currentRequest = ++request
    closeSync()
    retry.disabled = false
    vaultForget.disabled = true
    try {
      await credentialVault().forget()
    } catch {
      if (dialog.open && request === currentRequest) message('未能删除本地凭证。', true)
      return
    } finally {
      vaultForget.disabled = false
    }
    if (!dialog.open || request !== currentRequest) return
    hideVaultPanel()
    rememberPanel.hidden = true
    capturedCred = ''
    retry.hidden = false
    message('已忘记此设备。可点「同步最新战绩」重新授权。')
    retry.focus()
  }

  async function extendVault(cred: string) {
    try {
      await credentialVault().extend(cred)
    } catch {
      // 续期失败不影响本次同步
    }
  }

  async function startCred(value: string, origin: 'paste' | 'vault' = 'paste') {
    const cred = value.trim()
    if (!cred) {
      message('请先粘贴 cred。', true)
      credInput.focus()
      return
    }
    closeSync()
    const currentRequest = ++request
    const controller = new AbortController()
    session = controller
    retry.disabled = true
    if (origin === 'paste') credApply.disabled = true
    message(origin === 'vault' ? '正在读取本赛季战绩…' : '正在验证凭证…')
    try {
      const result = await syncFromCred(cred, {
        signal: controller.signal,
        onEvent(event) {
          if (!dialog.open || request !== currentRequest) return
          if (event.kind === 'cred') message('正在读取本赛季战绩…')
        },
      })
      if (!dialog.open || request !== currentRequest) return
      const records = readGarrisonRecords(result.normalized)
      capturedCred = cred
      if (origin === 'vault') {
        hideVaultPanel()
      } else {
        credInput.value = ''
        credPanel.hidden = true
      }
      showSyncedRecords(records, result.nickname)
      if (origin === 'vault') void extendVault(cred)
      void offerRemember()
    } catch (error) {
      if (!dialog.open || request !== currentRequest || controller.signal.aborted) return
      const reason = error instanceof Error ? error.message : '读取失败，请重试。'
      if (origin === 'vault') {
        const status = await vaultStatusSafe()
        if (!dialog.open || request !== currentRequest || controller.signal.aborted) return
        if (status?.exists) {
          showVaultPanel(status, true)
          message(reason + '（可点「忘记此设备」后重新授权）', true)
          return
        }
        retry.hidden = false
        retry.focus()
      }
      message(reason, true)
    } finally {
      if (request === currentRequest) retry.disabled = false
      credApply.disabled = false
    }
  }
}
