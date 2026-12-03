import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  server: {
    host: '0.0.0.0',
    allowedHosts: true,
    proxy: {
      '/api': {
        target: process.env.CMI_API_TARGET || 'http://127.0.0.1:5174',
        changeOrigin: false,
      },
    },
  },
  preview: {
    host: '0.0.0.0',
    allowedHosts: true,
    proxy: {
      '/api': {
        target: process.env.CMI_API_TARGET || 'http://127.0.0.1:5174',
        changeOrigin: false,
      },
    },
  },
})
