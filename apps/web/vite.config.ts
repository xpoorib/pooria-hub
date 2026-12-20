import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const apiTarget = process.env.API_ORIGIN ?? 'http://127.0.0.1:8787';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: '0.0.0.0',
    port: Number(process.env.WEB_PORT ?? 5173),
    strictPort: true,
    // Workspace previews proxy every port under *.e2b.app, so the dev server
    // must accept any Host header it is asked to serve.
    allowedHosts: true,
    proxy: {
      '/api': { target: apiTarget, changeOrigin: true },
      '/registry': { target: apiTarget, changeOrigin: true },
    },
  },
  preview: { host: '0.0.0.0', port: Number(process.env.WEB_PORT ?? 4173), allowedHosts: true },
  build: {
    outDir: 'dist',
    sourcemap: false,
    chunkSizeWarningLimit: 1600,
    rollupOptions: {
      output: {
        // Monaco is only reachable through the lazily imported Playground and
        // Lesson pages. Keeping it out of manualChunks lets Rollup place it in a
        // page-scoped chunk instead of pinning 3 MB onto the entry modulepreload.
        manualChunks: {
          react: ['react', 'react-dom', 'react-router-dom'],
        },
      },
    },
  },
});
