import { figLabel, getDiagrams, setDiagrams, usedFigures } from '../figures.js';
import { renderSolutionWithFigures } from '../math/figureRender.js';
import { DIFFICULTIES, SUBJECTS, normalizeSubject } from '../classify.js';
import { FONT_PRESETS, createEssayQuestion, needsAnswer, essayLabels, getExamFontClass, parseRubric, rubricSum } from '../config.js';
import { renderIcons } from '../icons.js';
import { renderMathInElementSafe, schedulePreview } from '../math/render.js';
import { appState, getActiveExam, getActiveQuestion, saveState, uiState } from '../store.js';
import { confirmDialog, escapeHtml, readImageFile, showToast } from '../utils.js';
import { renderDashboard } from './dashboard.js';
import { openMathModal } from './mathModal.js';
import { openSettingsModal } from './settings.js';

// ---------- 6. EDITOR RENDER ----------
export function openExamEditor(examId, questionId = null) {
  uiState.activeExamId = examId;
  const ex = getActiveExam();
  if (!ex) return;
  uiState.activeQuestionId = questionId || (ex.questions[0] ? ex.questions[0].id : null);
  document.getElementById('dashboardView').classList.add('hidden');
  document.getElementById('editorView').classList.remove('hidden');
  renderEditor();
}

export function updateEditorPaneVisibility() {
  const isLg = window.innerWidth >= 1024;
  const outlinePane = document.getElementById('outlinePane');
  const problemPane = document.getElementById('problemPane');
  const solutionPane = document.getElementById('solutionPane');
  if (!isLg) {
    outlinePane.classList.toggle('hidden', uiState.mobilePane !== 'outline');
    outlinePane.classList.toggle('flex', uiState.mobilePane === 'outline');
    outlinePane.classList.toggle('w-full', uiState.mobilePane === 'outline');
    problemPane.classList.toggle('hidden', uiState.mobilePane !== 'problem');
    solutionPane.classList.toggle('hidden', uiState.mobilePane !== 'solution');
  } else {
    outlinePane.classList.remove('hidden', 'w-full');
    outlinePane.classList.add('flex');
    problemPane.classList.remove('hidden');
    solutionPane.classList.remove('hidden');
  }

  document.querySelectorAll('.mobile-pane-btn').forEach((b) => {
    const active = b.dataset.pane === uiState.mobilePane;
    b.className = `mobile-pane-btn flex-1 py-1.5 rounded-lg text-xs ${active ? 'font-semibold bg-emerald-50 text-emerald-900' : 'font-medium text-slate-600'}`;
  });
}

// 논술 채점 기준 미리보기 + 배점 합 확인
function renderRubricPreview(q) {
  const rows = parseRubric(q.rubric);
  const box = document.getElementById('rubricPreview');
  box.innerHTML = rows.length
    ? rows
        .map(
          (r) =>
            `<div class="flex items-start gap-2"><div class="rb-math flex-1 min-w-0 break-words"></div><div class="shrink-0 font-semibold ${r.points == null ? 'text-rose-600' : 'text-slate-600'}">${r.points == null ? '배점?' : r.points + '점'}</div></div>`
        )
        .join('')
    : '<div class="text-slate-400">기준을 입력하면 여기에 정리됩니다.</div>';
  box.querySelectorAll('.rb-math').forEach((el, i) => renderMathInElementSafe(el, rows[i].text, false));
  const sum = rubricSum(rows);
  const pts = Number(q.points) || 0;
  const badge = document.getElementById('rubricSumBadge');
  badge.textContent = rows.length ? `기준 합 ${sum}점 / 배점 ${pts}점` : '';
  badge.className = `text-[11px] px-2 py-0.5 rounded-lg font-semibold ${!rows.length ? '' : sum === pts ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-800'}`;
}

