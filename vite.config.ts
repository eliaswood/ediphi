import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { tanstackRouter } from '@tanstack/router-plugin/vite'

// The frontend dev server runs on :4800 and proxies /api to the Hono API on :4801,
// so the SPA can call `fetch('/api/...')` with no CORS setup.
export default defineConfig({
  plugins: [
    // Must come before the React plugin. Generates src/routeTree.gen.ts from src/routes/.
    tanstackRouter({ target: 'react', autoCodeSplitting: true }),
    react(),
    tailwindcss(),
  ],
  server: {
    port: 4800,
    proxy: {
      '/api': 'http://localhost:4801',
    },
  },
})
