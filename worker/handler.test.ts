import { beforeEach, describe, expect, it } from 'vitest'
import { createVerifier } from './auth'
import { handleApi } from './handler'
import { createKeys, createTestDb, note, PROJECT, task } from './test-utils'
import type { PullResponse, PushResponse, TaskFields } from '../src/services/sync/protocol'

let db: D1Database
let keys: Awaited<ReturnType<typeof createKeys>>
let verify: ReturnType<typeof createVerifier>

beforeEach(async () => {
  db = createTestDb()
  keys = await createKeys()
  verify = createVerifier(PROJECT, async () => keys.publicKey)
})

const call = (path: string, token: string | null, body?: unknown) =>
  handleApi(
    new Request(`https://x.test${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    db,
    verify,
  )
const fullMeta = (n: ReturnType<typeof note>) => ({ deleted_at: n.deleted_at, purged_at: n.purged_at, folder_id: n.folder_id, tags: n.tags, favourite: n.favourite, pinned: n.pinned })
const push = async (token: string, notes: { record: ReturnType<typeof note>; base_rev: number; meta?: Record<string, unknown> }[] = [], folders: unknown[] = []) =>
  (await (await call('/api/sync/push', token, { notes: notes.map((n) => ({ ...n, meta: n.meta ?? fullMeta(n.record) })), folders })).json()) as PushResponse
const pull = async (token: string, since = 0, limit = 100) => (await (await call(`/api/sync/pull?since=${since}&limit=${limit}`, token)).json()) as PullResponse

describe('authentication', () => {
  it('rejects missing, garbage, expired, wrong audience and wrong issuer tokens', async () => {
    expect((await call('/api/sync/pull', null)).status).toBe(401)
    expect((await call('/api/sync/pull', 'garbage')).status).toBe(401)
    expect((await call('/api/sync/pull', await keys.sign({ exp: Math.floor(Date.now() / 1000) - 60 }))).status).toBe(401)
    expect((await call('/api/sync/pull', await keys.sign({ aud: 'another-project' }))).status).toBe(401)
    expect((await call('/api/sync/pull', await keys.sign({ iss: 'https://evil.example' }))).status).toBe(401)
  })
  it('rejects a token signed with a different key', async () => {
    const other = await createKeys()
    expect((await call('/api/sync/pull', await other.sign())).status).toBe(401)
  })
  it('accepts a valid token and reports health without one', async () => {
    expect((await call('/api/sync/pull', await keys.sign())).status).toBe(200)
    expect((await call('/api/health', null)).status).toBe(200)
  })
  it('never serves HTML for unknown API paths', async () => {
    const res = await call('/api/nope', await keys.sign())
    expect(res.status).toBe(404)
    expect(res.headers.get('content-type')).toContain('application/json')
  })
})

describe('owner isolation', () => {
  it('keeps each account to its own notes and refuses to take over someone else\'s id', async () => {
    const a = await keys.sign({ sub: 'user-a' })
    const b = await keys.sign({ sub: 'user-b' })
    await push(a, [{ record: note({ id: 'shared-id', title: 'A secret' }), base_rev: 0 }])
    expect((await pull(b)).notes).toEqual([])
    const attempt = await push(b, [{ record: note({ id: 'shared-id', title: 'B overwrites', content_rev: 9 }), base_rev: 0 }])
    expect(attempt.notes[0]).toMatchObject({ status: 'rejected', reason: 'forbidden' })
    expect((await pull(a)).notes[0].title).toBe('A secret')
  })
  it('ignores an owner id smuggled into the body', async () => {
    const a = await keys.sign({ sub: 'user-a' })
    const res = await call('/api/sync/push', a, { notes: [{ record: { ...note({ id: 'n1' }), owner_id: 'user-b' }, base_rev: 0, meta: {} }], folders: [] })
    expect(res.status).toBe(200)
    expect((await pull(await keys.sign({ sub: 'user-b' }))).notes).toEqual([])
    expect((await pull(a)).notes).toHaveLength(1)
  })
})

const pushTasks = async (token: string, tasks: { record: ReturnType<typeof task>; fields?: Partial<TaskFields> }[]) =>
  (await (await call('/api/sync/push', token, { notes: [], folders: [], tasks: tasks.map((t) => ({ record: t.record, fields: t.fields ?? {} })) })).json()) as PushResponse

describe('tasks', () => {
  it('stores a task and returns it from pull', async () => {
    const t = await keys.sign()
    const res = await pushTasks(t, [{ record: task({ id: 't1', title: 'Buy milk', due_date: '2026-03-05', subtasks: [{ id: 's1', title: 'Oat', done: false }] }) }])
    expect(res.tasks[0].status).toBe('ok')
    expect((await pull(t)).tasks[0]).toMatchObject({ title: 'Buy milk', due_date: '2026-03-05', subtasks: [{ id: 's1', title: 'Oat', done: false }] })
  })

  it('completing on one device and renaming on another both survive', async () => {
    const t = await keys.sign()
    await pushTasks(t, [{ record: task({ id: 't1', title: 'Old name' }) }])
    await pushTasks(t, [{ record: task({ id: 't1' }), fields: { completed_at: '2026-03-01T10:00:00.000Z' } }])
    const res = await pushTasks(t, [{ record: task({ id: 't1' }), fields: { title: 'New name' } }])
    expect(res.tasks[0].record).toMatchObject({ title: 'New name', completed_at: '2026-03-01T10:00:00.000Z' })
  })

  it('keeps tasks private to their owner and refuses id takeover', async () => {
    const a = await keys.sign({ sub: 'user-a' })
    const b = await keys.sign({ sub: 'user-b' })
    await pushTasks(a, [{ record: task({ id: 't1', title: 'Mine' }) }])
    expect((await pull(b)).tasks).toEqual([])
    const res = await pushTasks(b, [{ record: task({ id: 't1', title: 'Stolen' }), fields: { title: 'Stolen' } }])
    expect(res.tasks[0]).toMatchObject({ status: 'rejected', reason: 'forbidden' })
    expect((await pull(a)).tasks[0].title).toBe('Mine')
  })

  it('rejects bad dates, priorities and unknown fields', async () => {
    const t = await keys.sign()
    const res = await pushTasks(t, [
      { record: task({ id: 'a', due_date: 'tomorrow' }) },
      { record: task({ id: 'b', priority: 9 }) },
      { record: task({ id: 'c' }), fields: { owner_id: 'x' } as never },
      { record: task({ id: 'd' }) },
    ])
    expect(res.tasks.map((r) => r.status)).toEqual(['rejected', 'rejected', 'rejected', 'ok'])
  })

  it('pages through notes, folders and tasks together', async () => {
    const t = await keys.sign()
    const folder = { id: 'f1', version: 1, created_at: 'x', updated_at: 'x', deleted_at: null, name: 'F', parent_id: null }
    await push(t, [{ record: note({ id: 'n1' }), base_rev: 0 }], [{ record: folder }])
    await pushTasks(t, [{ record: task({ id: 't1' }) }, { record: task({ id: 't2' }) }])
    let cursor = 0
    const seen: string[] = []
    for (let i = 0; i < 10; i++) {
      const page = await pull(t, cursor, 2)
      seen.push(...page.notes.map((n) => n.id), ...page.folders.map((f) => f.id), ...page.tasks.map((x) => x.id))
      cursor = page.cursor
      if (!page.more) break
    }
    expect(seen.sort()).toEqual(['f1', 'n1', 't1', 't2'])
  })
})

describe('journal entries', () => {
  it('stores kind, date and mood, and never lets an update change the kind', async () => {
    const t = await keys.sign()
    await push(t, [{ record: note({ id: 'j', kind: 'journal', entry_date: '2026-03-05', mood: 'good' }), base_rev: 0 }])
    const res = await push(t, [{ record: note({ id: 'j', kind: 'note', content_rev: 1 }), base_rev: 1, meta: { mood: 'rough' } }])
    expect(res.notes[0].record).toMatchObject({ kind: 'journal', entry_date: '2026-03-05', mood: 'rough' })
  })

  it('treats a note from an older app version (no kind) as a plain note', async () => {
    const t = await keys.sign()
    const { kind: _k, entry_date: _e, mood: _m, ...old } = note({ id: 'old' })
    const res = await call('/api/sync/push', t, { notes: [{ record: old, base_rev: 0, meta: {} }], folders: [] })
    expect(res.status).toBe(200)
    expect((await pull(t)).notes[0]).toMatchObject({ kind: 'note', entry_date: null, mood: null })
  })
})

describe('sync rules', () => {
  it('stores a new note and returns it from pull with a rising seq', async () => {
    const t = await keys.sign()
    await push(t, [{ record: note({ id: 'n1' }), base_rev: 0 }, { record: note({ id: 'n2' }), base_rev: 0 }])
    const got = await pull(t)
    expect(got.notes.map((n) => n.id)).toEqual(['n1', 'n2'])
    expect(got.notes[0].seq).toBeLessThan(got.notes[1].seq)
    expect((await pull(t, got.cursor)).notes).toEqual([])
  })

  it('paginates pulls across notes and folders', async () => {
    const t = await keys.sign()
    const folder = { id: 'f1', version: 1, created_at: 'x', updated_at: 'x', deleted_at: null, name: 'F', parent_id: null }
    await push(t, [{ record: note({ id: 'n1' }), base_rev: 0 }, { record: note({ id: 'n2' }), base_rev: 0 }], [{ record: folder }])
    const first = await pull(t, 0, 2)
    expect(first.more).toBe(true)
    const second = await pull(t, first.cursor, 2)
    expect(second.more).toBe(false)
    expect(first.notes.length + first.folders.length + second.notes.length + second.folders.length).toBe(3)
  })

  it('accepts a content edit built on the latest revision', async () => {
    const t = await keys.sign()
    await push(t, [{ record: note({ id: 'n', content_rev: 1 }), base_rev: 0 }])
    const res = await push(t, [{ record: note({ id: 'n', content_rev: 3, title: 'Edited twice' }), base_rev: 1 }])
    expect(res.notes[0].status).toBe('ok')
    expect(res.notes[0].record).toMatchObject({ title: 'Edited twice', content_rev: 3 })
  })

  it('flags a content conflict, keeps the cloud text, and still applies metadata', async () => {
    const t = await keys.sign()
    await push(t, [{ record: note({ id: 'n', content_rev: 1, title: 'Base' }), base_rev: 0 }])
    await push(t, [{ record: note({ id: 'n', content_rev: 2, title: 'Device one' }), base_rev: 1 }])
    const res = await push(t, [{ record: note({ id: 'n', content_rev: 2, title: 'Device two', favourite: true }), base_rev: 1 }])
    expect(res.notes[0].status).toBe('conflict')
    expect(res.notes[0].record).toMatchObject({ title: 'Device one', favourite: true, content_rev: 2 })
  })

  it('does not call a metadata-only change a conflict, even if the text moved on elsewhere', async () => {
    const t = await keys.sign()
    await push(t, [{ record: note({ id: 'n', content_rev: 1, title: 'Base' }), base_rev: 0 }])
    await push(t, [{ record: note({ id: 'n', content_rev: 2, title: 'Edited elsewhere' }), base_rev: 1 }])
    const res = await push(t, [{ record: note({ id: 'n', content_rev: 1, title: 'Base', pinned: true }), base_rev: 1, meta: { pinned: true } }])
    expect(res.notes[0].status).toBe('ok')
    expect(res.notes[0].record).toMatchObject({ title: 'Edited elsewhere', pinned: true })
  })

  it('keeps a deleted note deleted and shows the deletion to other devices', async () => {
    const t = await keys.sign()
    await push(t, [{ record: note({ id: 'n' }), base_rev: 0 }])
    await push(t, [{ record: note({ id: 'n', content_rev: 2, title: '', content: null, plain_text: '', purged_at: '2026-02-01T00:00:00.000Z', deleted_at: '2026-02-01T00:00:00.000Z' }), base_rev: 1 }])
    const res = await push(t, [{ record: note({ id: 'n', content_rev: 5, title: 'Zombie' }), base_rev: 1 }])
    expect(res.notes[0].status).toBe('conflict')
    expect(res.notes[0].record?.purged_at).not.toBeNull()
    expect((await pull(t)).notes[0].purged_at).not.toBeNull()
  })

  it('only applies the organising fields a device actually changed', async () => {
    const t = await keys.sign()
    await push(t, [{ record: note({ id: 'n', favourite: true, tags: ['a'] }), base_rev: 0 }])
    // another device edits text only, with stale favourite and tags in its snapshot
    const res = await push(t, [{ record: note({ id: 'n', content_rev: 2, title: 'New text', favourite: false, tags: [] }), base_rev: 1, meta: {} }])
    expect(res.notes[0].record).toMatchObject({ title: 'New text', favourite: true, tags: ['a'] })
  })

  it('rejects an unknown meta field', async () => {
    const t = await keys.sign()
    const res = await push(t, [{ record: note({ id: 'n' }), base_rev: 0, meta: { owner_id: 'user-b' } }])
    expect(res.notes[0].status).toBe('rejected')
  })

  it('rejects malformed and oversized records without storing them', async () => {
    const t = await keys.sign()
    const huge = note({ id: 'big', content: { type: 'doc', content: [{ type: 'text', text: 'x'.repeat(950_000) }] } })
    const res = await push(t, [{ record: huge, base_rev: 0 }, { record: { ...note({ id: 'bad id!' }) }, base_rev: 0 }, { record: note({ id: 'ok' }), base_rev: 0 }])
    expect(res.notes.map((r) => r.status)).toEqual(['rejected', 'rejected', 'ok'])
    expect((await pull(t)).notes.map((n) => n.id)).toEqual(['ok'])
  })
})
