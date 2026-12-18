import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// GitHub Pages serves the site from /athena-study/
export default defineConfig({
  base: '/athena-study/',
  plugins: [react()],
  build: { chunkSizeWarningLimit: 1500 },
});
