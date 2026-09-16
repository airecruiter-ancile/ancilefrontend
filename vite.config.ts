import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: process.env.VITE_BASE_PATH || '/ancile_bm_dev/',
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 5173,
    open: true,
    proxy: {
      '/api': {
        target: 'http://localhost:8176',
        changeOrigin: true,
      },
      '/uploads': {
        target: 'http://localhost:8176',
        changeOrigin: true,
      },
      // socket.io's default handshake path — proxied separately from '/api'
      // so useNotificationSocket's WebSocket connection (namespace
      // '/notifications') reaches the backend in local dev the same way
      // fetch already does. `ws: true` upgrades the proxy connection itself.
      '/socket.io': {
        target: 'http://localhost:8176',
        changeOrigin: true,
        ws: true,
      },
    },
  },
});
