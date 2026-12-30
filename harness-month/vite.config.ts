import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
const SERVICE = path.resolve(__dirname, 'mock-service.ts');
const STORE = path.resolve(__dirname, 'mock-store.tsx');
export default defineConfig({
  root: __dirname,
  base: './',
  plugins: [react(), tailwindcss(), {
    name: 'mocks', enforce: 'pre',
    resolveId(src) {
      if (/services\/supabaseService$|services\/db\/expenses$/.test(src)) return SERVICE;
      if (/context\/StoreContext$/.test(src)) return STORE;
      return null;
    },
  }],
  define: { __APP_VERSION__: JSON.stringify('test') },
  resolve: { dedupe: ['react', 'react-dom'] },
  build: { outDir: path.resolve(__dirname, 'dist'), emptyOutDir: true },
});
