import { escapeHtml, safeImageSrc } from '../utils.js';
import { NJE_THEMES, essayLabels, getExamFontClass } from '../config.js';
import { FIG_LINE_RE, figIndex, getDiagrams, isolateFigures, usedFigures } from '../figures.js';
import { fitMathOverflow } from '../math/fit.js';
import { mathEscHtml, renderMathInElementSafe } from '../math/render.js';
import { getActiveExam, saveState } from '../store.js';
import { adjustEssayCounts, attachEssayPoints, essaySourceHtml, paginateEssay, paginateRubric, rubricSourceHtml } from './essay.js';

// ---------- 9. PREVIEW & PDF RENDERER (N제 vs 2028 모의고사) ----------
export function openPreviewModal() {
  renderPrintArea();
  document.getElementById('previewModal').classList.remove('hidden');
  // PDF 버튼을 누르기 전에 라이브러리를 백그라운드에서 미리 받아 둔다
  const warm = () => loadPdfLibs().catch(() => {});
  if ('requestIdleCallback' in window) requestIdleCallback(warm, { timeout: 2000 });
  else setTimeout(warm, 300);
}

// ---------- PDF 라이브러리 지연 로드 ----------
// html2canvas(1.0.0 고정 — 예전 html2pdf 번들과 같은 결과물) 와 jsPDF 는 별도 청크로 나뉘어
// 미리보기를 열 때 처음 받는다.
let pdfLibsPromise = null;
export function loadPdfLibs() {
  if (!pdfLibsPromise) {
    pdfLibsPromise = Promise.all([import('html2canvas'), import('jspdf')])
      .then(([h, j]) => ({ html2canvas: h.default || h, jsPDF: j.jsPDF }))
      .catch((err) => {
        pdfLibsPromise = null;
        throw err;
      });
  }
  return pdfLibsPromise;
}
// PDF 캡처 시 복제하지 않아도 되는 영역 (모두 미리보기와 레이아웃상 무관)
export const PDF_SKIP_IDS = new Set([
  'dashboardView',
  'editorView',
  'mathModal',
  'settingsModal',
  'backupModal',
  'newExamModal',
  'shareExamModal',
  'pasteProblemModal',
  'inputDialogModal',
  'toast'
]);

