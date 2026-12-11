# 개인 수학 시험지 워크스페이스 (N제 · 2028 모의고사)

N제 문제집과 2028 평가원 양식 모의고사를 만들고 인쇄·PDF 로 내보내는 웹 앱입니다.
데이터는 브라우저 IndexedDB 에 저장됩니다 (서버 없음).

## 실행 · 빌드

```bash
npm install
npm run dev            # 개발 서버 (http://localhost:5173)
npm run build          # dist/ — 웹에 올릴 파일들 (index.html + assets/)
npm run build:single   # dist-single/index.html — 모든 것이 들어 있는 HTML 파일 하나
npm run preview        # dist/ 를 로컬에서 확인
```

- `dist/` 는 아무 정적 호스팅(GitHub Pages 등)에 그대로 올리면 됩니다. PDF 라이브러리는 미리보기를 열 때 따로 받습니다.
- `dist-single/index.html` 은 파일만 더블클릭해도 열리고 인터넷 없이도 동작합니다(웹 글꼴 제외).
  이 빌드에서만 대시보드에 **HTML 저장** 버튼이 보입니다.

## 폴더 구조

```
index.html              화면 마크업 (대시보드·편집기·모달)
src/
  main.js               시작점: 저장된 데이터 불러오기, 이벤트 연결
  config.js             테마·글꼴·기본 데이터·2028 모의고사 구성표
  store.js              상태(appState/uiState), IndexedDB 저장, 가져온 JSON 검사
  utils.js              escapeHtml, 확인/입력 대화상자, 이미지 축소, 파일 내려받기
  icons.js              인라인 SVG 아이콘 (lucide 에서 쓰는 것만)
  math/render.js        $...$ 수식·[박스]·[네모] 렌더링 (KaTeX)
  math/fit.js           단 너비를 넘는 긴 수식 자동 줄바꿈
  views/                대시보드, 새 시험지, 편집기, 수식 입력기, 양식 설정, 백업
  print/preview.js      미리보기(인쇄 쪽) 배치, 인쇄용 독립 HTML
  print/export.js       인쇄 · 벡터 PDF · 이미지 PDF
  styles/               Tailwind 진입점, 앱 전용 CSS(인쇄 규칙 포함)
```

Tailwind 는 빌드할 때 `index.html` 과 `src/**/*.js` 에 쓰인 클래스만 모아 CSS 를 만듭니다.
클래스 이름을 문자열 조각으로 이어 붙이면(예: `'bg-' + color`) 찾지 못하니 전체 이름을 그대로 쓰세요.

브라우저 콘솔에서 `__app.store.appState` 처럼 내부 상태를 볼 수 있습니다.

## 아이콘

lucide 라이브러리 전체 대신 쓰는 아이콘만 `src/icons.js` 의 `ICONS` 에 인라인 SVG 로 넣어 두었습니다.
새 아이콘은 lucide.dev 에서 SVG 내부 태그(`<path .../>` 등)를 복사해 `ICONS` 에 추가하세요.

## PDF 저장 방식

- **PDF 저장 (벡터)** — 브라우저 인쇄 창의 'PDF로 저장'을 씁니다. 글자·수식이 벡터로 저장되어 확대해도 선명하고 파일이 작습니다.
  인쇄 창이 막힌 환경(앱 미리보기 iframe 등)에서는 '새 창에서 열기' 또는 '인쇄용 파일 받기'로 같은 결과를 얻을 수 있습니다.
  받은 인쇄용 파일에는 CSS 와 수식 글꼴이 들어 있어 따로 열어도 그대로 보입니다.
- **이미지 PDF** — 각 쪽을 이미지로 찍어 바로 파일로 내려받습니다. 인쇄 창 없이 저장되지만 확대하면 흐려집니다.

미리보기의 각 쪽은 인쇄와 같은 A4(210×297mm) 고정 크기입니다. 내용이 쪽을 넘치면 빨간 테두리로 표시되며, 그대로 인쇄하면 넘친 부분이 잘립니다.

## 데이터 보호

- 시험지·문항 삭제, 조건 박스 제거, JSON 덮어쓰기(백업 복원·시험지 JSON 수정)는 확인을 받은 뒤에 실행됩니다.
- 붙여 넣은 JSON 은 반영 전에 검사합니다 (문항 없는 시험지, 잘못된 형식은 거부하고 빠진 값은 채웁니다).
- 제목·폴더 이름·출처·머리글 등 사용자가 입력한 글은 HTML 로 해석되지 않고 글자 그대로 표시됩니다.
