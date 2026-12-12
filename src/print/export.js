import { PDF_SKIP_IDS, buildPrintableHtml, loadPdfLibs, openPreviewModal, printReady, renderPrintArea } from './preview.js';
import { getActiveExam } from '../store.js';
import { saveBlob, showToast } from '../utils.js';

// html2canvas 1.0.0 은 KaTeX 의 SVG(√ 기호, \widehat 등)를 크기를 잘못 잡아 빠뜨린다.
// 원본에서 실제로 보이는 크기를 재 두었다가, 복제본에서는 그 크기의 <img>(SVG data URL)로 바꿔 그리게 한다.
// √ 의 SVG 는 아주 넓게 그려 두고 부모(overflow:hidden)로 잘라 쓰므로, 부모가 자르는 경우에는 부모 너비까지만 쓴다.
function measureKatexSvgs(page) {
  return [...page.querySelectorAll('.katex svg')].map((svg) => {
    const r = svg.getBoundingClientRect();
    const parent = svg.parentElement;
    let w = r.width;
    if (parent && getComputedStyle(parent).overflow !== 'visible') w = Math.min(w, parent.getBoundingClientRect().width);
    return [w, r.height];
  });
}
function katexSvgsToImages(clonedPage, sizes) {
  const doc = clonedPage.ownerDocument;
  const serializer = new XMLSerializer();
  [...clonedPage.querySelectorAll('.katex svg')].forEach((svg, i) => {
    const [w, h] = sizes[i] || [0, 0];
    if (!w || !h) return;
    const copy = svg.cloneNode(true);
    copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    copy.setAttribute('width', w);
    copy.setAttribute('height', h);
    copy.removeAttribute('style');
    const img = doc.createElement('img');
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(serializer.serializeToString(copy));
    img.style.cssText = `display:block;width:${w}px;height:${h}px;max-width:none`;
    svg.replaceWith(img);
  });
}

// 캔버스 → JPEG. toBlob 은 부르는 순간 캔버스 내용을 복사해 두고 인코딩은 백그라운드에서 하므로
// 기다리지 않고 다음 쪽을 찍을 수 있다. toBlob 이 없는 브라우저는 예전처럼 toDataURL.
const JPEG_QUALITY = 0.94;
function canvasToJpeg(canvas) {
  if (!canvas.toBlob) return Promise.resolve(canvas.toDataURL('image/jpeg', JPEG_QUALITY));
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? blob.arrayBuffer().then((buf) => resolve(new Uint8Array(buf)), reject) : reject(new Error('JPEG 인코딩 실패'))),
      'image/jpeg',
      JPEG_QUALITY
    );
  });
}

