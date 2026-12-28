import { defineConfig } from 'vite'

// During development Vite needs its reload socket. The independently
// hosted production page has no reason to make a connection after loading.
export default defineConfig({
  base: './',
  plugins: [{
    name: 'local-only',
    apply: 'build',
    transformIndexHtml() {
      return [{
        tag: 'meta',
        injectTo: 'head-prepend',
        attrs: {
          'http-equiv': 'Content-Security-Policy',
          content: "default-src 'self'; connect-src 'none'; img-src 'self' data:; media-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'",
        },
      }]
    },
  }],
})
