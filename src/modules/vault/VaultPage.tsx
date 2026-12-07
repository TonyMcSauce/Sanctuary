import { ModulePage } from '@/modules/shared/ModulePage'
import { Card } from '@/ui'
import { VaultIcon } from '@/ui/icons'

export function VaultPage() {
  return (
    <ModulePage
      title="Vault"
      tagline="A separate, encrypted space for the things that must stay yours alone."
      milestone={5}
      icon={<VaultIcon size={28} />}
      features={['Independent vault passphrase', 'Encrypted on your device first', 'Private notes and journal entries', 'Documents and images', 'Optional biometric unlock', 'Automatic locking', 'Recovery key', 'Encrypted offline copy']}
      aside={
        <Card>
          <p className="eyebrow">How it will protect you</p>
          <ul className="mt-3 flex flex-col gap-3 text-[0.92rem] text-ink-2">
            <li>Content is encrypted with AES-256-GCM on your device before it is uploaded. We never see plaintext.</li>
            <li>Your keys come from a passphrase only you know. We never store it.</li>
            <li>Biometrics are a convenience for unlocking a key held on your device. They do not replace encryption.</li>
          </ul>
          <div className="mt-5 rounded-2xl bg-[color-mix(in_oklab,var(--warn)_14%,transparent)] p-4 text-[0.88rem] text-ink">
            <p className="font-semibold text-warn">Please remember</p>
            <p className="mt-1 text-ink-2">If you lose both your vault passphrase and your recovery key, your encrypted information cannot be recovered by anyone, including us. That is what makes it truly private.</p>
          </div>
        </Card>
      }
    />
  )
}
