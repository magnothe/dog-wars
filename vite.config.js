import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  root: path.resolve(import.meta.dirname, 'client'),
  plugins: [react()],
  server: { fs: { allow: [path.resolve(import.meta.dirname)] } },
  build: { outDir: path.resolve(import.meta.dirname, 'client', 'dist'), emptyOutDir: true, chunkSizeWarningLimit: 2000 },
});