// 미리보기 · 인쇄 · PDF 이벤트
export function bindPrintEvents() {
  // Preview & Print Modal
  document.getElementById('openDownloadBtn').addEventListener('click', openPreviewModal);
  document
    .getElementById('closePreviewBtn')
    .addEventListener('click', () => document.getElementById('previewModal').classList.add('hidden'));
  ['optIncludeProblems', 'optIncludeSolutions', 'optQuickAnswers'].forEach((id) => {
    document.getElementById(id).addEventListener('change', renderPrintArea);
  });
  // ----- 브라우저 인쇄 / 벡터 PDF -----
  const PRINT_GUIDE_KEY = 'math_exam_hide_print_guide';
  const vModal = document.getElementById('vectorPdfModal');
  const showVectorModal = (mode) => {
    document.getElementById('vectorGuideBody').classList.toggle('hidden', mode !== 'guide');
    document.getElementById('vectorBlockedBody').classList.toggle('hidden', mode !== 'blocked');
    vModal.classList.remove('hidden');
  };
  const hideVectorModal = () => vModal.classList.add('hidden');

  const startBrowserPrint = async () => {
    hideVectorModal();
    await printReady; // 수식 줄바꿈·선지 열·해설 쪽 나누기가 끝난 상태로 인쇄
    const ex = getActiveExam();
    const oldTitle = document.title;
    if (ex) document.title = ex.title; // 'PDF로 저장' 기본 파일 이름
    const restore = () => {
      document.title = oldTitle;
      window.removeEventListener('afterprint', restore);
    };
    window.addEventListener('afterprint', restore);
    // iframe 등에서 인쇄가 막히면 beforeprint 가 오지 않는다 → 대체 방법 안내
    let opened = false;
    const onBefore = () => {
      opened = true;
    };
    window.addEventListener('beforeprint', onBefore);
    try {
      window.print();
    } catch (e) {}
    setTimeout(
      () => {
        window.removeEventListener('beforeprint', onBefore);
        if (!opened) {
          restore();
          showVectorModal('blocked');
        }
      },
      opened ? 0 : 1500
    );
  };

  document.getElementById('nativePrintBtn').addEventListener('click', startBrowserPrint);
  document.getElementById('vectorPdfBtn').addEventListener('click', () => {
    let skip = false;
    try {
      skip = localStorage.getItem(PRINT_GUIDE_KEY) === '1';
    } catch (e) {}
    if (skip) startBrowserPrint();
    else {
      document.getElementById('hidePrintGuideChk').checked = false;
      showVectorModal('guide');
    }
  });
  document.getElementById('startVectorPrintBtn').addEventListener('click', () => {
    if (document.getElementById('hidePrintGuideChk').checked) {
      try {
        localStorage.setItem(PRINT_GUIDE_KEY, '1');
      } catch (e) {}
    }
    startBrowserPrint();
  });
  document.getElementById('closeVectorPdfBtn').addEventListener('click', hideVectorModal);
  document.getElementById('cancelVectorPdfBtn').addEventListener('click', hideVectorModal);
  document.getElementById('openPrintWindowBtn').addEventListener('click', async () => {
    // 팝업 차단을 피하려고 클릭 직후 창부터 연다
    const w = window.open('', '_blank');
    if (!w) {
      showToast("새 창이 차단되었어요. '인쇄용 파일 받기'를 눌러 주세요.");
      return;
    }
    await printReady;
    const url = URL.createObjectURL(new Blob([await buildPrintableHtml()], { type: 'text/html;charset=utf-8' }));
    w.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  });
  document.getElementById('downloadPrintHtmlBtn').addEventListener('click', async () => {
    await printReady;
    const ex = getActiveExam();
    const name = ((ex && ex.title) || '수학시험지') + ' (인쇄용).html';
    await saveBlob(name, new Blob([await buildPrintableHtml({ embedFonts: true })], { type: 'text/html;charset=utf-8' }));
  });

  document.getElementById('printPdfBtn').addEventListener('click', async () => {
    const ex = getActiveExam();
    const el = document.getElementById('printArea');
    const btn = document.getElementById('printPdfBtn');
    if (!el || btn.disabled) return;
    const origHtml = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<span>PDF 준비 중...</span>';
    let libs;
    try {
      libs = await loadPdfLibs();
    } catch (err) {
      btn.disabled = false;
      btn.innerHTML = origHtml;
      showToast('PDF 라이브러리를 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.');
      return;
    }
    await printReady;
    btn.innerHTML = '<span>PDF 생성 중...</span>';
    try {
      const opt = { filename: (ex ? ex.title : '수학시험지') + '.pdf' };
      const pages = [...el.querySelectorAll('.print-page')];
      if (!pages.length) {
        showToast('출력할 쪽이 없습니다.');
        return;
      }

      // 쪽 하나만 담은 무대를 문서 맨 위(0,0)에 두고 그 무대만 찍는다.
      // html2canvas 는 찍을 때마다 문서를 통째로 복제하므로, 미리보기 전체(#previewModal)는 복제에서 빼고
      // 지금 찍는 쪽의 사본만 복제되게 한다 (예전에는 쪽마다 모든 쪽을 복제해 쪽 수의 제곱으로 느려졌다).
      // 쪽은 CSS 로 A4(210×297mm) 고정이고 바깥 요소에서 물려받는 글꼴 설정이 없으므로 같은 모양으로 그려진다.
      const stage = document.createElement('div');
      stage.id = 'pdfCaptureStage';
      stage.setAttribute('aria-hidden', 'true');
      stage.style.cssText = 'position:absolute;left:0;top:0;z-index:-1;pointer-events:none;';
      document.body.appendChild(stage);
      let pdfBlob;
      try {
        if (document.fonts && document.fonts.ready) {
          try {
            await document.fonts.ready;
          } catch (_) {}
        }
        const { jsPDF } = libs;
        const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
        const jpegs = [];

        for (let i = 0; i < pages.length; i++) {
          btn.innerHTML = `<span>PDF 생성 중 ${i + 1}/${pages.length}</span>`;
          const page = pages[i].cloneNode(true);
          page.querySelectorAll('.page-overflow-badge').forEach((n) => n.remove());
          page.style.boxShadow = 'none';
          page.style.margin = '0';
          stage.replaceChildren(page);
          const svgSizes = measureKatexSvgs(page);
          const canvas = await libs.html2canvas(page, {
            scale: 2.5,
            useCORS: true,
            logging: false,
            backgroundColor: '#ffffff',
            // 미리보기·편집기·대시보드·다른 모달은 복제하지 않는다
            ignoreElements: (node) => !!node.id && (node.id === 'previewModal' || PDF_SKIP_IDS.has(node.id)),
            onclone: (clonedDoc) => {
              const cStage = clonedDoc.getElementById('pdfCaptureStage');
              if (!cStage) return;
              cStage
                .querySelectorAll('.katex, .katex .base, .katex .sqrt, .katex .vlist-t, .katex .vlist-r, .katex .delimsizing')
                .forEach((k) => {
                  k.style.overflow = 'visible';
                  k.style.opacity = '1';
                });
              const cPage = cStage.firstElementChild;
              if (cPage) katexSvgsToImages(cPage, svgSizes);
            }
          });
          // JPEG 인코딩은 toBlob 으로 백그라운드에서 하게 두고 곧바로 다음 쪽을 찍는다
          // (toBlob 은 부를 때 캔버스 내용을 복사해 두므로 바로 캔버스를 비워도 된다)
          jpegs.push(canvasToJpeg(canvas));
          canvas.width = 0;
          canvas.height = 0;
          await new Promise((r) => setTimeout(r, 0));
        }
        btn.innerHTML = '<span>PDF 저장 중...</span>';
        const imgs = await Promise.all(jpegs);
        imgs.forEach((img, i) => {
          if (i > 0) pdf.addPage();
          pdf.addImage(img, 'JPEG', 0, 0, 210, 297);
        });
        pdfBlob = pdf.output('blob');
      } finally {
        stage.remove();
      }

      await saveBlob(opt.filename, pdfBlob);
    } catch (err) {
      console.error(err);
      showToast('PDF 오류: ' + (err && err.message ? err.message : err));
    } finally {
      btn.disabled = false;
      btn.innerHTML = origHtml;
    }
  });
}
