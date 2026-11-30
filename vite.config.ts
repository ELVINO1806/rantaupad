import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// base './' so the build works from any GitHub Pages subpath.
export default defineConfig({
  base: './',
  plugins: [react()],
})
