import {
  VaultCryptoError, changePassphrase as rewrapPassphrase, createDeviceUnlock, createVault, decryptItem, encryptItem, regenerateRecovery, unlockVault, unlockWithDevice, MIN_PASSPHRASE_LENGTH,
  type DeviceUnlock, type VaultKeyRecord,
} from '@/services/crypto/vault'
import { deviceUnlockSupported, enrollDevice, readDeviceSecret } from '@/services/crypto/webauthn'
import { deleteRecordIf, getAllRecords, getMeta, modifyRecord, openUserDatabase, putRecord, setMeta } from '@/services/local'
import { VAULT_KEY_META, purgeVaultData, type LocalVaultConflict, type LocalVaultItem, type SyncEngine } from '@/services/sync/engine'

export { MIN_PASSPHRASE_LENGTH }

export type VaultStatus = 'loading' | 'needs-connection' | 'no-vault' | 'locked' | 'unlocked'

/** A vault note as the person sees it. Only ever exists in memory, and only while unlocked. */
export interface VaultNote {
  id: string
  title: string
  text: string
  created_at: string
  updated_at: string
  /** The item failed verification: damaged, or encrypted under a key this device does not have. */
  unreadable?: boolean
}

export interface VaultSnapshot {
  status: VaultStatus
  notes: VaultNote[]
  autoLockMinutes: number
  /** Encrypted copies parked by a sync conflict, waiting for the vault to be unlocked. */
  parked: number
  /** Unlocking with this device's own security (fingerprint, face or screen lock). */
  deviceUnlock: 'unsupported' | 'off' | 'on'
  /** Human readable reason for the last problem, if any. */
  message: string | null
}

interface Content {
  title: string
  text: string
}

export const AUTO_LOCK_OPTIONS = [1, 5, 15, 30] as const
const AUTO_LOCK_KEY = 'sanctuary:vault-autolock'
const DEVICE_META = 'vault_device'
const SAVE_DELAY_MS = 600
/** While someone keeps typing, save at least this often, so a closed tab or a killed app loses seconds, not minutes. */
const SAVE_MAX_WAIT_MS = 2500
const now = () => new Date().toISOString()

export const readAutoLock = (): number => {
  try {
    const n = Number(localStorage.getItem(AUTO_LOCK_KEY))
    return (AUTO_LOCK_OPTIONS as readonly number[]).includes(n) ? n : 5
  } catch {
    return 5
  }
}

type Secret = { passphrase: string } | { recoveryKey: string }

export interface VaultSetup {
  recoveryKey: string
  /** Uploads the wrapped key. Call this only after the person has confirmed they saved the recovery key. */
  commit: () => Promise<void>
}

export class VaultStore {
  private snapshot: VaultSnapshot = { status: 'loading', notes: [], autoLockMinutes: readAutoLock(), parked: 0, deviceUnlock: 'unsupported', message: null }
  private listeners = new Set<() => void>()
  private db: IDBDatabase | null = null
  private key: CryptoKey | null = null
  private record: VaultKeyRecord | null = null
  /** Latest unsaved text per item. Plaintext, but only in memory. */
  private drafts = new Map<string, Content>()
  private saving = new Set<string>()
  /** When each item first became dirty, for the maximum wait. */
  private dirtySince = new Map<string, number>()
  /** The stored ciphertext each draft started from. If it changes before the save, another device's version was adopted. */
  private baseCt = new Map<string, string>()
  private saveTimers = new Map<string, ReturnType<typeof setTimeout>>()
  private chain: Promise<unknown> = Promise.resolve()
  private lastActivity = Date.now()
  private hiddenAt: number | null = null
  private idleTimer: ReturnType<typeof setInterval> | null = null
  private channel: BroadcastChannel | null = null
  private disposed = false
  private cleanup: (() => void)[] = []
  onLocalWrite: (() => void) | null = null

  constructor(
    readonly uid: string,
    private readonly engine: Pick<SyncEngine, 'syncNow' | 'vaultKey' | 'getSnapshot'>,
    private readonly instance = '',
    /** Tests use fewer iterations through the crypto layer only where the floor allows it. */
    private readonly now: () => number = Date.now,
  ) {}

  subscribe = (l: () => void) => {
    this.listeners.add(l)
    return () => this.listeners.delete(l)
  }
  getSnapshot = () => this.snapshot
  private set(patch: Partial<VaultSnapshot>) {
    this.snapshot = { ...this.snapshot, ...patch }
    this.listeners.forEach((l) => l())
  }

