import { EditorContent, useEditor, useEditorState } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { Placeholder } from '@tiptap/extension-placeholder'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { cn } from '@/ui'
import { NoteSaver } from './autosave'
import { isBlank } from './model'
import type { NotesStore, SaveResult } from './store'
import type { Note } from './types'

/** A blank note that is left straight away is removed. A short delay keeps React StrictMode's remount from deleting it. */
const pendingDiscard = new Map<string, ReturnType<typeof setTimeout>>()

function ToolButton({ label, active, disabled, onClick, children }: { label: string; active?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      disabled={disabled}
      // Keep the editor focused and the selection intact when a tool is pressed.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cn(
        'grid h-9 min-w-9 shrink-0 place-items-center rounded-xl px-2 text-[0.85rem] font-semibold transition-colors disabled:opacity-40',
        active ? 'bg-accent-soft text-accent' : 'text-ink-2 hover:bg-[var(--line)] hover:text-ink',
      )}
    >
      {children}
    </button>
  )
}

function Toolbar({ editor }: { editor: NonNullable<ReturnType<typeof useEditor>> }) {
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive('bold'), italic: e.isActive('italic'), underline: e.isActive('underline'), strike: e.isActive('strike'),
      h1: e.isActive('heading', { level: 1 }), h2: e.isActive('heading', { level: 2 }), h3: e.isActive('heading', { level: 3 }),
      bullet: e.isActive('bulletList'), ordered: e.isActive('orderedList'), task: e.isActive('taskList'),
      quote: e.isActive('blockquote'), code: e.isActive('codeBlock'), table: e.isActive('table'),
      canUndo: e.can().undo(), canRedo: e.can().redo(),
    }),
  })
  const c = () => editor.chain().focus()
  return (
    <div role="toolbar" aria-label="Formatting" className="no-scrollbar flex gap-0.5 overflow-x-auto border-b border-[var(--line)] px-3 py-2">
      <ToolButton label="Bold" active={s.bold} onClick={() => c().toggleBold().run()}><b>B</b></ToolButton>
      <ToolButton label="Italic" active={s.italic} onClick={() => c().toggleItalic().run()}><i>I</i></ToolButton>
      <ToolButton label="Underline" active={s.underline} onClick={() => c().toggleUnderline().run()}><u>U</u></ToolButton>
      <ToolButton label="Strikethrough" active={s.strike} onClick={() => c().toggleStrike().run()}><s>S</s></ToolButton>
      <span className="mx-1 w-px shrink-0 bg-[var(--line)]" />
      <ToolButton label="Heading 1" active={s.h1} onClick={() => c().toggleHeading({ level: 1 }).run()}>H1</ToolButton>
      <ToolButton label="Heading 2" active={s.h2} onClick={() => c().toggleHeading({ level: 2 }).run()}>H2</ToolButton>
      <ToolButton label="Heading 3" active={s.h3} onClick={() => c().toggleHeading({ level: 3 }).run()}>H3</ToolButton>
      <span className="mx-1 w-px shrink-0 bg-[var(--line)]" />
      <ToolButton label="Bullet list" active={s.bullet} onClick={() => c().toggleBulletList().run()}>• List</ToolButton>
      <ToolButton label="Numbered list" active={s.ordered} onClick={() => c().toggleOrderedList().run()}>1. List</ToolButton>
      <ToolButton label="Checklist" active={s.task} onClick={() => c().toggleTaskList().run()}>Checklist</ToolButton>
      <span className="mx-1 w-px shrink-0 bg-[var(--line)]" />
      <ToolButton label="Quote" active={s.quote} onClick={() => c().toggleBlockquote().run()}>Quote</ToolButton>
      <ToolButton label="Code block" active={s.code} onClick={() => c().toggleCodeBlock().run()}>{'</>'}</ToolButton>
      <ToolButton label="Divider" onClick={() => c().setHorizontalRule().run()}>Divider</ToolButton>
      <ToolButton label="Insert table" active={s.table} onClick={() => c().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}>Table</ToolButton>
      {s.table && (
        <>
          <ToolButton label="Add row below" onClick={() => c().addRowAfter().run()}>+ Row</ToolButton>
          <ToolButton label="Add column after" onClick={() => c().addColumnAfter().run()}>+ Col</ToolButton>
          <ToolButton label="Delete table" onClick={() => c().deleteTable().run()}>Remove table</ToolButton>
        </>
      )}
      <span className="mx-1 w-px shrink-0 bg-[var(--line)]" />
      <ToolButton label="Undo" disabled={!s.canUndo} onClick={() => c().undo().run()}>Undo</ToolButton>
      <ToolButton label="Redo" disabled={!s.canRedo} onClick={() => c().redo().run()}>Redo</ToolButton>
    </div>
  )
}

