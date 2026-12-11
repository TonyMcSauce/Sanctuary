import { motion } from 'framer-motion'
import { Card, CardHeader, Pill, rise, stagger } from '@/ui'
import { LibraryIcon } from '@/ui/icons'
import { BookmarksSection } from './bookmarks/BookmarksSection'
import { FilesSection } from './files/FilesSection'

const PLANNED = [
  { title: 'Attach files to notes', body: 'Keep a receipt or a photo right next to the note it belongs to.' },
  { title: 'Voice notes', body: 'Record a thought and keep it with everything else.' },
  { title: 'Search inside documents', body: 'Find a file by the words inside it, not only by its name.' },
  { title: 'Encrypted files in your vault', body: 'Private papers, sealed on your device before they go anywhere.' },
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
          <div className="flex flex-col gap-6">
            <FilesSection />
            <BookmarksSection />
          </div>
        </motion.div>
        <motion.div variants={rise} className="min-w-0">
          <Card>
            <CardHeader icon={<LibraryIcon size={18} />} title="Still to come" action={<Pill>Next up</Pill>} />
            <p className="mb-3 text-[0.9rem] text-ink-2">Files and bookmarks are ready to use. These parts of the Library are next.</p>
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
