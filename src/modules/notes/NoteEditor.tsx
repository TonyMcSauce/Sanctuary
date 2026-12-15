import { EditorContent, useEditor, useEditorState } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { Placeholder } from '@tiptap/extension-placeholder'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table'
import { motion } from 'framer-motion'
import { Fragment, useEffect, useRef, useState, type MutableRefObject, type ReactNode } from 'react'
import { Sheet, cn } from '@/ui'
import { BulletListIcon, ChecklistIcon, MoreIcon, UndoIcon } from '@/ui/icons'
import { usePhone } from '@/ui/useMediaQuery'
import { NoteSaver } from './autosave'
import { isBlank } from './model'
import type { NotesStore, SaveResult } from './store'
import type { Note } from './types'

/** A blank note that is left straight away is removed. A short delay keeps React StrictMode's remount from deleting it. */
const pendingDiscard = new Map<string, ReturnType<typeof setTimeout>>()

type Editor = NonNullable<ReturnType<typeof useEditor>>

interface Tool {
  id: string
  label: string
  /** What is drawn on the button. */
  face: ReactNode
  /** A smaller face for the phone's quick bar, where words would not fit. */
  quick?: ReactNode
  active?: boolean
  disabled?: boolean
  run: () => void
}

function ToolButton({ tool, wide }: { tool: Tool; wide?: boolean }) {
  return (
    <motion.button
      type="button"
      aria-label={tool.label}
      title={tool.label}
      aria-pressed={tool.active}
      disabled={tool.disabled}
      // Keep the editor focused (and the keyboard up) and the selection intact when a tool is pressed.
      onMouseDown={(e) => e.preventDefault()}
      onPointerDown={(e) => e.pointerType !== 'mouse' && e.preventDefault()}
      onClick={tool.run}
      whileTap={tool.disabled ? undefined : { scale: 0.9 }}
      transition={{ type: 'spring', stiffness: 520, damping: 28 }}
      className={cn(
        'grid h-9 min-w-9 shrink-0 select-none place-items-center rounded-xl px-2 text-[0.85rem] font-semibold transition-colors disabled:opacity-40 pointer-coarse:h-11 pointer-coarse:min-w-11',
        wide && 'flex-1',
        tool.active ? 'bg-accent-soft text-accent' : 'text-ink-2 hover:bg-[var(--line)] hover:text-ink',
      )}
    >
      {tool.face}
    </motion.button>
  )
}

/** Every formatting tool, in groups. The full toolbar and the phone's "More" sheet both draw from this. */
function useTools(editor: Editor): Tool[][] {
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
  const groups: Tool[][] = [
    [
      { id: 'bold', label: 'Bold', face: <b>B</b>, active: s.bold, run: () => c().toggleBold().run() },
      { id: 'italic', label: 'Italic', face: <i>I</i>, active: s.italic, run: () => c().toggleItalic().run() },
      { id: 'underline', label: 'Underline', face: <u>U</u>, active: s.underline, run: () => c().toggleUnderline().run() },
      { id: 'strike', label: 'Strikethrough', face: <s>S</s>, active: s.strike, run: () => c().toggleStrike().run() },
    ],
    [
      { id: 'h1', label: 'Heading 1', face: 'H1', active: s.h1, run: () => c().toggleHeading({ level: 1 }).run() },
      { id: 'h2', label: 'Heading 2', face: 'H2', active: s.h2, run: () => c().toggleHeading({ level: 2 }).run() },
      { id: 'h3', label: 'Heading 3', face: 'H3', active: s.h3, run: () => c().toggleHeading({ level: 3 }).run() },
    ],
    [
      { id: 'bullet', label: 'Bullet list', face: '• List', quick: <BulletListIcon size={20} />, active: s.bullet, run: () => c().toggleBulletList().run() },
      { id: 'ordered', label: 'Numbered list', face: '1. List', active: s.ordered, run: () => c().toggleOrderedList().run() },
      { id: 'task', label: 'Checklist', face: 'Checklist', quick: <ChecklistIcon size={20} />, active: s.task, run: () => c().toggleTaskList().run() },
    ],
    [
      { id: 'quote', label: 'Quote', face: 'Quote', active: s.quote, run: () => c().toggleBlockquote().run() },
      { id: 'code', label: 'Code block', face: '</>', active: s.code, run: () => c().toggleCodeBlock().run() },
      { id: 'divider', label: 'Divider', face: 'Divider', run: () => c().setHorizontalRule().run() },
      { id: 'table', label: 'Insert table', face: 'Table', active: s.table, run: () => c().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run() },
    ],
  ]
  if (s.table) {
    groups.push([
      { id: 'row', label: 'Add row below', face: '+ Row', run: () => c().addRowAfter().run() },
      { id: 'col', label: 'Add column after', face: '+ Col', run: () => c().addColumnAfter().run() },
      { id: 'untable', label: 'Delete table', face: 'Remove table', run: () => c().deleteTable().run() },
    ])
  }
  groups.push([
    { id: 'undo', label: 'Undo', face: 'Undo', quick: <UndoIcon size={20} />, disabled: !s.canUndo, run: () => c().undo().run() },
    { id: 'redo', label: 'Redo', face: 'Redo', disabled: !s.canRedo, run: () => c().redo().run() },
  ])
  return groups
}

