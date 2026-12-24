// ---------- 1. THEMES & MATH KEYPAD CONFIG ----------
export const FONT_PRESETS = [
  {
    id: 'kice',
    name: '평가원 명조·바탕체',
    desc: '수능·모의평가 기본 바탕/나눔명조',
    cls: 'font-preset-kice',
    sample: '실수 전체의 집합에서 연속인 함수'
  },
  {
    id: 'gowun',
    name: '고운바탕',
    desc: '부드럽고 단정한 명조 계열',
    cls: 'font-preset-gowun',
    sample: '실수 전체의 집합에서 연속인 함수'
  },
  {
    id: 'notoserif',
    name: '본명조 (Noto Serif)',
    desc: '또렷하고 무게감 있는 세리프',
    cls: 'font-preset-notoserif',
    sample: '실수 전체의 집합에서 연속인 함수'
  },
  {
    id: 'gothic',
    name: '본고딕 (Noto Sans)',
    desc: '깔끔한 N제·교재용 고딕체',
    cls: 'font-preset-gothic',
    sample: '실수 전체의 집합에서 연속인 함수'
  },
  {
    id: 'nanumgothic',
    name: '나눔고딕',
    desc: '가독성 높은 부드러운 고딕체',
    cls: 'font-preset-nanumgothic',
    sample: '실수 전체의 집합에서 연속인 함수'
  },
  {
    id: 'gowundodum',
    name: '고운돋움',
    desc: '워크북·필기감에 어울리는 돋움체',
    cls: 'font-preset-gowundodum',
    sample: '실수 전체의 집합에서 연속인 함수'
  }
];

export function getExamFontClass(ex) {
  const fid = (ex && ex.fontStyle) || (ex && (ex.mode === 'mock' || ex.mode === 'essay') ? 'kice' : 'gothic');
  const found = FONT_PRESETS.find((f) => f.id === fid) || FONT_PRESETS[0];
  return found.cls;
}

export const NJE_THEMES = [
  {
    id: 'purple-nje',
    name: '퍼플 N제',
    desc: '보라색 포인트 · N제',
    accent: '#5b21b6',
    bgSoft: '#f5f3ff',
    badgeBg: '#ede9fe',
    badgeText: '#4c1d95'
  },
  {
    id: 'blue-nje',
    name: '블루 N제',
    desc: '선명한 블루 포인트 · N제',
    accent: '#1d4ed8',
    bgSoft: '#eff6ff',
    badgeBg: '#dbeafe',
    badgeText: '#1e3a8a'
  },
  {
    id: 'navy-nje',
    name: '네이비 N제',
    desc: '차분한 네이비 · N제',
    accent: '#0f172a',
    bgSoft: '#f8fafc',
    badgeBg: '#e2e8f0',
    badgeText: '#0f172a'
  }
];

