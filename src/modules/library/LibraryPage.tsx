import { ModulePage } from '@/modules/shared/ModulePage'
import { LibraryIcon } from '@/ui/icons'

export function LibraryPage() {
  return (
    <ModulePage
      title="Library"
      tagline="Documents, images and reference material, kept close and easy to find."
      milestone={6}
      icon={<LibraryIcon size={28} />}
      features={['PDFs and documents', 'Images and attachments', 'Bookmarks', 'Folders and tags', 'Search', 'Previews', 'Personal records', 'Reference material']}
    />
  )
}