export type SaveState = 'saved' | 'saving' | 'conflict'

/**
 * Edits one note. The parent keys this component by note id, so switching notes
 * unmounts it, which flushes any unsaved edit to the correct note first.
 */
export function NoteEditor({ store, note, readOnly, onSaveState, placeholder = 'Start writing…', hideTitle = false }: { store: NotesStore; note: Note; readOnly: boolean; onSaveState?: (s: SaveState) => void; placeholder?: string; hideTitle?: boolean }) {
  const [title, setTitle] = useState(note.title)
  const titleRef = useRef(note.title)
  const startedBlank = useRef(isBlank(note))
  const saverRef = useRef<NoteSaver | null>(null)
  const onSaveStateRef = useRef(onSaveState)
  onSaveStateRef.current = onSaveState

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ link: false }),
      Placeholder.configure({ placeholder }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Table.configure({ resizable: false }),
      TableRow,
      TableHeader,
      TableCell,
    ],
    content: note.content ?? '',
    editable: !readOnly,
    shouldRerenderOnTransaction: false,
    editorProps: { attributes: { class: 'note-editor', 'aria-label': 'Note body', spellcheck: 'true' } },
    onUpdate: ({ editor: e }) => {
      onSaveStateRef.current?.('saving')
      saverRef.current?.update(titleRef.current, e.getJSON() as never)
    },
  })

  useEffect(() => {
    editor?.setEditable(!readOnly)
  }, [editor, readOnly])

  useEffect(() => {
    const clear = pendingDiscard.get(note.id)
    if (clear) {
      clearTimeout(clear)
      pendingDiscard.delete(note.id)
    }
    const saver = new NoteSaver(store, note.id, note.edit_id, (r: SaveResult) => {
      onSaveStateRef.current?.(r.status === 'conflict' ? 'conflict' : 'saved')
    })
    saverRef.current = saver
    const flush = () => void saver.flush()
    const onVisibility = () => document.visibilityState === 'hidden' && flush()
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', flush)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', flush)
      void saver.flush().then(() => {
        if (!startedBlank.current) return
        pendingDiscard.set(
          note.id,
          setTimeout(() => {
            pendingDiscard.delete(note.id)
            void store.discardIfBlank(note.id)
          }, 400),
        )
      })
      saverRef.current = null
    }
    // The saver is bound to this note id and edit id for the life of the component.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, note.id])

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {!readOnly && editor && <Toolbar editor={editor} />}
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-24 pt-5 md:px-10">
        <div className="mx-auto max-w-[44rem]">
          {!hideTitle && (
          <input
            value={title}
            readOnly={readOnly}
            aria-label="Note title"
            placeholder="Untitled"
            onChange={(e) => {
              setTitle(e.target.value)
              titleRef.current = e.target.value
              onSaveStateRef.current?.('saving')
              saverRef.current?.update(e.target.value, (editor?.getJSON() ?? null) as never)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                editor?.commands.focus('start')
              }
            }}
            className="display mb-4 w-full bg-transparent text-[2.3rem] leading-tight outline-none placeholder:text-ink-3"
          />
          )}
          <EditorContent editor={editor} />
        </div>
      </div>
    </div>
  )
}
