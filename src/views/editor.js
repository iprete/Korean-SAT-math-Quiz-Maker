import { FONT_PRESETS, createEssayQuestion, essayLabels, getExamFontClass, parseRubric, rubricSum } from '../config.js';
import { renderIcons } from '../icons.js';
import { renderMathInElementSafe, schedulePreview } from '../math/render.js';
import { getActiveExam, getActiveQuestion, saveState, uiState } from '../store.js';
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
          ${isEssay && !(Number(q.points) > 0) ? '' : `<span class="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">${escapeHtml(q.points)}점</span>`}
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
  renderMathInElementSafe(document.getElementById('qSolutionPreview'), q.solution);

  const mcCard = document.getElementById('mcChoicesCard');
  const saCard = document.getElementById('saAnswerCard');
  if (q.type === 'mc') {
    mcCard.classList.remove('hidden');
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

  const dWrap = document.getElementById('diagramPreviewWrap');
  if (q.diagram) {
    dWrap.classList.remove('hidden');
    document.getElementById('diagramPreviewImg').src = q.diagram;
  } else {
    dWrap.classList.add('hidden');
  }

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
    const item = document.querySelector(`.outline-item[data-q-id="${CSS.escape(q.id)}"] .rounded`);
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

  document.getElementById('qSolutionInput').addEventListener('input', (e) => {
    const q = getActiveQuestion();
    if (!q) return;
    q.solution = e.target.value;
    schedulePreview(document.getElementById('qSolutionPreview'), q.solution);
    saveState();
  });

  document.getElementById('qDiagramUpload').addEventListener('change', (e) => {
    const file = e.target.files[0];
    const q = getActiveQuestion();
    e.target.value = '';
    if (!file || !q) return;
    readImageFile(file)
      .then((dataUrl) => {
        q.diagram = dataUrl;
        saveState();
        renderEditor();
        showToast('그래프 이미지를 추가했습니다.');
      })
      .catch(() => showToast('이미지를 읽지 못했습니다.'));
  });

  document.getElementById('removeDiagramBtn').addEventListener('click', () => {
    const q = getActiveQuestion();
    if (q) {
      q.diagram = '';
      saveState();
      renderEditor();
    }
  });
}
