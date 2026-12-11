import { FONT_PRESETS, MOCK_2028_BLUEPRINT, NJE_THEMES, createMockQuestionSlot } from '../config.js';
import { appState, getActiveExam, getActiveQuestion, normalizeExam, saveState, uiState } from '../store.js';
import { confirmDialog, showToast } from '../utils.js';
import { renderEditor } from './editor.js';

// ---------- 8. SETTINGS MODAL ----------
export function openSettingsModal() {
  const ex = getActiveExam();
  if (!ex) return;
  const isMock = ex.mode === 'mock';

  const njeBtn = document.getElementById('setModeNjeBtn');
  const mockBtn = document.getElementById('setModeMockBtn');
  njeBtn.className = `p-3 rounded-2xl border-2 text-left transition-all ${!isMock ? 'border-emerald-700 bg-emerald-50/60 text-emerald-950' : 'border-slate-200 text-slate-700 hover:bg-slate-50'}`;
  mockBtn.className = `p-3 rounded-2xl border-2 text-left transition-all ${isMock ? 'border-slate-900 bg-slate-100 text-slate-900' : 'border-slate-200 text-slate-700 hover:bg-slate-50'}`;

  document.getElementById('njeOptionsBox').classList.toggle('hidden', isMock);
  document.getElementById('mockOptionsBox').classList.toggle('hidden', !isMock);

  // QPP buttons for N제
  document.querySelectorAll('.qpp-btn').forEach((b) => {
    const active = Number(b.dataset.qpp) === (ex.questionsPerPage || 2);
    b.className = `qpp-btn py-2 rounded-xl border-2 text-xs font-semibold ${active ? 'border-emerald-700 bg-emerald-50 text-emerald-900' : 'border-slate-200 bg-white text-slate-600'}`;
  });

  // N제 themes
  const list = document.getElementById('njeThemeList');
  list.innerHTML = NJE_THEMES.map((t) => {
    const active = ex.themeId === t.id;
    return `
      <button data-theme-id="${t.id}" class="theme-opt-btn w-full text-left p-2.5 rounded-xl border transition-all flex items-center gap-2.5 ${active ? 'border-emerald-700 bg-white' : 'border-slate-200 bg-white/60'}">
        <span class="w-4 h-4 rounded-full shrink-0" style="background:${t.accent}"></span>
        <span class="text-xs font-bold text-slate-900 flex-1">${t.name}</span>
        ${active ? '<span class="text-[10px] px-1.5 py-0.5 rounded bg-emerald-800 text-white">선택</span>' : ''}
      </button>`;
  }).join('');
  list.querySelectorAll('.theme-opt-btn').forEach((b) => {
    b.addEventListener('click', () => {
      ex.themeId = b.dataset.themeId;
      saveState();
      openSettingsModal();
      showToast('N제 테마를 변경했습니다.');
    });
  });

  document.getElementById('mockLayoutSelect').value = ex.mockLayout || 'kice2028';
  document.getElementById('headerTextInput').value = ex.headerText || '';
  document.getElementById('periodTextInput').value = ex.periodText || '제 2 교시';
  document.getElementById('subjectTextInput').value = ex.subjectText || '수학 영역';
  document.getElementById('footerTextInput').value = ex.footerText || '';

  const curFont = ex.fontStyle || (ex.mode === 'mock' ? 'kice' : 'gothic');
  const fontTab = document.getElementById('stabFont');
  fontTab.innerHTML = FONT_PRESETS.map((f) => {
    const active = curFont === f.id;
    return `
      <button data-font-id="${f.id}" class="font-opt-btn w-full text-left p-3 rounded-2xl border-2 transition-all ${active ? 'border-emerald-700 bg-emerald-50/50' : 'border-slate-200 hover:bg-slate-50'}">
        <div class="flex items-center justify-between">
          <span class="text-xs font-bold text-slate-900">${f.name}</span>
          ${active ? '<span class="text-[10px] px-1.5 py-0.5 rounded bg-emerald-800 text-white font-semibold">사용 중</span>' : ''}
        </div>
        <div class="text-[11px] text-slate-500 mt-0.5">${f.desc}</div>
        <div class="${f.cls} text-sm text-slate-800 mt-2 pt-1.5 border-t border-slate-200/70">${f.sample} f(x)</div>
      </button>`;
  }).join('');
  fontTab.querySelectorAll('.font-opt-btn').forEach((b) => {
    b.addEventListener('click', () => {
      ex.fontStyle = b.dataset.fontId;
      saveState();
      openSettingsModal();
      renderEditor();
      showToast('글꼴을 변경했습니다.');
    });
  });
  document.getElementById('examJsonTextarea').value = JSON.stringify(ex, null, 2);
  document.getElementById('settingsModal').classList.remove('hidden');
}

function refreshExamJson() {
  const ex = getActiveExam();
  const ta = document.getElementById('examJsonTextarea');
  if (ex && ta) ta.value = JSON.stringify(ex, null, 2);
}