  get unlocked() {
    return this.key !== null
  }

  // ----- lifecycle -----

  async init() {
    this.disposed = false
    try {
      this.db = await openUserDatabase(this.uid, undefined, this.instance)
      if (this.disposed) return
      if (typeof BroadcastChannel !== 'undefined') {
        this.channel = new BroadcastChannel(`sanctuary-vault-${this.uid}${this.instance}`)
        this.channel.onmessage = () => void this.refresh().catch(() => undefined)
      }
      this.watchActivity()
      await this.resolve()
      await this.loadDevice()
      await this.countParked()
    } catch (error) {
      this.set({ status: 'needs-connection', message: error instanceof Error ? error.message : 'The vault could not be opened on this device.' })
    }
  }

  /** Lock first, so nothing readable outlives the store. */
  dispose() {
    this.disposed = true
    this.dropKey()
    this.channel?.close()
    this.cleanup.forEach((c) => c())
    this.cleanup = []
    if (this.idleTimer) clearInterval(this.idleTimer)
    this.listeners.clear()
  }

  private requireDb() {
    if (!this.db) throw new Error('The vault is not ready yet.')
    return this.db
  }

  private async readRecord(): Promise<VaultKeyRecord | null> {
    return (await getMeta<VaultKeyRecord>(this.requireDb(), VAULT_KEY_META)) ?? null
  }

  /** Device unlock is per device and never synced. A blob for an older vault is useless, so it is removed. */
  private async loadDevice() {
    const supported = await deviceUnlockSupported()
    let blob = (await getMeta<DeviceUnlock | null>(this.requireDb(), DEVICE_META)) ?? null
    if (blob && (!this.record || blob.key_id !== this.record.key_id)) {
      await setMeta(this.requireDb(), DEVICE_META, null)
      blob = null
    }
    this.set({ deviceUnlock: blob ? 'on' : supported ? 'off' : 'unsupported' })
  }

  async enableDeviceUnlock(via: Secret) {
    if (!this.record) throw new Error('There is no vault on this device yet.')
    const enrolled = await enrollDevice(this.uid)
    const blob = await createDeviceUnlock(this.uid, this.record, via, enrolled.secret, enrolled.credentialId, enrolled.salt)
    await setMeta(this.requireDb(), DEVICE_META, blob)
    this.set({ deviceUnlock: 'on' })
  }

  async disableDeviceUnlock() {
    await setMeta(this.requireDb(), DEVICE_META, null)
    this.set({ deviceUnlock: (await deviceUnlockSupported()) ? 'off' : 'unsupported' })
  }

  async unlockWithDevice() {
    if (!this.record) throw new Error('There is no vault on this device yet.')
    const blob = await getMeta<DeviceUnlock | null>(this.requireDb(), DEVICE_META)
    if (!blob) throw new Error('Device unlock is not set up on this device.')
    const secret = await readDeviceSecret(blob.credential_id, blob.salt)
    await this.afterUnlock(await unlockWithDevice(this.uid, this.record, blob, secret))
  }

  /** Work out which state the vault page should be in. */
  async resolve() {
    this.record = await this.readRecord()
    if (this.record) {
      if (!this.key) this.set({ status: 'locked', message: null })
      return
    }
    // No wrapped key here yet. Ask the cloud before deciding there is no vault: setting up a second one would orphan the first.
    const before = this.engine.getSnapshot().cycles
    await this.engine.syncNow().catch(() => undefined)
    this.record = await this.readRecord()
    const after = this.engine.getSnapshot()
    // 'idle' alone proves nothing: it is also the starting state, and a sync skipped for another tab leaves it unchanged.
    if (this.record) this.set({ status: 'locked', message: null })
    else if (after.status === 'idle' && after.cycles > before) this.set({ status: 'no-vault', message: null })
    else this.set({ status: 'needs-connection', message: null })
  }