// 해설 그림 목록 (그림마다 번호 · 자리 표시 여부 · 자리에 넣기 · 삭제)
function renderDiagramList(q) {
  const list = getDiagrams(q);
  const wrap = document.getElementById('diagramPreviewWrap');
  wrap.classList.toggle('hidden', !list.length);
  const used = usedFigures(q.solution);
  document.getElementById('diagramList').innerHTML = list
    .map(
      (src, i) => `
      <div class="relative rounded-xl border ${used.has(i) ? 'border-emerald-300' : 'border-slate-200'} bg-slate-50 p-1.5 space-y-1">
        <img src="${escapeHtml(src)}" alt="해설 그림 ${i + 1}" class="h-24 w-full object-contain rounded-lg bg-white" />
        <div class="flex items-center justify-between gap-1 text-[11px]">
          <span class="font-mono font-semibold ${used.has(i) ? 'text-emerald-800' : 'text-slate-500'}" title="${used.has(i) ? '해설 안에 자리가 있습니다' : '자리 표시가 없어 해설 맨 위에 놓입니다'}">${figLabel(i)}</span>
          <span class="flex gap-1">
            <button data-fig-insert="${i}" class="px-1.5 py-0.5 rounded-md bg-white border border-slate-200 hover:bg-slate-100 font-semibold text-slate-700">자리에 넣기</button>
            <button data-fig-del="${i}" class="px-1.5 py-0.5 rounded-md bg-white border border-slate-200 hover:bg-rose-50 text-rose-600" title="그림 삭제">✕</button>
          </span>
        </div>
      </div>`
    )
    .join('');
}

const MISSING_BADGE = '<span class="no-ans text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">정답 없음</span>';

function renderAnswerHint(q) {
  const el = document.getElementById('mcAnswerHint');
  const missing = needsAnswer(q);
  el.textContent = missing ? '정답이 없습니다. 번호를 눌러 지정하세요' : '번호를 눌러 정답 지정';
  el.className = `text-[11px] ${missing ? 'text-amber-700 font-semibold' : 'text-slate-400'}`;
}

const options = (list) => list.map((v) => `<option value="${escapeHtml(v)}"></option>`).join('');

// 단원 자동 완성: 지금까지 쓴 단원 중 같은 과목의 것 (과목이 비어 있으면 전부)
function renderUnitOptions(q) {
  const units = new Set();
  for (const ex of appState.exams) for (const x of ex.questions) if (x.unit && (!q.subject || x.subject === q.subject)) units.add(x.unit);
  document.getElementById('unitOptions').innerHTML = options([...units].sort());
}

function refreshSolutionPreview(q, live = false) {
  renderSolutionWithFigures(document.getElementById('qSolutionPreview'), q.solution, getDiagrams(q), live);
}

