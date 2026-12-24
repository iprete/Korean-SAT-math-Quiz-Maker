import { DEFAULT_STATE } from './config.js';
import { fillClassFromSource, normalizeDifficulty } from './classify.js';
import { loadOldState, loadRecords, pendingOps, saveRecords, uid } from './db.js';
import { showToast } from './utils.js';

// ---------- 3. 상태와 저장 ----------
export let appState = null;
export let uiState = {
  dashTab: 'exams',
  selectedFolder: 'all',
  modeFilter: 'all',
  statusFilter: 'all',
  searchQuery: '',
  bankQuery: '',
  activeExamId: null,
  activeQuestionId: null,
  mobilePane: 'problem',
  mathTargetId: null,
  mathCat: '자주',
  newExamMode: 'nje',
  newExamQpp: 2
};

// 붙여 넣은 JSON(백업 복원·시험지 JSON 편집)을 앱이 다룰 수 있는 모양으로 맞춘다.
// 쓸 수 없는 데이터면 이유를 담은 Error 를 던진다.
const STR_FIELDS = [
  'source',
  'stem',
  'boxText',
  'stemAfter',
  'solution',
  'stemImage',
  'diagram',
  'rubricTitle',
  'rubric',
  'subject',
  'unit',
  'difficulty'
];
export function normalizeExam(ex) {
  if (!ex || typeof ex !== 'object' || Array.isArray(ex)) throw new Error('시험지 데이터가 객체가 아닙니다.');
  if (!Array.isArray(ex.questions) || !ex.questions.length) throw new Error(`'${ex.title || ex.id || '이름 없음'}' 에 문항이 없습니다.`);
  if (!ex.id || typeof ex.id !== 'string') ex.id = uid('ex');
  if (typeof ex.title !== 'string') ex.title = String(ex.title ?? '');
  const seen = new Set();
  ex.questions = ex.questions.map((q) => {
    if (!q || typeof q !== 'object') throw new Error('문항 데이터 형식이 올바르지 않습니다.');
    if (!q.id || typeof q.id !== 'string' || seen.has(q.id)) q.id = uid('q');
    seen.add(q.id);
    STR_FIELDS.forEach((k) => {
      if (q[k] != null && typeof q[k] !== 'string') q[k] = String(q[k]);
    });
    if (q.diagrams != null) q.diagrams = Array.isArray(q.diagrams) ? q.diagrams.filter((d) => typeof d === 'string' && d) : [];
    if (typeof q.stem !== 'string') q.stem = '';
    if (!Array.isArray(q.choices)) q.choices = ['', '', '', '', ''];
    q.choices = Array.from({ length: 5 }, (_, i) => (q.choices[i] == null ? '' : String(q.choices[i])));
    if (q.answer != null) q.answer = String(q.answer);
    if (q.points == null || isNaN(Number(q.points))) q.points = 3;
    if (q.type !== 'mc' && q.type !== 'sa') q.type = 'mc';
    if (q.sub != null) q.sub = !!q.sub;
    if (q.difficulty) q.difficulty = normalizeDifficulty(q.difficulty);
    fillClassFromSource(q);
    return q;
  });
  if (ex.essayPages != null)
    ex.essayPages = Array.isArray(ex.essayPages) ? ex.essayPages.map((n) => Math.max(1, Math.floor(Number(n)) || 1)) : [];
  return ex;
}
export function normalizeState(s) {
  if (!s || typeof s !== 'object' || !Array.isArray(s.exams)) throw new Error('exams 배열이 없습니다.');
  if (!s.exams.length) throw new Error('시험지가 하나도 없습니다.');
  if (!Array.isArray(s.folders)) s.folders = [];
  s.folders = s.folders
    .filter((f) => f && typeof f === 'object' && f.id)
    .map((f) => ({ ...f, id: String(f.id), name: String(f.name ?? '') }));
  const ids = new Set();
  s.exams.forEach((ex) => {
    normalizeExam(ex);
    if (ids.has(ex.id)) ex.id = uid('ex');
    ids.add(ex.id);
  });
  return s;
}

