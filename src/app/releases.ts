/** The version this build was made from (set from package.json by the build). */
export const APP_VERSION: string = __APP_VERSION__

export interface Release {
  v: string
  items: string[]
}

/** What changed, in plain words, newest release first. Add a line here with every version bump. */
export const RELEASES: Release[] = [
  {
    v: '0.10.5',
    items: [
      'If a note you have open is deleted on another device, you now get a clear message and a button back to your notes.',
      'Folder names now have the full width. Add subfolder, Rename and Delete sit on their own line under the folder you chose.',
    ],
  },
  {
    v: '0.10.4',
    items: ['Update now reliably refreshes the app, instead of leaving a spinner on the screen.'],
  },
  {
    v: '0.10.3',
    items: [
      'Voice notes now play back properly, so you can listen before you save, and a live meter shows your microphone is hearing you.',
      'Moving a note to Trash is one tap at the top of the note, with Undo if you change your mind.',
    ],
  },
  {
    v: '0.10.2',
    items: ['Voice notes can use your microphone again. Sanctuary now asks your browser for permission, so you can allow it when it appears.'],
  },
  {
    v: '0.10.1',
    items: [
      'Fields no longer zoom the page when you tap them on an iPhone, and they are easier to hit.',
      'Your bottom bar is solid, and long folder names and emails wrap instead of being cut off.',
      'Empty lists now offer a next step, and Clear all is there whenever a filter hides something.',
      'Buttons that are not ready yet tell you why.',
    ],
  },
  {
    v: '0.10.0',
    items: [
      'Writing a note on your phone is calmer. The page stays still when the keyboard opens, and the editor simply makes room.',
      'The long scrolling toolbar is gone. A short bar above the keyboard has the tools you reach for most, and More has the rest.',
      'Tap Save and close when you are done. You will see your note is safe before it slides away.',
    ],
  },
  {
    v: '0.9.1',
    items: [
      'Signing in with Google from the app on your home screen is fixed for iPhone and iPad.',
      'If sign in does not finish, Sanctuary now tells you why instead of returning quietly to the login page.',
    ],
  },
  {
    v: '0.9.0',
    items: [
      'Record a voice note from a note or from your Library. Listen back before you keep it.',
      'Voice notes are saved on your device first, so they are never lost, and they upload when you are online.',
    ],
  },
  {
    v: '0.8.0',
    items: [
      'Attach files to a note with the paperclip at the top of it. Add something new, or choose from your Library.',
      'Detach a file whenever you like, and tap Undo if it was a slip. The file itself stays safe in your Library.',
      'Your Library shows which note each file belongs to.',
    ],
  },
  {
    v: '0.7.0',
    items: [
      'Your Library now holds files. Add PDFs, photos and documents, and they are kept on this device and uploaded to your account.',
      'Search, filter, star and tag your files, and rename them whenever you like.',
      'Files you add offline wait safely and upload on their own once you are back online.',
    ],
  },
  {
    v: '0.6.0',
    items: [
      'Pull a sheet down by its handle or title to close it. The page behind it now stays still.',
      'Long titles wrap onto a second line instead of being cut off.',
      'Updates wait for you. When one is ready, tap Update now whenever it suits you.',
      'Buttons are easier to hit on a phone, and taps land the first time.',
    ],
  },
  {
    v: '0.5.0',
    items: ['Bookmarks are in the Library, so you can keep links with a note on why you saved them.', 'Sync is steadier, and it tells you plainly when something needs attention.'],
  },
  {
    v: '0.4.0',
    items: ['Your private vault is here. Its notes are encrypted on your device before they go anywhere.'],
  },
]

/** The most items a person is shown at once. */
export const WHATS_NEW_LIMIT = 4

/** Reads "1.2.3" into numbers, or null if it is not a plain dotted version. */
export function parseVersion(v: string | null | undefined): number[] | null {
  if (!v || !/^\d+(\.\d+){0,3}$/.test(v.trim())) return null
  return v.trim().split('.').map(Number)
}

/** Compares numerically, so 0.10.0 is newer than 0.9.0. Returns null if either is unreadable. */
export function compareVersions(a: string, b: string): number | null {
  const pa = parseVersion(a)
  const pb = parseVersion(b)
  if (!pa || !pb) return null
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (d !== 0) return d < 0 ? -1 : 1
  }
  return 0
}

/** Cuts a list of releases down to at most `limit` items in total, keeping the newest first. */
function capItems(releases: Release[], limit: number): Release[] {
  const out: Release[] = []
  let room = limit
  for (const r of releases) {
    if (room <= 0) break
    const items = r.items.slice(0, room)
    room -= items.length
    out.push({ v: r.v, items })
  }
  return out
}

/**
 * The releases a person has not seen yet, newest first and kept short.
 * If the remembered version is missing, unreadable or newer than this app, only the latest release is shown.
 */
export function releasesToShow(seen: string | null | undefined, current: string = APP_VERSION, releases: Release[] = RELEASES, limit: number = WHATS_NEW_LIMIT): Release[] {
  const known = releases.filter((r) => compareVersions(r.v, current) !== 1)
  if (known.length === 0) return []
  const order = seen ? compareVersions(seen, current) : null
  if (order === 0) return []
  if (order === null || order === 1) return capItems(known.slice(0, 1), limit)
  const unseen = known.filter((r) => compareVersions(r.v, seen as string) === 1)
  return capItems(unseen.length ? unseen : known.slice(0, 1), limit)
}
