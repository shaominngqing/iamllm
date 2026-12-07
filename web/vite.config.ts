import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { cpSync, writeFileSync } from 'node:fs'

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'keep-embedded-assets-directory',
      closeBundle() {
        for (const dir of ['cmaps','standard_fonts','wasm']) {
          cpSync(new URL('./node_modules/pdfjs-dist/'+dir,import.meta.url),new URL('../internal/webassets/dist/assets/pdf/'+dir,import.meta.url),{recursive:true});
        }
        writeFileSync(new URL('../internal/webassets/dist/.gitkeep', import.meta.url), '')
      },
    },
  ],
  define: {
    __APP_VERSION__: JSON.stringify(process.env.npm_package_version || '0.1.0'),
  },
  base: '/',
  build: { rolldownOptions: { input: ['index.html', 'chat.html'] }, outDir: '../internal/webassets/dist', emptyOutDir: true },
})
