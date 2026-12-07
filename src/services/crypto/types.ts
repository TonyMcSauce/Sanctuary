/** Shapes shared by the app and the Worker. Types only, no crypto, so the Worker can import it. */
export const VAULT_FORMAT = 1

export interface Sealed {
  iv: string
  ct: string
}

export interface WrapKdf {
  alg: 'PBKDF2-SHA256' | 'HKDF-SHA256'
  iterations: number
  salt: string
}

export interface VaultKeyRecord {
  v: 1
  /** Which vault key this is. Changes only when the vault is reset. Items carry it too. */
  key_id: string
  /** Increases on every passphrase or recovery key change, so devices can detect a stale copy. */
  key_version: number
  pass: Sealed & { kdf: WrapKdf }
  recovery: Sealed & { kdf: WrapKdf }
  updated_at: string
}

