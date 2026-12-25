/**
 * 右鍵選單視窗渲染邏輯
 * 只負責渲染選單項（本體 + 外掛）、測量內容尺寸、回報選中項；
 * 視窗大小 / 位置 / 收起全部由主行程（menu-window.js）決定
 */

// ====== DOM 元素 ======
const elements = {
  menu: document.getElementById('menu'),
  pluginHost: document.getElementById('plugin-menu-items')
};

/**
 * 測量選單內容尺寸並回報主行程
 * 關鍵：先量「內容原始尺寸」——選單項數量不固定，視窗必須按內容自適應；
 * 臨時去掉 CSS 的尺寸上限，避免量到的是上一次視窗尺寸限制後的結果（越縮越小）
 */
function reportSize() {
  const menu = elements.menu;
  if (!menu) return;

  const style = getComputedStyle(document.body);
  const padX = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
  const padY = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);

  const prevMaxWidth = menu.style.maxWidth;
  const prevMaxHeight = menu.style.maxHeight;
  menu.style.maxWidth = 'none';
  menu.style.maxHeight = 'none';
  const width = Math.ceil(menu.scrollWidth + padX);
  const height = Math.ceil(menu.scrollHeight + padY);
  menu.style.maxWidth = prevMaxWidth;
  menu.style.maxHeight = prevMaxHeight;

  window.menuAPI.reportSize({ width, height });
}

/** 拉取外掛貢獻的選單項（外掛系統不可用 / 沒有外掛時返回空陣列） */
async function loadPluginItems() {
  if (typeof window.menuAPI.getPluginMenuItems !== 'function') return [];
  try {
    const items = await window.menuAPI.getPluginMenuItems();
    return Array.isArray(items) ? items : [];
  } catch (e) {
    console.warn('外掛選單載入失敗（不影響本體選單）:', e && e.message);
    return [];
  }
}

/**
 * 渲染外掛選單項
 * @param {Array<{pluginId: string, command: string, label: string, icon?: string}>} items
 */
function renderPluginItems(items) {
  const host = elements.pluginHost;
  if (!host) return;

  if (items.length === 0) {
    host.innerHTML = '';
    host.classList.add('hidden');
    return;
  }

  host.innerHTML = items.map((item) => {
    const icon = escapeHtml(item.icon || '🧩');
    const label = escapeHtml(item.label || item.command || '外掛功能');
    return `<div class="menu-item" data-plugin-id="${escapeAttr(item.pluginId)}" data-command="${escapeAttr(item.command)}">` +
      `<span class="menu-icon">${icon}</span><span class="menu-label">${label}</span></div>`;
  }).join('');
  host.classList.remove('hidden');
}

/** 展開選單：渲染最新內容 → 量尺寸 → 回報主行程 */
async function showMenu() {
  renderPluginItems(await loadPluginItems());

  // 重新播放入場動畫
  const menu = elements.menu;
  if (menu) {
    menu.classList.remove('menu-in');
    void menu.offsetWidth;
    menu.classList.add('menu-in');
  }

  // 等這一幀佈局完成後再測量
  requestAnimationFrame(() => reportSize());
}

// ====== 事件 ======

// 選中某一項：本體動作交給 pet.js 裡的 handleMenuAction，外掛命令交給外掛系統
elements.menu.addEventListener('click', (e) => {
  const item = e.target.closest('.menu-item');
  if (!item) return;
  if (item.dataset.pluginId) {
    window.menuAPI.select({ pluginId: item.dataset.pluginId, command: item.dataset.command || '' });
  } else {
    window.menuAPI.select({ action: item.dataset.action || '' });
  }
});

// Esc 收起選單
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') window.menuAPI.close();
});

// 右鍵選單視窗裡不彈瀏覽器自帶選單
document.addEventListener('contextmenu', (e) => e.preventDefault());

// 主行程通知展開
if (window.menuAPI && typeof window.menuAPI.onShow === 'function') {
  window.menuAPI.onShow(() => { showMenu(); });
}

// ====== 工具函式 ======

/** HTML 轉義 */
function escapeHtml(text) {
  return String(text == null ? '' : text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** HTML 屬性轉義（用於 data-* 屬性） */
function escapeAttr(text) {
  return escapeHtml(text);
}