  /** The sync engine or another tab changed local data. */
  refresh = async () => {
    if (!this.db || this.disposed) return
    const record = await this.readRecord()
    if (this.key && this.record && (!record || record.key_id !== this.record.key_id)) {
      // The vault was reset somewhere else. The key in memory no longer matches anything stored.
      this.dropKey()
      this.record = record
      await setMeta(this.requireDb(), DEVICE_META, null)
      this.set({ status: record ? 'locked' : 'no-vault', notes: [], deviceUnlock: (await deviceUnlockSupported()) ? 'off' : 'unsupported', message: 'This vault was reset on another device, so it was locked here.' })
      return
    }
    this.record = record
    if (!record) return this.resolve()
    await this.countParked()
    if (this.key) {
      await this.resolveConflicts()
      await this.decryptAll()
    } else if (this.snapshot.status === 'no-vault' || this.snapshot.status === 'needs-connection' || this.snapshot.status === 'loading') this.set({ status: 'locked', message: null })
  }

  // ----- setup, unlock, lock -----

  /** Step one of setup: make the keys and a recovery key, locally. Nothing leaves the device until `commit`. */
  async prepareSetup(passphrase: string): Promise<VaultSetup> {
    if (passphrase.length < MIN_PASSPHRASE_LENGTH) throw new Error(`Please choose a passphrase of at least ${MIN_PASSPHRASE_LENGTH} characters.`)
    const created = await createVault(this.uid, passphrase)
    return {
      recoveryKey: created.recoveryKey,
      commit: async () => {
        const res = await this.engine.vaultKey({ op: 'create', record: created.record })
        if (res.status === 'ok') {
          await setMeta(this.requireDb(), VAULT_KEY_META, created.record)
          this.record = created.record
          this.key = created.key
          this.set({ status: 'unlocked', notes: [], message: null })
          this.touch()
          return
        }
        // Another device made a vault first. Theirs wins, and this one is discarded.
        if (res.record) await setMeta(this.requireDb(), VAULT_KEY_META, res.record)
        this.record = res.record
        this.set({ status: 'locked', message: 'You already have a vault. Unlock it with its passphrase or recovery key.' })
        throw new Error('You already have a vault on your account, created on another device. Unlock it with its passphrase.')
      },
    }
  }

  async unlock(via: Secret) {
    if (!this.record) throw new Error('There is no vault on this device yet.')
    let key: CryptoKey
    const tried = this.record
    try {
      key = await unlockVault(this.uid, tried, via)
    } catch (error) {
      if (!(error instanceof VaultCryptoError) || error.reason !== 'wrong-secret') throw error
      // The passphrase may have been changed on another device. Look for a newer wrapped key before saying it is wrong.
      // (A sync also refreshes this.record, so compare with the record that was just tried.)
      await this.engine.syncNow().catch(() => undefined)
      const fresh = await this.readRecord()
      if (!fresh || (fresh.key_version === tried.key_version && fresh.key_id === tried.key_id)) throw error
      this.record = fresh
      key = await unlockVault(this.uid, fresh, via)
    }
    await this.afterUnlock(key)
  }

  private async afterUnlock(key: CryptoKey) {
    this.key = key
    this.touch()
    await this.resolveConflicts()
    await this.decryptAll()
    this.set({ status: 'unlocked', message: null })
  }

  /** Saves anything pending (encrypted), then forgets the key and every decrypted word. */
  async lock(message: string | null = null) {
    if (!this.key) return
    await this.flush()
    this.dropKey()
    this.set({ status: this.record ? 'locked' : 'no-vault', notes: [], message })
  }

  private dropKey() {
    this.key = null
    this.drafts.clear()
    this.dirtySince.clear()
    this.baseCt.clear()
    this.saveTimers.forEach((t) => clearTimeout(t))
    this.saveTimers.clear()
  }

  // ----- changing secrets and resetting -----

  /** Needs the current secret again: the everyday key cannot be exported, so it is unwrapped afresh. */
  async changePassphrase(current: Secret, next: string) {
    if (!this.record) throw new Error('There is no vault on this device yet.')
    if (next.length < MIN_PASSPHRASE_LENGTH) throw new Error(`Please choose a passphrase of at least ${MIN_PASSPHRASE_LENGTH} characters.`)
    const record = await rewrapPassphrase(this.uid, this.record, current, next)
    await this.commitKeyChange(record)
  }

  async newRecoveryKey(passphrase: string): Promise<string> {
    if (!this.record) throw new Error('There is no vault on this device yet.')
    const { record, recoveryKey } = await regenerateRecovery(this.uid, this.record, passphrase)
    await this.commitKeyChange(record)
    return recoveryKey
  }

