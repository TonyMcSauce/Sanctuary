/**
 * Vault cryptography. Everything here runs on the device through the Web Crypto API.
 *
 * Key hierarchy
 *   vault key (random 256 bit AES-GCM key, never leaves the device unwrapped)
 *     wrapped by a key derived from the vault passphrase (PBKDF2-SHA256)
 *     wrapped by a key derived from the recovery key (HKDF-SHA256)
 *   Items are encrypted with the vault key. Only the wrapped copies are ever stored or synced.
 *
 * Every ciphertext is bound to its context through AES-GCM additional authenticated data, so a
 * ciphertext cannot be moved to another item, another account, or another key generation.
 */

import type { Sealed, VaultKeyRecord, WrapKdf } from './types'
import { VAULT_FORMAT } from './types'

export type { Sealed, VaultKeyRecord, WrapKdf } from './types'

const FORMAT = VAULT_FORMAT
export const KDF_ITERATIONS = 600_000
/** A record asking for fewer iterations than this is treated as tampered with. */
import { MIN_KDF_ITERATIONS_WIRE } from './limits'
export const MIN_KDF_ITERATIONS = MIN_KDF_ITERATIONS_WIRE
const encoder = new TextEncoder()
const decoder = new TextDecoder()

export class VaultCryptoError extends Error {
  constructor(readonly reason: 'wrong-secret' | 'tampered' | 'weak-kdf' | 'bad-recovery-key', message: string) {
    super(message)
  }
}

/* ---------------------------------- encoding ---------------------------------- */

export function toB64(bytes: Uint8Array): string {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s)
}
export function fromB64(text: string): Uint8Array<ArrayBuffer> {
  const s = atob(text)
  const out = new Uint8Array(new ArrayBuffer(s.length))
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i)
  return out
}
const random = (n: number): Uint8Array<ArrayBuffer> => crypto.getRandomValues(new Uint8Array(new ArrayBuffer(n)))

/* ------------------------------ recovery key text ------------------------------ */

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ' // Crockford base32: no I, L, O or U
const RECOVERY_BYTES = 20 // 160 bits, 32 characters

export function encodeRecoveryKey(bytes: Uint8Array): string {
  let bits = 0
  let acc = 0
  let out = ''
  for (const b of bytes) {
    acc = (acc << 8) | b
    bits += 8
    while (bits >= 5) {
      out += ALPHABET[(acc >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  if (bits > 0) out += ALPHABET[(acc << (5 - bits)) & 31]
  return out.match(/.{1,4}/g)!.join('-')
}

export function decodeRecoveryKey(text: string): Uint8Array<ArrayBuffer> {
  const clean = text.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1')
  if (clean.length !== Math.ceil((RECOVERY_BYTES * 8) / 5)) throw new VaultCryptoError('bad-recovery-key', 'That recovery key is the wrong length.')
  let bits = 0
  let acc = 0
  const out: number[] = []
  for (const ch of clean) {
    const v = ALPHABET.indexOf(ch)
    if (v < 0) throw new VaultCryptoError('bad-recovery-key', 'That recovery key contains a character it should not.')
    acc = (acc << 5) | v
    bits += 5
    if (bits >= 8) {
      out.push((acc >>> (bits - 8)) & 255)
      bits -= 8
    }
  }
  return new Uint8Array(out.slice(0, RECOVERY_BYTES))
}

/* ------------------------------------ keys ------------------------------------ */

async function passphraseKek(passphrase: string, kdf: WrapKdf): Promise<CryptoKey> {
  if (kdf.iterations < MIN_KDF_ITERATIONS) throw new VaultCryptoError('weak-kdf', 'This vault record asks for weaker protection than Sanctuary allows, so it was not used.')
  const base = await crypto.subtle.importKey('raw', encoder.encode(passphrase.normalize('NFKC')), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: fromB64(kdf.salt), iterations: kdf.iterations },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

async function recoveryKek(recoveryBytes: Uint8Array<ArrayBuffer>, kdf: WrapKdf): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', recoveryBytes, 'HKDF', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: fromB64(kdf.salt), info: encoder.encode('sanctuary vault recovery') },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

/** Context that a wrapped key is bound to. Wrong purpose, account, key generation or KDF settings all fail. */
const wrapAad = (purpose: 'passphrase' | 'recovery', owner: string, keyId: string, kdf: WrapKdf) =>
  encoder.encode(JSON.stringify([FORMAT, 'wrap', purpose, owner, keyId, kdf.alg, kdf.iterations, kdf.salt]))

async function seal(key: CryptoKey, plain: Uint8Array<ArrayBuffer>, aad: Uint8Array<ArrayBuffer>): Promise<Sealed> {
  const iv = random(12)
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad }, key, plain))
  return { iv: toB64(iv), ct: toB64(ct) }
}

async function open(key: CryptoKey, sealed: Sealed, aad: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  try {
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(sealed.iv), additionalData: aad }, key, fromB64(sealed.ct)))
  } catch {
    throw new VaultCryptoError('wrong-secret', 'That did not unlock the vault.')
  }
}

