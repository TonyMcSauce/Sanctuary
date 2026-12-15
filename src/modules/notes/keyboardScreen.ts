import { useEffect } from 'react'

/** The part of the screen a person can actually see, and whether the on screen keyboard is covering the rest. */
export interface ScreenBox {
  top: number
  height: number
  keyboardOpen: boolean
}

/** Below this much missing height we assume it is browser chrome, not a keyboard. */
const KEYBOARD_MIN = 120

export function screenBox(viewport: { height: number; offsetTop: number } | null, layoutHeight: number): ScreenBox {
  const height = Math.round(viewport?.height ?? layoutHeight)
  const top = Math.round(viewport?.offsetTop ?? 0)
  return { top, height, keyboardOpen: layoutHeight - height > KEYBOARD_MIN }
}

/**
 * While the note editor is on screen, keeps a fixed screen exactly as tall as the visible area (so the keyboard
 * shrinks the editor instead of pushing the page), and stops the page behind from scrolling. The values are CSS
 * variables read by `.note-screen` in the stylesheet.
 *
 * iPhone scrolls the whole page to reveal the caret when the keyboard opens. The screen follows the visible area
 * and the page is put straight back, so nothing appears to move except the editor getting shorter.
 */
export function useKeyboardScreen(active: boolean) {
  useEffect(() => {
    if (!active) return
    const root = document.documentElement
    const viewport = window.visualViewport
    root.dataset.noteEditing = ''
    const apply = () => {
      const box = screenBox(viewport, window.innerHeight)
      root.style.setProperty('--vvh', `${box.height}px`)
      root.style.setProperty('--vvt', `${box.top}px`)
      root.dataset.keyboard = box.keyboardOpen ? 'open' : 'closed'
      if (window.scrollY !== 0 || window.scrollX !== 0) window.scrollTo(0, 0)
    }
    apply()
    viewport?.addEventListener('resize', apply)
    viewport?.addEventListener('scroll', apply)
    window.addEventListener('scroll', apply)
    window.addEventListener('orientationchange', apply)
    return () => {
      viewport?.removeEventListener('resize', apply)
      viewport?.removeEventListener('scroll', apply)
      window.removeEventListener('scroll', apply)
      window.removeEventListener('orientationchange', apply)
      delete root.dataset.noteEditing
      delete root.dataset.keyboard
      root.style.removeProperty('--vvh')
      root.style.removeProperty('--vvt')
    }
  }, [active])
}