export const MATH_PAD = {
  자주: [
    { label: '분수', tex: '\\frac{}{}' },
    { label: '지수 x²', tex: '^{}' },
    { label: '아래첨자', tex: '_{}' },
    { label: '제곱근', tex: '\\sqrt{}' },
    { label: 'n제곱근', tex: '\\sqrt[]{}' },
    { label: '( )', tex: '\\left(  \\right)' },
    { label: '| |', tex: '\\left|  \\right|' },
    { label: '{ }', tex: '\\left\\{  \\right\\}' },
    { label: '×', tex: '\\times ' },
    { label: '÷', tex: '\\div ' },
    { label: '±', tex: '\\pm ' },
    { label: '≠', tex: '\\neq ' },
    { label: '≤', tex: '\\le ' },
    { label: '≥', tex: '\\ge ' },
    { label: '∞', tex: '\\infty ' },
    { label: 'π', tex: '\\pi ' }
  ],
  괄호: [
    { label: '( )', tex: '\\left(  \\right)' },
    { label: '[ ]', tex: '\\left[  \\right]' },
    { label: '{ }', tex: '\\left\\{  \\right\\}' },
    { label: '절댓값', tex: '\\left|  \\right|' },
    { label: '연립', tex: '\\begin{cases}  \\\\  \\end{cases}' },
    { label: '2×2 행렬', tex: '\\begin{pmatrix}  &  \\\\  &  \\end{pmatrix}' }
  ],
  '함수·미적분': [
    { label: 'lim', tex: '\\lim_{x \\to } ' },
    { label: 'Σ', tex: '\\sum_{k=1}^{n} ' },
    { label: '∫ 정적분', tex: '\\int_{a}^{b}  \\, dx' },
    { label: 'log', tex: '\\log_{}{} ' },
    { label: 'ln', tex: '\\ln ' },
    { label: 'sin', tex: '\\sin ' },
    { label: 'cos', tex: '\\cos ' },
    { label: 'tan', tex: '\\tan ' },
    { label: "f'(x)", tex: "f'(x)" },
    { label: 'd/dx', tex: '\\frac{d}{dx}' },
    { label: 'eˣ', tex: 'e^{x}' },
    { label: '→', tex: '\\to ' }
  ],
  확률: [
    { label: 'nPr', tex: '{}_{n}\\mathrm{P}_{r}' },
    { label: 'nCr', tex: '{}_{n}\\mathrm{C}_{r}' },
    { label: 'nΠr', tex: '{}_{n}\\Pi_{r}' },
    { label: 'nHr', tex: '{}_{n}\\mathrm{H}_{r}' },
    { label: 'P(A)', tex: '\\mathrm{P}(A)' },
    { label: 'E(X)', tex: '\\mathrm{E}(X)' },
    { label: 'V(X)', tex: '\\mathrm{V}(X)' },
    { label: 'N(m,σ²)', tex: '\\mathrm{N}(m, \\sigma^2)' }
  ],
  '기호·집합': [
    { label: '∈', tex: '\\in ' },
    { label: '∉', tex: '\\notin ' },
    { label: '⊂', tex: '\\subset ' },
    { label: '∪', tex: '\\cup ' },
    { label: '∩', tex: '\\cap ' },
    { label: '∅', tex: '\\emptyset ' },
    { label: '⇒', tex: '\\Rightarrow ' },
    { label: '⇔', tex: '\\Leftrightarrow ' }
  ],
  '문자·기하': [
    { label: 'α', tex: '\\alpha ' },
    { label: 'β', tex: '\\beta ' },
    { label: 'γ', tex: '\\gamma ' },
    { label: 'θ', tex: '\\theta ' },
    { label: '∠', tex: '\\angle ' },
    { label: '△', tex: '\\triangle ' },
    { label: '⊥', tex: '\\perp ' },
    { label: '∥', tex: '\\parallel ' },
    { label: '선분', tex: '\\overline{AB}' },
    { label: '벡터', tex: '\\overrightarrow{AB}' }
  ]
};

// ---------- 2. INITIAL SAMPLE DATA (N제 + 2028 예시문항 모의고사) ----------
// 2028학년도 예시문항 30문항 기준 배점 및 객관식/단답형 구조 (총 100점)
export const MOCK_2028_BLUEPRINT = [
  { points: 2, type: 'mc' },
  { points: 2, type: 'mc' },
  { points: 2, type: 'mc' }, // 1~3
  { points: 3, type: 'mc' },
  { points: 3, type: 'mc' },
  { points: 3, type: 'mc' }, // 4~6
  { points: 3, type: 'mc' },
  { points: 3, type: 'mc' },
  { points: 3, type: 'mc' }, // 7~9
  { points: 3, type: 'mc' },
  { points: 3, type: 'mc' },
  { points: 3, type: 'mc' },
  { points: 3, type: 'mc' }, // 10~13
  { points: 4, type: 'mc' },
  { points: 4, type: 'mc' },
  { points: 4, type: 'mc' },
  { points: 4, type: 'mc' }, // 14~17
  { points: 4, type: 'mc' },
  { points: 4, type: 'mc' },
  { points: 4, type: 'mc' },
  { points: 4, type: 'mc' }, // 18~21
  { points: 3, type: 'sa' },
  { points: 3, type: 'sa' },
  { points: 3, type: 'sa' },
  { points: 3, type: 'sa' }, // 22~25
  { points: 4, type: 'sa' },
  { points: 4, type: 'sa' },
  { points: 4, type: 'sa' },
  { points: 4, type: 'sa' },
  { points: 4, type: 'sa' } // 26~30
];

// 5지선다인데 정답 번호가 정해지지 않은 문항
export const needsAnswer = (q) => q.type === 'mc' && !/^[1-5]$/.test(String(q.answer ?? ''));

