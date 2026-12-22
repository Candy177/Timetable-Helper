import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // In development the browser calls /api on the Vite port, and Vite forwards it to the Express server.
    proxy: {
      '/api': 'http://localhost:3001',
    },
  },
})
