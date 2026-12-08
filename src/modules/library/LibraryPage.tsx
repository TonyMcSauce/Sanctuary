import { motion } from 'framer-motion'
import { Card, CardHeader, Pill, rise, stagger } from '@/ui'
import { LibraryIcon } from '@/ui/icons'
import { BookmarksSection } from './bookmarks/BookmarksSection'

const PLANNED = [
  { title: 'PDFs and documents', body: 'Keep the files you refer to in one place, ready to open.' },
  { title: 'Images and attachments', body: 'Save photos and screenshots, and attach them to your notes.' },
  { title: 'Folders and tags', body: 'Organise files the way you already think.' },
  { title: 'Search and previews', body: 'Find a document by its name or the words inside it, and glance at it without leaving the page.' },
  { title: 'Personal records', body: 'Important papers, kept together and easy to find.' },
  { title: 'Reference material', body: 'The things you look up again and again.' },
]

export function LibraryPage() {
  return (
    <div>
      <header className="mb-8 md:mb-10">
        <h1 className="display text-[2.4rem] leading-tight md:text-[3.2rem]">Library</h1>
        <p className="mt-2 max-w-[48ch] text-ink-2">Documents, images and reference material, kept close and easy to find.</p>
      </header>

      <motion.div variants={stagger} initial="hidden" animate="show" className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <motion.div variants={rise} className="min-w-0">
          <BookmarksSection />
        </motion.div>
        <motion.div variants={rise} className="min-w-0">
          <Card>
            <CardHeader icon={<LibraryIcon size={18} />} title="Still to come" action={<Pill>Not built yet</Pill>} />
            <p className="mb-3 text-[0.9rem] text-ink-2">Bookmarks are ready to use. These parts of the Library arrive in Milestone 6.</p>
            <ul className="flex flex-col gap-2">
              {PLANNED.map((f) => (
                <li key={f.title} className="glass rounded-2xl px-4 py-3">
                  <p className="font-medium">{f.title}</p>
                  <p className="mt-0.5 text-[0.86rem] leading-snug text-ink-3">{f.body}</p>
                </li>
              ))}
            </ul>
          </Card>
        </motion.div>
      </motion.div>
    </div>
  )
}