// localStorage 에는 평소 아무것도 두지 않고, 두 경우에만 쓴다.
//   JOURNAL_KEY  탭이 닫히거나 저장에 실패해 IndexedDB 에 못 들어갔을 수 있는 변경분
//   LS_KEY       IndexedDB 를 못 쓰는 환경에서 쓰는 전체 상태 (예전 버전이 남긴 비상 사본도 같은 열쇠)
const LS_KEY = 'math_exam_workspace_v3';
const JOURNAL_KEY = 'math_exam_workspace_journal';
const SAVE_DELAY = 400;
let dbUsable = true;
let saveTimer = null;
let saveDirty = false;
let journalLeft = false;
let migrating = false;

function readLocal(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch (e) {
    return null;
  }
}
function removeLocal(key) {
  try {
    localStorage.removeItem(key);
  } catch (e) {}
}

export async function loadState() {
  const full = readLocal(LS_KEY);
  const fullState = full && full.exams ? full : null;
  try {
    const journal = readLocal(JOURNAL_KEY);
    const state = await loadRecords(journal);
    if (journal) removeLocal(JOURNAL_KEY);
    if (state && state.exams.length) return state;

    // 새 저장소가 비어 있으면 예전 저장소(전체가 한 덩어리)에서 옮겨 온다. 예전 저장소는 지우지 않는다.
    const old = await loadOldState();
    // 탭을 닫기 직전 localStorage 에 남긴 비상 사본이 더 최신이면 그것을 쓴다
    const source = fullState && (!old || (fullState._savedAt || 0) > (old._savedAt || 0)) ? fullState : old;
    if (source) {
      source.exams.forEach((ex) => ex.questions.forEach(fillClassFromSource));
      migrating = true;
      saveState();
      return source;
    }
  } catch (e) {
    // 저장소를 읽지 못했다. 있는 데이터를 기본 예시로 덮어쓰지 않도록 이번에는 IndexedDB 에 쓰지 않는다.
    console.error(e);
    dbUsable = false;
    showToast('저장된 데이터를 읽지 못했습니다. 새로고침해 보세요.');
    if (fullState) return fullState;
  }
  return JSON.parse(JSON.stringify(DEFAULT_STATE));
}

// 저장은 입력이 멈춘 뒤 한 번만 (디바운스)
export function saveState() {
  saveDirty = true;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushSave, SAVE_DELAY);
}

function writeJournal(ops) {
  try {
    localStorage.setItem(JOURNAL_KEY, JSON.stringify({ savedAt: appState._savedAt, ops }));
    journalLeft = true;
    return true;
  } catch (e) {
    return false;
  }
}

const STORAGE_FULL = '저장 공간이 부족합니다. 이미지 수를 줄이거나 JSON 백업을 받아 두세요.';

async function flushSave() {
  clearTimeout(saveTimer);
  saveTimer = null;
  if (!saveDirty) return;
  saveDirty = false;
  appState._savedAt = Date.now();
  if (!dbUsable) {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(appState));
    } catch (e) {
      showToast(STORAGE_FULL);
    }
    return;
  }
  try {
    await saveRecords(appState);
    if (migrating) {
      migrating = false;
      removeLocal(LS_KEY);
    }
    if (journalLeft && !saveDirty && !pendingOps().length) {
      journalLeft = false;
      removeLocal(JOURNAL_KEY);
    }
  } catch (e) {
    console.error(e);
    saveDirty = true; // 다음 저장 때(또는 탭을 숨길 때) 다시 시도
    if (!e.ops || !writeJournal(e.ops)) showToast(STORAGE_FULL);
  }
}

// 탭을 닫거나 숨길 때 대기 중인 저장을 즉시 처리.
// 페이지가 사라지면 진행 중인 IndexedDB 트랜잭션이 취소될 수 있으므로,
// 아직 끝나지 않은 변경분만 localStorage 에 동기 기록해 둔다 (다음 로드 때 DB 보다 새것이면 반영).
window.addEventListener('pagehide', () => {
  flushSave();
  const ops = pendingOps();
  if (ops.length) writeJournal(ops);
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flushSave();
});

export function getActiveExam() {
  return appState.exams.find((e) => e.id === uiState.activeExamId) || null;
}

export function getActiveQuestion() {
  const ex = getActiveExam();
  if (!ex) return null;
  return ex.questions.find((q) => q.id === uiState.activeQuestionId) || ex.questions[0] || null;
}

// 다른 모듈은 appState 를 직접 대입할 수 없으므로(ES 모듈 바인딩은 읽기 전용) 이 함수로 교체한다
export function setAppState(next) {
  appState = next;
}
