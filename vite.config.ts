import { defineConfig } from 'vite'

export default defineConfig({
  server: {
    host: true,          // escucha en toda la red (equivale a 0.0.0.0)
    port: 5173,          // puerto del front
    strictPort: true,
    proxy: {
      // tu backend corre en el mismo servidor, puerto 4000
      '/api': {
        target: 'http://localhost:4000',
        changeOrigin: true
      }
    }
  }
})
