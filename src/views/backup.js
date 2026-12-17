import { appState, normalizeState, saveState, setAppState, uiState } from '../store.js';
import { confirmDialog, saveBlob, showToast } from '../utils.js';
import { renderDashboard } from './dashboard.js';

// HTML 저장 · JSON 백업 이벤트
export function bindBackupEvents() {
  // 앱 전체를 HTML 파일 하나로 내려받기 — 모든 코드가 한 파일에 들어 있는 단일 파일 빌드(npm run build:single)에서만 쓸 수 있다.
  // 일반 빌드는 assets/ 파일을 따로 불러오므로 HTML 만 저장하면 동작하지 않아 버튼을 숨긴다.
  const downloadHtmlBtn = document.getElementById('downloadHtmlBtn');
  if (import.meta.env.MODE !== 'single') downloadHtmlBtn.remove();
  else
    downloadHtmlBtn.addEventListener('click', () => {
      const htmlContent = '<!DOCTYPE html>\n' + document.documentElement.outerHTML;
      const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'math-exam-studio.html';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 3000);
      showToast('HTML 앱 파일을 저장했습니다.');
    });

  // Backup Modal
  document.getElementById('openBackupBtn').addEventListener('click', () => {
    document.getElementById('backupJsonTextarea').value = JSON.stringify(appState, null, 2);
    document.getElementById('backupModal').classList.remove('hidden');
  });
  document.getElementById('closeBackupBtn').addEventListener('click', () => document.getElementById('backupModal').classList.add('hidden'));
  document.getElementById('downloadBackupBtn').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(appState, null, 2)], { type: 'application/json' });
    saveBlob(`math-workspace-${new Date().toISOString().slice(0, 10)}.json`, blob);
  });
  document.getElementById('copyBackupBtn').addEventListener('click', () => {
    const ta = document.getElementById('backupJsonTextarea');
    ta.select();
    try {
      if (navigator.clipboard) navigator.clipboard.writeText(ta.value);
      else document.execCommand('copy');
      showToast('JSON 데이터를 복사했습니다.');
    } catch (e) {
      document.execCommand('copy');
      showToast('JSON 데이터를 복사했습니다.');
    }
  });
  const importText = async (text, from) => {
    let parsed;
    try {
      const data = JSON.parse(text);
      // 시험지 하나만 든 파일('보내기'로 받은 .exam.json 등)은 덮어쓰기 대상이 아니다
      if (data && !Array.isArray(data.exams) && (data._kind === 'math-exam' || Array.isArray(data.questions))) {
        showToast("시험지 하나짜리 파일입니다. 대시보드의 '붙여넣기'에서 파일 열기로 추가하세요.");
        return;
      }
      parsed = normalizeState(data);
    } catch (e) {
      showToast('유효한 워크스페이스 JSON이 아닙니다' + (e instanceof SyntaxError ? '.' : `: ${e.message}`));
      return;
    }
    const yes = await confirmDialog({
      title: '작업 공간 전체를 덮어쓸까요?',
      message: `지금 있는 시험지 ${appState.exams.length}개가 ${from}(시험지 ${parsed.exams.length}개)으로 바뀌며 되돌릴 수 없습니다.\n필요하면 먼저 'JSON 파일 저장'으로 백업해 두세요.\n덮어쓰지 않고 시험지만 더하려면 대시보드의 '붙여넣기'를 쓰세요.`,
      okText: '덮어쓰기'
    });
    if (!yes) return;
    setAppState(parsed);
    uiState.activeExamId = null;
    uiState.selectedFolder = 'all';
    uiState.activeQuestionId = null;
    saveState();
    renderDashboard();
    document.getElementById('backupModal').classList.add('hidden');
    showToast('로컬 DB에 JSON을 반영했습니다.');
  };
  document
    .getElementById('importBackupBtn')
    .addEventListener('click', () => importText(document.getElementById('backupJsonTextarea').value, '붙여 넣은 JSON'));
  document.getElementById('backupFileInput').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    let text;
    try {
      text = await file.text();
    } catch (err) {
      showToast('파일을 읽지 못했습니다.');
      return;
    }
    importText(text, `'${file.name}' 파일 내용`);
  });
}
