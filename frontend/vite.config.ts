import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Cross-origin isolation lets vote encryption use several CPU threads, which makes it far faster.
// vercel.json sends the same headers in production.
const headers = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'credentialless' }

// https://vite.dev/config/
export default defineConfig({
  base: "./",
  plugins: [react()],
  server: { headers },
  preview: { headers },
})
