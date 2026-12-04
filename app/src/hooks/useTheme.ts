import { useEffect, useState } from 'react'

export type Theme = 'dark' | 'light'

const KEY = 'pinpoint-theme'

/** Light unless the visitor has chosen dark. index.html applies the stored choice before first paint. */
export function useTheme(): [Theme, () => void] {
  const [theme, setTheme] = useState<Theme>(() => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'))
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try {
      localStorage.setItem(KEY, theme)
    } catch {
      // Private browsing: the choice just won't persist.
    }
  }, [theme])
  return [theme, () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))]
}