function chunkArray(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}
// 배점 [n점] 을 붙일 자리: 평가원 문제지처럼 '발문(물음)' 바로 뒤.
// - 마지막 박스 뒤에 글이 있으면 그 글 끝 (박스 아래 물음)
// - 아니면 박스 바깥 문장 중 마지막으로 '?'·'~시오.' 로 끝나는 문장 뒤 ('(단, …)' 단서가 붙어 있으면 단서 뒤)
//   예) 본문 [박스 조건] …고른 것은? [4점] [박스 〈보기〉]
// 마땅한 자리가 없으면 null
const BOX_RE = /\[박스\][\s\S]*?\[\/박스\]/g;
const DAN_RE = /\s*\(\s*단[\s,][^()]*(?:\([^()]*\)[^()]*)*\)\s*$/;
const isQuestionEnd = (seg) => /(\?|시오\.?)$/.test(seg.replace(DAN_RE, ''));
function pointsSlot(text) {
  const src = (text || '').trim();
  if (!src) return null;
  const boxes = [...src.matchAll(BOX_RE)];
  if (!boxes.length) return src.length;
  const last = boxes[boxes.length - 1];
  if (src.slice(last.index + last[0].length).trim()) return src.length;
  for (let i = boxes.length - 1; i >= 0; i--) {
    const from = i ? boxes[i - 1].index + boxes[i - 1][0].length : 0;
    const seg = src.slice(from, boxes[i].index).trimEnd();
    if (isQuestionEnd(seg)) return from + seg.length;
  }
  return null;
}
function insertPoints(text, pos, pts) {
  const src = (text || '').trim();
  const tag = ' [' + pts + '점]';
  const boxes = [...src.matchAll(BOX_RE)];
  if (pos === src.length && boxes.length) {
    // 박스 아래 물음은 새 줄에서 시작
    const last = boxes[boxes.length - 1];
    const lastEnd = last.index + last[0].length;
    return src.slice(0, lastEnd) + '\n' + src.slice(lastEnd).trim() + tag;
  }
  if (pos === src.length) return src + tag;
  return src.slice(0, pos) + tag + '\n' + src.slice(pos).trimStart();
}
function attachPoints(text, pts) {
  const pos = pointsSlot(text);
  return pos === null ? (text || '').trim() + ' [' + pts + '점]' : insertPoints(text, pos, pts);
}
// 박스 아래 본문(stemAfter)이 있는 문항: 물음이 아래 본문에 있으면 거기, 아래 본문이 박스뿐이면 위 본문의 물음 뒤
function placePoints(q) {
  const after = (q.stemAfter || '').trim();
  if (!after) return { stem: attachPoints(q.stem, q.points), after: '' };
  const posAfter = pointsSlot(after);
  if (posAfter !== null) return { stem: q.stem, after: insertPoints(after, posAfter, q.points) };
  // 위 본문이 물음으로 끝나면 (예: …고른 것은?) 그 뒤에
  const stem = (q.stem || '').trim();
  if (isQuestionEnd(stem)) return { stem: stem + ' [' + q.points + '점]', after };
  return { stem: q.stem, after: after + ' [' + q.points + '점]' };
}
// 해설 덩어리 안에서 잘라도 글자가 안 잘리는 높이들 (덩어리 위쪽 기준 px, 줄과 줄 사이)
// 글자 줄·그림·줄 안 수식은 쪼개지지 않는 한 덩어리로 본다. 여러 줄 수식($$…$$, aligned 등)은 줄 사이에서,
// [박스] 는 상자 안의 줄 사이에서도 자를 수 있다 (분수·근호·괄호 묶음은 쪼개지 않음).
const KATEX_ATOMS = '.mfrac, .sqrt, .minner, .op-limits, .accent, .delimsizing, svg';
function lineCuts(item) {
  const base = item.getBoundingClientRect().top;
  const spans = [];
  const add = (el) => {
    for (const r of el.getClientRects()) if (r.height > 0) spans.push([r.top - base, r.bottom - base]);
  };
  const range = document.createRange();
  const walker = document.createTreeWalker(item, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.nodeValue.trim()) continue;
    const host = n.parentElement;
    if (host.closest('.katex-mathml')) continue;
    // 줄 안 수식은 통째로 (아래에서 따로 넣음), 여러 줄 수식 안의 글자는 낱낱이
    if (host.closest('.katex') && !host.closest('.katex-display')) continue;
    range.selectNodeContents(n);
    add(range);
  }
  item.querySelectorAll('img').forEach(add);
  item.querySelectorAll('.katex').forEach((k) => {
    if (k.closest('.katex-display')) return;
    add(k);
    k.querySelectorAll('svg').forEach(add); // √ 기호 등은 수식 상자 밖으로 조금 튀어나온다
  });
  item.querySelectorAll('.katex-display').forEach((d) => {
    d.querySelectorAll(KATEX_ATOMS).forEach((el) => {
      if (!el.parentElement.closest(KATEX_ATOMS)) add(el);
    });
  });
  spans.sort((a, b) => a[0] - b[0]);
  const cuts = [];
  let bottom = -Infinity;
  for (const [t, b] of spans) {
    // 위 줄 바로 아래에서 자른다 (아래 줄 글자의 윗부분이 앞 조각에 비치지 않도록)
    if (bottom > -Infinity && t >= bottom) cuts.push(bottom + Math.min(2, (t - bottom) / 2));
    bottom = Math.max(bottom, b);
  }
  return cuts;
}
// 덩어리의 [start, end) 높이 부분만 보이는 조각 (내용은 복제하고 위를 음수 여백으로 밀어 올려 잘라 보인다)
function sliceItem(item, start, end, first) {
  const wrap = document.createElement('div');
  wrap.className = 'sol-item sol-slice min-w-0' + (first && item.classList.contains('sol-first') ? ' sol-first' : '');
  // position:relative — KaTeX 의 보이지 않는 absolute 요소(MathML)까지 이 조각 안에 가둔다 (안 그러면 쪽이 넘친 것으로 잡힘)
  wrap.style.cssText = `position:relative;height:${end - start}px;overflow:hidden`;
  const inner = item.cloneNode(true);
  inner.classList.remove('sol-item', 'sol-first');
  inner.style.cssText = `display:flow-root;margin-top:${-start}px`;
  wrap.appendChild(inner);
  return wrap;
}
async function paginateSolutions(area) {
  const src = area.querySelector('#solSource');
  if (!src || src.dataset.paged) return;
  src.dataset.paged = '1';
  const accent = src.dataset.accent;
  const title = escapeHtml(src.dataset.title);
  const quick = src.querySelector('.sol-quick');
  const items = [...src.querySelectorAll('.sol-item')];
  await Promise.all([...src.querySelectorAll('img')].map((im) => (im.decode ? im.decode().catch(() => {}) : null)));

  const PAGE_H = (297 * 96) / 25.4;
  const PAD = 40;
  const SOL_FIRST_MT = 24; // CSS 의 .sol-item.sol-first margin-top 과 같아야 함
  const makePage = (first) => {
    const pg = document.createElement('div');
    pg.className = 'print-page bg-white shadow-md text-slate-900';
    pg.style.cssText = `padding:${PAD}px;`;
    pg.innerHTML = `
      <div class="sol-top" style="display:flow-root">
        <div class="border-b-2 pb-2 mb-5" style="border-color:${accent}">
          <h3 class="text-lg font-bold" style="color:${accent}">${title}</h3>
        </div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;column-gap:32px;align-items:start">
        <div class="sol-col" style="display:flex;flex-direction:column;gap:0;min-width:0"></div>
        <div class="sol-col" style="display:flex;flex-direction:column;gap:0;min-width:0"></div>
      </div>`;
    if (first && quick) pg.querySelector('.sol-top').appendChild(quick);
    area.insertBefore(pg, src);
    pg.cap = PAGE_H - PAD * 2 - pg.querySelector('.sol-top').offsetHeight - 8;
    pg.cols = pg.querySelectorAll('.sol-col');
    return pg;
  };

  // 높이는 한 번만 읽는다 (실제 열과 같은 flex column 조건, 폭 341px)
  const prevDisplay = src.style.display;
  const prevDirection = src.style.flexDirection;
  src.style.display = 'flex';
  src.style.flexDirection = 'column';
  const heights = items.map((it) => it.getBoundingClientRect().height);
  // 한 단에 다 들어가기 어려운 긴 덩어리는 잘라도 되는 높이(줄과 줄 사이)를 미리 재 둔다
  const cuts = items.map((it, i) => (heights[i] > 300 ? lineCuts(it) : []));
  src.style.display = prevDisplay;
  src.style.flexDirection = prevDirection;

  // 이후에는 레이아웃을 읽지 않고 계산만으로 나눈다
  let pg = makePage(true);
  let c = 0,
    used = 0,
    count = 0;
  const nextCol = () => {
    if (c === 0) c = 1;
    else {
      pg = makePage(false);
      c = 0;
    }
    used = 0;
    count = 0;
  };
  const place = (node, add) => {
    pg.cols[c].appendChild(node);
    used += add;
    count++;
  };
  const MIN_PIECE = 70; // 남은 자리가 이보다 작으면 잘라 넣지 않고 다음 단에서 시작

  items.forEach((it, i) => {
    const h = heights[i];
    const mt = it.classList.contains('sol-first') ? SOL_FIRST_MT : 0;
    if ((count ? used + mt : 0) + h <= pg.cap) {
      place(it, h + (count ? mt : 0));
      return;
    }
    // 빈 단에는 들어가는 덩어리 → 예전처럼 통째로 다음 단으로
    if (h <= pg.cap || !cuts[i].length) {
      if (count) nextCol();
      place(it, h); // 줄 경계를 못 찾은 아주 큰 덩어리는 그대로 (넘침 표시됨)
      return;
    }
    // 한 단보다 긴 덩어리: 줄과 줄 사이에서 잘라 여러 단·쪽에 이어 싣는다
    if (count && pg.cap - used - mt < MIN_PIECE) nextCol();
    let start = 0;
    let first = true;
    for (let guard = 0; start < h - 0.5 && guard < 200; guard++) {
      const lead = count && first ? mt : 0;
      const room = pg.cap - used - (count ? lead : 0);
      if (h - start <= room) {
        place(sliceItem(it, start, h, first), (count ? lead : 0) + h - start);
        break;
      }
      let cut = 0;
      for (const y of cuts[i]) if (y > start + 1 && y <= start + room) cut = y;
      if (!cut) {
        if (count) {
          nextCol();
          continue;
        }
        cut = start + room; // 한 줄이 한 단보다 높은 경우: 어쩔 수 없이 단 높이에서 자른다
      }
      place(sliceItem(it, start, cut, first), (count ? lead : 0) + cut - start);
      start = cut;
      first = false;
      nextCol();
    }
  });
  src.remove();
}

