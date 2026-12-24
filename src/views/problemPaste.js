import { classLabel } from '../classify.js';
import { createEssayQuestion, needsAnswer } from '../config.js';
import { renderIcons } from '../icons.js';
import { renderMathInElementSafe } from '../math/render.js';
import { parseProblemText } from '../problemParse.js';
import { getActiveExam, getActiveQuestion, saveState, uiState } from '../store.js';
import { confirmDialog, escapeHtml, showToast } from '../utils.js';
import { renderEditor } from './editor.js';

// ---------- 규칙 형식으로 쓴 문항을 붙여넣어 칸 채우기 ----------
const $ = (id) => document.getElementById(id);
let parsed = [];

function baseQuestion(ex) {
  if (ex.mode === 'essay') return createEssayQuestion();
  return {
    id: 'q-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    source: '',
    points: 3,
    type: 'mc',
    stem: '',
    boxText: '',
    stemAfter: '',
    choices: ['', '', '', '', ''],
    answer: '',
    solution: '',
    diagram: ''
  };
}

function toQuestion(ex, p) {
  const q = { ...baseQuestion(ex), ...p.q };
  if (ex.mode === 'essay') q.type = 'sa';
  return q;
}

const isBlank = (q) => !(q.stem || '').trim() && !(q.boxText || '').trim() && !(q.solution || '').trim() && !q.stemImage;

function renderList() {
  const ex = getActiveExam();
  parsed = parseProblemText($('pasteProblemText').value);
  const list = $('pasteProblemList');
  const n = parsed.length;
  if (!$('pasteProblemText').value.trim()) list.innerHTML = '';
  else if (!n)
    list.innerHTML = `<div class="text-rose-600">문항을 찾지 못했습니다. <b>[문제 본문]</b> 같은 머리말이 줄 맨 앞에 있는지 확인하세요.</div>`;
  else {
    const essayNote =
      ex && ex.mode !== 'essay' && parsed.some((p) => p.isEssay)
        ? '<div class="text-amber-700">논술 문항입니다. 하위 문항 번호·채점 기준은 논술 시험지에서만 쓰입니다.</div>'
        : '';
    list.innerHTML =
      essayNote +
      parsed
        .map((p, i) => {
          const q = p.q;
          const kind = ex && ex.mode === 'essay' ? '논술' : q.type === 'mc' ? '5지선다' : '단답형';
          const tags = [
            q.points != null ? `${q.points}점` : '',
            kind,
            escapeHtml(classLabel(q)),
            q.sub ? '하위 문항' : '',
            q.rubric ? '채점기준 ✓' : '',
            q.answer ? `정답 ${q.answer.length > 14 ? '✓' : escapeHtml(q.answer)}` : ''
          ].filter(Boolean);
          return `<div class="rounded-xl border ${p.warnings.length || p.figures.length ? 'border-amber-300 bg-amber-50/60' : 'border-slate-200 bg-white'} px-3 py-2">
            <div class="flex flex-wrap items-center gap-1.5 font-semibold text-slate-800"><span>${i + 1}.</span>${tags.map((t) => `<span class="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">${t}</span>`).join('')}${q.source ? `<span class="text-slate-400 font-normal truncate">${escapeHtml(q.source)}</span>` : ''}</div>
            <div class="pp-stem mt-1 text-slate-700 line-clamp-2" data-i="${i}"></div>
            ${p.warnings.length ? `<div class="mt-1 text-amber-700">확인: ${escapeHtml(p.warnings.join(', '))}</div>` : ''}
            ${p.figures
              .map(
                (f) =>
                  `<div class="mt-1 text-amber-700">그림 필요${f.label ? ` · 해설 ${f.label} 자리` : f.where === 'stem' ? ' · 문제' : ''}: ${escapeHtml(f.desc || '설명 없음')}</div>`
              )
              .join('')}
          </div>`;
        })
        .join('');
    list.querySelectorAll('.pp-stem').forEach((el) => {
      const q = parsed[Number(el.dataset.i)].q;
      renderMathInElementSafe(el, [q.stem, q.stemAfter].filter(Boolean).join(' '), false);
    });
  }
  $('pasteProblemAddBtn').textContent = n > 1 ? `새 문항 ${n}개로 추가` : '새 문항으로 추가';
  $('pasteProblemAddBtn').disabled = !n;
  $('pasteProblemAddBtn').classList.toggle('opacity-40', !n);
  $('pasteProblemReplaceBtn').classList.toggle('hidden', n !== 1);
}