export function renderEditor() {
  const ex = getActiveExam();
  if (!ex) return;
  document.getElementById('editorTitleInput').value = ex.title;
  document.getElementById('editorStatusLabel').textContent = ex.status === 'done' ? '완료' : ex.status === 'shared' ? '보관' : '작성 중';
  document.getElementById('outlineQCount').textContent = ex.questions.length;
  document.getElementById('mobileQCount').textContent = ex.questions.length;

  const modeBadgeBtn = document.getElementById('editorModeBadgeBtn');
  const isEssay = ex.mode === 'essay';
  const labels = isEssay ? essayLabels(ex.questions) : null;
  if (isEssay) {
    modeBadgeBtn.className = 'px-2 py-0.5 rounded-lg text-[11px] font-bold bg-amber-100 text-amber-900 shrink-0';
    modeBadgeBtn.textContent = `논술 · ${ex.essayLayout === 'manual' ? '쪽별 지정' : '자동 배치'}`;
  } else if (ex.mode === 'mock') {
    modeBadgeBtn.className = 'px-2 py-0.5 rounded-lg text-[11px] font-bold bg-slate-900 text-white shrink-0';
    modeBadgeBtn.textContent = '2028 모의고사';
  } else {
    modeBadgeBtn.className = 'px-2 py-0.5 rounded-lg text-[11px] font-bold bg-violet-100 text-violet-900 shrink-0';
    modeBadgeBtn.textContent = `N제 · ${ex.questionsPerPage || 2}문항/쪽`;
  }

  updateEditorPaneVisibility();

  const outlineList = document.getElementById('outlineList');
  outlineList.innerHTML = ex.questions
    .map((q, idx) => {
      const active = q.id === uiState.activeQuestionId;
      const previewText = q.stem.replace(/\$/g, '').slice(0, 26) || '빈 문항';
      return `
      <button data-q-id="${escapeHtml(q.id)}" class="outline-item w-full text-left px-3 py-2.5 rounded-xl text-xs transition-colors ${active ? 'bg-emerald-50 border border-emerald-200 text-emerald-950 font-semibold' : 'hover:bg-slate-50 text-slate-700'}">
        <div class="flex items-center justify-between">
          <span class="${isEssay && q.sub && idx > 0 ? 'pl-3' : ''}">${isEssay ? `[${labels[idx]}]` : `${idx + 1}번 (${q.type === 'sa' ? '단답' : '객관'})`}</span>
          <span class="flex items-center gap-1">${!isEssay && q.stem.trim() && needsAnswer(q) ? MISSING_BADGE : ''}
          ${isEssay && !(Number(q.points) > 0) ? '' : `<span class="q-pts text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">${escapeHtml(q.points)}점</span>`}</span>
        </div>
        <div class="text-[11px] text-slate-500 truncate mt-0.5">${escapeHtml(previewText)}</div>
      </button>`;
    })
    .join('');

  outlineList.querySelectorAll('.outline-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      uiState.activeQuestionId = btn.dataset.qId;
      if (window.innerWidth < 1024) uiState.mobilePane = 'problem';
      renderEditor();
    });
  });

  const q = getActiveQuestion();
  if (!q) return;
  const qIdx = ex.questions.findIndex((x) => x.id === q.id);
  document.getElementById('currentQBadge').textContent = isEssay ? `[${labels[qIdx]}]` : `${qIdx + 1}번 문항`;
  const ptsSel = document.getElementById('qPointsSelect');
  ptsSel.value = String(q.points);
  ptsSel.classList.toggle('hidden', isEssay);
  const ptsWrap = document.getElementById('qPointsInputWrap');
  ptsWrap.classList.toggle('hidden', !isEssay);
  ptsWrap.classList.toggle('flex', isEssay);
  document.getElementById('qPointsInput').value = Number(q.points) > 0 ? String(q.points) : '';
  const subWrap = document.getElementById('qSubWrap');
  subWrap.classList.toggle('hidden', !isEssay || qIdx === 0);
  subWrap.classList.toggle('flex', isEssay && qIdx > 0);
  document.getElementById('qSubToggle').checked = !!q.sub;
  document.getElementById('qTypeSelect').value = q.type;
  document.getElementById('qTypeSelect').classList.toggle('hidden', isEssay);
  const qBreakEl = document.getElementById('qBreakSelect');
  qBreakEl.classList.toggle('hidden', !(ex.mode === 'mock' || (isEssay && ex.essayLayout !== 'manual')));
  qBreakEl.querySelector('option[value="col"]').hidden = isEssay;
  qBreakEl.value = isEssay && q.pageBreak === 'col' ? 'auto' : q.pageBreak || 'auto';
  document.getElementById('qSourceInput').value = q.source || '';
  document.getElementById('qSubjectInput').value = q.subject || '';
  document.getElementById('qUnitInput').value = q.unit || '';
  document.getElementById('qDifficultySelect').value = q.difficulty || '';
  renderUnitOptions(q);
  document.getElementById('qStemInput').value = q.stem || '';
  document.getElementById('qBoxInput').value = q.boxText || '';
  document.getElementById('qStemAfterInput').value = q.stemAfter || '';
  document.getElementById('qSolutionInput').value = q.solution || '';
  document.getElementById('rubricCard').classList.toggle('hidden', !isEssay);
  if (isEssay) {
    document.getElementById('rubricTitleInput').value = q.rubricTitle || '';
    document.getElementById('rubricInput').value = q.rubric || '';
    renderRubricPreview(q);
  }

  const boxWrap = document.getElementById('qBoxEditorWrap');
  const boxPrev = document.getElementById('qBoxPreview');
  const afterPrev = document.getElementById('qStemAfterPreview');
  if (q.boxText && q.boxText.trim()) {
    boxWrap.classList.remove('hidden');
    boxPrev.classList.remove('hidden');
    renderMathInElementSafe(boxPrev, q.boxText);
  } else {
    boxWrap.classList.toggle('hidden', !q._showBox);
    boxPrev.classList.add('hidden');
  }
  if (q.stemAfter && q.stemAfter.trim()) {
    afterPrev.classList.remove('hidden');
    renderMathInElementSafe(afterPrev, q.stemAfter);
  } else {
    afterPrev.classList.add('hidden');
  }

  const stemImgWrap = document.getElementById('stemImagePreviewWrap');
  if (q.stemImage) {
    stemImgWrap.classList.remove('hidden');
    document.getElementById('stemImagePreviewImg').src = q.stemImage;
  } else {
    stemImgWrap.classList.add('hidden');
  }

  const fontCls = getExamFontClass(ex);
  ['qStemPreview', 'qBoxPreview', 'qStemAfterPreview', 'qSolutionPreview'].forEach((pid) => {
    const el = document.getElementById(pid);
    FONT_PRESETS.forEach((fp) => el.classList.remove(fp.cls));
    el.classList.add(fontCls);
  });
  renderMathInElementSafe(document.getElementById('qStemPreview'), q.stem);
  refreshSolutionPreview(q);

  const mcCard = document.getElementById('mcChoicesCard');
  const saCard = document.getElementById('saAnswerCard');
  if (q.type === 'mc') {
    mcCard.classList.remove('hidden');
    renderAnswerHint(q);
    saCard.classList.add('hidden');
    const symbols = ['①', '②', '③', '④', '⑤'];
    const list = document.getElementById('choicesEditorList');
    list.innerHTML = symbols
      .map((sym, i) => {
        const isAns = String(q.answer) === String(i + 1);
        return `
        <div class="flex items-center gap-2">
          <button data-ans="${i + 1}" class="set-ans-btn w-8 h-8 rounded-xl text-sm font-bold shrink-0 transition-colors ${isAns ? 'bg-emerald-800 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}">${sym}</button>
          <textarea id="choiceInput_${i}" data-cidx="${i}" rows="1" placeholder="보기 ${i + 1} (5줄 한꺼번에 붙여넣기 가능)" class="choice-input flex-1 text-xs sm:text-sm font-mono border border-slate-200 rounded-xl px-3 py-1.5 focus:outline-none focus:border-emerald-700 resize-none leading-snug">${escapeHtml(q.choices[i] || '')}</textarea>
          <button data-target="choiceInput_${i}" class="open-math-btn p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 shrink-0" title="수식 입력">
            <i data-lucide="sigma" class="w-3.5 h-3.5"></i>
          </button>
        </div>`;
      })
      .join('');

    list.querySelectorAll('.set-ans-btn').forEach((b) => {
      b.addEventListener('click', () => {
        q.answer = b.dataset.ans;
        ex.updatedAt = new Date().toISOString().slice(0, 10);
        saveState();
        renderAnswerHint(q);
        document.querySelector(`.outline-item[data-q-id="${CSS.escape(q.id)}"] .no-ans`)?.remove();
        // 편집기 전체를 다시 그리지 않고 정답 버튼 색만 바꾼다
        list.querySelectorAll('.set-ans-btn').forEach((o) => {
          const on = o.dataset.ans === q.answer;
          o.classList.toggle('bg-emerald-800', on);
          o.classList.toggle('text-white', on);
          o.classList.toggle('bg-slate-100', !on);
          o.classList.toggle('text-slate-600', !on);
          o.classList.toggle('hover:bg-slate-200', !on);
        });
      });
    });
    list.querySelectorAll('.choice-input').forEach((inp) => {
      inp.addEventListener('input', () => {
        const cidx = Number(inp.dataset.cidx);
        const lines = inp.value
          .split(/\r?\n/)
          .map((line) => line.replace(/^\s*(?:[①②③④⑤]|[1-5][.)\]]|[(][1-5][)])\s*/, '').trim())
          .filter((line) => line.length > 0);

        if (lines.length >= 2) {
          for (let k = 0; k < 5; k++) {
            const targetIdx = cidx + k;
            if (targetIdx < 5 && k < lines.length) {
              q.choices[targetIdx] = lines[k];
              const el = document.getElementById('choiceInput_' + targetIdx);
              if (el) el.value = lines[k];
            }
          }
          ex.updatedAt = new Date().toISOString().slice(0, 10);
          saveState();
          showToast(`${Math.min(lines.length, 5 - cidx)}개 보기에 자동으로 나눴습니다.`);
          return;
        }

        q.choices[cidx] = inp.value;
        ex.updatedAt = new Date().toISOString().slice(0, 10);
        saveState();
      });
    });
    list.querySelectorAll('.open-math-btn').forEach((b) => {
      b.addEventListener('click', () => openMathModal(b.dataset.target));
    });
  } else {
    mcCard.classList.add('hidden');
    saCard.classList.remove('hidden');
    document.getElementById('qSaAnswerInput').value = q.answer || '';
  }

  renderDiagramList(q);

  renderIcons(document.getElementById('editorView'));
}

