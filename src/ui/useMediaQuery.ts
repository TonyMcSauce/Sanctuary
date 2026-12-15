import { useSyncExternalStore } from 'react'

/** Follows a CSS media query. Safe where matchMedia does not exist (tests), where it reports false. */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (notify) => {
      if (typeof matchMedia !== 'function') return () => undefined
      const list = matchMedia(query)
      list.addEventListener('change', notify)
      return () => list.removeEventListener('change', notify)
    },
    () => typeof matchMedia === 'function' && matchMedia(query).matches,
    () => false,
  )
}

/** True on a phone sized screen, where the notes editor takes over the whole screen. */
export const usePhone = () => useMediaQuery('(max-width: 767.98px)')
