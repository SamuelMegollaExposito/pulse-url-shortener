import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/**
 * Vite configuration.
 *
 * In development the dev server proxies `/api` to the backend, so the browser talks to a
 * single origin (no CORS preflights) exactly like in the Docker/nginx deployment.
 */
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: process.env.VITE_API_PROXY_TARGET ?? 'http://localhost:3000',
        changeOrigin: true,
      },
    },
  },
  build: {
    rollupOptions: {
      output: {
        // Keep the charting library in its own long-term cacheable chunk.
        manualChunks: { charts: ['recharts'] },
      },
    },
  },
});
