/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import path from 'node:path'
import { defineConfig } from 'vite'

// Forward /api to Django. changeOrigin rewrites the Host header to localhost:8000 so Django's
// ALLOWED_HOSTS check passes even when the page is opened from a phone via http://<pc-ip>:5173.
const api = { '/api': { target: 'http://localhost:8000', changeOrigin: true } }

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  // host: true listens on all network interfaces so phones on the same Wi-Fi can connect.
  server: { host: true, port: 5173, proxy: api },
  preview: { host: true, port: 4173, proxy: api },
  test: { environment: 'jsdom', globals: true, setupFiles: ['./src/test/setup.ts'], css: false },
})
