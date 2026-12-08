import { Link } from 'react-router-dom'
import { ModulePage } from '@/modules/shared/ModulePage'
import { Card, CardHeader } from '@/ui'
import { LibraryIcon, NotesIcon, VaultIcon } from '@/ui/icons'

const FEATURES = [
  { title: 'PDFs and documents', body: 'Keep the files you refer to in one place, ready to open.' },
  { title: 'Images and attachments', body: 'Save photos and screenshots, and attach them to your notes.' },
  { title: 'Bookmarks', body: 'Hold on to pages worth returning to, with a note on why.' },
  { title: 'Folders and tags', body: 'Organise the way you already think.' },
  { title: 'Search', body: 'Find a document by its name or the words inside it.' },
  { title: 'Previews', body: 'Glance at a file without leaving the page.' },
  { title: 'Personal records', body: 'Important papers, kept together and easy to find.' },
  { title: 'Reference material', body: 'The things you look up again and again.' },
]

const TODAY = [
  { to: '/notes', icon: <NotesIcon size={18} />, title: 'Notes', body: 'Write and organise anything with folders and tags.' },
  { to: '/vault', icon: <VaultIcon size={18} />, title: 'Vault', body: 'Keep sensitive notes encrypted on your device.' },
]

export function LibraryPage() {
  return (
    <ModulePage
      title="Library"
      tagline="Documents, images and reference material, kept close and easy to find."
      milestone={6}
      icon={<LibraryIcon size={28} />}
      features={FEATURES}
      aside={
        <Card>
          <CardHeader icon={<NotesIcon size={18} />} title="Until then" />
          <p className="mb-3 text-[0.92rem] text-ink-2">Two places in Sanctuary already hold your writing and your private things.</p>
          <ul className="-mx-2 flex flex-col gap-0.5">
            {TODAY.map((t) => (
              <li key={t.to}>
                <Link to={t.to} className="flex items-start gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-[var(--accent-soft)]">
                  <span className="mt-0.5 text-accent">{t.icon}</span>
                  <span>
                    <span className="block font-medium">{t.title}</span>
                    <span className="block text-[0.84rem] text-ink-3">{t.body}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      }
    />
  )
}
