import { useState } from 'react'
import { remindersEnabled, setRemindersEnabled } from '@/modules/tasks/reminders'
import { Button, Card, CardHeader, Pill } from '@/ui'
import { BellIcon } from '@/ui/icons'

type Permission = NotificationPermission | 'unsupported'

const currentPermission = (): Permission => (typeof Notification === 'undefined' ? 'unsupported' : Notification.permission)

export function RemindersCard() {
  const [enabled, setEnabled] = useState(remindersEnabled)
  const [permission, setPermission] = useState<Permission>(currentPermission)

  const toggle = () => {
    setRemindersEnabled(!enabled)
    setEnabled(!enabled)
  }
  const allow = async () => {
    if (permission === 'unsupported') return
    setPermission(await Notification.requestPermission())
  }

  return (
    <Card>
      <CardHeader icon={<BellIcon size={18} />} title="Reminders" />
      <p className="text-[0.92rem] text-ink-2">
        Tasks with a time set remind you with a banner in Sanctuary. If you allow notifications, you will also get a system alert.
      </p>
      <dl className="mt-4 divide-y divide-[var(--line)] text-[0.9rem]">
        <div className="flex items-center justify-between py-3">
          <dt className="text-ink-2">Reminders</dt>
          <dd><Button size="sm" variant="glass" role="switch" aria-checked={enabled} onClick={toggle}>{enabled ? 'On' : 'Off'}</Button></dd>
        </div>
        <div className="flex items-center justify-between py-3">
          <dt className="text-ink-2">System notifications</dt>
          <dd>
            {permission === 'unsupported' ? <Pill>Not supported here</Pill>
              : permission === 'granted' ? <Pill tone="ok">Allowed</Pill>
              : permission === 'denied' ? <Pill tone="warn">Blocked in browser settings</Pill>
              : <Button size="sm" variant="glass" onClick={allow}>Allow notifications</Button>}
          </dd>
        </div>
      </dl>
      <p className="mt-3 text-[0.84rem] text-ink-2">
        To be fully transparent: reminders only arrive while Sanctuary is open, in a tab or as an installed app. On a phone, add Sanctuary to your home screen first. Reminders that reach you when the app is closed need a push service, which is not built yet.
      </p>
    </Card>
  )
}
