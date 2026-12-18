// 해설 그림: 여러 장을 올리고, 해설 글 안의 [그림] / [그림2] … 자리에 넣는다.
// 자리 표시가 없는 그림은 예전처럼 해설 맨 위에 둔다.
// 데이터: q.diagrams (data URL 배열). 예전 데이터 호환을 위해 q.diagram 은 첫 그림과 같게 유지한다.
export const FIG_RE = /\[그림\s*(\d*)\]/g;
export const FIG_LINE_RE = /^\s*\[그림\s*(\d*)\]\s*$/;

export function getDiagrams(q) {
  if (Array.isArray(q.diagrams) && q.diagrams.length) return q.diagrams.filter(Boolean);
  return q.diagram ? [q.diagram] : [];
}
export function setDiagrams(q, list) {
  q.diagrams = list.filter(Boolean);
  q.diagram = q.diagrams[0] || '';
}
// [그림] = 1번, [그림2] = 2번 → 0부터 센 번호
export const figIndex = (num) => (num ? Math.max(1, Number(num)) : 1) - 1;
export const figLabel = (i) => (i === 0 ? '[그림]' : `[그림${i + 1}]`);

export function usedFigures(text) {
  const used = new Set();
  for (const m of (text || '').matchAll(FIG_RE)) used.add(figIndex(m[1]));
  return used;
}
// 자리 표시를 따로 한 줄로 떼어 낸다 (글 중간에 써도 그 자리에서 줄을 바꿔 그림을 넣음)
export const isolateFigures = (text) => (text || '').replace(/[ \t]*\[그림\s*(\d*)\][ \t]*/g, '\n[그림$1]\n').replace(/\n{3,}/g, '\n\n');
