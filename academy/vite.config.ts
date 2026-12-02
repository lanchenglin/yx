import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  root: fileURLToPath(new URL('./', import.meta.url)),
  base: './',
  plugins: [react()],
  publicDir: false,
  build: {
    outDir: fileURLToPath(new URL('../dist/ops-academy', import.meta.url)), emptyOutDir: true,
    // Keep framework bytes cached when a lesson is edited; no runtime course downloads or external CDN.
    rolldownOptions: {output: {codeSplitting: {groups: [
      {name: 'academy-vendor', test: /[\\/]node_modules[\\/]/},
      {name: 'academy-k8s-cases', test: /[\\/]ops-academy[\\/]courses[\\/](?:pod-shutdown|termination-blockers|termination-triage|proxy-modes|service-node-skew)\./},
      {name: 'academy-commands', test: /[\\/]ops-academy[\\/](?:references[\\/]|kubectl-reference\.)/},
    ]}}},
  },
  server: { host: '127.0.0.1', port: 43123, strictPort: true },
  preview: { host: '127.0.0.1', port: 43123, strictPort: true },
});
