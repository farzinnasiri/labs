import { defineConfig } from 'vite';
export default defineConfig({ base: './', server: { port: 5212, strictPort: true }, build: { target: 'es2022', assetsInlineLimit: 0 } });
