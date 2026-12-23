import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'
// npm run build   → dist/        the site, plus the reader as one self-contained file
// npm run single  → dist-single/ the whole site in one HTML file
export default defineConfig(({ mode }) => mode === 'reader'
  ? { base: './', plugins: [viteSingleFile()], build: { emptyOutDir: false, rollupOptions: { input: 'reader.html' } } }
  : mode === 'single'
    ? { base: './', plugins: [react(), viteSingleFile()], build: { outDir: 'dist-single', assetsInlineLimit: 1e8 } }
    : { base: './', plugins: [react()] })
