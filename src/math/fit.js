import katex from 'katex';

const TEX_BRK = new Set([
  'times',
  'cdot',
  'pm',
  'mp',
  'div',
  'le',
  'leq',
  'ge',
  'geq',
  'neq',
  'ne',
  'approx',
  'equiv',
  'to',
  'Rightarrow',
  'Leftrightarrow',
  'implies',
  'iff'
]);
const TEX_REL = new Set(['le', 'leq', 'ge', 'geq', 'neq', 'ne', 'approx', 'equiv', 'to', 'Rightarrow', 'Leftrightarrow', 'implies', 'iff']);

function walkTex(tex, cb) {
  let d = 0,
    prev = null,
    i = 0;
  const re = /[a-zA-Z]+/y;
  const unary = () =>
    !prev ||
    prev.t === 'amp' ||
    prev.t === 'row' ||
    (prev.t === 'ch' && '+-=<>(,[{'.includes(prev.v)) ||
    (prev.t === 'cmd' && (TEX_BRK.has(prev.v) || prev.v === 'left'));
  while (i < tex.length) {
    const ch = tex[i];
    if (ch === '\\') {
      if (tex[i + 1] === '\\') {
        cb({ t: 'row', i, d });
        prev = { t: 'row' };
        i += 2;
        continue;
      }
      re.lastIndex = i + 1;
      const m = re.exec(tex);
      if (m) {
        const v = m[0],
          d0 = d;
        if (v === 'left' || v === 'begin') d++;
        else if (v === 'right' || v === 'end') d = Math.max(0, d - 1);
        cb({ t: 'cmd', v, i, d: d0 });
        prev = { t: 'cmd', v };
        i += 1 + v.length;
        if (v === 'begin' || v === 'end') {
          const g = /^\s*\{[^}]*\}/.exec(tex.slice(i));
          if (g) i += g[0].length;
        }
        continue;
      }
      if (!/[,;:! ]/.test(tex[i + 1] || '')) prev = { t: 'sym' };
      i += 2;
      continue;
    }
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if ('{(['.includes(ch)) d++;
    else if ('})]'.includes(ch)) d = Math.max(0, d - 1);
    if (ch === '&') {
      cb({ t: 'amp', i, d });
      prev = { t: 'amp' };
    } else if ('+-=<>'.includes(ch)) {
      cb({ t: 'op', v: ch, i, d, un: unary() });
      prev = { t: 'ch', v: ch };
    } else prev = { t: 'ch', v: ch };
    i++;
  }
}

function splitTexAtBreaks(tex) {
  const idx = [];
  walkTex(tex, (ev) => {
    if (ev.d !== 0) return;
    if (ev.t === 'op' && !(ev.un && (ev.v === '+' || ev.v === '-'))) idx.push(ev.i);
    else if (ev.t === 'cmd' && TEX_BRK.has(ev.v)) idx.push(ev.i);
  });
  const out = [];
  let s = 0;
  idx.forEach((i) => {
    const seg = tex.slice(s, i).trim();
    if (seg) {
      out.push(seg);
      s = i;
    }
  });
  const last = tex.slice(s).trim();
  if (last) out.push(last);
  return out;
}

