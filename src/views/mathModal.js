import katex from 'katex';
import { MATH_PAD } from '../config.js';
import { uiState } from '../store.js';
import { showToast } from '../utils.js';

// ---------- 7. MATH KEYBOARD MODAL ----------
export function openMathModal(targetId) {
  uiState.mathTargetId = targetId;
  document.getElementById('mathLatexInput').value = '';
  document.getElementById('mathDisplayToggle').checked = false;
  renderMathModal();
  document.getElementById('mathModal').classList.remove('hidden');
  document.getElementById('mathLatexInput').focus();
}

function renderMathModal() {
  const cats = Object.keys(MATH_PAD);
  const tabWrap = document.getElementById('mathCatTabs');
  tabWrap.innerHTML = cats
    .map((c) => {
      const active = uiState.mathCat === c;
      return `<button data-cat="${c}" class="math-cat-btn px-2.5 py-1 rounded-lg text-xs shrink-0 ${active ? 'bg-emerald-800 text-white font-semibold' : 'text-slate-600 hover:bg-slate-100'}">${c}</button>`;
    })
    .join('');
  tabWrap.querySelectorAll('.math-cat-btn').forEach((b) => {
    b.addEventListener('click', () => {
      uiState.mathCat = b.dataset.cat;
      renderMathModal();
    });
  });

  const grid = document.getElementById('mathPadGrid');
  const btns = MATH_PAD[uiState.mathCat] || [];
  grid.innerHTML = btns
    .map(
      (item) => `
    <button data-tex="${item.tex.replace(/"/g, '&quot;')}" class="math-sym-btn py-2 px-1.5 rounded-xl bg-white border border-slate-200 hover:border-emerald-700 hover:bg-emerald-50/40 text-xs font-medium text-slate-800 truncate">
      ${item.label}
    </button>
  `
    )
    .join('');

  grid.querySelectorAll('.math-sym-btn').forEach((b) => {
    b.addEventListener('click', () => {
      const inp = document.getElementById('mathLatexInput');
      const start = inp.selectionStart || inp.value.length;
      const end = inp.selectionEnd || inp.value.length;
      const tex = b.dataset.tex;
      inp.value = inp.value.slice(0, start) + tex + inp.value.slice(end);
      inp.focus();
      const cursorOffset = tex.indexOf('{}');
      const newPos = cursorOffset >= 0 ? start + cursorOffset + 1 : start + tex.length;
      inp.setSelectionRange(newPos, newPos);
      updateMathLivePreview();
    });
  });
  updateMathLivePreview();
}

function updateMathLivePreview() {
  const val = document.getElementById('mathLatexInput').value.trim();
  const el = document.getElementById('mathLivePreview');
  if (!val) {
    el.innerHTML = '<span class="text-xs text-slate-400">기호를 누르면 수식이 미리보기됩니다.</span>';
    return;
  }
  if (true) {
    try {
      katex.render(val, el, { displayMode: document.getElementById('mathDisplayToggle').checked, throwOnError: false });
    } catch (e) {
      el.textContent = val;
    }
  } else {
    el.textContent = val;
  }
}

// 수식 입력기 이벤트
export function bindMathModalEvents() {
  // Math Modal
  document.querySelectorAll('.open-math-btn').forEach((btn) => {
    btn.addEventListener('click', () => openMathModal(btn.dataset.target));
  });
  document.getElementById('mathLatexInput').addEventListener('input', updateMathLivePreview);
  document.getElementById('mathDisplayToggle').addEventListener('change', updateMathLivePreview);
  document.getElementById('clearMathBtn').addEventListener('click', () => {
    document.getElementById('mathLatexInput').value = '';
    updateMathLivePreview();
  });
  document
    .getElementById('closeMathModalBtn')
    .addEventListener('click', () => document.getElementById('mathModal').classList.add('hidden'));
  document.getElementById('cancelMathBtn').addEventListener('click', () => document.getElementById('mathModal').classList.add('hidden'));

  document.getElementById('insertMathBtn').addEventListener('click', () => {
    const raw = document.getElementById('mathLatexInput').value.trim();
    const target = document.getElementById(uiState.mathTargetId);
    if (!raw || !target) {
      document.getElementById('mathModal').classList.add('hidden');
      return;
    }
    const disp = document.getElementById('mathDisplayToggle').checked;
    const wrapped = disp ? `$$${raw}$$` : `$${raw}$`;
    const start = target.selectionStart || target.value.length;
    const end = target.selectionEnd || target.value.length;
    target.value = target.value.slice(0, start) + wrapped + target.value.slice(end);
    target.dispatchEvent(new Event('input'));
    document.getElementById('mathModal').classList.add('hidden');
    showToast('수식을 삽입했습니다.');
  });
}
