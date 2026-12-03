import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';


const __dirname = path.dirname(fileURLToPath(import.meta.url));


export default defineConfig(({ mode }) => {
  console.log(`Vite config: mode=${mode}`);
  const isUat = mode === 'uat';


  return {
    base: isUat ? '/' : '/ancile_bm_dev/',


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
        // `/api/` only — a bare `/api` prefix also caught the /api-error-log and
        // /api-integration-log pages, so reloading them (or an emailed link) failed.
        '^/api/': {
          target: 'http://localhost:8176',
          changeOrigin: true,
        },


        '/uploads': {
          target: 'http://localhost:8176',
          changeOrigin: true,
        },


        // Proxy Socket.IO connections and WebSocket upgrades.
        '/socket.io': {
          target: 'http://localhost:8176',
          changeOrigin: true,
          ws: true,
        },
      },
    },
  };
});