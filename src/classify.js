// 문항 분류: 과목(subject) · 단원(unit) · 난이도(difficulty). 모두 문항 데이터의 문자열 칸이고 비어 있을 수 있다.
export const SUBJECTS = [
  '대수',
  '미적분Ⅰ',
  '확률과 통계',
  '미적분Ⅱ',
  '기하',
  '공통수학1',
  '공통수학2',
  '수학Ⅰ',
  '수학Ⅱ',
  '미적분',
  '수학(상)',
  '수학(하)'
];
export const DIFFICULTIES = ['하', '중', '상', '최상'];

// '수학II', '수학 2', '수학Ⅱ' 를 같은 과목으로 본다
const subjectKey = (s) => s.normalize('NFKC').replace(/\s+/g, '').toUpperCase().replace(/2$/, 'II').replace(/1$/, 'I');
const SUBJECT_BY_KEY = new Map(SUBJECTS.map((s) => [subjectKey(s), s]));
SUBJECT_BY_KEY.set('확통', '확률과 통계');

// 아는 과목이면 정해진 표기로, 아니면 null
export const knownSubject = (s) => SUBJECT_BY_KEY.get(subjectKey(String(s || ''))) || null;
export const normalizeSubject = (s) => knownSubject(s) || String(s || '').trim();

const DIFFICULTY_ALIAS = { 쉬움: '하', 보통: '중', 중간: '중', 어려움: '상', 매우어려움: '최상', 킬러: '최상' };
// 읽지 못하면 '' (미지정)
export function normalizeDifficulty(s) {
  const v = String(s || '').replace(/\s+/g, '');
  return DIFFICULTIES.includes(v) ? v : DIFFICULTY_ALIAS[v] || '';
}

// '수학Ⅱ · 미분' 처럼 쓴 출처/단원 메모에서 과목·단원을 읽는다. 첫 부분이 아는 과목일 때만 읽는다.
export function classFromSource(source) {
  const [head, ...rest] = String(source || '').split(/\s*[·ㆍ•|>]\s*/);
  const subject = knownSubject(head);
  return subject ? { subject, unit: rest.filter(Boolean).join(' · ').trim() } : null;
}

// 분류 칸이 생기기 전에 만든 문항이면 출처 메모로 채운다. 이미 칸이 있으면(비워 둔 것 포함) 건드리지 않는다.
export function fillClassFromSource(q) {
  if (q.subject != null || q.unit != null) return;
  const c = classFromSource(q.source);
  if (c) Object.assign(q, c);
}

export const classLabel = (q) => [q.subject, q.unit, q.difficulty && `난이도 ${q.difficulty}`].filter(Boolean).join(' · ');
