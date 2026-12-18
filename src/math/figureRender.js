import { FIG_LINE_RE, figIndex, isolateFigures, usedFigures } from '../figures.js';
import { safeImageSrc } from '../utils.js';
import { renderMathInElementSafe } from './render.js';

// 해설을 [그림N] 자리에서 나눠 글(수식 포함)과 그림을 차례로 그린다 (편집기 미리보기용)
export function renderSolutionWithFigures(el, text, diagrams, live = false) {
  const used = usedFigures(text);
  el.innerHTML = '';
  const top = diagrams.filter((_, i) => !used.has(i));
  top.forEach((src) => el.insertAdjacentHTML('beforeend', figImg(src)));
  let buf = [];
  const flush = () => {
    if (!buf.join('').trim()) return (buf = []);
    const div = document.createElement('div');
    el.appendChild(div);
    renderMathInElementSafe(div, buf.join('\n'), !live);
    buf = [];
  };
  isolateFigures(text)
    .split('\n')
    .forEach((line) => {
      const m = line.match(FIG_LINE_RE);
      if (!m) return buf.push(line);
      flush();
      const src = diagrams[figIndex(m[1])];
      el.insertAdjacentHTML('beforeend', src ? figImg(src) : `<div class="text-[11px] text-rose-600">${line.trim()} 그림이 없습니다</div>`);
    });
  flush();
  if (!el.children.length) renderMathInElementSafe(el, '', !live);
}

export const figImg = (src, cls = 'max-h-52 rounded border border-slate-200 my-1.5') =>
  `<img src="${safeImageSrc(src)}" class="${cls}" style="max-width:100%" alt="해설 그림" />`;
