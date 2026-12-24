// AI 규칙 형식([출처/단원] [배점/유형] [문제 본문] [보기] [정답] [해설] [채점 기준] …)으로 쓴 글을 문항 데이터로 바꾼다.
// 문항 여러 개를 이어 붙여도 된다 (같은 머리말이 다시 나오면 새 문항).

import { classFromSource, normalizeDifficulty, normalizeSubject } from './classify.js';

const HEADS = {
  '출처/단원': 'source',
  출처: 'source',
  과목: 'subject',
  단원: 'unit',
  난이도: 'difficulty',
  '배점/유형': 'meta',
  배점: 'meta',
  유형: 'meta',
  하위문항: 'sub',
  문제본문: 'stem',
  문제: 'stem',
  본문: 'stem',
  보기: 'choices',
  선지: 'choices',
  정답: 'answer',
  해설: 'solution',
  풀이: 'solution',
  채점평가항목: 'rubricTitle',
  평가항목: 'rubricTitle',
  채점기준: 'rubric',
  그림필요: 'figure'
};
// 문항의 맨 앞에 오는 머리말
const LEAD_KEYS = new Set(['source', 'subject', 'unit', 'difficulty', 'meta']);
// 줄 맨 앞의 [머리말] (마크다운 굵게·제목 표시가 붙어 있어도 됨). [박스]·[네모] 같은 본문 기호는 HEADS 에 없으므로 머리말이 아니다.
const HEAD_RE = /^\s*(?:#{1,6}\s*)?(?:\*\*)?\[([^\]\n]{1,12})\](?:\*\*)?:?\s*(.*)$/;
const CIRCLED = { '①': '1', '②': '2', '③': '3', '④': '4', '⑤': '5' };

const FIG_TOKEN = '\u0001FIG';
const FIG_TOKEN_RE = /\u0001FIG(\d+)/g;
const dropFigTokens = (s) =>
  (s || '')
    .replace(/^[ \t]*\u0001FIG\d+[ \t]*\n?/gm, '')
    .replace(FIG_TOKEN_RE, '')
    .trim();

function splitBlocks(text) {
  const blocks = [];
  let cur = null;
  let key = null;
  const lines = text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .filter((l) => !/^\s*```/.test(l)); // 코드 블록 울타리 제거
  let figDescPending = null;
  for (const line of lines) {
    const m = line.match(HEAD_RE);
    const k = m && HEADS[m[1].replace(/\s+/g, '')];
    if (k === 'figure') {
      // [그림 필요] 는 그 한 줄만 그림 설명으로 쓰고, 지금 쓰던 항목(본문·해설 …)은 그대로 이어 간다.
      // 쓰던 항목 안에는 그 자리를 표시해 두어 해설이면 [그림N] 으로 바꾼다.
      if (!cur) {
        cur = {};
        blocks.push(cur);
      }
      const fig = { desc: (m[2] || '').trim(), where: key };
      (cur.figures = cur.figures || []).push(fig);
      if (key) cur[key].push(FIG_TOKEN + (cur.figures.length - 1));
      figDescPending = fig.desc ? null : fig;
      continue;
    }
    if (figDescPending && !k) {
      // '[그림 필요]' 다음 줄에 설명을 쓴 경우
      if (line.trim()) {
        figDescPending.desc = line.trim();
        figDescPending = null;
      }
      continue;
    }
    figDescPending = null;
    if (k) {
      // 같은 머리말이 다시 나오거나, 본문이 있는 문항 뒤에 출처·분류·배점이 나오면 새 문항
      if (!cur || k in cur || (LEAD_KEYS.has(k) && 'stem' in cur)) {
        cur = {};
        blocks.push(cur);
      }
      key = k;
      cur[k] = m[2] ? [m[2]] : [];
    } else if (cur && key) {
      cur[key].push(line);
    }
  }
  return blocks.map((b) => {
    const out = { figures: b.figures || [] };
    for (const [k, v] of Object.entries(b))
      if (k !== 'figures')
        out[k] = v
          .join('\n')
          .replace(/^\s*\n|\n\s*$/g, '')
          .trim();
    return out;
  });
}

// 안내용 괄호 문구 '(5지선다일 때만 …)' 같은 것을 지운다
const stripGuide = (s) => s.replace(/^\((?:5지선다|단답형|수식|한 줄|풀이)[^)]*\)\s*/, '').trim();

function parseChoices(raw) {
  const lines = raw
    .split('\n')
    .map((l) => l.replace(/^\s*(?:[①②③④⑤]|[1-5]\s*[.)\]]|\(\s*[1-5]\s*\))\s*/, '').trim())
    .filter(Boolean);
  // 한 줄에 ① … ② … 처럼 이어 쓴 경우
  if (lines.length === 1 && /[②③④⑤]/.test(raw)) {
    return raw
      .split(/[①②③④⑤]/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return lines;
}

// 5지선다 정답 번호: '3', '③', '3번', '(3)', '**3**', '③ $15$' 를 읽는다.
// 번호가 둘 이상이거나 번호인지 값인지 알 수 없으면 '' (짐작하지 않음)
function choiceAnswer(a) {
  const s = (a || '')
    .split('\n')[0]
    .replace(/\*\*/g, '')
    .replace(/^\s*\((?:5지선다|단답형)[^)]*\)\s*/, '')
    .trim();
  const circled = [...s.matchAll(/[①②③④⑤]/g)].map((m) => CIRCLED[m[0]]);
  if (circled.length) return circled.length === 1 && CIRCLED[s[0]] ? circled[0] : '';
  const m = s.match(/^(?:\$\s*([1-5])\s*\$|\(\s*([1-5])\s*\)|([1-5])\s*(?:번|[.)])?)$/);
  return m ? m[1] || m[2] || m[3] : '';
}

function plainAnswer(a) {
  let s = (a || '').split('\n')[0].trim();
  s = s.replace(/^\((?:5지선다|단답형)[^)]*\)\s*/, '');
  if (CIRCLED[s[0]]) return CIRCLED[s[0]];
  const m = s.match(/^\$\s*([^$]*?)\s*\$$/); // $3$ → 3
  if (m && /^-?[\d.]+$/.test(m[1])) return m[1];
  return s;
}

// 문제 본문에 [박스] 가 하나면 편집기의 '조건 박스'로 나눠 넣는다 (박스 앞 본문 / 박스 / 박스 뒤 본문)
function splitBox(stem) {
  const boxes = [...stem.matchAll(/\[박스\]([\s\S]*?)\[\/박스\]/g)];
  if (boxes.length !== 1) return { stem, boxText: '', stemAfter: '' };
  const b = boxes[0];
  return {
    stem: stem.slice(0, b.index).trim(),
    boxText: b[1].replace(/^\n+|\n+$/g, ''),
    stemAfter: stem.slice(b.index + b[0].length).trim()
  };
}

// 결과: [{ q: 문항 데이터(필드 일부), figure, warnings }]
export function parseProblemText(text) {
  return splitBlocks(text || '')
    .filter((b) => b.stem || b.solution || b.choices)
    .map((b) => {
      // 해설 안 그림 자리 → [그림], [그림2] … (편집기에서 그 번호의 그림을 올리면 그 자리에 들어감)
      let solFig = 0;
      const figures = b.figures.map((f) => ({ ...f }));
      if (b.solution)
        b.solution = b.solution.replace(FIG_TOKEN_RE, (_, n) => {
          const label = solFig === 0 ? '[그림]' : `[그림${solFig + 1}]`;
          figures[Number(n)].label = label;
          solFig++;
          return label;
        });
      for (const k of Object.keys(b)) if (k !== 'solution' && k !== 'figures') b[k] = dropFigTokens(b[k]);
      const meta = b.meta || '';
      const pts = meta.match(/(\d+)\s*점/);
      const isEssay = /논술|서술/.test(meta) || 'sub' in b || 'rubric' in b || 'rubricTitle' in b;
      const choices = b.choices ? parseChoices(stripGuide(b.choices)) : [];
      let type = /5지|오지|선다|객관/.test(meta) ? 'mc' : /단답|주관/.test(meta) || isEssay ? 'sa' : choices.length >= 2 ? 'mc' : 'sa';
      // 과목·단원 칸이 없으면 '수학Ⅱ · 미분' 처럼 쓴 출처에서 읽고, 출처가 없으면 과목·단원을 출처로 쓴다 (N제 인쇄에 나오는 글)
      const fromSource = classFromSource(b.source) || { subject: '', unit: '' };
      const subject = b.subject ? normalizeSubject(b.subject) : fromSource.subject;
      const unit = b.unit || fromSource.unit;
      const q = {
        source: b.source || [subject, unit].filter(Boolean).join(' · '),
        subject,
        unit,
        difficulty: normalizeDifficulty(b.difficulty),
        type,
        ...splitBox(b.stem || ''),
        choices: Array.from({ length: 5 }, (_, i) => choices[i] || ''),
        answer: isEssay ? stripGuide(b.answer || '') : type === 'mc' ? choiceAnswer(b.answer) : plainAnswer(b.answer),
        solution: b.solution || ''
      };
      if (pts) q.points = Number(pts[1]);
      else if (/\b0\s*점|배점\s*없/.test(meta)) q.points = 0;
      if ('sub' in b) q.sub = /^(예|네|y|yes|o|true|하위)/i.test(b.sub.trim());
      if ('rubricTitle' in b) q.rubricTitle = b.rubricTitle;
      if ('rubric' in b) q.rubric = b.rubric;
      const warnings = [];
      if (type === 'mc' && choices.length !== 5) warnings.push(`보기 ${choices.length}개`);
      if (type === 'mc' && !q.answer) warnings.push(`정답 번호를 읽지 못함${b.answer ? ` (${b.answer.split('\n')[0].slice(0, 20)})` : ''}`);
      if (b.difficulty && !q.difficulty) warnings.push(`난이도를 읽지 못함 (${b.difficulty.slice(0, 10)})`);
      if (!q.stem && !q.boxText) warnings.push('본문 없음');
      return { q, figures, isEssay, warnings };
    });
}
