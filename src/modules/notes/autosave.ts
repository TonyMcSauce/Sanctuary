import type { DocJSON } from './types'
import type { NotesStore, SaveResult } from './store'

/**
 * Debounced, flush-able saving for ONE note. The note id is fixed when the saver is
 * created, so a late timer can never write one note's text into another note.
 * Saves are chained so each one uses the edit id returned by the one before it.
 */
export class NoteSaver {
  private timer: ReturnType<typeof setTimeout> | null = null
  private dirty = false
  private chain: Promise<unknown> = Promise.resolve()
  private latest: { title: string; content: DocJSON | null } | null = null

  constructor(
    private readonly store: NotesStore,
    readonly noteId: string,
    private editId: string,
    private readonly onResult: (result: SaveResult) => void,
    private readonly delay = 700,
  ) {}

  /** Record the newest content and (re)start the debounce. */
  update(title: string, content: DocJSON | null) {
    this.latest = { title, content }
    this.dirty = true
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.flush(), this.delay)
  }

  get hasPending() {
    return this.dirty
  }

  /** Write any unsaved edit now. Resolves when it is on disk. */
  flush(): Promise<void> {
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
    if (this.dirty && this.latest) {
      const snapshot = this.latest
      this.dirty = false
      this.chain = this.chain.then(async () => {
        const result = await this.store.saveContent(this.noteId, snapshot, this.editId)
        if (result.status === 'saved') this.editId = result.note.edit_id
        this.onResult(result)
      })
    }
    return this.chain.then(() => undefined, () => undefined)
  }
}
