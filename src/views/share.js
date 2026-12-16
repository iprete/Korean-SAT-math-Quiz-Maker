import { appState, normalizeExam, saveState, uiState } from '../store.js';
import { renderIcons } from '../icons.js';
import { saveBlob, showToast } from '../utils.js';
import { renderDashboard } from './dashboard.js';

// ---------- 시험지 한 개를 다른 기기로 옮기기 ----------
// 보내기: 시험지 하나를 JSON 글자로 복사하거나 파일로 받는다.
// 붙여넣기: 받은 글자·파일을 '새 시험지'로 추가한다 (기존 시험지는 건드리지 않음).
const KIND = 'math-exam';
const SHOW_LIMIT = 300 * 1024; // 이보다 크면(이미지 포함) 글자 칸에 다 보여 주지 않는다

const modal = () => document.getElementById('shareExamModal');
let sendText = '';
let sendExam = null;

function examPayload(ex) {
  const copy = JSON.parse(JSON.stringify(ex));
  copy.questions.forEach((q) => delete q._showBox);
  return JSON.stringify({ _kind: KIND, version: 1, exam: copy });
}

const sizeLabel = (n) => (n >= 1024 * 1024 ? (n / 1024 / 1024).toFixed(1) + 'MB' : Math.max(1, Math.round(n / 1024)) + 'KB');

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (e) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.cssText = 'position:fixed;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch (e2) {}
    ta.remove();
    return ok;
  }
}

function showMode(send) {
  document.getElementById('shareSendBtns').classList.toggle('hidden', !send);
  document.getElementById('shareRecvBtns').classList.toggle('hidden', send);
  document.getElementById('shareRecvFoot').classList.toggle('hidden', send);
  const ta = document.getElementById('shareExamText');
  ta.readOnly = send;
  modal().classList.remove('hidden');
  renderIcons(modal());
}

export async function openShareSend(examId) {
  const ex = appState.exams.find((e) => e.id === examId);
  if (!ex) return;
  sendExam = ex;
  sendText = examPayload(ex);
  const big = sendText.length > SHOW_LIMIT;
  document.getElementById('shareExamTitle').textContent = `보내기 · ${ex.title || '제목 없음'}`;
  document.getElementById('shareExamDesc').textContent =
    `문항 ${ex.questions.length}개 · ${sizeLabel(sendText.length)}. 복사한 내용을 메신저·메모 등으로 다른 기기에 보낸 뒤, 그 기기의 대시보드에서 '붙여넣기'를 누르세요.` +
    (big ? ' 이미지가 많아 내용이 크니, 메신저에서 잘리면 파일로 받아 보내세요.' : '');
  const ta = document.getElementById('shareExamText');
  ta.value = big ? `(내용이 커서 여기에는 표시하지 않습니다 · ${sizeLabel(sendText.length)})` : sendText;
  showMode(true);
  if (await copyText(sendText)) showToast('시험지를 클립보드에 복사했습니다.');
  else if (!big) ta.select();
}

function openShareReceive() {
  document.getElementById('shareExamTitle').textContent = '시험지 붙여넣기';
  document.getElementById('shareExamDesc').textContent =
    "다른 기기에서 '보내기'로 복사한 내용이나 받은 파일을 넣으면 새 시험지로 추가됩니다. 지금 있는 시험지는 바뀌지 않습니다.";
  const ta = document.getElementById('shareExamText');
  ta.value = '';
  document.getElementById('shareRecvInfo').textContent = '';
  showMode(false);
  ta.focus();
}

// 붙여 넣은 글자에서 시험지들을 꺼낸다: 보내기 형식, 시험지 JSON 하나(양식 설정의 JSON), 배열, 전체 백업
function parseExams(text) {
  let data;
  try {
    data = JSON.parse(text.trim());
  } catch (e) {
    throw new Error('내용을 읽지 못했습니다. 복사한 내용 전체가 붙여넣어졌는지 확인하세요.');
  }
  let list;
  if (data && data._kind === KIND && data.exam) list = [data.exam];
  else if (Array.isArray(data)) list = data;
  else if (data && Array.isArray(data.exams)) list = data.exams;
  else if (data && Array.isArray(data.questions)) list = [data];
  else throw new Error('시험지 데이터가 아닙니다.');
  if (!list.length) throw new Error('시험지가 들어 있지 않습니다.');
  return list.map((ex) => normalizeExam(ex));
}

