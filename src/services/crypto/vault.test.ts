import { describe, expect, it } from 'vitest'
import { VaultCryptoError, changePassphrase, createDeviceUnlock, createVault, unlockWithDevice, decodeRecoveryKey, decryptItem, encodeRecoveryKey, encryptItem, fromB64, regenerateRecovery, toB64, unlockVault, type VaultKeyRecord } from './vault'

const OWNER = 'user-1'
const PASS = 'correct horse battery staple'
const ctx = (id: string, key_id: string, kind = 'note') => ({ owner: OWNER, id, kind, key_id })

describe('vault crypto', () => {
  it('unlocks with the passphrase and reads back what it wrote', async () => {
    const { record, key } = await createVault(OWNER, PASS)
    const sealed = await encryptItem(key, ctx('a', record.key_id), { title: 'Hello', body: 'Private text' })
    const again = await unlockVault(OWNER, record, { passphrase: PASS })
    expect(await decryptItem(again, ctx('a', record.key_id), sealed)).toEqual({ title: 'Hello', body: 'Private text' })
  })

  it('rejects a wrong passphrase', async () => {
    const { record } = await createVault(OWNER, PASS)
    await expect(unlockVault(OWNER, record, { passphrase: 'not the passphrase' })).rejects.toMatchObject({ reason: 'wrong-secret' })
  })

  it('unlocks with the recovery key, however it is typed', async () => {
    const { record, recoveryKey, key } = await createVault(OWNER, PASS)
    const sealed = await encryptItem(key, ctx('a', record.key_id), { n: 1 })
    const typed = recoveryKey.toLowerCase().replace(/-/g, ' ')
    const viaRecovery = await unlockVault(OWNER, record, { recoveryKey: typed })
    expect(await decryptItem(viaRecovery, ctx('a', record.key_id), sealed)).toEqual({ n: 1 })
    await expect(unlockVault(OWNER, record, { recoveryKey: encodeRecoveryKey(new Uint8Array(20)) })).rejects.toMatchObject({ reason: 'wrong-secret' })
    expect(() => decodeRecoveryKey('too short')).toThrow(VaultCryptoError)
  })

  it('rejects a ciphertext with a changed byte', async () => {
    const { record, key } = await createVault(OWNER, PASS)
    const sealed = await encryptItem(key, ctx('a', record.key_id), { n: 1 })
    const bytes = fromB64(sealed.ct)
    bytes[0] ^= 1
    await expect(decryptItem(key, ctx('a', record.key_id), { ...sealed, ct: toB64(bytes) })).rejects.toMatchObject({ reason: 'tampered' })
  })

  it('will not decrypt an item under another id, account, kind or key generation', async () => {
    const { record, key } = await createVault(OWNER, PASS)
    const sealed = await encryptItem(key, ctx('a', record.key_id), { n: 1 })
    await expect(decryptItem(key, ctx('b', record.key_id), sealed)).rejects.toBeInstanceOf(VaultCryptoError)
    await expect(decryptItem(key, { ...ctx('a', record.key_id), owner: 'someone-else' }, sealed)).rejects.toBeInstanceOf(VaultCryptoError)
    await expect(decryptItem(key, ctx('a', record.key_id, 'journal'), sealed)).rejects.toBeInstanceOf(VaultCryptoError)
    await expect(decryptItem(key, ctx('a', 'another-key-id'), sealed)).rejects.toBeInstanceOf(VaultCryptoError)
  })

  it('uses a fresh IV every time', async () => {
    const { record, key } = await createVault(OWNER, PASS)
    const one = await encryptItem(key, ctx('a', record.key_id), { n: 1 })
    const two = await encryptItem(key, ctx('a', record.key_id), { n: 1 })
    expect(one.iv).not.toBe(two.iv)
    expect(one.ct).not.toBe(two.ct)
  })

  it('keeps old items readable after a passphrase change, and the old passphrase stops working', async () => {
    const { record, key } = await createVault(OWNER, PASS)
    const sealed = await encryptItem(key, ctx('a', record.key_id), { n: 7 })
    const next = await changePassphrase(OWNER, record, { passphrase: PASS }, 'a brand new passphrase')
    expect(next.key_version).toBe(record.key_version + 1)
    expect(next.key_id).toBe(record.key_id)
    const reopened = await unlockVault(OWNER, next, { passphrase: 'a brand new passphrase' })
    expect(await decryptItem(reopened, ctx('a', record.key_id), sealed)).toEqual({ n: 7 })
    await expect(unlockVault(OWNER, next, { passphrase: PASS })).rejects.toMatchObject({ reason: 'wrong-secret' })
  })

  it('lets the recovery key set a new passphrase', async () => {
    const { record, recoveryKey } = await createVault(OWNER, PASS)
    const next = await changePassphrase(OWNER, record, { recoveryKey }, 'chosen after forgetting')
    await expect(unlockVault(OWNER, next, { passphrase: 'chosen after forgetting' })).resolves.toBeTruthy()
    // The recovery key still works afterwards.
    await expect(unlockVault(OWNER, next, { recoveryKey })).resolves.toBeTruthy()
  })

  it('replaces the recovery key and retires the old one', async () => {
    const { record, recoveryKey } = await createVault(OWNER, PASS)
    const { record: next, recoveryKey: fresh } = await regenerateRecovery(OWNER, record, PASS)
    expect(fresh).not.toBe(recoveryKey)
    await expect(unlockVault(OWNER, next, { recoveryKey })).rejects.toMatchObject({ reason: 'wrong-secret' })
    await expect(unlockVault(OWNER, next, { recoveryKey: fresh })).resolves.toBeTruthy()
    await expect(unlockVault(OWNER, next, { passphrase: PASS })).resolves.toBeTruthy()
  })

  it('refuses a record that asks for weak key stretching', async () => {
    const { record } = await createVault(OWNER, PASS)
    const weak: VaultKeyRecord = { ...record, pass: { ...record.pass, kdf: { ...record.pass.kdf, iterations: 1000 } } }
    await expect(unlockVault(OWNER, weak, { passphrase: PASS })).rejects.toMatchObject({ reason: 'weak-kdf' })
    await expect(changePassphrase(OWNER, weak, { recoveryKey: 'x' }, 'whatever passphrase')).rejects.toBeInstanceOf(VaultCryptoError)
  })

  it('binds wrapped keys to the account and to their settings', async () => {
    const { record } = await createVault(OWNER, PASS)
    await expect(unlockVault('another-account', record, { passphrase: PASS })).rejects.toMatchObject({ reason: 'wrong-secret' })
    const salted: VaultKeyRecord = { ...record, pass: { ...record.pass, kdf: { ...record.pass.kdf, salt: toB64(new Uint8Array(16)) } } }
    await expect(unlockVault(OWNER, salted, { passphrase: PASS })).rejects.toMatchObject({ reason: 'wrong-secret' })
  })

  it('produces recovery keys with at least 128 bits, shown in groups', async () => {
    const { recoveryKey } = await createVault(OWNER, PASS)
    expect(recoveryKey).toMatch(/^([0-9A-HJKMNP-TV-Z]{4}-){7}[0-9A-HJKMNP-TV-Z]{4}$/)
    const bytes = new Uint8Array(20).map((_, i) => i * 13)
    expect([...decodeRecoveryKey(encodeRecoveryKey(bytes))]).toEqual([...bytes])
  })

  it('makes keys that cannot be exported', async () => {
    const { key } = await createVault(OWNER, PASS)
    await expect(crypto.subtle.exportKey('raw', key)).rejects.toBeTruthy()
  })

  it('opens with a device secret, and only the same secret, key generation and account', async () => {
    const { record, key } = await createVault(OWNER, PASS)
    const sealed = await encryptItem(key, ctx('a', record.key_id), { n: 5 })
    const secret = () => new Uint8Array(32).map((_, i) => i + 1)
    const salt = toB64(new Uint8Array(32).fill(3))
    const blob = await createDeviceUnlock(OWNER, record, { passphrase: PASS }, secret(), 'cred-1', salt)
    expect(JSON.stringify(blob)).not.toContain(toB64(secret()))
    const opened = await unlockWithDevice(OWNER, record, blob, secret())
    expect(await decryptItem(opened, ctx('a', record.key_id), sealed)).toEqual({ n: 5 })
    await expect(unlockWithDevice(OWNER, record, blob, new Uint8Array(32).fill(9))).rejects.toMatchObject({ reason: 'wrong-secret' })
    await expect(unlockWithDevice('someone-else', record, blob, secret())).rejects.toMatchObject({ reason: 'wrong-secret' })
    await expect(unlockWithDevice(OWNER, record, { ...blob, credential_id: 'cred-2' }, secret())).rejects.toMatchObject({ reason: 'wrong-secret' })
    const other = await createVault(OWNER, PASS)
    await expect(unlockWithDevice(OWNER, other.record, blob, secret())).rejects.toMatchObject({ reason: 'wrong-secret' })
    await expect(createDeviceUnlock(OWNER, record, { passphrase: 'wrong passphrase!' }, secret(), 'c', salt)).rejects.toMatchObject({ reason: 'wrong-secret' })
  })
})