  private async commitKeyChange(record: VaultKeyRecord) {
    const base = this.record!.key_version
    const res = await this.engine.vaultKey({ op: 'update', record, base_version: base })
    if (res.status !== 'ok') {
      if (res.record) {
        await setMeta(this.requireDb(), VAULT_KEY_META, res.record)
        this.record = res.record
      }
      throw new Error('Another device changed the vault at the same time. Nothing was changed here. Please try again.')
    }
    await setMeta(this.requireDb(), VAULT_KEY_META, record)
    this.record = record
  }

  /** For someone who has lost BOTH the passphrase and the recovery key. Destroys every vault item, here and in the cloud. */
  async reset(newPassphrase: string): Promise<VaultSetup> {
    if (!this.record) throw new Error('There is no vault on this device yet.')
    if (newPassphrase.length < MIN_PASSPHRASE_LENGTH) throw new Error(`Please choose a passphrase of at least ${MIN_PASSPHRASE_LENGTH} characters.`)
    const replaces = this.record.key_id
    const created = await createVault(this.uid, newPassphrase)
    return {
      recoveryKey: created.recoveryKey,
      commit: async () => {
        const res = await this.engine.vaultKey({ op: 'reset', record: created.record, replaces_key_id: replaces })
        if (res.status !== 'ok') throw new Error('The vault changed on another device while you were resetting it. Nothing was deleted. Please start again.')
        this.dropKey()
        await purgeVaultData(this.requireDb())
        await setMeta(this.requireDb(), VAULT_KEY_META, created.record)
        await setMeta(this.requireDb(), DEVICE_META, null)
        this.record = created.record
        this.key = created.key
        this.set({ status: 'unlocked', notes: [], deviceUnlock: (await deviceUnlockSupported()) ? 'off' : 'unsupported', message: null })
        this.touch()
        this.channel?.postMessage('changed')
      },
    }
  }

  // ----- items -----

  private contextFor(id: string, key_id: string) {
    return { owner: this.uid, id, kind: 'note', key_id }
  }

  private async decryptAll() {
    if (!this.key || !this.record) return
    const key = this.key
    const record = this.record
    const stored = await getAllRecords<LocalVaultItem>(this.requireDb(), 'vault_items')
    const notes: VaultNote[] = []
    for (const item of stored) {
      if (item.deleted_at) continue
      if (item.key_id !== record.key_id) continue
      try {
        const content = await decryptItem<Content>(key, this.contextFor(item.id, item.key_id), { iv: item.iv, ct: item.ct })
        notes.push({ id: item.id, title: content.title, text: content.text, created_at: item.created_at, updated_at: item.updated_at })
        if (!this.drafts.has(item.id)) this.baseCt.set(item.id, item.ct)
      } catch {
        notes.push({ id: item.id, title: 'Unreadable item', text: '', created_at: item.created_at, updated_at: item.updated_at, unreadable: true })
      }
    }
    if (this.key !== key) return // locked while decrypting: show nothing
    // Keep text the person is typing right now, which is newer than what is stored.
    const merged = notes.map((n) => {
      const draft = this.drafts.get(n.id)
      return draft ? { ...n, ...draft } : n
    })
    this.set({ notes: merged.sort((a, b) => b.updated_at.localeCompare(a.updated_at)) })
  }

  private enqueue<T>(job: () => Promise<T>): Promise<T> {
    const run = this.chain.then(job, job)
    this.chain = run.catch(() => undefined)
    return run
  }

  private requireKey(): { key: CryptoKey; record: VaultKeyRecord } {
    if (!this.key || !this.record) throw new Error('The vault is locked.')
    return { key: this.key, record: this.record }
  }

  async create(): Promise<VaultNote> {
    return this.enqueue(async () => {
      const { key, record } = this.requireKey()
      const id = crypto.randomUUID()
      const stamp = now()
      const sealed = await encryptItem(key, this.contextFor(id, record.key_id), { title: '', text: '' } satisfies Content)
      const item: LocalVaultItem = { id, owner_id: this.uid, key_id: record.key_id, kind: 'note', created_at: stamp, updated_at: stamp, deleted_at: null, ...sealed, synced_version: 0 }
      await putRecord(this.requireDb(), 'vault_items', item)
      this.baseCt.set(id, sealed.ct)
      const note: VaultNote = { id, title: '', text: '', created_at: stamp, updated_at: stamp }
      this.set({ notes: [note, ...this.snapshot.notes] })
      this.wrote()
      return note
    })
  }