// 문항 편집기 이벤트
export function bindEditorEvents() {
  // Editor navigation & inputs
  document.getElementById('backToDashBtn').addEventListener('click', () => {
    document.getElementById('editorView').classList.add('hidden');
    document.getElementById('dashboardView').classList.remove('hidden');
    renderDashboard();
  });

  document.getElementById('editorModeBadgeBtn').addEventListener('click', openSettingsModal);

  document.querySelectorAll('.mobile-pane-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      uiState.mobilePane = btn.dataset.pane;
      renderEditor();
    });
  });

  document.getElementById('editorTitleInput').addEventListener('input', (e) => {
    const ex = getActiveExam();
    if (!ex) return;
    ex.title = e.target.value;
    ex.updatedAt = new Date().toISOString().slice(0, 10);
    saveState();
  });

  document.getElementById('toggleStatusBtn').addEventListener('click', () => {
    const ex = getActiveExam();
    if (!ex) return;
    const order = ['draft', 'done', 'shared'];
    ex.status = order[(order.indexOf(ex.status) + 1) % order.length];
    saveState();
    renderEditor();
  });

  const addQuestionFn = () => {
    const ex = getActiveExam();
    if (!ex) return;
    const nq =
      ex.mode === 'essay'
        ? createEssayQuestion()
        : {
            id: 'q-' + Date.now(),
            source: '',
            points: 3,
            type: 'mc',
            stem: '',
            choices: ['', '', '', '', ''],
            answer: '1',
            solution: '',
            diagram: ''
          };
    ex.questions.push(nq);
    uiState.activeQuestionId = nq.id;
    uiState.mobilePane = 'problem';
    saveState();
    renderEditor();
    showToast('새 문항을 추가했습니다.');
  };
  document.getElementById('addQuestionSideBtn').addEventListener('click', addQuestionFn);
  document.getElementById('addQuestionBottomBtn').addEventListener('click', addQuestionFn);

  document.getElementById('moveQUpBtn').addEventListener('click', () => {
    const ex = getActiveExam();
    if (!ex) return;
    const idx = ex.questions.findIndex((q) => q.id === uiState.activeQuestionId);
    if (idx > 0) {
      [ex.questions[idx - 1], ex.questions[idx]] = [ex.questions[idx], ex.questions[idx - 1]];
      saveState();
      renderEditor();
    }
  });

  document.getElementById('moveQDownBtn').addEventListener('click', () => {
    const ex = getActiveExam();
    if (!ex) return;
    const idx = ex.questions.findIndex((q) => q.id === uiState.activeQuestionId);
    if (idx >= 0 && idx < ex.questions.length - 1) {
      [ex.questions[idx + 1], ex.questions[idx]] = [ex.questions[idx], ex.questions[idx + 1]];
      saveState();
      renderEditor();
    }
  });

  document.getElementById('deleteQBtn').addEventListener('click', () => {
    const ex = getActiveExam();
    if (!ex || ex.questions.length <= 1) {
      showToast('최소 1개 문항은 남아 있어야 합니다.');
      return;
    }
    const idx = ex.questions.findIndex((q) => q.id === uiState.activeQuestionId);
    if (idx < 0) return;
    const delId = ex.questions[idx].id;
    confirmDialog({ title: `${idx + 1}번 문항을 삭제할까요?`, message: '문제·선지·해설·그림이 모두 지워지며 되돌릴 수 없습니다.' }).then(
      (yes) => {
        if (!yes || getActiveExam() !== ex) return;
        ex.questions = ex.questions.filter((q) => q.id !== delId);
        // 지운 문항 바로 앞(첫 문항이면 새 첫 문항)으로 이동
        uiState.activeQuestionId = ex.questions[Math.max(0, idx - 1)].id;
        saveState();
        renderEditor();
        showToast('문항을 삭제했습니다.');
      }
    );
  });

  document.getElementById('qPointsSelect').addEventListener('change', (e) => {
    const q = getActiveQuestion();
    if (q) {
      q.points = Number(e.target.value);
      saveState();
      renderEditor();
    }
  });
  document.getElementById('qPointsInput').addEventListener('input', (e) => {
    const q = getActiveQuestion();
    if (!q) return;
    const v = Math.max(0, Math.floor(Number(e.target.value)) || 0);
    q.points = v;
    saveState();
    if (getActiveExam()?.mode === 'essay') renderRubricPreview(q);
    // 목록의 배점 표시만 갱신 (입력 중 포커스 유지)
    const item = document.querySelector(`.outline-item[data-q-id="${CSS.escape(q.id)}"] .q-pts`);
    if (item) item.textContent = `${v}점`;
  });
  document.getElementById('qPointsInput').addEventListener('change', () => renderEditor());
  document.getElementById('rubricTitleInput').addEventListener('input', (e) => {
    const q = getActiveQuestion();
    if (!q) return;
    q.rubricTitle = e.target.value;
    saveState();
  });
  let rubricTimer = 0;
  document.getElementById('rubricInput').addEventListener('input', (e) => {
    const q = getActiveQuestion();
    if (!q) return;
    q.rubric = e.target.value;
    saveState();
    clearTimeout(rubricTimer);
    rubricTimer = setTimeout(() => getActiveQuestion() === q && renderRubricPreview(q), 150);
  });
  document.getElementById('qSubToggle').addEventListener('change', (e) => {
    const q = getActiveQuestion();
    if (!q) return;
    q.sub = e.target.checked;
    saveState();
    renderEditor();
  });
  document.getElementById('qTypeSelect').addEventListener('change', (e) => {
    const q = getActiveQuestion();
    if (q) {
      q.type = e.target.value;
      saveState();
      renderEditor();
    }
  });
  document.getElementById('qSourceInput').addEventListener('input', (e) => {
    const q = getActiveQuestion();
    if (q) {
      q.source = e.target.value;
      saveState();
    }
  });
  document.getElementById('subjectOptions').innerHTML = options(SUBJECTS);
  document.getElementById('qDifficultySelect').innerHTML =
    '<option value="">미지정</option>' + DIFFICULTIES.map((d) => `<option value="${d}">${d}</option>`).join('');
  const bindClassField = (id, key) =>
    document.getElementById(id).addEventListener('input', (e) => {
      const q = getActiveQuestion();
      if (!q) return;
      q[key] = e.target.value;
      saveState();
    });
  bindClassField('qSubjectInput', 'subject');
  bindClassField('qUnitInput', 'unit');
  bindClassField('qDifficultySelect', 'difficulty');
  // 입력을 마치면 '수학2' → '수학Ⅱ' 처럼 표기를 맞춘다
  document.getElementById('qSubjectInput').addEventListener('change', (e) => {
    const q = getActiveQuestion();
    if (!q) return;
    e.target.value = q.subject = normalizeSubject(e.target.value);
    saveState();
    renderUnitOptions(q);
  });
  document.getElementById('qSaAnswerInput').addEventListener('input', (e) => {
    const q = getActiveQuestion();
    if (q) {
      q.answer = e.target.value;
      saveState();
    }
  });

  document.getElementById('qStemInput').addEventListener('input', (e) => {
    const q = getActiveQuestion();
    if (!q) return;
    q.stem = e.target.value;
    schedulePreview(document.getElementById('qStemPreview'), q.stem);
    saveState();
  });

  document.getElementById('toggleBoxBtn').addEventListener('click', () => {
    const q = getActiveQuestion();
    if (!q) return;
    q._showBox = !q._showBox;
    document.getElementById('qBoxEditorWrap').classList.toggle('hidden', !q._showBox && !(q.boxText && q.boxText.trim()));
    if (q._showBox) document.getElementById('qBoxInput').focus();
  });

  document.getElementById('qBoxInput').addEventListener('input', (e) => {
    const q = getActiveQuestion();
    if (!q) return;
    q.boxText = e.target.value;
    const boxPrev = document.getElementById('qBoxPreview');
    if (q.boxText.trim()) {
      boxPrev.classList.remove('hidden');
      schedulePreview(boxPrev, q.boxText);
    } else {
      boxPrev.classList.add('hidden');
    }
    saveState();
  });

  document.getElementById('qStemAfterInput').addEventListener('input', (e) => {
    const q = getActiveQuestion();
    if (!q) return;
    q.stemAfter = e.target.value;
    const afterPrev = document.getElementById('qStemAfterPreview');
    if (q.stemAfter.trim()) {
      afterPrev.classList.remove('hidden');
      schedulePreview(afterPrev, q.stemAfter);
    } else {
      afterPrev.classList.add('hidden');
    }
    saveState();
  });

  document.getElementById('clearBoxBtn').addEventListener('click', () => {
    const q = getActiveQuestion();
    if (!q) return;
    const clear = () => {
      q.boxText = '';
      q.stemAfter = '';
      q._showBox = false;
      saveState();
      renderEditor();
      showToast('조건 박스를 제거했습니다.');
    };
    // 비어 있는 박스는 묻지 않고 바로 닫는다
    if (!(q.boxText || '').trim() && !(q.stemAfter || '').trim()) return clear();
    confirmDialog({
      title: '조건 박스를 제거할까요?',
      message: '박스 내용과 박스 아래 본문이 함께 지워집니다.',
      okText: '제거'
    }).then((yes) => {
      if (yes && getActiveQuestion() === q) clear();
    });
  });

  document.getElementById('qStemImageUpload').addEventListener('change', (e) => {
    const file = e.target.files[0];
    const q = getActiveQuestion();
    e.target.value = '';
    if (!file || !q) return;
    readImageFile(file)
      .then((dataUrl) => {
        q.stemImage = dataUrl;
        saveState();
        renderEditor();
        showToast('문제 이미지를 추가했습니다.');
      })
      .catch(() => showToast('이미지를 읽지 못했습니다.'));
  });

  document.getElementById('removeStemImageBtn').addEventListener('click', () => {
    const q = getActiveQuestion();
    if (q) {
      q.stemImage = '';
      saveState();
      renderEditor();
    }
  });

  let solPreviewTimer = 0;
  document.getElementById('qSolutionInput').addEventListener('input', (e) => {
    const q = getActiveQuestion();
    if (!q) return;
    q.solution = e.target.value;
    clearTimeout(solPreviewTimer);
    solPreviewTimer = setTimeout(() => {
      if (getActiveQuestion() !== q) return;
      refreshSolutionPreview(q, true);
      renderDiagramList(q);
    }, 120);
    saveState();
  });

  document.getElementById('qDiagramUpload').addEventListener('change', async (e) => {
    const files = [...e.target.files];
    const q = getActiveQuestion();
    e.target.value = '';
    if (!files.length || !q) return;
    const added = [];
    for (const f of files) {
      try {
        added.push(await readImageFile(f));
      } catch (err) {}
    }
    if (!added.length) return showToast('이미지를 읽지 못했습니다.');
    if (getActiveQuestion() !== q) return;
    const before = getDiagrams(q).length;
    setDiagrams(q, [...getDiagrams(q), ...added]);
    saveState();
    renderEditor();
    const labels = added.map((_, k) => figLabel(before + k)).join(', ');
    showToast(`그림 ${added.length}장을 추가했습니다 (${labels}). 해설 안에 ${labels} 를 적으면 그 자리에 들어갑니다.`);
  });

  // 그림 목록: 자리에 넣기 (해설 커서 위치에 [그림N]) · 삭제 (뒤 그림 번호가 당겨지므로 해설의 표시도 맞춰 고침)
  const solInput = document.getElementById('qSolutionInput');
  let solCaret = null;
  solInput.addEventListener('blur', () => (solCaret = [solInput.selectionStart, solInput.selectionEnd]));
  document.getElementById('diagramList').addEventListener('click', async (e) => {
    const q = getActiveQuestion();
    if (!q) return;
    const ins = e.target.closest('[data-fig-insert]');
    if (ins) {
      const tag = figLabel(Number(ins.dataset.figInsert));
      const [a, b] = solCaret || [solInput.value.length, solInput.value.length];
      const v = solInput.value;
      const before = v.slice(0, a);
      const piece = (before && !before.endsWith('\n') ? '\n' : '') + tag + '\n';
      solInput.value = before + piece + v.slice(b).replace(/^\n/, '');
      solCaret = [a + piece.length, a + piece.length];
      solInput.dispatchEvent(new Event('input'));
      solInput.focus();
      solInput.setSelectionRange(solCaret[0], solCaret[0]);
      return;
    }
    const del = e.target.closest('[data-fig-del]');
    if (!del) return;
    const i = Number(del.dataset.figDel);
    const yes = await confirmDialog({
      title: `${figLabel(i)} 그림을 삭제할까요?`,
      message: '해설 안의 이 그림 자리 표시도 함께 지워집니다.',
      okText: '삭제'
    });
    if (!yes || getActiveQuestion() !== q) return;
    const list = getDiagrams(q);
    list.splice(i, 1);
    setDiagrams(q, list);
    // 지운 그림의 표시는 없애고, 뒤 그림들의 번호는 하나씩 당긴다
    q.solution = (q.solution || '').replace(/\[그림\s*(\d*)\]\n?/g, (m, n) => {
      const k = n ? Number(n) - 1 : 0;
      if (k === i) return '';
      return k > i ? figLabel(k - 1) + (m.endsWith('\n') ? '\n' : '') : m;
    });
    saveState();
    renderEditor();
  });
}