const importVaultKey = (raw: Uint8Array<ArrayBuffer>) => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt'])

/* ------------------------------ create, unlock, change ------------------------------ */

export interface CreatedVault {
  record: VaultKeyRecord
  /** Shown to the person once. Never stored. */
  recoveryKey: string
  key: CryptoKey
}

export async function createVault(owner: string, passphrase: string, iterations = KDF_ITERATIONS): Promise<CreatedVault> {
  const raw = random(32)
  const keyId = crypto.randomUUID()
  const recoveryBytes = random(RECOVERY_BYTES)
  const passKdf: WrapKdf = { alg: 'PBKDF2-SHA256', iterations, salt: toB64(random(16)) }
  const recKdf: WrapKdf = { alg: 'HKDF-SHA256', iterations: 0, salt: toB64(random(16)) }
  const pass = await seal(await passphraseKek(passphrase, passKdf), raw, wrapAad('passphrase', owner, keyId, passKdf))
  const recovery = await seal(await recoveryKek(recoveryBytes, recKdf), raw, wrapAad('recovery', owner, keyId, recKdf))
  const key = await importVaultKey(raw)
  raw.fill(0)
  const record: VaultKeyRecord = { v: FORMAT, key_id: keyId, key_version: 1, pass: { ...pass, kdf: passKdf }, recovery: { ...recovery, kdf: recKdf }, updated_at: new Date().toISOString() }
  const text = encodeRecoveryKey(recoveryBytes)
  recoveryBytes.fill(0)
  return { record, recoveryKey: text, key }
}

async function unwrapRaw(owner: string, record: VaultKeyRecord, via: { passphrase: string } | { recoveryKey: string }): Promise<Uint8Array<ArrayBuffer>> {
  if (record.v !== FORMAT) throw new VaultCryptoError('tampered', 'This vault was made by a newer version of Sanctuary. Please update the app.')
  if ('passphrase' in via) return open(await passphraseKek(via.passphrase, record.pass.kdf), record.pass, wrapAad('passphrase', owner, record.key_id, record.pass.kdf))
  const bytes = decodeRecoveryKey(via.recoveryKey)
  const raw = await open(await recoveryKek(bytes, record.recovery.kdf), record.recovery, wrapAad('recovery', owner, record.key_id, record.recovery.kdf))
  bytes.fill(0)
  return raw
}

/** Unlock and return a key that cannot be exported again. */
export async function unlockVault(owner: string, record: VaultKeyRecord, via: { passphrase: string } | { recoveryKey: string }): Promise<CryptoKey> {
  const raw = await unwrapRaw(owner, record, via)
  const key = await importVaultKey(raw)
  raw.fill(0)
  return key
}

/**
 * Set a new passphrase. The vault key stays the same so every item stays readable.
 * Needs the current secret again: the everyday key is not exportable, so it is unwrapped afresh here.
 */
export async function changePassphrase(owner: string, record: VaultKeyRecord, via: { passphrase: string } | { recoveryKey: string }, newPassphrase: string, iterations = KDF_ITERATIONS): Promise<VaultKeyRecord> {
  const raw = await unwrapRaw(owner, record, via)
  const kdf: WrapKdf = { alg: 'PBKDF2-SHA256', iterations, salt: toB64(random(16)) }
  const pass = await seal(await passphraseKek(newPassphrase, kdf), raw, wrapAad('passphrase', owner, record.key_id, kdf))
  raw.fill(0)
  return { ...record, pass: { ...pass, kdf }, key_version: record.key_version + 1, updated_at: new Date().toISOString() }
}

