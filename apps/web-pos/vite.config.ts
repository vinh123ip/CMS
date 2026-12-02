import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const apiOrigin = process.env.CMS_API_ORIGIN || 'http://127.0.0.1:5000';

const proxyConfig = {
  '/api': {
    target: apiOrigin,
    changeOrigin: true,
  },
  '/docs': {
    target: apiOrigin,
    changeOrigin: true,
  },
  '/openapi.yaml': {
    target: apiOrigin,
    changeOrigin: true,
  },
};

function cmsServiceWorkerPrecache(): Plugin {
  return {
    name: 'cms-sw-precache',
    apply: 'build',
    closeBundle() {
      const distDir = path.resolve(import.meta.dirname, 'dist');
      const swPath = path.join(distDir, 'sw.js');
      if (!fs.existsSync(swPath)) return;

      const collect = (dir: string, relBase = ''): string[] => {
        const entries = fs.readdirSync(dir, { withFileTypes: true });
        const urls: string[] = [];
        for (const entry of entries) {
          const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
          if (entry.isDirectory()) {
            urls.push(...collect(path.join(dir, entry.name), rel));
          } else if (entry.name !== 'sw.js' && !entry.name.endsWith('.map')) {
            urls.push(`/${rel}`);
          }
        }
        return urls;
      };

      const assets = Array.from(new Set(['/', '/index.html', ...collect(distDir)]));
      const swContent = fs.readFileSync(swPath, 'utf-8');
      const stamped = swContent
        .replace('__CMS_PRECACHE_ASSETS__', JSON.stringify(assets))
        .replace('__CMS_CACHE_VERSION__', `cms-pos-shell-${Date.now()}`);
      fs.writeFileSync(swPath, stamped, 'utf-8');
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), cmsServiceWorkerPrecache()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: proxyConfig,
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
    proxy: proxyConfig,
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    globals: true,
    css: false,
  },
});
