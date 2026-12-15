import { escapeHtml, safeImageSrc } from '../utils.js';
import { ESSAY_DEFAULTS, essayLabels, getExamFontClass, parseRubric, rubricSum } from '../config.js';

// ---------- 논술 양식 (1단, [문제 n] / [문제 n-k], 배점 [n점], 'N쪽 중 M쪽') ----------
// 문항은 먼저 화면 밖 #essaySource 에 쪽과 같은 폭으로 그려 높이를 잰 뒤,
// 자동 배치(높이 기준) 또는 쪽별 문항 수(ex.essayPages)에 따라 쪽에 나눠 담는다.

const MM = 96 / 25.4;
const PAD_X = 20; // mm
const PAD_TOP = 16;
const PAD_BOTTOM = 12;
const SUB_GAP_MM = 5; // 큰 문항과 그 하위 문항 사이
const symbols = ['①', '②', '③', '④', '⑤'];

export function essayOpts(ex) {
  return {
    layout: ex.essayLayout === 'manual' ? 'manual' : 'auto',
    pages: Array.isArray(ex.essayPages) ? ex.essayPages.filter((n) => n > 0) : [],
    gapMm: Number.isFinite(Number(ex.essayGapMm)) ? Math.max(0, Number(ex.essayGapMm)) : ESSAY_DEFAULTS.essayGapMm,
    infoBox: !!ex.essayInfoBox
  };
}

// 화면 밖에서 높이를 잴 문항 덩어리들
export function essaySourceHtml(ex) {
  const labels = essayLabels(ex.questions);
  const items = ex.questions
    .map((q, i) => {
      const isSub = !!q.sub && i > 0;
      const nextIsSub = !!(ex.questions[i + 1] && ex.questions[i + 1].sub);
      const pts = Number(q.points) > 0 ? Number(q.points) : 0;
      const hasAfter = !!(q.stemAfter && q.stemAfter.trim());
      const ptsAttr = pts ? ` data-pts="${pts}"` : '';
      return `
      <div class="essay-item text-[13.5px] leading-[1.85] text-black" data-idx="${i}" data-sub="${isSub ? 1 : 0}" data-next-sub="${nextIsSub ? 1 : 0}" data-break="${escapeHtml(q.pageBreak || 'auto')}" style="display:flow-root">
        <div><span class="essay-label font-kice-gothic font-bold mr-1.5">[${labels[i]}]</span><span class="p-math essay-stem"${hasAfter ? '' : ptsAttr} data-raw="${encodeURIComponent(q.stem || '')}"></span></div>
        ${
          q.boxText && q.boxText.trim()
            ? `<div class="border border-black px-3.5 py-2.5 my-3 text-[13px] leading-[1.8] p-math box-math" data-raw="${encodeURIComponent(q.boxText)}"></div>`
            : ''
        }
        ${hasAfter ? `<div class="p-math essay-stem"${ptsAttr} data-raw="${encodeURIComponent(q.stemAfter)}"></div>` : ''}
        ${
          q.stemImage
            ? `<div class="mt-3 flex justify-center"><img src="${safeImageSrc(q.stemImage)}" style="max-height:95mm;max-width:100%" class="object-contain" alt="문제 그림" /></div>`
            : ''
        }
        ${
          q.type === 'mc'
            ? `<div class="choices-grid grid grid-cols-5 gap-1 mt-3 text-[13px]">${q.choices
                .map(
                  (c, ci) =>
                    `<div class="flex items-baseline gap-1"><span>${symbols[ci]}</span><span class="p-math choice-math" data-raw="${encodeURIComponent(c)}"></span></div>`
                )
                .join('')}</div>`
            : ''
        }
      </div>`;
    })
    .join('');
  return `<div id="essaySource" class="${getExamFontClass(ex)}" style="position:absolute;left:-10000px;top:0;width:${210 - PAD_X * 2}mm;visibility:hidden">${items}</div>`;
}

// 수식을 그린 뒤 배점 [n점] 을 굵게 붙인다 (마지막 문장 끝)
export function attachEssayPoints(area) {
  area.querySelectorAll('#essaySource .essay-stem[data-pts]').forEach((el) => {
    el.insertAdjacentHTML('beforeend', ` <b class="essay-pts font-kice-gothic whitespace-nowrap">[${el.dataset.pts}점]</b>`);
  });
}

