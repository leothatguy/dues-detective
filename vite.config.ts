import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Keep the monitoring SDK cacheable across workspace changes.
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [{ name: 'sentry', test: /node_modules[\\/]@sentry[\\/]/ }],
        },
      },
    },
  },
  test: { include: ['tests/**/*.test.ts'] },
})
