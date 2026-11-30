import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  build: { outDir: 'game', emptyOutDir: true, target: 'es2022' },
})
