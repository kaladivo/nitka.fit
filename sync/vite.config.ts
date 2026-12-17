import { defineConfig } from 'vite'

export default defineConfig({
  base: '/sync/',
  optimizeDeps: { exclude: ['@evolu/sqlite-wasm'] },
  // Change this suffix with either schema so a new tab cannot reuse
  // a SharedWorker that opened the database before the new tables existed.
  worker: {
    format: 'es',
    rolldownOptions: { output: { entryFileNames: 'assets/[name]-v3-[hash].js' } },
  },
  build: {
    target: 'es2022',
    rolldownOptions: {
      input: 'index.ts',
      preserveEntrySignatures: 'strict',
      output: { entryFileNames: 'index.js' },
    },
  },
})
