import { ModulePage } from '@/modules/shared/ModulePage'
import { NotesIcon } from '@/ui/icons'

export function NotesPage() {
  return (
    <ModulePage
      title="Notes"
      tagline="Your personal knowledge space, from a passing thought to a lifetime of writing."
      milestone={2}
      icon={<NotesIcon size={28} />}
      features={['Rich text editor', 'Folders and nested folders', 'Tags and favourites', 'Pinned notes', 'Full text search', 'Automatic saving', 'Note history', 'Links between notes', 'Tables and checklists', 'Daily notes']}
    />
  )
}
