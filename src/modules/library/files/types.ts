import type { FileFields, FileWire } from '@/services/sync/protocol'

export interface LibraryFile extends FileWire {
  owner_id: string
  /** The field values the cloud last confirmed. Only fields that differ from this are uploaded. Local only. */
  synced_fields?: FileFields
}

/** The bytes of a file kept on this device: waiting to upload, or kept after a download. Never synced as a record. */
export interface FileBlob {
  id: string
  owner_id: string
  bytes: ArrayBuffer
  type: string
  /** True once the cloud has the bytes. A copy kept after a download starts out true. */
  uploaded: boolean
}
