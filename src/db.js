// ---------- 문항별 저장소 (IndexedDB) ----------
// 화면에서는 지금까지처럼 상태 객체 하나(appState)를 쓰고, 저장할 때만 여러 레코드로 나눈다.
//   meta       'state'            → { folders, …, examIds, _savedAt }
//   exams      시험지 id          → { …시험지, questionIds }
//   questions  [시험지 id, 문항 id] → 문항 (그림 칸에는 그림 id)
//   images     그림 id            → data URL
// 직전에 저장한 내용과 비교해 달라진 레코드만 쓴다. 그림은 처음 한 번만 쓴다.
const DB_NAME = 'MathExamWorkspaceDB2';
const STORES = ['meta', 'exams', 'questions', 'images'];
const IMG_REF = 'idb-image:';

// 예전 저장소: 전체 상태가 'state_v3' 레코드 하나에 들어 있다. 옮긴 뒤에도 지우지 않고 그대로 둔다.
const OLD_DB_NAME = 'MathExamWorkspaceDB';
const OLD_STORE = 'workspace';
const OLD_KEY = 'state_v3';

let uidSeq = 0;
export const uid = (p) => `${p}-${Date.now().toString(36)}${(uidSeq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

// ---------- 연결 ----------
let dbPromise = null;
let dbInstance = null; // 열린 연결을 들고 있어야 pagehide 안에서 트랜잭션을 '동기적으로' 시작할 수 있다
const dropConnection = () => {
  dbPromise = null;
  dbInstance = null;
};
function openDB() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) return reject(new Error('No IndexedDB'));
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => STORES.forEach((s) => req.result.createObjectStore(s));
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close();
        dropConnection();
      };
      db.onclose = dropConnection;
      dbInstance = db;
      resolve(db);
    };
    req.onerror = () => reject(req.error);
  });
}
function getDB() {
  if (!dbPromise)
    dbPromise = openDB().catch((err) => {
      dbPromise = null;
      throw err;
    });
  return dbPromise;
}

const txDone = (tx) =>
  new Promise((res, rej) => {
    tx.oncomplete = () => res();
    tx.onerror = tx.onabort = () => rej(tx.error || new Error('저장 취소됨'));
  });
const reqDone = (r) =>
  new Promise((res, rej) => {
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });

// ---------- 상태 → 레코드 ----------
const imageIds = new Map(); // data URL → 그림 id
let storedImages = new Set(); // DB 에 있는(또는 지금 쓰고 있는) 그림 id
// 레코드별로 마지막에 저장한 내용. 값이 null 이면 저장에 실패해 DB 내용을 알 수 없는 것이므로 다시 쓴다.
let saved = new Map(); // 'store|key' → { store, key, json }

const recordId = (store, key) => store + '|' + JSON.stringify(key);

function imageRef(src, used) {
  if (typeof src !== 'string' || !src.startsWith('data:')) return src;
  let id = imageIds.get(src);
  if (!id) imageIds.set(src, (id = uid('img')));
  used.set(id, src);
  return IMG_REF + id;
}

function toRecords(state) {
  const records = new Map();
  const images = new Map();
  const add = (store, key, value) => records.set(recordId(store, key), { store, key, json: JSON.stringify(value) });
  const { exams, _savedAt, ...rest } = state;
  const examIds = new Set();
  for (const ex of exams) {
    if (!ex.id || examIds.has(ex.id)) ex.id = uid('ex');
    examIds.add(ex.id);
    const { questions, ...exam } = ex;
    const questionIds = new Set();
    for (const q of questions) {
      // 레코드 열쇠가 겹치면 문항 하나가 사라지므로 새 id 를 준다
      if (!q.id || questionIds.has(q.id)) q.id = uid('q');
      questionIds.add(q.id);
      const rec = { ...q };
      if (q.stemImage) rec.stemImage = imageRef(q.stemImage, images);
      if (q.diagram) rec.diagram = imageRef(q.diagram, images);
      if (Array.isArray(q.diagrams)) rec.diagrams = q.diagrams.map((d) => imageRef(d, images));
      add('questions', [ex.id, q.id], rec);
    }
    add('exams', ex.id, { ...exam, questionIds: [...questionIds] });
  }
  return { records, images, meta: { ...rest, examIds: [...examIds], _savedAt } };
}

// 직전 저장과 달라진 것만 [저장소, 열쇠, 값] 목록으로 (값이 없으면 삭제)
function changes(state) {
  const { records, images, meta } = toRecords(state);
  const ops = [];
  for (const [id, r] of records) {
    const old = saved.get(id);
    if (!old || old.json !== r.json) ops.push([r.store, r.key, JSON.parse(r.json)]);
  }
  for (const [id, r] of saved) if (!records.has(id)) ops.push([r.store, r.key]);
  for (const [id, src] of images) if (!storedImages.has(id)) ops.push(['images', id, src]);
  // 더는 쓰지 않는 그림은 잊는다 (DB 에서는 다음에 앱을 열 때 지운다)
  for (const [src, id] of imageIds) if (!images.has(id)) imageIds.delete(src);
  ops.push(['meta', 'state', meta]);
  return { ops, records, imageSet: new Set(images.keys()) };
}

function applyOps(tx, ops) {
  for (const [store, key, value] of ops) {
    if (value === undefined) tx.objectStore(store).delete(key);
    else tx.objectStore(store).put(value, key);
  }
}

// ---------- 저장 ----------
// 연결이 열려 있으면 await 없이 곧바로 트랜잭션을 연다. 아직 끝나지 않은 변경은 pendingOps() 로 볼 수 있다.
const inFlight = new Set();
export const pendingOps = () => [...inFlight].flat();

export async function saveRecords(state) {
  const db = dbInstance || (await getDB());
  const { ops, records, imageSet } = changes(state);
  // 뒤이은 저장이 이 저장 '다음'의 차이만 쓰도록 기준을 먼저 옮기고, 실패하면 그 레코드를 모르는 것으로 되돌린다
  saved = records;
  storedImages = imageSet;
  inFlight.add(ops);
  try {
    const tx = db.transaction(STORES, 'readwrite');
    const done = txDone(tx);
    applyOps(tx, ops);
    await done;
    inFlight.delete(ops);
  } catch (e) {
    inFlight.delete(ops);
    for (const [store, key] of ops) {
      if (store === 'images') storedImages.delete(key);
      else if (store !== 'meta') saved.set(recordId(store, key), { store, key, json: null });
    }
    e.ops = ops;
    throw e;
  }
}

// ---------- 불러오기 ----------
// 결과: 상태 객체, 저장된 것이 없으면 null. DB 를 읽지 못하면 오류를 던진다.
// journal: 탭이 닫히기 직전에 남긴 변경 { savedAt, ops } — DB 보다 새것이면 먼저 반영한다.
export async function loadRecords(journal) {
  const db = await getDB();
  const tx = db.transaction(STORES, 'readwrite');
  const done = txDone(tx);
  done.catch(() => {});
  const store = (s) => tx.objectStore(s);
  let meta = await reqDone(store('meta').get('state'));
  if (journal && Array.isArray(journal.ops) && journal.savedAt > ((meta && meta._savedAt) || 0)) {
    applyOps(tx, journal.ops);
    meta = await reqDone(store('meta').get('state'));
  }
  if (!meta) {
    await done;
    return null;
  }
  const [exams, questions, imageKeys, imageVals] = await Promise.all([
    reqDone(store('exams').getAll()),
    reqDone(store('questions').getAll()),
    reqDone(store('images').getAllKeys()),
    reqDone(store('images').getAll())
  ]);
  const questionKeys = await reqDone(store('questions').getAllKeys());

  const images = new Map(imageKeys.map((k, i) => [k, imageVals[i]]));
  const usedImages = new Set();
  const inflate = (v) => {
    if (typeof v !== 'string' || !v.startsWith(IMG_REF)) return v;
    const id = v.slice(IMG_REF.length);
    usedImages.add(id);
    return images.get(id) || '';
  };
  const byExam = new Map();
  questions.forEach((q, i) => {
    if (q.stemImage) q.stemImage = inflate(q.stemImage);
    if (q.diagram) q.diagram = inflate(q.diagram);
    if (Array.isArray(q.diagrams)) q.diagrams = q.diagrams.map(inflate);
    const examId = questionKeys[i][0];
    if (!byExam.has(examId)) byExam.set(examId, new Map());
    byExam.get(examId).set(q.id, q);
  });
  // 순서 목록에 있는 것을 먼저, 목록에 없는 것(다른 탭에서 추가)은 뒤에 붙여 잃어버리지 않게 한다
  const inOrder = (ids, map) => [...new Set([...(ids || []), ...map.keys()])].filter((id) => map.has(id)).map((id) => map.get(id));
  const examMap = new Map(exams.map((e) => [e.id, e]));
  const { examIds, ...rest } = meta;
  const list = inOrder(examIds, examMap)
    .map(({ questionIds, ...ex }) => ({ ...ex, questions: inOrder(questionIds, byExam.get(ex.id) || new Map()) }))
    .filter((ex) => ex.questions.length);

  for (const id of images.keys()) if (!usedImages.has(id)) store('images').delete(id);
  await done;

  const state = { ...rest, exams: list };
  for (const [id, src] of images) if (usedImages.has(id)) imageIds.set(src, id);
  storedImages = new Set([...images.keys()].filter((id) => usedImages.has(id)));
  // 지금 DB 에 있는 레코드를 비교 기준으로 삼는다
  saved = toRecords(state).records;
  return state;
}

// 예전 저장소의 상태. 예전 저장소가 없으면 null, 있는데 읽지 못하면 오류를 던진다.
export function loadOldState() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(OLD_DB_NAME);
    let missing = false;
    req.onupgradeneeded = () => {
      missing = true;
      req.transaction.abort(); // 빈 DB 를 만들지 않는다
    };
    req.onerror = (e) => {
      e.preventDefault();
      if (missing) resolve(null);
      else reject(req.error);
    };
    req.onsuccess = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(OLD_STORE)) {
        db.close();
        return resolve(null);
      }
      reqDone(db.transaction(OLD_STORE, 'readonly').objectStore(OLD_STORE).get(OLD_KEY))
        .then((data) => resolve(data && data.exams ? data : null), reject)
        .finally(() => db.close());
    };
  });
}
