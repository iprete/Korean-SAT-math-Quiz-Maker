// 사용자가 입력한 글(제목·폴더 이름·출처 등)을 HTML 에 넣기 전에 반드시 거친다.
// 속성값(따옴표 안)에도 쓸 수 있게 따옴표까지 바꾼다.
const HTML_ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => HTML_ESC[ch]);
}

// 그림 주소는 우리가 만든 data:image URL 이나 http(s) 주소만 허용 (가져온 JSON 에 javascript: 등이 들어와도 무시)
export function safeImageSrc(src) {
  const v = String(src || '').trim();
  return /^(data:image\/|https?:|blob:)/i.test(v) ? escapeHtml(v) : '';
}

export function debounce(fn, ms) {
  let t = null;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

// 업로드 이미지를 최대 1600px 로 줄여 저장한다 (휴대폰 사진 수 MB 가 그대로 base64 로
// 저장되면 저장·미리보기·PDF 가 모두 느려진다). 줄인 결과가 더 크면 원본을 쓴다.
const IMG_MAX_SIDE = 1600;
export function readImageFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => {
      const original = reader.result;
      if (!/^image\/(png|jpe?g|webp|bmp)$/i.test(file.type)) return resolve(original);
      const img = new Image();
      img.onerror = () => resolve(original);
      img.onload = () => {
        const scale = Math.min(1, IMG_MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
        if (scale === 1 && file.size < 400 * 1024) return resolve(original);
        const w = Math.max(1, Math.round(img.naturalWidth * scale));
        const h = Math.max(1, Math.round(img.naturalHeight * scale));
        const cv = document.createElement('canvas');
        cv.width = w;
        cv.height = h;
        const ctx = cv.getContext('2d');
        const isPng = /png/i.test(file.type);
        if (!isPng) {
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, 0, w, h);
        }
        ctx.drawImage(img, 0, 0, w, h);
        // 그래프·도형(PNG)은 선명도를 위해 PNG 유지, 사진은 JPEG
        const out = isPng ? cv.toDataURL('image/png') : cv.toDataURL('image/jpeg', 0.9);
        resolve(out.length < original.length ? out : original);
      };
      img.src = original;
    };
    reader.readAsDataURL(file);
  });
}

let toastTimer = null;
export function showToast(msg) {
  const el = document.getElementById('toast');
  document.getElementById('toastMsg').textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 2200);
}

export function openInputDialog(title, defaultVal = '') {
  return new Promise((resolve) => {
    const modal = document.getElementById('inputDialogModal');
    const field = document.getElementById('inputDialogField');
    document.getElementById('inputDialogTitle').textContent = title;
    field.value = defaultVal;
    modal.classList.remove('hidden');
    field.focus();
    const cleanup = (val) => {
      modal.classList.add('hidden');
      document.getElementById('inputDialogOk').onclick = null;
      document.getElementById('inputDialogCancel').onclick = null;
      resolve(val);
    };
    document.getElementById('inputDialogOk').onclick = () => cleanup(field.value.trim());
    document.getElementById('inputDialogCancel').onclick = () => cleanup(null);
  });
}

// 되돌릴 수 없는 작업(삭제·덮어쓰기) 전에 묻는다. 확인이면 true.
// Enter = 확인, Esc·바깥 클릭 = 취소. 기본 포커스는 '취소' (실수로 Enter 를 눌러도 안전하도록).
export function confirmDialog({ title, message = '', okText = '삭제', danger = true }) {
  return new Promise((resolve) => {
    const modal = document.getElementById('confirmDialogModal');
    const ok = document.getElementById('confirmDialogOk');
    const cancel = document.getElementById('confirmDialogCancel');
    document.getElementById('confirmDialogTitle').textContent = title;
    document.getElementById('confirmDialogMessage').textContent = message;
    ok.textContent = okText;
    ok.className = `px-3.5 py-1.5 rounded-lg text-white text-xs font-semibold ${danger ? 'bg-rose-600 hover:bg-rose-700' : 'bg-emerald-800 hover:bg-emerald-900'}`;
    const prevFocus = document.activeElement;
    modal.classList.remove('hidden');
    cancel.focus();
    const done = (val) => {
      modal.classList.add('hidden');
      ok.onclick = cancel.onclick = modal.onclick = null;
      document.removeEventListener('keydown', onKey, true);
      if (prevFocus && prevFocus.focus) prevFocus.focus();
      resolve(val);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        done(false);
      } else if (e.key === 'Enter' && document.activeElement !== cancel) {
        e.preventDefault();
        done(true);
      }
    };
    ok.onclick = () => done(true);
    cancel.onclick = () => done(false);
    modal.onclick = (e) => {
      if (e.target === modal) done(false);
    };
    document.addEventListener('keydown', onKey, true);
  });
}

// 파일 내려받기 (Claude 앱 안이면 downloads 권한 사용)
export async function saveBlob(filename, blob) {
  const dl = window.claude && claude.use ? await claude.use('downloads').catch(() => null) : null;
  if (dl) {
    await dl.save({ filename, data: blob });
    showToast('저장 확인창에서 허용해 주세요.');
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  showToast(filename + ' 을(를) 저장했습니다.');
}