function mathOpen(s) {
  let st = 0,
    m;
  const re = /\$\$|\$/g;
  while ((m = re.exec(s))) {
    if (m[0] === '$$') {
      if (st === 0) st = 2;
      else if (st === 2) st = 0;
    } else {
      if (st === 0) st = 1;
      else if (st === 1) st = 0;
    }
  }
  return st !== 0;
}

function splitSolLines(text) {
  const out = [];
  let acc = null;
  (text || '').split('\n').forEach((ln) => {
    acc = acc === null ? ln : acc + '\n' + ln;
    const boxOpen = (acc.match(/\[박스\]/g) || []).length > (acc.match(/\[\/박스\]/g) || []).length;
    if (!mathOpen(acc) && !boxOpen) {
      out.push(acc);
      acc = null;
    }
  });
  if (acc !== null) out.push(acc);
  while (out.length && !out[0].trim()) out.shift();
  while (out.length && !out[out.length - 1].trim()) out.pop();
  return out.length ? out : [''];
}
export function renderPrintArea() {
  const ex = getActiveExam();
  if (!ex) return;
  const incProb = document.getElementById('optIncludeProblems').checked;
  const incSol = document.getElementById('optIncludeSolutions').checked;
  const incQuick = document.getElementById('optQuickAnswers').checked;
  const area = document.getElementById('printArea');
  const symbols = ['①', '②', '③', '④', '⑤'];
  const isMock = ex.mode === 'mock';
  const isEssay = ex.mode === 'essay';
  const essayCtl = document.getElementById('essayPreviewCtl');
  if (essayCtl) {
    essayCtl.classList.toggle('hidden', !isEssay);
    document.getElementById('essayPreviewLayout').value = ex.essayLayout === 'manual' ? 'manual' : 'auto';
    document.getElementById('optRubricWrap').classList.toggle('hidden', !isEssay);
  }
  const incRubric = isEssay && document.getElementById('optRubric').checked;
  const theme = NJE_THEMES.find((t) => t.id === ex.themeId) || NJE_THEMES[0];

  let html = '';

  if (incProb) {
    if (isEssay) {
      // ===== 논술 양식: 높이를 잰 뒤 쪽에 나눠 담는다 (paginateEssay) =====
      html += essaySourceHtml(ex);
    } else if (isMock) {
      // ===== 2028학년도 평가원 예시문항 모의고사 양식 (쪽당 2~4문항 가변 배치) =====
      const KICE_2028_PAGES = [
        { left: 2, right: 2 }, // P1: 1~4 (4문항)
        { left: 2, right: 1 }, // P2: 5~7 (3문항)
        { left: 2, right: 1 }, // P3: 8~10 (3문항)
        { left: 1, right: 1 }, // P4: 11~12 (2문항)
        { left: 1, right: 1 }, // P5: 13~14 (2문항)
        { left: 1, right: 1 }, // P6: 15~16 (2문항)
        { left: 1, right: 1 }, // P7: 17~18 (2문항)
        { left: 1, right: 1 }, // P8: 19~20 (2문항)
        { left: 1, right: 2 }, // P9: 21, 22~23 (3문항)
        { left: 2, right: 1 }, // P10: 24~25, 26 (3문항)
        { left: 1, right: 1 }, // P11: 27~28 (2문항)
        { left: 1, right: 1 } // P12: 29~30 (2문항)
      ];

      const allItems = ex.questions.map((q, idx) => ({ q, num: idx + 1 }));
      const layoutMode = ex.mockLayout || 'kice2028';
      const builtPages = [];

      if (layoutMode === 'kice2028') {
        let cursor = 0;
        let pSpecIdx = 0;
        while (cursor < allItems.length) {
          const spec = KICE_2028_PAGES[pSpecIdx] || { left: 1, right: 1 };
          const leftCol = allItems.slice(cursor, cursor + spec.left);
          cursor += spec.left;
          const rightCol = allItems.slice(cursor, cursor + spec.right);
          cursor += spec.right;
          builtPages.push({ leftCol, rightCol });
          pSpecIdx++;
        }
      } else {
        // Auto + manual break pagination (2~4 questions per page based on height/boxes/images/4pt)
        const isTall = (q) => !!(q.boxText && q.boxText.trim()) || !!q.stemImage || (q.points >= 4 && (q.stem || '').length > 90);
        let curPage = { leftCol: [], rightCol: [] };
        let targetCol = 'leftCol';

        const pushNewPage = () => {
          if (curPage.leftCol.length || curPage.rightCol.length) builtPages.push(curPage);
          curPage = { leftCol: [], rightCol: [] };
          targetCol = 'leftCol';
        };

        allItems.forEach((item, idx) => {
          const brk = item.q.pageBreak || 'auto';
          if (idx > 0) {
            if (brk === 'page') {
              pushNewPage();
            } else if (brk === 'col') {
              if (targetCol === 'leftCol') targetCol = 'rightCol';
              else pushNewPage();
            } else {
              const colArr = curPage[targetCol];
              const colHasTall = colArr.some((x) => isTall(x.q));
              if (colArr.length >= 2 || (colArr.length >= 1 && (colHasTall || isTall(item.q)))) {
                if (targetCol === 'leftCol') targetCol = 'rightCol';
                else pushNewPage();
              }
            }
          }
          curPage[targetCol].push(item);
        });
        if (curPage.leftCol.length || curPage.rightCol.length) builtPages.push(curPage);
      }

      if (builtPages.length === 0) builtPages.push({ leftCol: [], rightCol: [] });
      const totalPages = builtPages.length;
      let firstSaShown = false;

      builtPages.forEach(({ leftCol, rightCol }, pIdx) => {
        const pageNum = pIdx + 1;
        const isFirst = pageNum === 1;
        const isLast = pageNum === totalPages;
        const isOdd = pageNum % 2 === 1;

        const renderMockQuestion = (item) => {
          const { q, num } = item;
          let sectionBadge = '';
          if (isFirst && num === 1 && q.type === 'mc') {
            sectionBadge = `<div class="mb-4"><span class="inline-block border-[1.4px] border-black px-3.5 py-0.5 text-[12.5px] font-bold tracking-wide">5지선다형</span></div>`;
          } else if (!firstSaShown && q.type === 'sa') {
            firstSaShown = true;
            sectionBadge = `<div class="mb-4"><span class="inline-block border-[1.4px] border-black px-3.5 py-0.5 text-[12.5px] font-bold tracking-wide">단답형</span></div>`;
          }
          return `
                <div class="flex-1 flex flex-col justify-start pb-4 break-inside-avoid">
                  ${sectionBadge}
                  <div class="text-[13.5px] leading-[1.75] text-black">
                    <span class="font-bold mr-1 font-sans">${num}.</span>
                    <span class="p-math" data-raw="${encodeURIComponent(placePoints(q).stem)}"></span>
                  </div>
                  ${
                    q.boxText && q.boxText.trim()
                      ? `
                    <div class="border border-black px-3 py-2.5 mt-3 text-[12.5px] leading-[1.7] text-black p-math box-math" data-raw="${encodeURIComponent(q.boxText)}"></div>
                  `
                      : ''
                  }
                  ${
                    q.stemAfter && q.stemAfter.trim()
                      ? `
                    <div class="mt-2.5 text-[13.5px] leading-[1.75] text-black p-math" data-raw="${encodeURIComponent(placePoints(q).after)}"></div>
                  `
                      : ''
                  }
                  ${
                    q.stemImage
                      ? `
                    <div class="mt-3 flex justify-center">
                      <img src="${safeImageSrc(q.stemImage)}" class="max-h-48 object-contain" alt="문제 그림" />
                    </div>
                  `
                      : ''
                  }
                  ${
                    q.type === 'mc'
                      ? `
                    <div class="choices-grid grid grid-cols-5 gap-1 mt-3.5 text-[13px] text-black">
                      ${q.choices.map((c, ci) => `<div class="flex items-baseline gap-1"><span>${symbols[ci]}</span><span class="p-math choice-math" data-raw="${encodeURIComponent(c)}"></span></div>`).join('')}
                    </div>`
                      : ''
                  }
                </div>`;
        };

        const padCol = (colItems) => {
          let out = colItems.map(renderMockQuestion).join('');
          if (colItems.length === 1) {
            out += `<div class="flex-1"></div>`;
          }
          return out;
        };

        html += `
              <div class="print-page ${getExamFontClass(ex)} bg-white shadow-md px-12 py-10 text-black flex flex-col justify-between">
                <div class="flex-1 flex flex-col">
                  ${
                    isFirst
                      ? `
                    <div class="border-b-[1.5px] border-black pb-2.5 mb-4">
                      <div class="flex items-center justify-between">
                        <div class="w-24"></div>
                        <div class="text-center text-[15px] font-bold tracking-tight font-kice-gothic">${escapeHtml(ex.title || ex.headerText || '모의고사 문제지')}</div>
                        <div class="w-24 text-right text-[28px] font-bold leading-none font-kice-gothic">${pageNum}</div>
                      </div>
                      <div class="flex items-center justify-between mt-1.5">
                        <div class="w-24">
                          <span class="inline-block border-[1.2px] border-black rounded-full px-3.5 py-0.5 text-[13px] font-bold font-kice">${escapeHtml(ex.periodText || '제 2 교시')}</span>
                        </div>
                        <div class="text-[30px] font-extrabold tracking-[0.08em] leading-tight font-kice-gothic">${escapeHtml(ex.subjectText || '수학 영역')}</div>
                        <div class="w-24"></div>
                      </div>
                    </div>
                  `
                      : `
                    <div class="border-b-[1.5px] border-black pb-1.5 mb-5 flex items-baseline justify-between font-kice-gothic">
                      <div class="text-[24px] font-bold w-16 leading-none">${!isOdd ? pageNum : ''}</div>
                      <div class="text-[22px] font-extrabold tracking-[0.08em]">${escapeHtml(ex.subjectText || '수학 영역')}</div>
                      <div class="text-[24px] font-bold w-16 text-right leading-none">${isOdd ? pageNum : ''}</div>
                    </div>
                  `
                  }

                  <div class="grid grid-cols-2 gap-10 relative flex-1 min-h-[225mm]">
                    <div class="absolute left-1/2 top-0 bottom-0 w-px bg-black"></div>
                    <div class="pr-2 flex flex-col h-full min-w-0">
                      ${padCol(leftCol)}
                    </div>
                    <div class="pl-2 flex flex-col h-full justify-between min-w-0">
                      <div class="flex-1 flex flex-col">
                        ${padCol(rightCol)}
                      </div>
                      ${
                        isLast
                          ? `
                        <div class="border border-black px-3 py-2 text-[11px] leading-snug mt-4">
                          <div class="font-bold">* 확인 사항</div>
                          <div class="mt-0.5">◦ 답안지의 해당란에 필요한 내용을 정확히 기입(표기)했는지 확인하시오.</div>
                        </div>
                      `
                          : ''
                      }
                    </div>
                  </div>
                </div>

                <div class="mt-6 pt-2 flex items-center justify-between text-[10px]">
                  <div class="w-1/3"></div>
                  <div class="kice-page-box font-sans"><span class="cur">${pageNum}</span><span class="tot">${totalPages}</span></div>
                  <div class="w-1/3 text-right text-[10px] text-[#2b5b9e] font-sans">${escapeHtml(ex.footerText || '')}</div>
                </div>
              </div>`;
      });
    } else {
      // ===== N제 버전 (1페이지당 1문항 또는 2문항 설정) =====
      const qpp = Number(ex.questionsPerPage) === 1 ? 1 : 2;
      const pages = chunkArray(
        ex.questions.map((q, idx) => ({ q, num: idx + 1 })),
        qpp
      );
      pages.forEach((pageItems, pIdx) => {
        html += `
              <div class="print-page ${getExamFontClass(ex)} bg-white shadow-md p-10 text-slate-900 flex flex-col justify-between">
                <div>
                  ${
                    ex.headerText && ex.headerText.trim()
                      ? `
                    <div class="border-b pb-2 mb-6 text-xs font-semibold" style="border-color:${theme.accent};color:${theme.accent}">${escapeHtml(ex.headerText)}</div>
                  `
                      : '<div class="mb-2"></div>'
                  }
                  <div class="${qpp === 1 ? 'space-y-8' : 'space-y-12'}">
                    ${pageItems
                      .map(
                        ({ q, num }) => `
                      <div class="break-inside-avoid ${qpp === 1 ? 'min-h-[190mm]' : 'min-h-[92mm]'} flex flex-col justify-between border-b border-dashed border-slate-200 pb-6">
                        <div class="space-y-3">
                          <div class="flex items-center gap-2">
                            <span class="font-bold text-lg" style="color:${theme.accent}">${String(num).padStart(2, '0')}.</span>
                            <span class="text-[11px] px-2 py-0.5 rounded font-semibold" style="background:${theme.badgeBg};color:${theme.badgeText}">${escapeHtml(q.points)}점</span>
                            ${q.source ? `<span class="text-xs text-slate-400">${escapeHtml(q.source)}</span>` : ''}
                          </div>
                          <div class="p-math text-[15px] leading-relaxed" data-raw="${encodeURIComponent(q.stem)}"></div>
                          ${
                            q.boxText && q.boxText.trim()
                              ? `
                            <div class="border border-slate-800 px-3.5 py-2.5 text-sm leading-relaxed bg-white p-math box-math" data-raw="${encodeURIComponent(q.boxText)}"></div>
                          `
                              : ''
                          }
                          ${
                            q.stemAfter && q.stemAfter.trim()
                              ? `
                            <div class="p-math text-[15px] leading-relaxed" data-raw="${encodeURIComponent(q.stemAfter)}"></div>
                          `
                              : ''
                          }
                          ${
                            q.stemImage
                              ? `
                            <div class="pt-1 flex justify-center">
                              <img src="${safeImageSrc(q.stemImage)}" class="max-h-56 object-contain rounded" alt="문제 그림" />
                            </div>
                          `
                              : ''
                          }
                          ${
                            q.type === 'mc'
                              ? `
                            <div class="choices-grid grid grid-cols-5 gap-2 pt-2 text-sm">
                              ${q.choices.map((c, ci) => `<div class="flex items-baseline gap-1"><span>${symbols[ci]}</span><span class="p-math" data-raw="${encodeURIComponent(c)}"></span></div>`).join('')}
                            </div>`
                              : ''
                          }
                        </div>
                        <div class="text-[10px] text-slate-300 pt-4">MEMO</div>
                      </div>
                    `
                      )
                      .join('')}
                  </div>
                </div>
                <div class="pt-4 mt-4 border-t border-slate-100 flex items-center justify-between text-xs">
                  <div class="text-[11px] text-slate-400">${escapeHtml(ex.footerText || '')}</div>
                  <div class="flex items-center gap-2.5">
                    <span class="text-slate-400/80 text-[11px]">${escapeHtml(ex.title)}</span>
                    <span class="font-bold text-slate-700">${pIdx + 1}</span>
                  </div>
                </div>
              </div>`;
      });
    }
  }

  if (incSol) {
    const accent = isMock || isEssay ? '#111827' : theme.accent;
    const bgSoft = isMock || isEssay ? '#f8fafc' : theme.bgSoft;
    const essayLbl = isEssay ? essayLabels(ex.questions) : null;
    const qName = (i) => (essayLbl ? `[${essayLbl[i]}]` : `${i + 1}번`);
    html += `
          <div id="solSource" data-accent="${accent}" data-title="${escapeHtml(ex.title || '')} · 해설지" style="position:absolute;left:-10000px;top:0;width:341px;visibility:hidden">
            <div class="sol-quick">
              ${
                incQuick
                  ? `
                <div class="mb-6 p-3 rounded-xl border border-slate-200" style="background:${bgSoft}">
                  <div class="text-xs font-bold mb-2" style="color:${accent}">빠른 정답</div>
                  <div class="flex flex-wrap gap-2">
                    ${ex.questions
                      .map((q, i) => {
                        const ansDisp = q.type === 'mc' ? symbols[Number(q.answer) - 1] || q.answer || '미지정' : q.answer;
                        if (isEssay && !String(q.answer || '').trim()) return '';
                        return `<span class="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs font-semibold">${qName(i)} ${isEssay ? `<span class="p-math" data-raw="${encodeURIComponent(ansDisp)}"></span>` : escapeHtml(ansDisp)}</span>`;
                      })
                      .join('')}
                  </div>
                </div>`
                  : ''
              }
            </div>
                            ${ex.questions
                              .map((q, i) =>
                                splitSolLines(isolateFigures(q.solution))
                                  .map(
                                    (ln, k, arr) => `
              <div class="sol-item min-w-0 ${k === 0 ? 'sol-first' : ''}">
                ${
                  k === 0
                    ? `
                  <div class="font-bold text-sm mb-1.5" style="color:${accent}">${qName(i)} 해설</div>
                  ${(() => {
                    // [그림N] 자리 표시가 없는 그림은 해설 맨 위에
                    const used = usedFigures(q.solution);
                    return getDiagrams(q)
                      .filter((_, d) => !used.has(d))
                      .map(
                        (src) =>
                          `<img src="${safeImageSrc(src)}" class="rounded border border-slate-200 my-1" style="max-height:190px;max-width:100%" alt="해설 그림" />`
                      )
                      .join('');
                  })()}
                `
                    : ''
                }
                ${
                  FIG_LINE_RE.test(ln)
                    ? (() => {
                        const src = getDiagrams(q)[figIndex(ln.match(FIG_LINE_RE)[1])];
                        return src
                          ? `<div class="my-1.5"><img src="${safeImageSrc(src)}" class="rounded border border-slate-200" style="max-height:190px;max-width:100%" alt="해설 그림" /></div>`
                          : '';
                      })()
                    : ln.trim()
                      ? `<div class="p-math text-sm leading-relaxed text-slate-700" data-raw="${encodeURIComponent(ln)}"></div>`
                      : `<div style="height:12px"></div>`
                }
              </div>
            `
                                  )
                                  .join('')
                              )
                              .join('')}
          </div>`;
  }

  if (incRubric) html += rubricSourceHtml(ex);

  area.innerHTML =
    html || '<div class="bg-white p-8 rounded-xl text-center text-sm text-slate-500">출력할 항목(문제/해설)을 선택하세요.</div>';
  area.querySelectorAll('.p-math').forEach((el) => {
    renderMathInElementSafe(el, decodeURIComponent(el.dataset.raw));
  });

  const fitChoices = () => {
    let grids = [...area.querySelectorAll('.choices-grid')];
    for (const cols of [5, 3, 1]) {
      if (!grids.length) break;
      grids.forEach((g) => {
        g.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
      });
      if (cols === 1) break;
      grids = grids.filter((g) => [...g.children].some((c) => c.scrollWidth > c.clientWidth + 1));
    }
  };

  const loadMathFonts = () => {
    if (!(document.fonts && document.fonts.load)) return Promise.resolve();
    return Promise.all(
      ['16px KaTeX_Main', 'italic 16px KaTeX_Math', '16px KaTeX_Size1', '16px KaTeX_Size2', '16px KaTeX_AMS'].map((f) =>
        document.fonts.load(f).catch(() => {})
      )
    )
      .then(() => document.fonts.ready)
      .catch(() => {});
  };
  // 폰트 로딩 → 수식 줄바꿈/축소 → 선지 배치 → 해설 쪽 나누기 순서로 실행
  const token = ++printRenderToken;
  printReady = loadMathFonts()
    .then(() => new Promise((r) => requestAnimationFrame(r)))
    .then(async () => {
      if (token !== printRenderToken) return;
      fitMathOverflow(area);
      fitChoices();
      attachEssayPoints(area);
      await paginateEssay(area, ex, (k, d) => {
        if (!adjustEssayCounts(ex, k, d)) return;
        ex.updatedAt = new Date().toISOString().slice(0, 10);
        saveState();
        renderPrintArea();
      });
      if (token !== printRenderToken) return;
      await paginateSolutions(area);
      if (token !== printRenderToken) return;
      await paginateRubric(area, ex);
      if (token !== printRenderToken) return;
      markOverflowPages(area);
    })
    .catch((err) => console.error(err));
}

