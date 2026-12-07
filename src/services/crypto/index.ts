/**
 * Vault encryption. Implemented in Milestone 5.
 * Plan: AES-256-GCM through the Web Crypto API, keys derived from the vault
 * passphrase with a memory-hard KDF (Argon2id, or PBKDF2 with a high
 * iteration count), a random recovery key, and optional WebAuthn unlocking
 * of a locally stored wrapped key. Nothing here is usable yet.
 */
export {}
