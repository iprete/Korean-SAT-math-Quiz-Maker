# 개인 수학 시험지 워크스페이스 (N제 · 2028 모의고사)

`index.html` 한 파일로 동작하는 시험지 제작 앱입니다. 데이터는 브라우저 IndexedDB 에 저장됩니다.

## Tailwind CSS 다시 만들기

Tailwind 는 Play CDN(브라우저에서 실시간 컴파일) 대신 **미리 컴파일한 CSS 를 `index.html` 안에 인라인**으로 넣어 둡니다.
`index.html` 에 **새 Tailwind 클래스를 추가했다면** 아래 명령으로 CSS 를 다시 만들어야 스타일이 적용됩니다.

```bash
npm install
npm run build:css
```

`<!-- TAILWIND:START -->` ~ `<!-- TAILWIND:END -->` 사이는 자동 생성 영역이니 직접 고치지 마세요.

## 아이콘

lucide 라이브러리 전체 대신 쓰는 아이콘만 `ICONS` 객체(인라인 SVG)로 넣어 두었습니다.
새 아이콘을 쓰려면 lucide.dev 에서 해당 아이콘의 SVG 내부 태그(`<path .../>` 등)를 복사해 `ICONS` 에 추가하세요.
