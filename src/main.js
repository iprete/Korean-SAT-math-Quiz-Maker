import 'katex/dist/katex.min.css';
import './styles/tailwind.css';
import './styles/app.css';
import { renderIcons } from './icons.js';
import { fitMathOverflow } from './math/fit.js';
import { bindPrintEvents } from './print/export.js';
import { loadState, setAppState } from './store.js';
import { bindBackupEvents } from './views/backup.js';
import { bindDashboardEvents, renderDashboard } from './views/dashboard.js';
import { bindEditorEvents, updateEditorPaneVisibility } from './views/editor.js';
import { bindMathModalEvents } from './views/mathModal.js';
import { bindNewExamEvents } from './views/newExam.js';
import { bindSettingsEvents } from './views/settings.js';
import { bindShareEvents } from './views/share.js';
import { bindProblemPasteEvents } from './views/problemPaste.js';
import aiRules from './ai-rules.txt?raw';
import { showToast } from './utils.js';
import * as config from './config.js';
import * as store from './store.js';
import * as utils from './utils.js';
import * as mathRender from './math/render.js';
import * as preview from './print/preview.js';
import * as dashboard from './views/dashboard.js';
import * as editor from './views/editor.js';

// 브라우저 콘솔에서 상태를 들여다보거나 자동 테스트에서 쓰는 손잡이 (예: __app.store.appState)
window.__app = { config, store, utils, mathRender, preview, dashboard, editor };

let lastIsLg = window.innerWidth >= 1024;

window.addEventListener('resize', () => {
  const nowIsLg = window.innerWidth >= 1024;
  if (nowIsLg !== lastIsLg) {
    lastIsLg = nowIsLg;
    if (!document.getElementById('editorView').classList.contains('hidden')) {
      updateEditorPaneVisibility();
    }
  }
});

window.addEventListener('beforeprint', () => {
  const area = document.getElementById('printArea');
  if (area && area.children.length) {
    try {
      fitMathOverflow(area);
    } catch (e) {}
  }
});

window.addEventListener('DOMContentLoaded', async () => {
  renderIcons();
  setAppState(await loadState());
  bindDashboardEvents();
  bindNewExamEvents();
  bindEditorEvents();
  bindMathModalEvents();
  bindSettingsEvents();
  bindPrintEvents();
  bindBackupEvents();
  bindShareEvents();
  bindProblemPasteEvents();
  // AI 에게 줄 문제 작성 규칙 복사 (대시보드·편집기 오른쪽 위의 작은 아이콘)
  document.querySelectorAll('.copy-ai-rules-btn').forEach((b) =>
    b.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(aiRules);
      } catch (e) {
        const ta = document.createElement('textarea');
        ta.value = aiRules;
        ta.style.cssText = 'position:fixed;opacity:0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      showToast('AI 문제 작성 규칙을 복사했습니다.');
    })
  );
  renderDashboard();
});
