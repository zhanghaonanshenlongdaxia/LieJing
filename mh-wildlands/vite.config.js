import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// 构建产物是单个自包含的 dist/index.html，双击即可运行（不依赖服务器与外网资源）
export default defineConfig({
  base: './',
  plugins: [viteSingleFile()],
  // GLB 模型要按资源处理（?inline 内联成 base64），否则 vite 会当成 JS 去解析
  assetsInclude: ['**/*.glb'],
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 8000,
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
  },
});
