import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
const MOCK = path.resolve(__dirname, 'mock-service.ts');
export default defineConfig({
  root: __dirname,
  base: './',
  plugins: [react(), tailwindcss(), {
    name: 'mock-service', enforce: 'pre',
    resolveId(src) { if (src.endsWith('services/supabaseService')) return MOCK; return null; },
  }],
  resolve: { dedupe: ['react', 'react-dom'] },
  build: { outDir: path.resolve(__dirname, 'dist'), emptyOutDir: true },
});
