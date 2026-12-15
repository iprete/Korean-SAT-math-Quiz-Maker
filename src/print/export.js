import { PDF_SKIP_IDS, buildPrintableHtml, loadPdfLibs, openPreviewModal, printReady, renderPrintArea } from './preview.js';
import { getActiveExam, saveState } from '../store.js';
import { lastEssayCounts } from './essay.js';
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

// 미리보기 · 인쇄 · PDF 이벤트
export function bindPrintEvents() {
  // Preview & Print Modal
  document.getElementById('openDownloadBtn').addEventListener('click', openPreviewModal);
  document
    .getElementById('closePreviewBtn')
    .addEventListener('click', () => document.getElementById('previewModal').classList.add('hidden'));
  ['optIncludeProblems', 'optIncludeSolutions', 'optQuickAnswers', 'optRubric'].forEach((id) => {
    document.getElementById(id).addEventListener('change', renderPrintArea);
  });
  // 논술: 자동 배치 ↔ 쪽별 지정 (쪽별 지정으로 바꾸면 지금 보이는 배치에서 시작)
  document.getElementById('essayPreviewLayout').addEventListener('change', (e) => {
    const ex = getActiveExam();
    if (!ex) return;
    ex.essayLayout = e.target.value;
    if (ex.essayLayout === 'manual') ex.essayPages = lastEssayCounts.slice();
    ex.updatedAt = new Date().toISOString().slice(0, 10);
    saveState();
    renderPrintArea();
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

      const prevCss = pages.map((p) => p.style.cssText);
      let pdfBlob;
      try {
        // 쪽은 CSS 로 A4(210×297mm) 고정이므로 그림자·간격만 없앤다
        pages.forEach((p) => {
          p.style.boxShadow = 'none';
          p.style.margin = '0';
        });

        if (document.fonts && document.fonts.ready) {
          try {
            await document.fonts.ready;
          } catch (_) {}
        }
        const { jsPDF } = libs;
        const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });

        for (let i = 0; i < pages.length; i++) {
          btn.innerHTML = `<span>PDF 생성 중 ${i + 1}/${pages.length}</span>`;
          const svgSizes = measureKatexSvgs(pages[i]);
          const canvas = await libs.html2canvas(pages[i], {
            scale: 2.5,
            useCORS: true,
            logging: false,
            backgroundColor: '#ffffff',
            // 편집기·대시보드·다른 모달은 복제하지 않는다 (쪽마다 문서 전체를 복제하던 비용 절감)
            ignoreElements: (node) =>
              (!!node.id && PDF_SKIP_IDS.has(node.id)) ||
              (node.classList && (node.classList.contains('page-overflow-badge') || node.classList.contains('essay-page-ctl'))),
            onclone: (clonedDoc) => {
              const cArea = clonedDoc.getElementById('printArea');
              if (!cArea) return;
              cArea
                .querySelectorAll('.katex, .katex .base, .katex .sqrt, .katex .vlist-t, .katex .vlist-r, .katex .delimsizing')
                .forEach((k) => {
                  k.style.overflow = 'visible';
                  k.style.opacity = '1';
                });
              const cPage = cArea.querySelectorAll('.print-page')[i];
              if (cPage) katexSvgsToImages(cPage, svgSizes);
            }
          });
          const img = canvas.toDataURL('image/jpeg', 0.94);
          canvas.width = 0;
          canvas.height = 0;
          if (i > 0) pdf.addPage();
          pdf.addImage(img, 'JPEG', 0, 0, 210, 297);
          await new Promise((r) => setTimeout(r, 0));
        }
        pdfBlob = pdf.output('blob');
      } finally {
        pages.forEach((p, i) => {
          p.style.cssText = prevCss[i];
        });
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
