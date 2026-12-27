import net from 'node:net'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

function canConnect(host: string, port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port })
    socket.setTimeout(150)
    socket.once('connect', () => {
      socket.destroy()
      resolve(true)
    })
    socket.once('error', () => {
      socket.destroy()
      resolve(false)
    })
    socket.once('timeout', () => {
      socket.destroy()
      resolve(false)
    })
  })
}

function canBind(host: string, port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const server = net.createServer()
    server.unref()
    server.once('error', () => resolve(false))
    server.listen({ host, port, exclusive: true }, () => {
      server.close(() => resolve(true))
    })
  })
}

async function isPortFree(port: number): Promise<boolean> {
  const [c4, c6] = await Promise.all([
    canConnect('127.0.0.1', port),
    canConnect('::1', port),
  ])
  if (c4 || c6) return false
  const [b4, b6] = await Promise.all([
    canBind('127.0.0.1', port),
    canBind('::1', port),
  ])
  return b4 && b6
}

async function findFreePort(startPort: number, maxTries = 25): Promise<number> {
  for (let port = startPort; port < startPort + maxTries; port++) {
    if (await isPortFree(port)) return port
  }
  return startPort
}

// https://vite.dev/config/
// VITE_BASE_PATH: sub-path the app is served from ("/" for https://nbamodel.app).
export default defineConfig(async ({ command }) => {
  const port = command === 'serve' ? await findFreePort(5173) : 5173
  return {
    base: process.env.VITE_BASE_PATH || '/',
    plugins: [react()],
    server: {
      port,
      strictPort: false,
    },
    preview: {
      port,
      strictPort: false,
    },
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              { name: 'react-vendor', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/, priority: 20 },
              { name: 'supabase-vendor', test: /node_modules[\\/]@supabase[\\/]/, priority: 15 },
            ],
          },
        },
      },
    },
  }
})
