import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vitest/config';
import { WxtVitest } from 'wxt/testing/vitest-plugin';

export default defineConfig({
  // Resolve os aliases do WXT, os auto-imports de `#imports` e troca
  // `wxt/browser` pelo fakeBrowser em memória.
  plugins: [WxtVitest()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/__tests__/setup.ts'],
    include: ['src/__tests__/**/*.test.{ts,tsx}'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      // Sem threshold: o alvo é a lógica que quebrou no protótipo.
      include: ['src/core/**', 'src/background/**'],
    },
  },
});