// 자동 배치: 앞에서부터 높이로 채운다.
// - 각 문항 뒤에는 최소 gap 만큼의 풀이 여백이 남아야 한다
// - 하위 문항이 이어지는 큰 문항(발문)은 첫 하위 문항과 같은 쪽에 둔다
// - '다음 쪽 시작'으로 지정된 문항은 새 쪽에서 시작
function autoPack(items, startIdx, capOf, firstPageIdx) {
  const pages = [];
  let cur = [];
  let used = 0;
  let pIdx = firstPageIdx;
  let cap = capOf(pIdx);
  const push = () => {
    if (cur.length) pages.push(cur);
    cur = [];
    used = 0;
    pIdx++;
    cap = capOf(pIdx);
  };
  for (let i = startIdx; i < items.length; i++) {
    const it = items[i];
    const pre = cur.length && it.sub ? it.subGap : 0;
    let need = pre + it.h + it.gap;
    const nx = items[i + 1];
    if (nx && nx.sub && !it.sub) need += nx.subGap + nx.h - it.gap + nx.gap; // 발문 + 첫 하위 문항
    if (cur.length && (it.brk === 'page' || used + need > cap)) push();
    const pre2 = cur.length && it.sub ? it.subGap : 0;
    cur.push(i);
    used += pre2 + it.h + (it.groupEnd ? it.gap : 0);
  }
  if (cur.length) pages.push(cur);
  return pages;
}

// 지금 배치의 쪽별 문항 수 (미리보기의 +/- 버튼이 자동 배치를 직접 지정으로 바꿀 때 씀)
export let lastEssayCounts = [];

export async function paginateEssay(area, ex, onAdjust) {
  const src = area.querySelector('#essaySource');
  if (!src || src.dataset.paged) return;
  src.dataset.paged = '1';
  const opts = essayOpts(ex);
  await Promise.all([...src.querySelectorAll('img')].map((im) => (im.decode ? im.decode().catch(() => {}) : null)));

  const nodes = [...src.querySelectorAll(':scope > .essay-item')];
  const gapPx = opts.gapMm * MM;
  const items = nodes.map((n) => ({
    node: n,
    h: n.getBoundingClientRect().height,
    sub: n.dataset.sub === '1',
    groupEnd: n.dataset.nextSub !== '1',
    brk: n.dataset.break,
    gap: gapPx,
    subGap: SUB_GAP_MM * MM
  }));

  const title = escapeHtml(ex.headerText || ex.title || '논술 문제지');
  const fontCls = getExamFontClass(ex);
  const built = [];
  const makePage = (first) => {
    const pg = document.createElement('div');
    pg.className = `print-page essay-page ${fontCls} bg-white shadow-md text-black`;
    pg.style.cssText = `padding:${PAD_TOP}mm ${PAD_X}mm ${PAD_BOTTOM}mm;display:flex;flex-direction:column`;
    pg.innerHTML = `
      ${
        first
          ? `<div class="essay-head shrink-0">
          <div class="text-center text-[21px] font-extrabold tracking-tight font-kice-gothic leading-snug">${title}</div>
          ${
            opts.infoBox
              ? `<div class="flex justify-end mt-4"><table class="essay-info text-[12px] font-kice-gothic"><tr>
                  <th>수험번호</th><td style="width:38mm"></td><th>성명</th><td style="width:28mm"></td>
                </tr></table></div>`
              : ''
          }
          <div class="border-b border-black mt-4 mb-6"></div>
        </div>`
          : ''
      }
      <div class="essay-body flex-1 min-h-0 flex flex-col"></div>
      <div class="essay-foot shrink-0 pt-3 grid grid-cols-3 items-end text-[11px] font-kice-gothic">
        <div></div><div class="essay-pageno text-center"></div><div class="text-right text-[10px] text-slate-600">${escapeHtml(ex.footerText || '')}</div>
      </div>`;
    area.insertBefore(pg, src);
    built.push(pg);
    return pg;
  };
  // 쪽마다 문항이 들어갈 높이 (첫 쪽은 제목만큼 작다). 필요할 때 쪽을 만들어 실제 높이를 잰다.
  const caps = [];
  const capOf = (k) => {
    while (built.length <= k) makePage(built.length === 0);
    if (caps[k] == null) caps[k] = built[k].querySelector('.essay-body').clientHeight;
    return caps[k];
  };

  let pages = [];
  let idx = 0;
  if (opts.layout === 'manual') {
    for (const n of opts.pages) {
      if (idx >= items.length) break;
      pages.push(items.slice(idx, idx + n).map((_, k) => idx + k));
      idx += n;
    }
  }
  if (idx < items.length) pages = pages.concat(autoPack(items, idx, capOf, pages.length));
  if (!pages.length) pages.push([]);

  // 만든 쪽이 모자라면 더 만들고, 남으면 지운다
  while (built.length < pages.length) makePage(built.length === 0);
  built.splice(pages.length).forEach((pg) => pg.remove());

  lastEssayCounts = pages.map((p) => p.length);
  const total = pages.length;
  pages.forEach((list, k) => {
    const pg = built[k];
    const body = pg.querySelector('.essay-body');
    list.forEach((i, j) => {
      const it = items[i];
      if (j > 0 && it.sub) body.insertAdjacentHTML('beforeend', `<div style="flex:none;height:${SUB_GAP_MM}mm"></div>`);
      it.node.classList.add('shrink-0');
      body.appendChild(it.node);
      // 풀이 여백: 묶음(큰 문항 + 하위 문항)이 끝나거나 쪽이 끝날 때. 남는 공간은 여백끼리 고르게 나눠 가진다.
      if (it.groupEnd || j === list.length - 1)
        body.insertAdjacentHTML('beforeend', `<div class="essay-gap" style="flex:1 1 ${opts.gapMm}mm;min-height:3mm"></div>`);
    });
    pg.querySelector('.essay-pageno').textContent = `${total}쪽 중 ${k + 1}쪽`;
    if (onAdjust) {
      // 미리보기에서만 보이는 쪽별 문항 수 조절 (인쇄·PDF 에서는 빠진다)
      const ctl = document.createElement('div');
      ctl.className = 'essay-page-ctl no-print';
      ctl.innerHTML = `<span>${k + 1}쪽 · ${list.length}문항</span>
        <button type="button" data-d="-1" title="이 쪽의 마지막 문항을 다음 쪽으로" ${list.length <= 1 ? 'disabled' : ''}>−</button>
        <button type="button" data-d="1" title="다음 쪽의 첫 문항을 이 쪽으로" ${k === total - 1 ? 'disabled' : ''}>+</button>`;
      ctl.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => onAdjust(k, Number(b.dataset.d))));
      pg.appendChild(ctl);
    }
  });
  src.remove();
}

