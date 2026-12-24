import { classLabel } from '../classify.js';
import { NJE_THEMES } from '../config.js';
import { renderIcons } from '../icons.js';
import { renderMathInElementSafe } from '../math/render.js';
import { openPreviewModal } from '../print/preview.js';
import { appState, saveState, uiState } from '../store.js';
import { confirmDialog, debounce, escapeHtml, openInputDialog, showToast } from '../utils.js';
import { openExamEditor } from './editor.js';
import { openShareSend } from './share.js';

function statusBadge(status) {
  if (status === 'done')
    return '<span class="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-800">완료</span>';
  if (status === 'shared') return '<span class="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-sky-100 text-sky-800">보관</span>';
  return '<span class="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800">작성 중</span>';
}

function modeBadge(ex) {
  if (ex.mode === 'essay') {
    return `<span class="px-2 py-0.5 rounded-md text-[11px] font-bold bg-amber-100 text-amber-900">논술 · ${ex.essayLayout === 'manual' ? '쪽별 지정' : '자동 배치'}</span>`;
  }
  if (ex.mode === 'mock') {
    return '<span class="px-2 py-0.5 rounded-md text-[11px] font-bold bg-slate-900 text-white">2028 모의고사</span>';
  }
  return `<span class="px-2 py-0.5 rounded-md text-[11px] font-bold bg-violet-100 text-violet-900">N제 · ${ex.questionsPerPage || 2}문항/쪽</span>`;
}

// ---------- 5. DASHBOARD RENDER ----------
export function renderDashboard() {
  const folderList = document.getElementById('folderList');
  const totalCount = appState.exams.length;
  const noFolderCount = appState.exams.filter((e) => !e.folderId).length;
  const items = [
    { id: 'all', name: '모든 시험지', count: totalCount, icon: 'layout-grid' },
    { id: 'none', name: '폴더 없음', count: noFolderCount, icon: 'folder' },
    ...appState.folders.map((f) => ({
      id: f.id,
      name: f.name,
      count: appState.exams.filter((e) => e.folderId === f.id).length,
      icon: 'folder-open'
    }))
  ];

  folderList.innerHTML = items
    .map((f) => {
      const active = uiState.selectedFolder === f.id;
      return `
      <button data-folder-id="${escapeHtml(f.id)}" class="folder-btn shrink-0 flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs sm:text-sm font-medium transition-colors ${active ? 'bg-emerald-100/80 text-emerald-900 font-semibold' : 'bg-white lg:bg-transparent border lg:border-0 border-slate-200 text-slate-600 hover:bg-slate-100'}">
        <span class="flex items-center gap-2 truncate"><i data-lucide="${escapeHtml(f.icon)}" class="w-4 h-4 shrink-0"></i><span class="truncate">${escapeHtml(f.name)}</span></span>
        <span class="text-[11px] opacity-75">${f.count}</span>
      </button>`;
    })
    .join('');

  const q = uiState.searchQuery.toLowerCase();
  const filtered = appState.exams.filter((e) => {
    if (uiState.selectedFolder === 'none' && e.folderId) return false;
    if (uiState.selectedFolder !== 'all' && uiState.selectedFolder !== 'none' && e.folderId !== uiState.selectedFolder) return false;
    if (uiState.modeFilter !== 'all' && e.mode !== uiState.modeFilter) return false;
    if (uiState.statusFilter !== 'all' && e.status !== uiState.statusFilter) return false;
    if (q && !e.title.toLowerCase().includes(q)) return false;
    return true;
  });

  const examGrid = document.getElementById('examGrid');
  if (filtered.length === 0) {
    examGrid.innerHTML = `<div class="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">조건에 맞는 시험지가 없습니다.</div>`;
  } else {
    examGrid.innerHTML = filtered
      .map((ex) => {
        const isMock = ex.mode === 'mock';
        const theme = NJE_THEMES.find((t) => t.id === ex.themeId) || NJE_THEMES[0];
        const isEssay = ex.mode === 'essay';
        const accent = isMock ? '#111827' : isEssay ? '#92400e' : theme.accent;
        return `
        <div class="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-emerald-700/40 transition-colors shadow-sm">
          <div class="flex items-start gap-3 min-w-0 cursor-pointer open-exam-trigger" data-exam-id="${escapeHtml(ex.id)}">
            <div class="w-10 h-12 rounded-lg border border-slate-200 shrink-0 flex flex-col overflow-hidden bg-white">
              <div class="h-2.5" style="background:${accent}"></div>
              <div class="flex-1 p-1 space-y-1">
                <div class="h-1 bg-slate-200 rounded w-3/4"></div>
                <div class="h-1 bg-slate-200 rounded w-1/2"></div>
              </div>
            </div>
            <div class="min-w-0">
              <div class="flex items-center gap-1.5 flex-wrap">
                <h3 class="font-bold text-sm sm:text-base text-slate-900 truncate">${escapeHtml(ex.title)}</h3>
                ${modeBadge(ex)}
                ${statusBadge(ex.status)}
              </div>
              <div class="text-xs text-slate-500 mt-0.5 flex items-center gap-2 flex-wrap">
                <span>${isMock ? '평가원 2단 양식' : isEssay ? '논술 1단 양식' : escapeHtml(theme.name)}</span>
                <span>·</span>
                <span>${ex.questions.length}문항</span>
                <span>·</span>
                <span>${escapeHtml(ex.updatedAt)}</span>
              </div>
            </div>
          </div>
          <div class="flex items-center gap-1.5 self-end sm:self-center shrink-0">
            <button data-exam-id="${escapeHtml(ex.id)}" class="open-exam-trigger px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold">편집</button>
            <button data-preview-id="${escapeHtml(ex.id)}" class="quick-preview-btn px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium flex items-center gap-1">
              <i data-lucide="eye" class="w-3.5 h-3.5"></i> 미리보기
            </button>
            <button data-share-exam="${escapeHtml(ex.id)}" class="share-exam-btn p-1.5 rounded-xl hover:bg-slate-100 text-slate-400 hover:text-slate-700" title="다른 기기로 보내기 (복사·파일)">
              <i data-lucide="copy" class="w-4 h-4"></i>
            </button>
            <button data-del-exam="${escapeHtml(ex.id)}" class="del-exam-btn p-1.5 rounded-xl hover:bg-rose-50 text-slate-400 hover:text-rose-600" title="삭제">
              <i data-lucide="trash-2" class="w-4 h-4"></i>
            </button>
          </div>
        </div>`;
      })
      .join('');
  }

  if (uiState.dashTab === 'bank') renderQuestionBank();
  renderIcons(document.getElementById('dashboardView'));
}

