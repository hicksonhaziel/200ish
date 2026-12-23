import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'

export default defineConfig({
  base: './',
  plugins: [react(), tailwind()],
  build: { outDir: 'web-dist', license: { fileName: 'third-party.md' } },
  server: { host: '127.0.0.1' },
  preview: { host: '127.0.0.1' },
})
