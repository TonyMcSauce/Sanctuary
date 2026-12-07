import { ModulePage } from '@/modules/shared/ModulePage'
import { JournalIcon } from '@/ui/icons'

export function JournalPage() {
  return (
    <ModulePage
      title="Journal"
      tagline="A personal diary for the days worth remembering."
      milestone={4}
      icon={<JournalIcon size={28} />}
      features={['Daily entries', 'Calendar navigation', 'Timeline', 'Optional mood tracking', 'Photos and attachments', 'Private entries', 'Search', 'Yearly reflections']}
    />
  )
}
