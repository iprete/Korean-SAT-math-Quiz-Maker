import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// KaTeX CSS 는 글꼴마다 woff2·woff·ttf 를 모두 적어 둔다. 지금 브라우저는 모두 woff2 를 읽으므로
// 나머지 형식은 빼서 빌드 결과(특히 단일 파일 빌드)를 가볍게 한다.
const katexWoff2Only = {
  name: 'katex-woff2-only',
  enforce: 'pre',
  transform(code, id) {
    if (!/katex(\.min)?\.css/.test(id)) return null;
    return code.replace(/,\s*url\([^)]*\.(?:woff|ttf)\)\s*format\("(?:woff|truetype)"\)/g, '');
  }
};

// npm run build        → dist/ (index.html + assets/, PDF 라이브러리는 미리보기를 열 때 받는 별도 청크)
// npm run build:single → dist-single/index.html 하나 (글꼴·스크립트 모두 포함: 오프라인 사용, 'HTML 저장' 기능용)
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [katexWoff2Only, ...(mode === 'single' ? [viteSingleFile()] : [])],
  build: {
    outDir: mode === 'single' ? 'dist-single' : 'dist',
    target: 'es2019',
    assetsInlineLimit: mode === 'single' ? 100_000_000 : 4096,
    chunkSizeWarningLimit: 1000
  }
}));