  /** Update what is on screen now, and save an encrypted copy shortly after the person pauses. */
  edit(id: string, content: Partial<Content>) {
    if (!this.key) return
    const current = this.snapshot.notes.find((n) => n.id === id)
    if (!current || current.unreadable) return
    const next: Content = { title: content.title ?? this.drafts.get(id)?.title ?? current.title, text: content.text ?? this.drafts.get(id)?.text ?? current.text }
    this.drafts.set(id, next)
    this.set({ notes: this.snapshot.notes.map((n) => (n.id === id ? { ...n, ...next, updated_at: now() } : n)) })
    this.touch()
    const existing = this.saveTimers.get(id)
    if (existing) clearTimeout(existing)
    const since = this.dirtySince.get(id) ?? this.now()
    this.dirtySince.set(id, since)
    const delay = Math.max(0, Math.min(SAVE_DELAY_MS, since + SAVE_MAX_WAIT_MS - this.now()))
    this.saveTimers.set(id, setTimeout(() => void this.saveDraft(id).catch(() => undefined), delay))
  }

  private saveDraft(id: string): Promise<void> {
    this.saveTimers.delete(id)
    this.dirtySince.delete(id)
    const draft = this.drafts.get(id)
    const key = this.key
    const record = this.record
    // Never write without a key, and never fall back to storing plaintext.
    if (!draft || !key || !record) return Promise.resolve()
    this.saving.add(id)
    return this.enqueue(async () => {
      try {
        const sealed = await encryptItem(key, this.contextFor(id, record.key_id), draft)
        const stamp = now()
        const base = this.baseCt.get(id)
        let diverged = false
        const written = await modifyRecord<LocalVaultItem>(this.requireDb(), 'vault_items', id, (current) => {
          if (!current || current.deleted_at || current.key_id !== record.key_id) return null
          // Another device's version was adopted while this was being typed. Do not write over it.
          if (base !== undefined && current.ct !== base) {
            diverged = true
            return null
          }
          return { ...current, ...sealed, updated_at: stamp }
        })
        if (written) {
          this.baseCt.set(id, written.ct)
          if (this.drafts.get(id) === draft) this.drafts.delete(id)
          this.wrote()
        } else if (diverged && this.drafts.get(id) === draft) {
          // Keep both: the other device's text stays on the note, and what was typed here becomes its own note.
          const copyId = crypto.randomUUID()
          const copySealed = await encryptItem(key, this.contextFor(copyId, record.key_id), { title: `${draft.title.trim() || 'Untitled'} (Conflicted copy)`, text: draft.text } satisfies Content)
          await putRecord<LocalVaultItem>(this.requireDb(), 'vault_items', { id: copyId, owner_id: this.uid, key_id: record.key_id, kind: 'note', created_at: stamp, updated_at: stamp, deleted_at: null, ...copySealed, synced_version: 0 })
          this.drafts.delete(id)
          this.wrote()
          await this.decryptAll()
        }
      } finally {
        this.saving.delete(id)
      }
    })
  }

  /** Encrypt and store every pending edit now. Used before locking and before leaving. */
  async flush() {
    for (const [id, timer] of this.saveTimers) {
      clearTimeout(timer)
      this.saveTimers.delete(id)
    }
    await Promise.all([...this.drafts.keys()].map((id) => this.saveDraft(id)))
    await this.chain
  }

  /** Remove an item. What the cloud keeps afterwards is an encryption of nothing, not the old text. */
  async remove(id: string) {
    return this.enqueue(async () => {
      const { key, record } = this.requireKey()
      this.drafts.delete(id)
      const timer = this.saveTimers.get(id)
      if (timer) clearTimeout(timer)
      this.saveTimers.delete(id)
      const sealed = await encryptItem(key, this.contextFor(id, record.key_id), { title: '', text: '' } satisfies Content)
      const stamp = now()
      await modifyRecord<LocalVaultItem>(this.requireDb(), 'vault_items', id, (current) => (current ? { ...current, ...sealed, deleted_at: stamp, updated_at: stamp } : null))
      this.set({ notes: this.snapshot.notes.filter((n) => n.id !== id) })
      this.wrote()
    })
  }