// k 쪽의 문항 수를 d(+1/-1) 만큼 바꾸고, 그만큼 다음 쪽에서 가져오거나 넘긴다. 결과는 쪽별 직접 지정.
export function adjustEssayCounts(ex, k, d) {
  const counts = lastEssayCounts.slice();
  if (!counts.length) return false;
  if (d > 0) {
    if (k + 1 >= counts.length) return false;
    counts[k]++;
    counts[k + 1]--;
    if (counts[k + 1] <= 0) counts.splice(k + 1, 1);
  } else {
    if (counts[k] <= 1) return false;
    counts[k]--;
    if (k + 1 < counts.length) counts[k + 1]++;
    else counts.push(1);
  }
  ex.essayLayout = 'manual';
  ex.essayPages = counts;
  return true;
}

// ---------- 논술 채점 기준표 (논제 | 평가항목 | 배점 | 점수) ----------
// 문항마다 한 덩어리(회색 평가항목 줄 + 기준 줄들)로 그려 높이를 잰 뒤 쪽에 나눠 담는다. 쪽마다 머리줄을 다시 넣는다.
const RB_PAD_X = 16; // mm
const RB_COLS = 'grid-template-columns:17mm minmax(0,1fr) 15mm 15mm';
const mathSpan = (t) => (t && t.trim() ? `<span class="p-math" data-raw="${encodeURIComponent(t)}"></span>` : '');
const cell = (style, inner = '', cls = '') =>
  `<div class="rb-cell ${cls}" style="${style}">${inner}</div>`;

function rubricRows(ex) {
  const labels = essayLabels(ex.questions);
  return ex.questions
    .map((q, i) => {
      let rows = parseRubric(q.rubric);
      const pts = Number(q.points) > 0 ? Number(q.points) : 0;
      if (!rows.length && !pts) return null; // 공통 발문만 있는 큰 문항
      if (!rows.length) rows = [{ text: '', points: pts }];
      const title =
        (q.rubricTitle || '').trim() ||
        (q.stem || '').replace(/\[박스\][\s\S]*?\[\/박스\]/g, ' ').trim() ||
        (q.stemAfter || '').trim();
      return { label: labels[i].replace(/^문제\s*/, ''), title, rows };
    })
    .filter(Boolean);
}