function updateRecvInfo() {
  const info = document.getElementById('shareRecvInfo');
  const text = document.getElementById('shareExamText').value;
  if (!text.trim()) return (info.textContent = '');
  try {
    const list = parseExams(text);
    info.textContent =
      list.length === 1
        ? `'${list[0].title || '제목 없음'}' · 문항 ${list[0].questions.length}개`
        : `시험지 ${list.length}개 · 문항 ${list.reduce((a, e) => a + e.questions.length, 0)}개`;
    info.className = 'text-[11px] text-emerald-700 font-semibold truncate';
  } catch (e) {
    info.textContent = e.message;
    info.className = 'text-[11px] text-rose-600 truncate';
  }
}

function addExams(text) {
  let list;
  try {
    list = parseExams(text);
  } catch (e) {
    showToast(e.message);
    return;
  }
  const folderIds = new Set(appState.folders.map((f) => f.id));
  const curFolder = uiState.selectedFolder !== 'all' && uiState.selectedFolder !== 'none' ? uiState.selectedFolder : '';
  const today = new Date().toISOString().slice(0, 10);
  list.forEach((ex, i) => {
    // 같은 기기에 이미 있는 시험지와 겹치지 않게 항상 새 id 로 추가
    ex.id = 'ex-' + Date.now().toString(36) + i + Math.random().toString(36).slice(2, 6);
    if (!folderIds.has(ex.folderId)) ex.folderId = curFolder;
    if (appState.exams.some((e) => e.title === ex.title)) ex.title = (ex.title || '시험지') + ' (가져옴)';
    ex.updatedAt = today;
  });
  appState.exams.unshift(...list);
  saveState();
  modal().classList.add('hidden');
  renderDashboard();
  showToast(list.length === 1 ? `'${list[0].title}' 시험지를 추가했습니다.` : `시험지 ${list.length}개를 추가했습니다.`);
}

export function bindShareEvents() {
  document.getElementById('pasteExamBtn').addEventListener('click', openShareReceive);
  document.getElementById('closeShareExamBtn').addEventListener('click', () => modal().classList.add('hidden'));
  modal().addEventListener('click', (e) => {
    if (e.target === modal()) modal().classList.add('hidden');
  });
  document.getElementById('shareCopyBtn').addEventListener('click', async () => {
    showToast((await copyText(sendText)) ? '시험지를 클립보드에 복사했습니다.' : "복사하지 못했습니다. '파일로 받기'를 써 주세요.");
  });
  document.getElementById('shareFileBtn').addEventListener('click', () => {
    if (!sendExam) return;
    const name = (sendExam.title || '시험지').replace(/[\\/:*?"<>|]/g, '_') + '.exam.json';
    saveBlob(name, new Blob([sendText], { type: 'application/json' }));
  });
  document.getElementById('shareReadClipBtn').addEventListener('click', async () => {
    try {
      const t = await navigator.clipboard.readText();
      if (!t.trim()) return showToast('클립보드가 비어 있습니다.');
      document.getElementById('shareExamText').value = t;
      updateRecvInfo();
    } catch (e) {
      showToast('클립보드를 읽을 수 없어요. 아래 칸을 길게 눌러 직접 붙여넣어 주세요.');
    }
  });
  document.getElementById('shareFileInput').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    document.getElementById('shareExamText').value = await file.text();
    updateRecvInfo();
  });
  document.getElementById('shareExamText').addEventListener('input', updateRecvInfo);
  document.getElementById('shareAddBtn').addEventListener('click', () => addExams(document.getElementById('shareExamText').value));
}