  /** A new note nobody typed into is not worth keeping. */
  async discardIfBlank(id: string) {
    const note = this.snapshot.notes.find((n) => n.id === id)
    if (!note || note.title.trim() || note.text.trim()) return
    await this.flush()
    const deleted = await deleteRecordIf<LocalVaultItem>(this.requireDb(), 'vault_items', id, (current) => current.synced_version === 0)
    // Already uploaded: delete it properly, or it would come back on the next unlock.
    if (!deleted && this.key) await this.remove(id)
    this.set({ notes: this.snapshot.notes.filter((n) => n.id !== id) })
  }

  /** A copy parked while the vault was locked becomes an ordinary note now that its key is available. */
  private async resolveConflicts() {
    const { key, record } = this.requireKey()
    const db = this.requireDb()
    const parked = await getAllRecords<LocalVaultConflict>(db, 'vault_conflicts')
    for (const copy of parked) {
      if (copy.key_id !== record.key_id) {
        await this.dropConflict(copy.id)
        continue
      }
      try {
        // It was sealed under its ORIGINAL id, so it must be opened under that id and then sealed again under a new one.
        const content = await decryptItem<Content>(key, this.contextFor(copy.original_id, copy.key_id), { iv: copy.iv, ct: copy.ct })
        const id = crypto.randomUUID()
        const stamp = now()
        const sealed = await encryptItem(key, this.contextFor(id, record.key_id), { title: `${content.title.trim() || 'Untitled'} (Conflicted copy)`, text: content.text } satisfies Content)
        await putRecord<LocalVaultItem>(db, 'vault_items', { id, owner_id: this.uid, key_id: record.key_id, kind: 'note', created_at: stamp, updated_at: stamp, deleted_at: null, ...sealed, synced_version: 0 })
        await this.dropConflict(copy.id)
        this.wrote()
      } catch {
        // Leave it parked: it may need a different key, and it is still safely encrypted.
      }
    }
    await this.countParked()
  }

  private async countParked() {
    const parked = (await getAllRecords<LocalVaultConflict>(this.requireDb(), 'vault_conflicts')).length
    if (parked !== this.snapshot.parked) this.set({ parked })
  }

  private async dropConflict(id: string) {
    const db = this.requireDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('vault_conflicts', 'readwrite')
      tx.objectStore('vault_conflicts').delete(id)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
  }

  private wrote() {
    this.channel?.postMessage('changed')
    this.onLocalWrite?.()
  }

  /** Encrypted data only, for backups. */
  async exportEncrypted() {
    const db = this.requireDb()
    const items = (await getAllRecords<LocalVaultItem>(db, 'vault_items')).filter((i) => !i.deleted_at)
    return { key: await this.readRecord(), items: items.map(({ owner_id: _o, ...rest }) => rest) }
  }

  // ----- automatic locking -----

  setAutoLock(minutes: number) {
    try {
      localStorage.setItem(AUTO_LOCK_KEY, String(minutes))
    } catch {
      /* ignore */
    }
    this.set({ autoLockMinutes: minutes })
  }

  /** Any activity in the vault counts. */
  touch = () => {
    this.lastActivity = this.now()
  }

  /** Called on a timer, and directly by tests. */
  checkIdle() {
    if (this.key && this.now() - this.lastActivity >= this.snapshot.autoLockMinutes * 60_000) return this.lock('The vault locked after a period of inactivity.')
    return Promise.resolve()
  }

  pageHidden() {
    this.hiddenAt = this.now()
    // A hidden tab can be closed or killed at any moment, so save (encrypted) what was typed.
    void this.flush().catch(() => undefined)
  }

  /**
   * Timers are throttled on phones and stop entirely while a tab is hidden, so the time away is measured
   * with the clock when the tab comes back, not by counting ticks.
   */
  pageVisible() {
    const away = this.hiddenAt === null ? 0 : this.now() - this.hiddenAt
    this.hiddenAt = null
    if (this.key && away >= this.snapshot.autoLockMinutes * 60_000) return this.lock('The vault locked while you were away.')
    return Promise.resolve()
  }

  private watchActivity() {
    if (typeof document === 'undefined') return
    const onVisibility = () => (document.visibilityState === 'hidden' ? this.pageHidden() : void this.pageVisible())
    document.addEventListener('visibilitychange', onVisibility)
    const onPageHide = () => void this.flush().catch(() => undefined)
    window.addEventListener('pagehide', onPageHide)
    this.cleanup.push(() => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', onPageHide)
    })
    this.idleTimer = setInterval(() => void this.checkIdle(), 5000)
  }
}