/** The tools a thumb reaches for most. Everything else is one tap away under More. */
const QUICK = ['bold', 'italic', 'h2', 'task', 'bullet', 'undo'] as const

/** Desktop and tablet: every tool in one row. */
function FullToolbar({ editor }: { editor: Editor }) {
  const groups = useTools(editor)
  return (
    <div role="toolbar" aria-label="Formatting" className="no-scrollbar flex gap-0.5 overflow-x-auto border-b border-[var(--line)] px-3 py-2">
      {groups.map((group, i) => (
        <Fragment key={group[0].id}>
          {i > 0 && <span className="mx-1 w-px shrink-0 bg-[var(--line)]" />}
          {group.map((tool) => (
            <ToolButton key={tool.id} tool={tool} />
          ))}
        </Fragment>
      ))}
    </div>
  )
}

/**
 * Phone: six quick tools that fit the width, so there is no sideways scrolling, plus More for the rest.
 * Docked it sits right above the keyboard, the way a native editor's bar does.
 */
function CompactToolbar({ editor, docked }: { editor: Editor; docked: boolean }) {
  const groups = useTools(editor)
  const [more, setMore] = useState(false)
  const all = groups.flat()
  const quick = QUICK.map((id) => all.find((t) => t.id === id)).filter((t): t is Tool => !!t).map((t) => ({ ...t, face: t.quick ?? t.face }))
  return (
    <>
      <motion.div
        role="toolbar"
        aria-label="Formatting"
        initial={{ opacity: 0, y: docked ? 16 : -8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 380, damping: 32 }}
        className={cn('flex items-center gap-0.5 px-2 py-1.5', docked ? 'border-t border-[var(--line)]' : 'border-b border-[var(--line)]')}
      >
        {quick.map((tool) => (
          <ToolButton key={tool.id} tool={tool} wide />
        ))}
        <ToolButton
          wide
          tool={{ id: 'more', label: 'More formatting', face: <MoreIcon size={20} />, active: more, run: () => setMore(true) }}
        />
      </motion.div>
      <Sheet open={more} onClose={() => setMore(false)} title="Formatting">
        <div className="flex flex-col gap-4">
          {groups.map((group) => (
            <div key={group[0].id} className={cn('grid gap-2', group.length === 3 ? 'grid-cols-3' : 'grid-cols-2')}>
              {group.map((tool) => (
                <button
                  key={tool.id}
                  type="button"
                  aria-pressed={tool.active}
                  disabled={tool.disabled}
                  onClick={() => {
                    setMore(false)
                    tool.run()
                  }}
                  className={cn(
                    'grid min-h-11 place-items-center rounded-2xl px-2 py-2 text-[0.9rem] font-medium transition-colors disabled:opacity-40',
                    tool.active ? 'bg-accent-soft text-accent' : 'lg text-ink',
                  )}
                >
                  <span className="[overflow-wrap:anywhere]">{tool.label}</span>
                </button>
              ))}
            </div>
          ))}
        </div>
      </Sheet>
    </>
  )
}

export type SaveState = 'saved' | 'saving' | 'conflict'

/**
 * Edits one note. The parent keys this component by note id, so switching notes
 * unmounts it, which flushes any unsaved edit to the correct note first.
 */
export function NoteEditor({
  store, note, readOnly, onSaveState, placeholder = 'Start writing…', hideTitle = false, dock = false, flushRef,
}: {
  store: NotesStore
  note: Note
  readOnly: boolean
  onSaveState?: (s: SaveState) => void
  placeholder?: string
  hideTitle?: boolean
  /** On a phone, put the formatting bar at the bottom, above the keyboard. */
  dock?: boolean
  /** Filled with a function that saves everything typed so far, so a Save and close button can wait for it. */
  flushRef?: MutableRefObject<(() => Promise<unknown>) | null>
}) {
  const phone = usePhone()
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
    if (flushRef) flushRef.current = () => saver.flush()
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
      if (flushRef) flushRef.current = null
    }
    // The saver is bound to this note id and edit id for the life of the component.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, note.id])

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {!readOnly && editor && !(phone && dock) && (phone ? <CompactToolbar editor={editor} docked={false} /> : <FullToolbar editor={editor} />)}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-10 pt-5 md:px-10 md:pb-24">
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
      {!readOnly && editor && phone && dock && <CompactToolbar editor={editor} docked />}
    </div>
  )
}
