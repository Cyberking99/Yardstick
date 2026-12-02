import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  // GitHub Pages serves from /Yardstick/; local dev and other hosts use /.
  base: process.env.BASE_PATH ?? '/',
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    fs: {
      // Allow reading ../deployments/<chainId>.json during local dev
      allow: ['..'],
    },
  },
})