function autoWrapDisplayTex(tex, measure, maxW) {
  const body = tex.trim();
  const envM = body.match(/^\\begin\{aligned\}([\s\S]*)\\end\{aligned\}$/);
  if (!envM && !/(?<!\\)&/.test(body)) return null;
  const inner = envM ? envM[1] : body;

  const rawRows = [];
  let s = 0;
  walkTex(inner, (ev) => {
    if (ev.t === 'row' && ev.d === 0) {
      rawRows.push(inner.slice(s, ev.i));
      s = ev.i + 2;
    }
  });
  rawRows.push(inner.slice(s));

  const rows = [];
  for (const r of rawRows.filter((x) => x.trim())) {
    const amps = [];
    walkTex(r, (ev) => {
      if (ev.t === 'amp' && ev.d === 0) amps.push(ev.i);
    });
    if (amps.length > 1) return null;
    let left = '',
      right = r.trim();
    if (amps.length === 1) {
      left = r.slice(0, amps[0]).trim();
      right = r.slice(amps[0] + 1).trim();
    } else if (!envM) {
      let rel = -1;
      walkTex(r, (ev) => {
        if (
          rel < 0 &&
          ev.d === 0 &&
          r.slice(0, ev.i).trim() &&
          ((ev.t === 'op' && '=<>'.includes(ev.v)) || (ev.t === 'cmd' && TEX_REL.has(ev.v)))
        )
          rel = ev.i;
      });
      if (rel > 0) {
        left = r.slice(0, rel).trim();
        right = r.slice(rel).trim();
      }
    }
    rows.push({ orig: r.trim(), left, right });
  }

  const leftW = Math.max(0, ...rows.map((r) => (r.left ? measure(r.left) : 0)));
  const avail = maxW - leftW - 8;
  if (avail < 90) return null;

  let changed = false;
  const out = rows.map((r) => {
    if (measure(r.right) <= avail) return r.orig;
    const pieces = splitTexAtBreaks(r.right);
    if (pieces.length < 2) return r.orig;
    const lines = [];
    let cur = '';
    pieces.forEach((p) => {
      if (!cur) cur = p;
      else if (measure(cur + ' ' + p) <= avail) cur += ' ' + p;
      else {
        lines.push(cur);
        cur = p;
      }
    });
    if (cur) lines.push(cur);
    if (lines.length < 2) return r.orig;
    changed = true;
    return lines.map((ln, k) => (k === 0 ? r.left : '') + ' & ' + ln).join(' \\\\ ');
  });
  return changed ? '\\begin{aligned} ' + out.join(' \\\\ ') + ' \\end{aligned}' : null;
}

export function fitMathOverflow(area) {
  if (false) return;
  const overW = (k) => Math.max(k.getBoundingClientRect().width, k.scrollWidth || 0);

  // 1) 읽기만: 컨테이너 폭·글꼴, 넘치는 디스플레이 수식 수집
  const jobs = [];
  area.querySelectorAll('.p-math:not(.choice-math)').forEach((container) => {
    const maxW = container.clientWidth;
    if (!maxW) return;
    const cs = getComputedStyle(container);
    const job = { container, maxW, fontSize: cs.fontSize, fontFamily: cs.fontFamily, wraps: [] };
    container.querySelectorAll('.mwrap[data-display="1"]').forEach((w) => {
      const k = w.querySelector('.katex-display > .katex');
      if (k && overW(k) > maxW + 1) job.wraps.push(w);
    });
    jobs.push(job);
  });

  // 2) 쓰기: 넘치는 디스플레이 수식만 연산자 앞에서 줄바꿈
  const wrapJobs = jobs.filter((j) => j.wraps.length);
  if (wrapJobs.length) {
    const probe = document.createElement('span');
    probe.style.cssText = 'position:absolute;left:-99999px;top:0;visibility:hidden;white-space:nowrap;';
    document.body.appendChild(probe);
    const memo = new Map();
    wrapJobs.forEach((j) => {
      probe.style.fontSize = j.fontSize;
      probe.style.fontFamily = j.fontFamily;
      const fontKey = j.fontSize + '|' + j.fontFamily + '|';
      const measure = (tex) => {
        const key = fontKey + tex;
        let w = memo.get(key);
        if (w === undefined) {
          try {
            probe.innerHTML = katex.renderToString('\\displaystyle ' + tex, { throwOnError: false, output: 'html' });
            w = probe.firstElementChild.getBoundingClientRect().width;
          } catch (e) {
            w = 1e9;
          }
          memo.set(key, w);
        }
        return w;
      };
      j.wraps.forEach((w) => {
        const wrapped = autoWrapDisplayTex(decodeURIComponent(w.dataset.tex), measure, j.maxW - 2);
        if (wrapped) w.innerHTML = katex.renderToString(wrapped, { displayMode: true, throwOnError: false, output: 'html' });
      });
    });
    probe.remove();
  }

  // 3) 읽기만: 그래도 넘치는 수식 폭을 한꺼번에 측정
  const els = [];
  jobs.forEach((j) => j.container.querySelectorAll('.katex').forEach((k) => els.push({ k, maxW: j.maxW })));
  els.forEach((e) => {
    if (e.k.style.fontSize) e.k.style.fontSize = '';
  });
  const widths = els.map((e) => overW(e.k));

  // 4) 쓰기: 넘치는 것만 한꺼번에 축소
  els.forEach((e, i) => {
    if (widths[i] > e.maxW + 1) e.k.style.fontSize = (Math.max(0.5, (e.maxW - 2) / widths[i]) * 100).toFixed(1) + '%';
  });
}