// 양식 설정 모달 이벤트
export function bindSettingsEvents() {
  // Settings Modal
  document.getElementById('openSettingsBtn').addEventListener('click', openSettingsModal);
  document
    .getElementById('closeSettingsBtn')
    .addEventListener('click', () => document.getElementById('settingsModal').classList.add('hidden'));
  document.querySelectorAll('.stab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const t = btn.dataset.stab;
      document.querySelectorAll('.stab-btn').forEach((b) => {
        const act = b.dataset.stab === t;
        b.className = `stab-btn py-2.5 border-b-2 ${act ? 'border-emerald-800 text-emerald-900' : 'border-transparent text-slate-500'}`;
      });
      document.getElementById('stabVersion').classList.toggle('hidden', t !== 'version');
      document.getElementById('stabFont').classList.toggle('hidden', t !== 'font');
      document.getElementById('stabHeader').classList.toggle('hidden', t !== 'header');
      document.getElementById('stabJson').classList.toggle('hidden', t !== 'json');
    });
  });

  document.getElementById('setModeNjeBtn').addEventListener('click', () => {
    const ex = getActiveExam();
    if (!ex) return;
    ex.mode = 'nje';
    if (ex.questionsPerPage > 2) ex.questionsPerPage = 2;
    if (ex.themeId === 'kice') ex.themeId = 'purple-nje';
    saveState();
    openSettingsModal();
    renderEditor();
    showToast('N제 버전으로 전환했습니다.');
  });

  document.getElementById('setModeMockBtn').addEventListener('click', () => {
    const ex = getActiveExam();
    if (!ex) return;
    ex.mode = 'mock';
    ex.questionsPerPage = 4;
    ex.headerText = ex.headerText || '2028학년도 대학수학능력시험 예시문항 문제지';
    ex.periodText = ex.periodText || '제 2 교시';
    ex.subjectText = ex.subjectText || '수학 영역';
    saveState();
    openSettingsModal();
    renderEditor();
    showToast('2028 평가원 모의고사 양식으로 전환했습니다.');
  });

  document.querySelectorAll('.qpp-btn').forEach((b) => {
    b.addEventListener('click', () => {
      const ex = getActiveExam();
      if (!ex) return;
      ex.questionsPerPage = Number(b.dataset.qpp);
      saveState();
      openSettingsModal();
      renderEditor();
      showToast(`1페이지당 ${ex.questionsPerPage}문항으로 설정했습니다.`);
    });
  });

  document.getElementById('qBreakSelect').addEventListener('change', (e) => {
    const ex = getActiveExam();
    const q = getActiveQuestion();
    if (!ex || !q) return;
    q.pageBreak = e.target.value;
    ex.mockLayout = 'auto';
    saveState();
    showToast('문항 단/쪽 배치를 변경했습니다.');
  });

  document.getElementById('mockLayoutSelect').addEventListener('change', (e) => {
    const ex = getActiveExam();
    if (!ex) return;
    ex.mockLayout = e.target.value;
    saveState();
    showToast(ex.mockLayout === 'kice2028' ? '2028 예시문항 표준 배치를 적용했습니다.' : '문항 분량·수동 기준 유동 배치를 적용했습니다.');
  });

  document.getElementById('fillMock30Btn').addEventListener('click', () => {
    const ex = getActiveExam();
    if (!ex) return;
    for (let i = 0; i < 30; i++) {
      const bp = MOCK_2028_BLUEPRINT[i];
      if (ex.questions[i]) {
        ex.questions[i].points = bp.points;
        ex.questions[i].type = bp.type;
      } else {
        ex.questions.push(createMockQuestionSlot(i, bp));
      }
    }
    saveState();
    renderEditor();
    showToast('30문항 배점·객관식/단답형 틀을 적용했습니다.');
  });

  document.getElementById('saveHeaderSettingsBtn').addEventListener('click', () => {
    const ex = getActiveExam();
    if (!ex) return;
    ex.headerText = document.getElementById('headerTextInput').value;
    ex.periodText = document.getElementById('periodTextInput').value;
    ex.subjectText = document.getElementById('subjectTextInput').value;
    ex.footerText = document.getElementById('footerTextInput').value;
    saveState();
    showToast('헤더·문구 설정을 저장했습니다.');
  });

  document.getElementById('applyExamJsonBtn').addEventListener('click', async () => {
    const idx = appState.exams.findIndex((e) => e.id === uiState.activeExamId);
    if (idx < 0) return;
    let parsed;
    try {
      parsed = normalizeExam(JSON.parse(document.getElementById('examJsonTextarea').value));
    } catch (err) {
      showToast(err instanceof SyntaxError ? 'JSON 형식이 올바르지 않습니다.' : err.message);
      return;
    }
    // 다른 시험지와 id 가 겹치면 지금 시험지의 id 를 그대로 쓴다
    if (appState.exams.some((e, i) => i !== idx && e.id === parsed.id)) parsed.id = appState.exams[idx].id;
    const yes = await confirmDialog({
      title: '이 시험지를 JSON 내용으로 바꿀까요?',
      message: `지금 시험지(문항 ${appState.exams[idx].questions.length}개)가 붙여 넣은 내용(문항 ${parsed.questions.length}개)으로 바뀌며 되돌릴 수 없습니다.`,
      okText: '반영',
      danger: false
    });
    if (!yes || appState.exams[idx]?.id !== uiState.activeExamId) return;
    appState.exams[idx] = parsed;
    uiState.activeExamId = parsed.id;
    uiState.activeQuestionId = parsed.questions[0].id;
    saveState();
    renderEditor();
    showToast('JSON 변경사항을 즉시 반영했습니다.');
  });
}