// 화면에 적용된 스타일시트를 독립 HTML 에 넣을 수 있게 모은다.
// 같은 출처의 시트는 규칙을 그대로 <style> 로 옮기고(상대 url 은 절대 주소로), 읽을 수 없는 외부 시트(구글 글꼴)는 <link> 로 둔다.
// embedFonts 이면 같은 출처 글꼴 파일(KaTeX woff2)을 data: URL 로 넣어 파일만 있어도 수식이 제대로 보이게 한다.
async function collectPageCss(embedFonts) {
  const parts = [];
  for (const sheet of document.styleSheets) {
    if (!sheet.ownerNode || !sheet.ownerNode.closest('head')) continue;
    let rules = null;
    try {
      rules = sheet.cssRules;
    } catch (e) {
      /* 다른 출처 시트 */
    }
    if (!rules) {
      if (sheet.href) parts.push(`<link rel="stylesheet" href="${mathEscHtml(sheet.href)}" />`);
      continue;
    }
    const base = sheet.href || location.href;
    const text = [...rules]
      .map((r) => r.cssText)
      .join('\n')
      .replace(/url\((['"]?)([^'")]+)\1\)/g, (m, q, u) => (u.startsWith('data:') ? m : `url("${new URL(u, base).href}")`));
    parts.push(text);
  }
  let html = parts.map((p) => (p.startsWith('<link') ? p : `<style>${p.replace(/<\/style/gi, '<\\/style')}</style>`)).join('\n');
  if (embedFonts) {
    const urls = [...new Set([...html.matchAll(/url\("([^"]+\.woff2)"\)/g)].map((m) => m[1]))].filter(
      (u) => new URL(u).origin === location.origin
    );
    const dataUrls = await Promise.all(
      urls.map((u) =>
        fetch(u)
          .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(r.status))))
          .then(
            (b) =>
              new Promise((res) => {
                const fr = new FileReader();
                fr.onload = () => res(fr.result);
                fr.onerror = () => res(null);
                fr.readAsDataURL(b);
              })
          )
          .catch(() => null)
      )
    );
    urls.forEach((u, i) => {
      if (dataUrls[i]) html = html.split(`url("${u}")`).join(`url("${dataUrls[i]}")`);
    });
  }
  return html;
}

// 인쇄가 막힌 환경용: 지금 미리보기 그대로(수식·배치 포함) 담은 단독 인쇄 페이지.
// 열리면 글꼴을 기다렸다가 자동으로 인쇄 창을 띄운다.
export async function buildPrintableHtml({ embedFonts = false } = {}) {
  const ex = getActiveExam();
  const title = mathEscHtml((ex && ex.title) || '수학 시험지');
  const area = document.getElementById('printArea').cloneNode(true);
  area.querySelectorAll('.page-overflow-badge, .essay-page-ctl').forEach((n) => n.remove());
  area.querySelectorAll('.page-overflow').forEach((n) => n.classList.remove('page-overflow'));
  const css = await collectPageCss(embedFonts);
  return `<!DOCTYPE html>
<html lang="ko"><head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${title}</title>
${css}
<style>body{background:#e2e8f0}.pbar{position:sticky;top:0;z-index:10;display:flex;gap:8px;align-items:center;justify-content:center;padding:10px;background:#fff;border-bottom:1px solid #e2e8f0;font:600 13px 'Noto Sans KR',sans-serif}.pbar button{padding:6px 14px;border-radius:10px;background:#065f46;color:#fff}</style>
</head><body>
<div class="pbar no-print">인쇄 창에서 <b>PDF로 저장</b>을 고르세요. <button onclick="window.print()">인쇄 창 다시 열기</button></div>
<div id="previewModal"><div style="padding:24px 0">${area.outerHTML}</div></div>
<script>
window.addEventListener('load', function () {
  var ready = (document.fonts && document.fonts.ready) ? document.fonts.ready : Promise.resolve();
  ready.then(function () { setTimeout(function () { window.print(); }, 300); });
});
<\/script>
</body></html>`;
}

// 인쇄·PDF 는 미리보기 배치(수식 줄바꿈, 선지 열, 해설 쪽 나누기)가 끝난 뒤에 시작해야 한다
export let printReady = Promise.resolve();
let printRenderToken = 0;

// 쪽 높이(A4)를 넘는 내용이 있으면 미리보기에서 빨갛게 표시 (인쇄하면 그 부분이 잘림)
function markOverflowPages(area) {
  let count = 0;
  area.querySelectorAll('.print-page').forEach((pg) => {
    const old = pg.querySelector(':scope > .page-overflow-badge');
    if (old) old.remove();
    const over = pg.scrollHeight > pg.clientHeight + 2;
    pg.classList.toggle('page-overflow', over);
    if (over) {
      count++;
      pg.insertAdjacentHTML('beforeend', '<div class="page-overflow-badge">내용이 쪽을 넘쳐 인쇄 시 아래가 잘립니다</div>');
    }
  });
  const warn = document.getElementById('printOverflowWarn');
  if (warn) {
    warn.textContent = `넘치는 쪽 ${count}개`;
    warn.classList.toggle('hidden', count === 0);
  }
}
