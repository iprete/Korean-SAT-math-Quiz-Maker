// index.html 에서 실제로 쓰는 Tailwind 클래스만 컴파일해서
// <!-- TAILWIND:START --> ~ <!-- TAILWIND:END --> 사이에 인라인 <style> 로 넣는다.
// (Tailwind Play CDN 은 브라우저에서 CSS 를 매번 컴파일하고 DOM 변화를 계속 감시하므로 느리다)
//
// 사용법: npm install && npm run build:css
// index.html 에 새 Tailwind 클래스를 추가했다면 이 스크립트를 다시 실행해야 스타일이 적용된다.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import postcss from 'postcss';
import tailwindcss from 'tailwindcss';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const file = path.join(root, 'index.html');
const START = '<!-- TAILWIND:START';
const END = '<!-- TAILWIND:END -->';

const html = readFileSync(file, 'utf8');
const s = html.indexOf(START);
const e = html.indexOf(END);
if (s < 0 || e < 0 || e < s) throw new Error('index.html 에 TAILWIND:START / TAILWIND:END 표시가 없습니다.');
const startLineEnd = html.indexOf('-->', s) + 3;

// 이전에 생성한 CSS 자체는 스캔 대상에서 뺀다 (안 쓰는 클래스가 계속 남지 않도록)
const scanned = html.slice(0, startLineEnd) + html.slice(e);

const config = {
  content: [{ raw: scanned, extension: 'html' }],
  theme: { extend: {} },
  plugins: []
};

const input = '@tailwind base;\n@tailwind components;\n@tailwind utilities;\n';
const result = await postcss([tailwindcss(config)]).process(input, { from: undefined });

// 간단한 압축 (주석·불필요한 공백 제거)
const css = result.css
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/\s*\n\s*/g, '')
  .replace(/\s*([{};:,>])\s*/g, '$1')
  .replace(/;}/g, '}')
  .trim();

const out = html.slice(0, startLineEnd) + '\n  <style id="tailwind-css">' + css + '</style>\n  ' + html.slice(e);
writeFileSync(file, out);
console.log(`Tailwind CSS ${(css.length / 1024).toFixed(1)} KB → index.html`);
