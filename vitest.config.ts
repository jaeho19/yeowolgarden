import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('.', import.meta.url)) },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    setupFiles: ['./tests/helpers/setup-env.ts'],
    testTimeout: 20_000,
    // next-auth가 'next/server'를 확장자 없이 불러온다. Vite가 풀어 주도록 묶는다
    server: { deps: { inline: ['next-auth'] } },
  },
})
