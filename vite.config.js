import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

// Everything is inlined, so dist/index.html opens with a double-click.
export default defineConfig({ assetsInclude: ['**/*.glb'], plugins: [viteSingleFile()], build: { chunkSizeWarningLimit: 5000 } })
