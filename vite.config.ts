import { defineConfig } from 'vite'
export default defineConfig({
  build: { target: ['safari15', 'chrome89'] },
  server: { fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/android/**', '**/ios/**'] } }
})
