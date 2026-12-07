import { ModulePage } from '@/modules/shared/ModulePage'
import { TasksIcon } from '@/ui/icons'

export function TasksPage() {
  return (
    <ModulePage
      title="Tasks"
      tagline="A calm place for what needs doing, and when."
      milestone={4}
      icon={<TasksIcon size={28} />}
      features={['Quick task creation', 'Due dates and reminders', 'Priorities and categories', 'Recurring tasks', 'Subtasks', 'Calendar view', 'Completed task archive', 'Turn a note into a task']}
    />
  )
}
