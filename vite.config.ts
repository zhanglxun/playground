import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

import { sceneEditorSavePlugin } from './vite/sceneEditorSavePlugin'

export default defineConfig({
  // `sceneEditorSavePlugin` 是 `apply: 'serve'`——只在开发服务器下存在，
  // 生产构建里没有任何写文件的端点。见该文件的注释。
  plugins: [react(), sceneEditorSavePlugin()],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'three',
              test: /node_modules[\\/]three[\\/]/,
              priority: 30,
              maxSize: 450 * 1024,
            },
            {
              name: 'react',
              test: /node_modules[\\/](?:react|react-dom|scheduler)[\\/]/,
              priority: 20,
            },
            {
              name: 'state',
              test: /node_modules[\\/]zustand[\\/]/,
              priority: 10,
            },
          ],
        },
      },
    },
  },
  server: {
    host: '127.0.0.1',
  },
  test: {
    include: ['src/**/*.test.{ts,tsx}'],
    // 把 `public/` 当静态服务器，这样异步加载运行时资产的主题在测试里也能建出世界。
    setupFiles: ['./src/testSetup.ts'],
  },
})
