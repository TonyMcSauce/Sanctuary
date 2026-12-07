export interface StorageStatus {
  supported: boolean
  persisted: boolean
  usedBytes: number | null
  quotaBytes: number | null
}

/**
 * Ask the browser not to evict this site's data under storage pressure. Safari can also
 * clear script written data for sites that go unused for a while unless the app is
 * installed to the home screen, which is why Settings recommends installing and exporting.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) return false
    if (await navigator.storage.persisted()) return true
    return await navigator.storage.persist()
  } catch {
    return false
  }
}

export async function storageStatus(): Promise<StorageStatus> {
  if (!navigator.storage) return { supported: false, persisted: false, usedBytes: null, quotaBytes: null }
  const [persisted, estimate] = await Promise.all([
    navigator.storage.persisted?.().catch(() => false) ?? false,
    navigator.storage.estimate?.().catch(() => null) ?? null,
  ])
  return { supported: true, persisted: !!persisted, usedBytes: estimate?.usage ?? null, quotaBytes: estimate?.quota ?? null }
}
