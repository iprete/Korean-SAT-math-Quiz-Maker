import { createMock30TemplateQuestions } from '../config.js';
import { appState, saveState, uiState } from '../store.js';
import { openExamEditor } from './editor.js';

// 새 시험지 만들기 모달 이벤트
export function bindNewExamEvents() {
  // New Exam Modal
  const renderNewExamModalState = () => {
    document.querySelectorAll('.new-mode-btn').forEach((b) => {
      const act = b.dataset.newMode === uiState.newExamMode;
      b.className = `new-mode-btn p-3 rounded-2xl text-left ${act ? 'border-2 border-emerald-700 bg-emerald-50/50' : 'border border-slate-200 hover:bg-slate-50'}`;
    });
    document.getElementById('newNjeQppWrap').classList.toggle('hidden', uiState.newExamMode !== 'nje');
    document.querySelectorAll('.new-qpp-btn').forEach((b) => {
      const act = Number(b.dataset.newQpp) === uiState.newExamQpp;
      b.className = `new-qpp-btn py-2 rounded-xl text-xs font-semibold ${act ? 'border-2 border-emerald-700 bg-emerald-50/50 text-emerald-900' : 'border border-slate-200 text-slate-700'}`;
    });
  };

  document.getElementById('newExamBtn').addEventListener('click', () => {
    uiState.newExamMode = 'nje';
    uiState.newExamQpp = 2;
    document.getElementById('newExamTitleField').value = '새 수학 시험지';
    renderNewExamModalState();
    document.getElementById('newExamModal').classList.remove('hidden');
  });
  document.querySelectorAll('.new-mode-btn').forEach((b) => {
    b.addEventListener('click', () => {
      uiState.newExamMode = b.dataset.newMode;
      renderNewExamModalState();
    });
  });
  document.querySelectorAll('.new-qpp-btn').forEach((b) => {
    b.addEventListener('click', () => {
      uiState.newExamQpp = Number(b.dataset.newQpp);
      renderNewExamModalState();
    });
  });
  document
    .getElementById('closeNewExamModalBtn')
    .addEventListener('click', () => document.getElementById('newExamModal').classList.add('hidden'));
  document
    .getElementById('cancelNewExamBtn')
    .addEventListener('click', () => document.getElementById('newExamModal').classList.add('hidden'));
  document.getElementById('createNewExamConfirmBtn').addEventListener('click', () => {
    const title = document.getElementById('newExamTitleField').value.trim() || '새 수학 시험지';
    const isMock = uiState.newExamMode === 'mock';
    const newId = 'ex-' + Date.now();
    const newQId = 'q-' + Date.now();
    appState.exams.unshift({
      id: newId,
      folderId: uiState.selectedFolder !== 'all' && uiState.selectedFolder !== 'none' ? uiState.selectedFolder : '',
      mode: uiState.newExamMode,
      questionsPerPage: isMock ? 4 : uiState.newExamQpp,
      title,
      status: 'draft',
      themeId: isMock ? 'kice' : 'purple-nje',
      headerText: isMock ? '2028학년도 대학수학능력시험 예시문항 문제지' : '',
      periodText: '제 2 교시',
      subjectText: '수학 영역',
      footerText: isMock ? '이 문제지에 관한 저작권은 한국교육과정평가원에 있습니다.' : '개인 학습용 N제',
      updatedAt: new Date().toISOString().slice(0, 10),
      questions: isMock
        ? createMock30TemplateQuestions()
        : [
            {
              id: newQId,
              source: '',
              points: 3,
              type: 'mc',
              stem: '$f(x) = x^2 + 2x$ 에 대하여 $f(3)$ 의 값은?',
              choices: ['$10$', '$12$', '$15$', '$18$', '$21$'],
              answer: '3',
              solution: '$f(3) = 3^2 + 2 \\times 3 = 15$ 이다.',
              diagram: ''
            }
          ]
    });
    document.getElementById('newExamModal').classList.add('hidden');
    saveState();
    openExamEditor(newId, isMock ? null : newQId);
  });
}
