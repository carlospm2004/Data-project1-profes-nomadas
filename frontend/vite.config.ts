import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // En desarrollo, lo que empiece por /api se envía al backend
    proxy: {
      '/api': 'http://127.0.0.1:8000',
    },
  },
  test: {
    environment: 'jsdom', // navegador simulado
    setupFiles: './src/pruebas/preparar.ts',
    unstubGlobals: true, // cada test empieza sin la API simulada del anterior
  },
})