function open() {
  $('pasteProblemText').value = '';
  renderList();
  $('pasteProblemModal').classList.remove('hidden');
  renderIcons($('pasteProblemModal'));
  $('pasteProblemText').focus();
}
const close = () => $('pasteProblemModal').classList.add('hidden');

function finish(ex, qs) {
  const n = qs.length;
  ex.updatedAt = new Date().toISOString().slice(0, 10);
  uiState.activeQuestionId = qs[0].id;
  uiState.mobilePane = 'problem';
  saveState();
  close();
  renderEditor();
  const figs = parsed.reduce((a, p) => a + p.figures.length, 0);
  const noAnswer = qs.filter(needsAnswer).length;
  showToast(
    `${n}개 문항을 넣었습니다.` +
      (noAnswer ? ` 정답을 읽지 못한 ${noAnswer}개는 정답 번호를 직접 골라 주세요.` : '') +
      (figs ? ` 필요한 그림 ${figs}개는 직접 올려 주세요 (해설 그림은 [그림] 자리에 들어갑니다).` : '')
  );
}

export function bindProblemPasteEvents() {
  document.querySelectorAll('.paste-problem-btn').forEach((b) => b.addEventListener('click', open));
  $('closePasteProblemBtn').addEventListener('click', close);
  $('pasteProblemModal').addEventListener('click', (e) => {
    if (e.target === $('pasteProblemModal')) close();
  });
  let t = 0;
  $('pasteProblemText').addEventListener('input', () => {
    clearTimeout(t);
    t = setTimeout(renderList, 150);
  });
  $('pasteProblemClipBtn').addEventListener('click', async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) return showToast('클립보드가 비어 있습니다.');
      $('pasteProblemText').value = text;
      renderList();
    } catch (e) {
      showToast('클립보드를 읽을 수 없어요. 칸을 길게 눌러 직접 붙여넣어 주세요.');
    }
  });

  // 지금 보고 있는 문항 뒤에 추가 (지금 문항이 비어 있으면 그 자리를 채움)
  $('pasteProblemAddBtn').addEventListener('click', () => {
    const ex = getActiveExam();
    if (!ex || !parsed.length) return;
    const cur = getActiveQuestion();
    let idx = cur ? ex.questions.indexOf(cur) : ex.questions.length - 1;
    const qs = parsed.map((p) => toQuestion(ex, p));
    if (cur && isBlank(cur)) {
      qs[0].id = cur.id;
      ex.questions.splice(idx, 1, ...qs);
    } else ex.questions.splice(idx + 1, 0, ...qs);
    finish(ex, qs);
  });

  $('pasteProblemReplaceBtn').addEventListener('click', async () => {
    const ex = getActiveExam();
    const cur = getActiveQuestion();
    if (!ex || !cur || parsed.length !== 1) return;
    if (!isBlank(cur)) {
      const idx = ex.questions.indexOf(cur);
      const yes = await confirmDialog({
        title: `${idx + 1}번째 문항을 덮어쓸까요?`,
        message: '지금 문항의 본문·보기·정답·해설이 붙여넣은 내용으로 바뀌며 되돌릴 수 없습니다.',
        okText: '덮어쓰기'
      });
      if (!yes || getActiveQuestion() !== cur) return;
    }
    const q = toQuestion(ex, parsed[0]);
    // 그림·배치 설정은 유지
    q.id = cur.id;
    if (cur.stemImage) q.stemImage = cur.stemImage;
    if (cur.diagram) q.diagram = cur.diagram;
    if (cur.diagrams) q.diagrams = cur.diagrams;
    // 붙여넣은 글에 분류가 없으면 지금 분류를 남긴다
    for (const k of ['subject', 'unit', 'difficulty']) if (!q[k] && cur[k]) q[k] = cur[k];
    if (cur.pageBreak) q.pageBreak = cur.pageBreak;
    ex.questions[ex.questions.indexOf(cur)] = q;
    finish(ex, [q]);
  });
}
