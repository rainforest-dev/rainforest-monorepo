import { copyFileSync } from 'node:fs';

import * as path from 'path';
import dts from 'vite-plugin-dts';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: __dirname,
  cacheDir: '../../node_modules/.vite/libs/page-agent',
  plugins: [
    dts({
      entryRoot: 'src',
      tsconfigPath: path.join(__dirname, 'tsconfig.lib.json'),
    }),
    {
      // Consumers' Tailwind scans dist through tailwind.css.
      name: 'copy-css',
      apply: 'build',
      closeBundle() {
        copyFileSync(
          path.join(__dirname, 'src/tailwind.css'),
          path.join(__dirname, 'dist/tailwind.css'),
        );
      },
    },
  ],
  build: {
    outDir: './dist',
    emptyOutDir: true,
    lib: {
      entry: {
        index: 'src/index.ts',
        react: 'src/react.ts',
        testing: 'src/testing.ts',
      },
      fileName: (format: string, entryName: string) =>
        `${entryName}.${format === 'es' ? 'js' : 'cjs'}`,
      formats: ['es', 'cjs'],
    },
    ssr: true,
  },
  oxc: { jsx: { runtime: 'automatic' } },
  test: {
    watch: false,
    globals: true,
    environment: 'node',
    include: ['src/**/*.test.{ts,tsx}'],
    reporters: ['default'],
    coverage: {
      reportsDirectory: '../../coverage/libs/page-agent',
      provider: 'v8',
    },
  },
});
