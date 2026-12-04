import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// `base: './'` keeps every asset and data URL relative, so the same build
// works at a domain root (Vercel, Render) or under a sub-path (GitHub Pages).
export default defineConfig({
  base: './',
  plugins: [react()],
})
