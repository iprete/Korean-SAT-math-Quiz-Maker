import katex from 'katex';

function upgradeInlineFracs(raw) {
  // Convert \frac to \dfrac (like KICE exam papers) in both $...$ and $$...$$, except inside ^{...} or _{...}
  return (raw || '').replace(/\$\$([\s\S]*?)\$\$|\$([^$]+?)\$/g, (full, dispBody, inlineBody) => {
    const body = dispBody !== undefined ? dispBody : inlineBody;
    if (!body) return full;
    const isDisp = dispBody !== undefined;
    let out = '';
    const stack = [];
    for (let i = 0; i < body.length; i++) {
      const ch = body[i];
      if (ch === '{') {
        const prev = body[i - 1];
        const parentSubSup = stack.length ? stack[stack.length - 1] : false;
        stack.push(parentSubSup || prev === '^' || prev === '_');
        out += ch;
      } else if (ch === '}') {
        if (stack.length) stack.pop();
        out += ch;
      } else if (body.startsWith('\\frac', i) && !/[a-zA-Z]/.test(body[i + 5] || '')) {
        const inSubSup = stack.some(Boolean);
        const inCases = /\\begin\{cases\}/.test(body.slice(0, i)) && !inSubSup;
        out += inSubSup && !inCases ? '\\textstyle\\frac' : '\\dfrac';
        i += 4;
      } else if (
        body.startsWith('\\lim', i) &&
        !/[a-zA-Z]/.test(body[i + 4] || '') &&
        !body
          .slice(i + 4)
          .trimStart()
          .startsWith('\\limits')
      ) {
        const inSubSup = stack.some(Boolean);
        out += inSubSup ? '\\lim' : '\\lim\\limits';
        i += 3;
      } else if (
        body.startsWith('\\sum', i) &&
        !/[a-zA-Z]/.test(body[i + 4] || '') &&
        !body
          .slice(i + 4)
          .trimStart()
          .startsWith('\\limits')
      ) {
        const inSubSup = stack.some(Boolean);
        out += inSubSup ? '\\sum' : '\\sum\\limits';
        i += 3;
      } else {
        out += ch;
      }
    }
    return (isDisp ? '$$' : '$') + out + (isDisp ? '$$' : '$');
  });
}

