import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

const localServer = {
  host: '127.0.0.1',
  port: 3100,
  strictPort: true,
  proxy: { '/api': process.env.PROJECTVISTA_API_TARGET ?? 'http://127.0.0.1:3101' },
}

export default defineConfig(({ command, isPreview }) => ({
  plugins: [vue()],
  define: {
    'import.meta.env.VITE_DATA_MODE': JSON.stringify(
      process.env.PROJECTVISTA_DATA_MODE === 'mock' || (command === 'serve' && !isPreview && process.env.PROJECTVISTA_DATA_MODE !== 'real') ? 'mock' : 'real',
    ),
  },
  server: localServer,
  preview: localServer,
}))
