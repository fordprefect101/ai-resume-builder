import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Templates are defined once in api/templates.json, which the server reads too.
  server: { fs: { allow: ['..'] } },
})
