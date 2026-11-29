import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// GitHub Pages 프로젝트 사이트는 https://<사용자>.github.io/<저장소명>/ 경로에서 열립니다.
// 상대 경로(base: './')로 빌드하면 저장소 이름과 관계없이 동작합니다. (라우팅은 HashRouter 사용)
export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    chunkSizeWarningLimit: 2500,
  },
  test: {
    environment: 'jsdom',
    include: ['tests/unit/**/*.test.ts'],
  },
} as any);