export function createMockQuestionSlot(idx, bp) {
  const num = idx + 1;
  return {
    id: 'q-' + Date.now() + '-' + num,
    source: `${num}번`,
    points: bp.points,
    type: bp.type,
    stem: '',
    boxText: '',
    stemAfter: '',
    choices: bp.type === 'mc' ? ['', '', '', '', ''] : ['', '', '', '', ''],
    answer: bp.type === 'mc' ? '1' : '',
    solution: '',
    diagram: ''
  };
}

export function createMock30TemplateQuestions() {
  return MOCK_2028_BLUEPRINT.map((bp, idx) => createMockQuestionSlot(idx, bp));
}

// ---------- 논술 양식 ----------
// 문항 번호: 하위 문항(sub)이 아니면 [문제 n], 하위 문항이면 바로 앞 큰 문항 번호를 이어 [문제 n-k]
export function essayLabels(questions) {
  let main = 0,
    sub = 0;
  return questions.map((q, i) => {
    const isSub = !!q.sub && i > 0;
    if (isSub) sub++;
    else {
      main++;
      sub = 0;
    }
    return isSub ? `문제 ${main}-${sub}` : `문제 ${main}`;
  });
}

// 채점 기준: 한 줄에 하나, 끝의 '| 배점' (예: '…구하였는가? | 3'). 배점이 없는 줄은 앞 기준에 이어 붙인다.
const RUBRIC_PTS_RE = /\s*\|\s*(\d+(?:\.\d+)?)\s*점?\s*$/;
export function parseRubric(text) {
  const rows = [];
  (text || '').split(/\r?\n/).forEach((line) => {
    if (!line.trim()) return;
    const m = line.match(RUBRIC_PTS_RE);
    if (m) rows.push({ text: line.slice(0, m.index).trim(), points: Number(m[1]) });
    else if (rows.length && rows[rows.length - 1].open) rows[rows.length - 1].text += '\n' + line.trim();
    else rows.push({ text: line.trim(), points: null, open: true });
    if (m && rows.length > 1 && rows[rows.length - 2].open) {
      // 배점 없이 시작한 줄 + 배점 있는 줄 → 한 기준으로 합친다
      const last = rows.pop();
      const prev = rows[rows.length - 1];
      prev.text += '\n' + last.text;
      prev.points = last.points;
      prev.open = false;
    }
  });
  return rows.map(({ text, points }) => ({ text, points }));
}
export const rubricSum = (rows) => rows.reduce((a, r) => a + (Number(r.points) || 0), 0);

export const ESSAY_DEFAULTS = { essayLayout: 'auto', essayPages: [], essayGapMm: 30, essayInfoBox: false };

export function createEssayQuestion(extra = {}) {
  return {
    id: 'q-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    source: '',
    points: 10,
    type: 'sa',
    sub: false,
    stem: '',
    boxText: '',
    stemAfter: '',
    choices: ['', '', '', '', ''],
    answer: '',
    solution: '',
    diagram: '',
    ...extra
  };
}

