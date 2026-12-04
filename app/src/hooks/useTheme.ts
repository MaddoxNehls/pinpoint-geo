import { useEffect, useState } from 'react'

export type Theme = 'dark' | 'light'

const KEY = 'pinpoint-theme'

/** Dark unless the visitor has chosen light. index.html applies the stored choice before first paint. */
export function useTheme(): [Theme, () => void] {
  const [theme, setTheme] = useState<Theme>(() => (document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'))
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