export function rubricSourceHtml(ex) {
  const groups = rubricRows(ex);
  const blocks = groups
    .map((g) => {
      const n = g.rows.length + 1;
      return `<div class="rb-block" style="display:grid;${RB_COLS}">
        ${cell(`grid-row:1 / span ${n};grid-column:1`, g.label, 'rb-label')}
        ${cell('grid-column:2 / span 3', mathSpan(g.title), 'rb-title')}
        ${g.rows
          .map(
            (r) =>
              cell('grid-column:2', mathSpan(r.text), 'rb-text') +
              cell('grid-column:3', r.points == null ? '' : escapeHtml(r.points), 'rb-pts') +
              cell('grid-column:4', '', 'rb-score')
          )
          .join('')}
      </div>`;
    })
    .join('');
  const total = groups.reduce((a, g) => a + rubricSum(g.rows), 0);
  return `<div id="rubricSource" class="${getExamFontClass(ex)} text-[12.5px] leading-[1.6] text-black" style="position:absolute;left:-10000px;top:0;width:${210 - RB_PAD_X * 2}mm;visibility:hidden">
    ${blocks}
    <div class="rb-total" style="display:grid;${RB_COLS}">
      ${cell('grid-column:1 / span 2', '합계', 'rb-head')}${cell('grid-column:3', String(total), 'rb-head')}${cell('grid-column:4', '', 'rb-head')}
    </div>
  </div>`;
}

export async function paginateRubric(area, ex) {
  const src = area.querySelector('#rubricSource');
  if (!src || src.dataset.paged) return;
  src.dataset.paged = '1';
  const blocks = [...src.querySelectorAll(':scope > .rb-block')];
  const totalRow = src.querySelector(':scope > .rb-total');
  const hs = blocks.map((b) => b.getBoundingClientRect().height);
  const totalH = totalRow.getBoundingClientRect().height;
  const title = escapeHtml((ex.title || ex.headerText || '논술') + ' 채점 기준표');
  const fontCls = getExamFontClass(ex);
  const pages = [];
  const makePage = (first) => {
    const pg = document.createElement('div');
    pg.className = `print-page rubric-page ${fontCls} bg-white shadow-md text-black text-[12.5px] leading-[1.6]`;
    pg.style.cssText = `padding:14mm ${RB_PAD_X}mm 12mm;display:flex;flex-direction:column`;
    pg.innerHTML = `
      ${
        first
          ? `<div class="shrink-0 mb-4">
          <div class="text-center text-[19px] font-extrabold tracking-tight font-kice-gothic">${title}</div>
          <div class="flex justify-end mt-3"><table class="essay-info text-[12px] font-kice-gothic"><tr>
            <th>이름</th><td style="width:34mm"></td><th>총점</th><td style="width:24mm"></td>
          </tr></table></div>
        </div>`
          : ''
      }
      <div class="rb-body flex-1 min-h-0">
        <div class="rb-table" style="border-left:1px solid #000;border-top:1px solid #000">
          <div style="display:grid;${RB_COLS}">
            ${cell('', '논제', 'rb-head')}${cell('', '평가항목', 'rb-head')}${cell('', '배점', 'rb-head')}${cell('', '점수', 'rb-head')}
          </div>
        </div>
      </div>
      <div class="shrink-0 pt-3 text-center text-[11px] font-kice-gothic rb-pageno"></div>`;
    area.insertBefore(pg, src);
    const body = pg.querySelector('.rb-body');
    pg.table = pg.querySelector('.rb-table');
    pg.cap = body.clientHeight - pg.table.offsetHeight;
    pg.used = 0;
    pages.push(pg);
    return pg;
  };
  let pg = makePage(true);
  blocks.forEach((b, i) => {
    const isLast = i === blocks.length - 1;
    const need = hs[i] + (isLast ? totalH : 0);
    if (pg.used && pg.used + need > pg.cap) pg = makePage(false);
    pg.table.appendChild(b);
    pg.used += hs[i];
  });
  if (pg.used + totalH > pg.cap && pg.used) pg = makePage(false);
  pg.table.appendChild(totalRow);
  pages.forEach((p, k) => (p.querySelector('.rb-pageno').textContent = `채점 기준표 ${k + 1} / ${pages.length}`));
  src.remove();
}