export const DEFAULT_STATE = {
  folders: [
    { id: 'f-nje', name: 'N제 단원별 문제집' },
    { id: 'f-mock', name: '2028 모의고사' },
    { id: 'f-essay', name: '수리 논술' }
  ],
  exams: [
    {
      id: 'ex-essay-1',
      folderId: 'f-essay',
      mode: 'essay',
      ...ESSAY_DEFAULTS,
      title: '수리 논술 연습 1회',
      status: 'draft',
      themeId: 'kice',
      headerText: '수리 논술 연습 문제지 (자연계열)',
      periodText: '',
      subjectText: '',
      footerText: '',
      updatedAt: '2026-12-15',
      questions: [
        {
          id: 'q-e1',
          source: '',
          points: 15,
          type: 'sa',
          sub: false,
          stem: '주머니에 $1$부터 $8$까지의 자연수가 하나씩 적힌 공 $8$개가 있다. 이 주머니에서 임의로 공 $3$개를 동시에 꺼낼 때, 꺼낸 공에 적힌 수 중 가장 큰 수를 확률변수 $X$라 하자. $\\mathrm{E}(X)$의 값을 구하시오.',
          choices: ['', '', '', '', ''],
          answer: '$\\frac{27}{4}$',
          solution:
            '$\\mathrm{P}(X=k) = \\frac{{}_{k-1}\\mathrm{C}_{2}}{{}_{8}\\mathrm{C}_{3}}$ 이므로\n$$\\mathrm{E}(X) = \\sum_{k=3}^{8} k \\cdot \\frac{{}_{k-1}\\mathrm{C}_{2}}{56} = \\frac{378}{56} = \\frac{27}{4}$$',
          diagram: ''
        },
        {
          id: 'q-e2',
          source: '',
          points: 0,
          type: 'sa',
          sub: false,
          stem: '실수 $a$에 대하여 함수 $f(x) = x^3 - 3ax^2 + 4$가 다음 조건을 만족시킨다.',
          boxText: '(가) 함수 $f(x)$는 $x = 2$에서 극값을 갖는다.\n(나) 방정식 $f(x) = k$의 서로 다른 실근의 개수가 $3$이다.',
          stemAfter: '',
          choices: ['', '', '', '', ''],
          answer: '',
          solution: "$f'(x) = 3x^2 - 6ax$ 이고 $f'(2) = 0$ 에서 $a = 1$ 이다.",
          diagram: ''
        },
        {
          id: 'q-e3',
          source: '',
          points: 8,
          type: 'sa',
          sub: true,
          stem: '$a$의 값을 구하시오.',
          choices: ['', '', '', '', ''],
          answer: '$1$',
          solution: "$f'(2) = 12 - 12a = 0$ 이므로 $a = 1$ 이다.",
          diagram: ''
        },
        {
          id: 'q-e4',
          source: '',
          points: 12,
          type: 'sa',
          sub: true,
          stem: '조건 (나)를 만족시키는 실수 $k$의 값의 범위를 구하시오.',
          choices: ['', '', '', '', ''],
          answer: '$0 < k < 4$',
          solution: '$f(x) = x^3 - 3x^2 + 4$ 의 극댓값은 $f(0) = 4$, 극솟값은 $f(2) = 0$ 이므로 $0 < k < 4$ 이다.',
          diagram: ''
        }
      ]
    },
    {
      id: 'ex-mock-2028',
      folderId: 'f-mock',
      mode: 'mock',
      questionsPerPage: 4,
      title: '2028학년도 예시문항 모의고사',
      status: 'done',
      themeId: 'kice',
      headerText: '2028학년도 대학수학능력시험 예시문항 문제지',
      periodText: '제 2 교시',
      subjectText: '수학 영역',
      footerText: '이 문제지에 관한 저작권은 한국교육과정평가원에 있습니다.',
      updatedAt: '2026-11-20',
      questions: [
        {
          id: 'q-m1',
          source: '2028 예시문항 1번',
          points: 2,
          type: 'mc',
          stem: '$\\left(3^{\\frac{3}{2}} \\times \\sqrt{3}\\right)^{\\frac{1}{2}}$ 의 값은?',
          choices: ['$1$', '$2$', '$3$', '$4$', '$5$'],
          answer: '3',
          solution:
            '$\\left(3^{\\frac{3}{2}} \\times 3^{\\frac{1}{2}}\\right)^{\\frac{1}{2}} = \\left(3^2\\right)^{\\frac{1}{2}} = 3$ 이다.',
          diagram: ''
        },
        {
          id: 'q-m2',
          source: '2028 예시문항 2번',
          points: 2,
          type: 'mc',
          stem: '실수 전체의 집합에서 연속인 함수 $f(x)$가\n$$\\lim_{x \\to 1} (f(x) + 5) = 2f(1)$$\n을 만족시킬 때, $f(1)$의 값은?',
          choices: ['$1$', '$2$', '$3$', '$4$', '$5$'],
          answer: '5',
          solution: '함수 $f(x)$가 $x=1$에서 연속이므로 $\\lim_{x \\to 1} f(x) = f(1)$이다.\n따라서 $f(1) + 5 = 2f(1)$에서 $f(1) = 5$이다.',
          diagram: ''
        },
        {
          id: 'q-m3',
          source: '2028 예시문항 3번',
          points: 2,
          type: 'mc',
          stem: '숫자 $1, 2, 3, 4, 5$ 중에서 중복을 허락하여 $4$개를 택해 일렬로 나열하여 만들 수 있는 네 자리의 자연수 중 짝수의 개수는?',
          choices: ['$150$', '$200$', '$250$', '$300$', '$350$'],
          answer: '3',
          solution: '일의 자리 숫자는 $2$ 또는 $4$의 $2$가지이고, 나머지 세 자리는 각각 $5$가지씩이므로 $5^3 \\times 2 = 250$이다.',
          diagram: ''
        },
        {
          id: 'q-m4',
          source: '2028 예시문항 4번',
          points: 3,
          type: 'mc',
          stem: '모든 항이 양수인 등비수열 $\\{a_n\\}$에 대하여\n$$a_4 = 4a_2, \\quad a_1 + a_2 = 12$$\n일 때, $a_5$의 값은?',
          choices: ['$48$', '$52$', '$56$', '$60$', '$64$'],
          answer: '5',
          solution:
            '공비를 $r\\,(r>0)$이라 하면 $r^2 = 4$이므로 $r=2$이다.\n$a_1(1+2)=12$에서 $a_1=4$이므로 $a_5 = 4 \\times 2^4 = 64$이다.',
          diagram: ''
        },
        {
          id: 'q-m22',
          source: '2028 예시문항 22번',
          points: 3,
          type: 'sa',
          stem: '$\\log_{(7-a)}(2a-3)$이 정의되도록 하는 모든 자연수 $a$의 값의 합을 구하시오.',
          choices: ['', '', '', '', ''],
          answer: '14',
          solution:
            '밑 조건: $7-a > 0$이고 $7-a \\neq 1$이므로 $a < 7, a \\neq 6$.\n진수 조건: $2a-3 > 0$이므로 $a > \\frac{3}{2}$.\n자연수 $a$는 $2, 3, 4, 5$이므로 모든 자연수 $a$의 값의 합은 $2+3+4+5=14$이다.',
          diagram: ''
        }
      ]
    },
    {
      id: 'ex-nje-1',
      folderId: 'f-nje',
      mode: 'nje',
      questionsPerPage: 2,
      title: '지수로그 N제',
      status: 'draft',
      themeId: 'purple-nje',
      headerText: '',
      periodText: '',
      subjectText: '수학Ⅰ',
      footerText: '개인 학습용 N제 워크북',
      updatedAt: '2026-11-20',
      questions: [
        {
          id: 'q-n1',
          source: '지수로그 22번 문항',
          points: 4,
          type: 'sa',
          stem: '실수 $a\\,(a>1)$와 $c$, 직사각형 $ABCD$가 다음 조건을 만족시킨다.',
          boxText:
            '(가) 두 곡선 $y=a^x$, $y=-\\frac{1}{2}x^2+\\frac{3}{4}x+1$은 모두 점 $A, B$를 지난다.\n(나) 두 점 $C, D$는 곡선 $y=\\log_a(x-c)-c$ 위의 점이고, 직선 $AD$는 점 $\\left(\\frac{9}{4}, -\\frac{9}{4}\\right)$를 지난다.\n(다) 점 $B$는 제1사분면 위의 점이 아니다.',
          stemAfter:
            '점 $C$와 직선 $x=c$ 사이의 거리를 $d$라 하자. 조건을 만족시키는 실수 $c$의 값이 오직 하나 존재하도록 하는 실수 $a$에 대하여 $16a+4\\left(d-\\frac{1}{d}\\right)$의 값을 구하시오.',
          choices: ['', '', '', '', ''],
          answer: '',
          solution:
            '조건 (가), (다)에서 두 곡선 $y=a^x$과 $y=-\\frac{1}{2}x^2+\\frac{3}{4}x+1$의 교점 중 제1사분면 위의 점이 아닌 점 $B$의 위치를 먼저 찾고, 조건 (나)의 $y=\\log_a(x-c)-c$가 $y=a^x$을 직선 $y=x-c$에 대하여 대칭이동한 곡선임을 이용해 직사각형 $ABCD$가 유일하게 결정되는 $c$와 $a$의 조건을 구한다.',
          diagram: ''
        },
        {
          id: 'q-n2',
          source: '기출 변형 2번',
          points: 4,
          type: 'sa',
          stem: '실수 $t$에 대하여 곡선 $y = \\log_2(x - t) + t$ 가 직선 $y = x - \\frac{9}{4}$ 와 만나는 두 점 중 $x$좌표가 작은 점을 $A$라 하자. $x = \\frac{1}{4}$ 일 때 $y$좌표의 최솟값과 관련된 $100(a+b)$ 의 값을 구하시오.',
          choices: ['', '', '', '', ''],
          answer: '125',
          solution: '점 $A\\left(\\frac{1}{4}, -2\\right)$ 를 기준으로 두 곡선의 관계를 조사하면 된다.',
          diagram: ''
        }
      ]
    }
  ]
};
