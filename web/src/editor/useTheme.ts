import { useCallback, useEffect, useState } from 'react'

export type Theme = 'light' | 'dark'

const KEY = 'rb-theme'

function deviceTheme(): Theme {
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

function savedTheme(): Theme | null {
  try {
    const value = window.localStorage.getItem(KEY)
    return value === 'light' || value === 'dark' ? value : null
  } catch {
    return null
  }
}

/** Apply a saved pick before the first paint (called from main.tsx). */
export function applySavedTheme() {
  const saved = savedTheme()
  if (saved) document.documentElement.dataset.theme = saved
}

/**
 * Light or dark for the whole site. Follows the device until the person picks one;
 * the pick is remembered in this browser (styles/tokens.css reads data-theme).
 */
export function useTheme() {
  const [theme, setTheme] = useState<Theme>(() => savedTheme() ?? deviceTheme())

  useEffect(() => {
    if (savedTheme()) return
    const media = window.matchMedia?.('(prefers-color-scheme: dark)')
    const follow = () => setTheme(deviceTheme())
    media?.addEventListener('change', follow)
    return () => media?.removeEventListener('change', follow)
  }, [])

  const toggle = useCallback(() => {
    setTheme((current) => {
      const next: Theme = current === 'dark' ? 'light' : 'dark'
      document.documentElement.dataset.theme = next
      try {
        window.localStorage.setItem(KEY, next)
      } catch {
        /* private mode: the pick lasts for this visit */
      }
      return next
    })
  }, [])

  return { theme, toggle }
}
