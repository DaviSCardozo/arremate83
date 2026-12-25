import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // Mesmo caminho do nginx: /api vai para a API sem o prefixo, então não precisa de CORS.
    proxy: {
      '/api': {
        target: process.env.API_URL ?? 'http://127.0.0.1:5080',
        // WebSocket do SignalR.
        ws: true,
        rewrite: (caminho) => caminho.replace(/^\/api/, ''),
      },
    },
  },
  test: { environment: 'jsdom', setupFiles: './src/preparacao-testes.ts' },
})
