import { DEFAULT_STATE } from './config.js';
import { showToast } from './utils.js';

// ---------- 3. LOCAL STORAGE + INDEXEDDB PERSISTENCE ----------
const DB_NAME = 'MathExamWorkspaceDB';
const STORE_NAME = 'workspace';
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

function openIDB() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) return reject(new Error('No IndexedDB'));
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
        dbInstance = null;
      };
      db.onclose = () => {
        dbPromise = null;
        dbInstance = null;
      };
      dbInstance = db;
      resolve(db);
    };
    req.onerror = () => reject(req.error);
  });
}

// 연결은 한 번만 열고 재사용한다 (예전에는 저장할 때마다 새로 열었음)
let dbPromise = null;
let dbInstance = null; // 열린 연결을 들고 있어야 pagehide 안에서 트랜잭션을 '동기적으로' 시작할 수 있다
function getDB() {
  if (!dbPromise)
    dbPromise = openIDB().catch((err) => {
      dbPromise = null;
      throw err;
    });
  return dbPromise;
}

// 붙여 넣은 JSON(백업 복원·시험지 JSON 편집)을 앱이 다룰 수 있는 모양으로 맞춘다.
// 쓸 수 없는 데이터면 이유를 담은 Error 를 던진다.
const STR_FIELDS = ['source', 'stem', 'boxText', 'stemAfter', 'solution', 'stemImage', 'diagram', 'rubricTitle', 'rubric'];
let uidSeq = 0;
const uid = (p) => `${p}-${Date.now().toString(36)}${(uidSeq++).toString(36)}`;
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

export async function loadState() {
  let idbData = null,
    lsData = null;
  try {
    const db = await getDB();
    const data = await new Promise((res, rej) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const r = tx.objectStore(STORE_NAME).get('state_v3');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    if (data && data.exams) idbData = data;
  } catch (e) {}
  try {
    const ls = localStorage.getItem('math_exam_workspace_v3');
    if (ls) lsData = JSON.parse(ls);
  } catch (e) {}
  // 탭을 닫기 직전 localStorage 에 남긴 비상 사본이 더 최신이면 그것을 쓴다
  if (lsData && lsData.exams && (!idbData || (lsData._savedAt || 0) > (idbData._savedAt || 0))) {
    if (idbData) saveState(); // IndexedDB 도 최신으로 맞춤
    return lsData;
  }
  if (idbData) return idbData;
  return JSON.parse(JSON.stringify(DEFAULT_STATE));
}

// 저장은 입력이 멈춘 뒤 한 번만 (디바운스). 예전에는 키 입력마다
// 전체 상태(이미지 base64 포함)를 JSON.stringify 해서 localStorage 에 썼다.
const LS_KEY = 'math_exam_workspace_v3';
const SAVE_DELAY = 400;
let saveTimer = null;
let saveDirty = false;
let saveInFlight = false;
let lsCleared = false;

export function saveState() {
  saveDirty = true;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushSave, SAVE_DELAY);
}

async function flushSave() {
  clearTimeout(saveTimer);
  saveTimer = null;
  if (!saveDirty) return;
  saveDirty = false;
  saveInFlight = true;
  appState._savedAt = Date.now();
  try {
    // 이미 열린 연결이 있으면 await 없이 곧바로 트랜잭션을 연다 (탭 닫힘 직전에도 기록되도록)
    const db = dbInstance || (await getDB());
    await new Promise((res, rej) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(appState, 'state_v3');
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error);
      tx.onabort = () => rej(tx.error);
    });
    // IndexedDB 가 정상이면 localStorage 사본은 필요 없다 (오래된 사본이 대신 읽히는 것 방지)
    saveInFlight = false;
    if (!lsCleared) {
      lsCleared = true;
      try {
        localStorage.removeItem(LS_KEY);
      } catch (e) {}
    }
    return;
  } catch (e) {}
  saveInFlight = false;
  // IndexedDB 를 못 쓰는 환경에서만 localStorage 로 대체 저장
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(appState));
  } catch (e) {
    showToast('저장 공간이 부족합니다. 이미지 수를 줄이거나 JSON 백업을 받아 두세요.');
  }
}

// 탭을 닫거나 숨길 때 대기 중인 저장을 즉시 처리.
// 페이지가 사라지면 진행 중인 IndexedDB 트랜잭션이 취소될 수 있으므로,
// 저장할 게 남아 있을 때만 localStorage 에 한 번 동기 기록해 둔다 (다음 로드 때 더 최신 쪽 사용).
window.addEventListener('pagehide', () => {
  if (!saveDirty && !saveInFlight) return;
  const wasDirty = saveDirty;
  flushSave();
  try {
    if (!wasDirty) appState._savedAt = Date.now();
    localStorage.setItem(LS_KEY, JSON.stringify(appState));
    lsCleared = false;
  } catch (e) {}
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
