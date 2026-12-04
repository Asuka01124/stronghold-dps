import assert from 'node:assert/strict'
import { test } from 'node:test'
import { webcrypto } from 'node:crypto'
import { loadModel } from '../scripts/load-model.mjs'

const { 'cred-vault': vaultModule } = await loadModel('cred-vault')

const CRED = '0123456789abcdef0123456789abcdef'
const DAY = 24 * 60 * 60 * 1000

function memoryStore() {
  let record = null
  return {
    peek: () => record,
    read: async () => (record ? structuredClone(record) : null),
    write: async next => { record = structuredClone(next) },
    clear: async () => { record = null },
    extendIfCurrent: async (salt, now, expiresAt) => {
      if (!record || record.expiresAt <= now || !Buffer.from(record.salt).equals(Buffer.from(salt))) return false
      record = { ...record, expiresAt: Math.max(record.expiresAt, expiresAt) }
      return true
    },
  }
}

function makeVault(store, clock) {
  return vaultModule.createVault({
    subtle: webcrypto.subtle,
    random: bytes => webcrypto.getRandomValues(bytes),
    store,
    now: () => clock.value,
    iterations: 1000,
  })
}

test('PIN 加密保存后能用同一 PIN 取回凭证，落盘内容不含明文', async () => {
  const store = memoryStore()
  const clock = { value: Date.UTC(2026, 11, 3) }
  const vault = makeVault(store, clock)

  assert.equal((await vault.status()).exists, false)
  await vault.save(CRED, '123456')

  const stored = store.peek()
  assert.equal(Buffer.from(stored.cipher).includes(Buffer.from(CRED)), false)
  assert.equal(stored.expiresAt - stored.createdAt, 30 * DAY)
  assert.equal(vault.peek(), CRED)
  assert.equal(await vault.unlock('123456'), CRED)

  const status = await vault.status()
  assert.equal(status.exists, true)
  assert.equal(status.expired, false)
})

test('PIN 不对时抛错，不会返回错误的凭证', async () => {
  const vault = makeVault(memoryStore(), { value: Date.UTC(2026, 11, 3) })
  await vault.save(CRED, 'abcdef')
  await assert.rejects(() => vault.unlock('abcdefg'), /PIN 不正确/)
})

test('有效凭证可以续期，本地已到期的凭证不会重新生效', async () => {
  const clock = { value: Date.UTC(2026, 11, 3) }
  const vault = makeVault(memoryStore(), clock)
  await vault.save(CRED, '123456')

  clock.value += DAY
  await vault.extend(CRED)
  assert.equal((await vault.status()).expiresAt, clock.value + 30 * DAY)

  clock.value += 31 * DAY
  await vault.extend(CRED)
  assert.equal((await vault.status()).expired, true)
  await assert.rejects(() => vault.unlock('123456'), /已过期/)
})

test('忘记此设备会同时清掉密文和内存凭证', async () => {
  const store = memoryStore()
  const vault = makeVault(store, { value: Date.UTC(2026, 11, 3) })
  await vault.save(CRED, '123456')

  await vault.forget()
  assert.equal(vault.peek(), null)
  assert.equal(store.peek(), null)
  assert.equal((await vault.status()).exists, false)
})

test('拒绝过短的 PIN', async () => {
  const vault = makeVault(memoryStore(), { value: Date.UTC(2026, 11, 3) })
  await assert.rejects(() => vault.save(CRED, '12345'), /至少 6 位/)
})

for (const replace of [false, true]) {
  test(`延迟的续期${replace ? '不覆盖其他标签页新保存的凭证' : '不恢复其他标签页删除的凭证'}`, async () => {
    const store = memoryStore()
    const clock = { value: Date.UTC(2026, 11, 3) }
    let release
    const wait = new Promise(resolve => { release = resolve })
    const firstTab = makeVault({
      ...store,
      extendIfCurrent: async (...args) => {
        await wait
        return store.extendIfCurrent(...args)
      },
    }, clock)
    const secondTab = makeVault(store, clock)
    await firstTab.save(CRED, '123456')
    clock.value += DAY
    const renewing = firstTab.extend(CRED)

    await secondTab.forget()
    if (replace) {
      clock.value += DAY
      await secondTab.save('另一份模拟凭证', 'abcdef')
    }
    const expected = await store.read()
    release()
    await renewing

    assert.deepEqual(await store.read(), expected)
    assert.equal(firstTab.peek(), null)
  })
}