function renderQuestionBank() {
  const bankList = document.getElementById('bankList');
  const bq = uiState.bankQuery.toLowerCase();
  const rows = [];
  appState.exams.forEach((ex) => {
    ex.questions.forEach((q, idx) => {
      const hay = [q.stem, q.source, classLabel(q), ex.title].join(' ').toLowerCase();
      if (!bq || hay.includes(bq)) rows.push({ ex, q, num: idx + 1 });
    });
  });
  bankList.innerHTML =
    rows
      .map(
        ({ ex, q, num }) => `
    <div class="bg-white rounded-2xl border border-slate-200 p-4 space-y-2 shadow-sm">
      <div class="flex items-center justify-between text-xs text-slate-500">
        <span class="font-semibold text-emerald-800">${escapeHtml(ex.title)} · ${num}번 (${escapeHtml(q.points)}점)</span>
        <button data-exam-id="${escapeHtml(ex.id)}" data-q-id="${escapeHtml(q.id)}" class="bank-jump-btn px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium">열기</button>
      </div>
      <div class="text-xs text-slate-400 truncate">${escapeHtml([classLabel(q) || '분류 없음', q.source || '출처 없음'].join(' | '))}</div>
      <div class="bank-stem text-sm text-slate-900 line-clamp-3" data-raw="${encodeURIComponent(q.stem)}"></div>
    </div>
  `
      )
      .join('') || '<div class="text-sm text-slate-500 p-4">검색 결과가 없습니다.</div>';

  bankList.querySelectorAll('.bank-stem').forEach((el) => {
    renderMathInElementSafe(el, decodeURIComponent(el.dataset.raw));
  });
}

