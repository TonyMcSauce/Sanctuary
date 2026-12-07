/**
 * Device unlock through WebAuthn with the PRF extension: the browser asks the device for its own
 * verification (fingerprint, face or screen lock) and returns a secret only that authenticator can produce.
 * Support differs between browsers and devices, so everything here is optional and checked first.
 */

const b64 = (bytes: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(bytes instanceof Uint8Array ? bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) : bytes)))
const unb64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0))
const fresh = (n: number) => crypto.getRandomValues(new Uint8Array(new ArrayBuffer(n)))

export async function deviceUnlockSupported(): Promise<boolean> {
  try {
    if (typeof PublicKeyCredential === 'undefined' || !navigator.credentials) return false
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()
  } catch {
    return false
  }
}

export class DeviceUnlockError extends Error {
  constructor(readonly reason: 'unsupported' | 'cancelled' | 'failed', message: string) {
    super(message)
  }
}

const wrapError = (error: unknown): DeviceUnlockError => {
  if (error instanceof DeviceUnlockError) return error
  if (error instanceof DOMException && (error.name === 'NotAllowedError' || error.name === 'AbortError')) return new DeviceUnlockError('cancelled', 'Device unlock was cancelled.')
  return new DeviceUnlockError('failed', 'Device unlock did not work on this browser or device.')
}

async function secretFor(credentialId: Uint8Array<ArrayBuffer>, salt: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const assertion = (await navigator.credentials.get({
    publicKey: { challenge: fresh(32), allowCredentials: [{ type: 'public-key', id: credentialId }], userVerification: 'required', timeout: 60_000, extensions: { prf: { eval: { first: salt } } } as AuthenticationExtensionsClientInputs },
  })) as PublicKeyCredential | null
  const first = (assertion?.getClientExtensionResults() as { prf?: { results?: { first?: ArrayBuffer } } } | undefined)?.prf?.results?.first
  if (!first) throw new DeviceUnlockError('unsupported', 'This device did not provide the secret needed for device unlock.')
  return new Uint8Array(first.slice(0))
}

/** Register this device and read its secret once. Returns what must be remembered to read it again. */
export async function enrollDevice(accountLabel: string): Promise<{ credentialId: string; salt: string; secret: Uint8Array<ArrayBuffer> }> {
  try {
    if (!(await deviceUnlockSupported())) throw new DeviceUnlockError('unsupported', 'This browser or device does not support unlocking with its own security.')
    const created = (await navigator.credentials.create({
      publicKey: {
        rp: { name: 'Sanctuary' },
        user: { id: fresh(16), name: accountLabel || 'Sanctuary vault', displayName: 'Sanctuary vault' },
        challenge: fresh(32),
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
        authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'preferred' },
        timeout: 60_000,
        extensions: { prf: {} } as AuthenticationExtensionsClientInputs,
      },
    })) as PublicKeyCredential | null
    if (!created) throw new DeviceUnlockError('cancelled', 'Device unlock was cancelled.')
    if (!(created.getClientExtensionResults() as { prf?: { enabled?: boolean } }).prf?.enabled) throw new DeviceUnlockError('unsupported', 'This device cannot be used to unlock the vault.')
    const salt = fresh(32)
    const secret = await secretFor(new Uint8Array(created.rawId.slice(0)), salt)
    return { credentialId: b64(created.rawId), salt: b64(salt), secret }
  } catch (error) {
    throw wrapError(error)
  }
}

export async function readDeviceSecret(credentialId: string, salt: string): Promise<Uint8Array<ArrayBuffer>> {
  try {
    return await secretFor(unb64(credentialId) as Uint8Array<ArrayBuffer>, unb64(salt) as Uint8Array<ArrayBuffer>)
  } catch (error) {
    throw wrapError(error)
  }
}