/** Replace the recovery key, for example after the old one was seen by someone else. */
export async function regenerateRecovery(owner: string, record: VaultKeyRecord, passphrase: string): Promise<{ record: VaultKeyRecord; recoveryKey: string }> {
  const raw = await unwrapRaw(owner, record, { passphrase })
  const bytes = random(RECOVERY_BYTES)
  const kdf: WrapKdf = { alg: 'HKDF-SHA256', iterations: 0, salt: toB64(random(16)) }
  const recovery = await seal(await recoveryKek(bytes, kdf), raw, wrapAad('recovery', owner, record.key_id, kdf))
  raw.fill(0)
  const text = encodeRecoveryKey(bytes)
  bytes.fill(0)
  return { record: { ...record, recovery: { ...recovery, kdf }, key_version: record.key_version + 1, updated_at: new Date().toISOString() }, recoveryKey: text }
}

/* ------------------------------- device (biometric) unlock ------------------------------- */

/**
 * A copy of the vault key wrapped by a secret that only this device's authenticator can produce
 * (WebAuthn PRF). It never leaves the device, and it is not synced. The passphrase always still works.
 */
export interface DeviceUnlock {
  v: 1
  key_id: string
  credential_id: string
  salt: string
  iv: string
  ct: string
}

const deviceAad = (owner: string, keyId: string, credentialId: string) => encoder.encode(JSON.stringify([FORMAT, 'device', owner, keyId, credentialId]))

async function deviceKek(secret: Uint8Array<ArrayBuffer>, salt: string): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: fromB64(salt), info: encoder.encode('sanctuary vault device') }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}

/** Needs the passphrase (or recovery key) again, because the everyday key cannot be exported. */
export async function createDeviceUnlock(owner: string, record: VaultKeyRecord, via: { passphrase: string } | { recoveryKey: string }, secret: Uint8Array<ArrayBuffer>, credentialId: string, salt: string): Promise<DeviceUnlock> {
  const raw = await unwrapRaw(owner, record, via)
  const sealed = await seal(await deviceKek(secret, salt), raw, deviceAad(owner, record.key_id, credentialId))
  raw.fill(0)
  secret.fill(0)
  return { v: 1, key_id: record.key_id, credential_id: credentialId, salt, ...sealed }
}

export async function unlockWithDevice(owner: string, record: VaultKeyRecord, blob: DeviceUnlock, secret: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  if (blob.key_id !== record.key_id) throw new VaultCryptoError('wrong-secret', 'This device unlock belongs to an older vault.')
  const raw = await open(await deviceKek(secret, blob.salt), blob, deviceAad(owner, blob.key_id, blob.credential_id))
  secret.fill(0)
  const key = await importVaultKey(raw)
  raw.fill(0)
  return key
}

/* ----------------------------------- items ----------------------------------- */

export interface ItemContext {
  owner: string
  id: string
  kind: string
  key_id: string
}
const itemAad = (c: ItemContext) => encoder.encode(JSON.stringify([FORMAT, 'item', c.owner, c.id, c.kind, c.key_id]))

export async function encryptItem(key: CryptoKey, context: ItemContext, value: unknown): Promise<Sealed> {
  return seal(key, encoder.encode(JSON.stringify(value)), itemAad(context))
}

export async function decryptItem<T>(key: CryptoKey, context: ItemContext, sealed: Sealed): Promise<T> {
  let plain: Uint8Array<ArrayBuffer>
  try {
    plain = await open(key, sealed, itemAad(context))
  } catch {
    throw new VaultCryptoError('tampered', 'This item could not be verified. It may be damaged or may belong somewhere else.')
  }
  return JSON.parse(decoder.decode(plain)) as T
}

/** A passphrase needs real length. There is no maximum, and no rules about symbols. */
export const MIN_PASSPHRASE_LENGTH = 10
