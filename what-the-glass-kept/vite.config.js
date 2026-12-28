import { defineConfig } from 'vite';
export default defineConfig({ base: './', server: { watch: { ignored: ['**/raw/**', '**/tmp/**', '**/progress/**'] } }, build: { target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 1500 } });
