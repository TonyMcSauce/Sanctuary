import { missingFirebaseKeys } from '@/config/env'
import { Wordmark } from '@/ui'
import { AlertIcon } from '@/ui/icons'

export function NotConfiguredScreen() {
  return (
    <div className="min-h-dvh">
      <div className="aurora" aria-hidden />
      <div className="mx-auto grid min-h-dvh max-w-2xl place-items-center px-5 py-10">
        <div className="w-full">
          <div className="mb-7 flex justify-center">
            <Wordmark size={40} />
          </div>
          <div className="glass-strong rounded-[2rem] p-6 sm:p-9">
            <span className="grid size-12 place-items-center rounded-2xl bg-[color-mix(in_oklab,var(--warn)_18%,transparent)] text-warn">
              <AlertIcon />
            </span>
            <h1 className="display mt-5 text-3xl">Almost there. Firebase is not connected yet.</h1>
            <p className="mt-2 text-ink-2">
              Sanctuary uses Firebase Authentication for sign in. Add your project settings and this screen will be replaced by your login.
            </p>
            <ol className="mt-6 flex list-decimal flex-col gap-2.5 pl-5 text-[0.95rem] text-ink-2 marker:text-ink-3">
              <li>Create a Firebase project and add a Web app in the Firebase console.</li>
              <li>
                Copy <code className="rounded bg-[var(--line)] px-1.5 py-0.5 text-[0.85em] text-ink">.env.example</code> to{' '}
                <code className="rounded bg-[var(--line)] px-1.5 py-0.5 text-[0.85em] text-ink">.env</code> and fill in the values, or add them as variables in Cloudflare Pages.
              </li>
              <li>Restart the dev server, or redeploy, so the new values are picked up.</li>
            </ol>
            <div className="mt-6">
              <p className="eyebrow mb-2">Still missing</p>
              <ul className="flex flex-wrap gap-2">
                {missingFirebaseKeys.map((key) => (
                  <li key={key} className="hairline rounded-full px-3 py-1 font-mono text-[0.75rem] text-ink-2">
                    {key}
                  </li>
                ))}
              </ul>
            </div>
            <p className="mt-6 text-[0.85rem] text-ink-3">The README walks through every step, including the Supabase connection.</p>
          </div>
        </div>
      </div>
    </div>
  )
}
