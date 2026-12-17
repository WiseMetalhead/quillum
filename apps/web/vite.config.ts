import compression from 'compression'
import { defineConfig, type Connect, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import Icons from 'unplugin-icons/vite'
import { bundleSharedIcons } from './bundleSharedIcons.ts'

function compressDevModules(): Plugin {
  const modulePrefixes = ['/src/', '/node_modules/', '/@id/', '/@vite/', '/@react-refresh']
  return {
    name: 'quillum-compress-dev-modules',
    apply: 'serve',
    configureServer(server) {
      const compress = compression({
        filter: (request, response) => (
          modulePrefixes.some((prefix) => request.url?.startsWith(prefix))
          && compression.filter(request, response)
        ),
      })
      // The middleware supports Connect; its declarations use Express request types.
      server.middlewares.use(compress as Connect.NextHandleFunction)
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  worker: {
    format: 'es',
  },
  server: {
    proxy: {
      '/ws': {
        target: 'ws://127.0.0.1:8002',
        ws: true,
      },
      '/collaboration/ws': {
        target: 'ws://127.0.0.1:8003',
        ws: true,
      },
    },
  },
  preview: {
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
      },
      '/ws': {
        target: 'ws://127.0.0.1:8002',
        ws: true,
      },
      '/collaboration/ws': {
        target: 'ws://127.0.0.1:8003',
        ws: true,
      },
    },
  },
  plugins: [
    compressDevModules(),
    bundleSharedIcons(),
    react(),
    Icons({
      compiler: 'jsx',
      jsx: 'react',
    }),
  ],
})