const KATEX_CACHE = new Map();
export const mathEscHtml = (s) => (s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const mathEscText = (s) => mathEscHtml(s).replace(/\n/g, '<br/>');

// 편집기 실시간 미리보기는 입력 도중의 미완성 수식이 많으므로 캐시에 넣지 않는다
let mathCacheEnabled = true;
function katexHtml(tex, display) {
  const key = (display ? 'D' : 'I') + tex;
  let h = KATEX_CACHE.get(key);
  if (h === undefined) {
    h = katex.renderToString(tex, { displayMode: display, throwOnError: false, output: 'html' });
    if (mathCacheEnabled) {
      if (KATEX_CACHE.size > 5000) KATEX_CACHE.clear();
      KATEX_CACHE.set(key, h);
    }
  }
  return h;
}

function renderPlainWithSq(str) {
  const parts = (str || '').split(/\[네모\]([\s\S]*?)\[\/네모\]/g);
  let out = '';
  for (let i = 0; i < parts.length; i++) {
    if (i % 2 === 1) {
      const inner = parts[i].replace(/^(\s*)\(([^()]*)\)(\s*)$/, '$1$2$3');
      out += `<span class="inline-sq">${mathEscHtml(inner)}</span>`;
    } else {
      out += mathEscText(parts[i]);
    }
  }
  return out;
}

function renderSegmentWithMath(segment) {
  // $$...$$ 와 $...$ 를 먼저 토큰화한 뒤 줄바꿈을 <br/>로 바꾼다 (aligned/cases 가 깨지지 않도록)
  const tokens = [];
  const re = /\$\$([\s\S]*?)\$\$|\$([^$]+?)\$/g;
  let lastIdx = 0;
  let m;
  while ((m = re.exec(segment)) !== null) {
    if (m.index > lastIdx) tokens.push({ type: 'text', val: segment.slice(lastIdx, m.index) });
    if (m[1] !== undefined) {
      tokens.push({ type: 'math', display: true, val: m[1] });
    } else {
      const body = m[2];
      const isBlockEnv = /\\begin\{(aligned|alignedat|gather|gathered|align|array)\}/.test(body) || body.includes('\n');
      tokens.push({ type: 'math', display: isBlockEnv, val: body });
    }
    lastIdx = re.lastIndex;
  }
  if (lastIdx < segment.length) tokens.push({ type: 'text', val: segment.slice(lastIdx) });

  return tokens
    .map((tk) => {
      if (tk.type === 'text') return renderPlainWithSq(tk.val);
      if (true) {
        try {
          const tex = tk.val.trim();
          const texWithBox = tex.replace(/\[네모\]([\s\S]*?)\[\/네모\]/g, (_, inner) => {
            const mParen = inner.match(/^(\s*)\(([^()]*)\)(\s*)$/);
            const rawLabel = mParen ? mParen[1] + '(' + mParen[2] + ')' + mParen[3] : '(' + inner + ')';
            const safeTex = rawLabel.replace(/[{}]/g, '').replace(/ /g, '\\ ');
            return `\\fbox{\\text{${safeTex}}}`;
          });
          let h = katexHtml(texWithBox, tk.display);
          if (!tk.display && /\\(d?frac|lim|sum|int|binom)/.test(tk.val)) h = h.replace('class="katex"', 'class="katex katex-tall"');
          if (tk.display)
            return `<span class="mwrap" data-display="1" data-tex="${encodeURIComponent(tex)}" style="display:block">${h}</span>`;
          return h;
        } catch (e) {}
      }
      return mathEscHtml(tk.display ? `$$${tk.val}$$` : `$${tk.val}$`);
    })
    .join('');
}

const BOX_LBL = '(?:\\([가-힣]\\)|\\(\\d{1,2}\\)|[ㄱ-ㅎ]\\.)';
const BOX_HEAD_RE = new RegExp('^\\s*(' + BOX_LBL + ')\\s*([\\s\\S]*)$');
const BOX_SPLIT_RE = new RegExp('\\n(?=\\s*' + BOX_LBL + ')');

function renderBoxLines(raw) {
  const chunks = raw.replace(/^\n+|\n+$/g, '').split(BOX_SPLIT_RE);
  if (!chunks.some((c) => BOX_HEAD_RE.test(c))) return renderSegmentWithMath(raw);
  const cells = chunks.map((chunk) => {
    const m = chunk.match(BOX_HEAD_RE);
    if (!m) return `<div style="grid-column:1/-1">${renderSegmentWithMath(chunk)}</div>`;
    return `<div>${m[1]}</div><div>${renderSegmentWithMath(m[2].trim())}</div>`;
  });
  return `<div style="display:grid;grid-template-columns:max-content minmax(0,1fr);column-gap:0.5em;align-items:baseline;">${cells.join('')}</div>`;
}

const MATH_HTML_CACHE = new Map();

function buildMathHtml(text, boxMode) {
  const raw = upgradeInlineFracs(text);
  if (!raw) return '<span class="text-slate-400 text-xs">내용을 입력하면 여기에 수식이 렌더링됩니다.</span>';
  if (boxMode) return renderBoxLines(raw);
  const parts = raw.split(/\[박스\]([\s\S]*?)\[\/박스\]/g);
  let html = '';
  for (let i = 0; i < parts.length; i++) {
    if (i % 2 === 1) {
      const inner = parts[i].replace(/^\n+|\n+$/g, '');
      html += `<div class="border border-black px-3 py-2.5 my-2.5 text-[0.94em] leading-[1.7] bg-white text-black">${renderBoxLines(inner)}</div>`;
    } else {
      let seg = parts[i];
      if (i > 0) seg = seg.replace(/^\s+/, '');
      if (i < parts.length - 1) seg = seg.replace(/\s+$/, '');
      html += renderSegmentWithMath(seg);
    }
  }
  return html;
}

export function renderMathInElementSafe(el, text, useCache = true) {
  if (!el) return;
  if (useCache) pendingPreviews.delete(el); // 문항 전환 시 이전 문항의 예약된 미리보기가 덮어쓰지 않도록
  const t = (text || '').trim();
  const boxMode = el.id === 'qBoxPreview' || el.classList.contains('box-math');
  const key = (boxMode ? 'B' : 'N') + t;
  // 같은 내용이 이미 그려져 있으면 DOM 을 다시 만들지 않는다
  if (el._mathKey === key && el._mathKatex === true) return;
  let html = useCache ? MATH_HTML_CACHE.get(key) : undefined;
  if (html === undefined) {
    mathCacheEnabled = useCache;
    try {
      html = buildMathHtml(t, boxMode);
    } finally {
      mathCacheEnabled = true;
    }
    if (useCache && true) {
      if (MATH_HTML_CACHE.size > 3000) MATH_HTML_CACHE.clear();
      MATH_HTML_CACHE.set(key, html);
    }
  }
  el.innerHTML = html;
  el._mathKey = key;
  el._mathKatex = true;
}

// 입력 이벤트마다 바로 KaTeX 를 돌리지 않고 한 프레임에 한 번만 그린다
const pendingPreviews = new Map();
let previewRaf = 0;
export function schedulePreview(el, text) {
  pendingPreviews.set(el, text);
  if (previewRaf) return;
  previewRaf = requestAnimationFrame(() => {
    previewRaf = 0;
    pendingPreviews.forEach((t, e) => renderMathInElementSafe(e, t, false));
    pendingPreviews.clear();
  });
}