// 대시보드 (탭·필터·폴더·목록) 이벤트
export function bindDashboardEvents() {
  document.querySelectorAll('.dash-tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      uiState.dashTab = btn.dataset.dashTab;
      document.querySelectorAll('.dash-tab-btn').forEach((b) => {
        const act = b.dataset.dashTab === uiState.dashTab;
        b.className = `dash-tab-btn pb-2.5 text-sm ${act ? 'font-semibold border-b-2 border-emerald-800 text-emerald-900' : 'font-medium border-b-2 border-transparent text-slate-500'}`;
      });
      document.getElementById('examsTabContent').classList.toggle('hidden', uiState.dashTab !== 'exams');
      if (uiState.dashTab === 'bank') renderQuestionBank();
      document.getElementById('bankTabContent').classList.toggle('hidden', uiState.dashTab !== 'bank');
    });
  });

  // 목록 클릭은 컨테이너 하나에서 위임 처리 (렌더할 때마다 리스너를 다시 붙이지 않음)
  document.getElementById('folderList').addEventListener('click', (e) => {
    const btn = e.target.closest('.folder-btn');
    if (!btn) return;
    uiState.selectedFolder = btn.dataset.folderId;
    renderDashboard();
  });
  document.getElementById('examGrid').addEventListener('click', (e) => {
    const del = e.target.closest('.del-exam-btn');
    if (del) {
      if (appState.exams.length <= 1) {
        showToast('최소 1개의 시험지는 유지해야 합니다.');
        return;
      }
      const target = appState.exams.find((x) => x.id === del.dataset.delExam);
      if (!target) return;
      confirmDialog({
        title: '시험지를 삭제할까요?',
        message: `'${target.title || '제목 없음'}' 시험지의 문항 ${target.questions.length}개가 모두 지워지며 되돌릴 수 없습니다.`
      }).then((yes) => {
        if (!yes) return;
        appState.exams = appState.exams.filter((x) => x.id !== target.id);
        saveState();
        renderDashboard();
        showToast('시험지를 삭제했습니다.');
      });
      return;
    }
    const share = e.target.closest('.share-exam-btn');
    if (share) {
      openShareSend(share.dataset.shareExam);
      return;
    }
    const prev = e.target.closest('.quick-preview-btn');
    if (prev) {
      uiState.activeExamId = prev.dataset.previewId;
      openPreviewModal();
      return;
    }
    const open = e.target.closest('.open-exam-trigger');
    if (open) openExamEditor(open.dataset.examId);
  });
  document.getElementById('bankList').addEventListener('click', (e) => {
    const btn = e.target.closest('.bank-jump-btn');
    if (btn) openExamEditor(btn.dataset.examId, btn.dataset.qId);
  });

  const rerenderDashboardDebounced = debounce(renderDashboard, 120);
  const rerenderBankDebounced = debounce(renderQuestionBank, 150);
  document.getElementById('examSearchInput').addEventListener('input', (e) => {
    uiState.searchQuery = e.target.value;
    rerenderDashboardDebounced();
  });
  document.getElementById('bankSearchInput').addEventListener('input', (e) => {
    uiState.bankQuery = e.target.value;
    rerenderBankDebounced();
  });

  document.querySelectorAll('.mode-filter-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      uiState.modeFilter = btn.dataset.modeFilter;
      document.querySelectorAll('.mode-filter-btn').forEach((b) => {
        const act = b.dataset.modeFilter === uiState.modeFilter;
        b.className = `mode-filter-btn px-3 py-1.5 rounded-full text-xs font-medium shrink-0 ${act ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600'}`;
      });
      renderDashboard();
    });
  });

  document.querySelectorAll('.status-filter-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      uiState.statusFilter = btn.dataset.status;
      document.querySelectorAll('.status-filter-btn').forEach((b) => {
        const act = b.dataset.status === uiState.statusFilter;
        b.className = `status-filter-btn px-3 py-1 rounded-full text-[11px] font-medium shrink-0 ${act ? 'bg-emerald-800 text-white' : 'bg-white border border-slate-200 text-slate-600'}`;
      });
      renderDashboard();
    });
  });

  document.getElementById('addFolderBtn').addEventListener('click', async () => {
    const name = await openInputDialog('새 폴더 이름');
    if (!name) return;
    appState.folders.push({ id: 'f-' + Date.now(), name });
    saveState();
    renderDashboard();
    showToast('폴더를 추가했습니다.');
  });
}
