/**
 * 右鍵選單視窗渲染邏輯
 * 只負責渲染選單項（本體 + 外掛）、測量內容尺寸、回報選中項；
 * 視窗大小 / 位置 / 收起全部由主行程（menu-window.js）決定
 */

// ====== DOM 元素 ======
const elements = {
  menu: document.getElementById('menu'),
  pluginHost: document.getElementById('plugin-menu-items'),
  mainPage: document.getElementById('main-page'),
  animationPage: document.getElementById('animation-page'),
  animationBack: document.getElementById('animation-back'),
  animationTitle: document.getElementById('animation-title'),
  animationList: document.getElementById('animation-list')
};

/** 動作不超過這個數量時不分組，直接列出 */
const FLAT_LIST_LIMIT = 12;
/** 動作分組（每次進入「選擇動作」時重新取得） */
let animationGroups = [];
/** 選單展開序號：重新展開後，作廢還沒完成的動作清單載入 */
let showToken = 0;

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
  // 用含邊框的實際尺寸：scrollWidth / scrollHeight 不含邊框，視窗會小 2px，平白多出捲軸並截斷文字
  const menuStyle = getComputedStyle(menu);
  const width = Math.ceil(parseFloat(menuStyle.width) + padX);
  const height = Math.ceil(parseFloat(menuStyle.height) + padY);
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

// ====== 選擇動作 ======

/** 切換選單頁面 */
function showPage(page) {
  elements.mainPage.classList.toggle('hidden', page !== 'main');
  elements.animationPage.classList.toggle('hidden', page === 'main');
  elements.animationPage.dataset.page = page;
  elements.animationList.scrollTop = 0;
}

/** 展開中切換頁面：按新內容重新調整視窗大小 */
function switchPage(page) {
  showPage(page);
  requestAnimationFrame(() => reportSize());
}

/** 進入「選擇動作」：取得全部動作並顯示分組 */
async function openAnimationGroups() {
  const token = showToken;
  let animations = [];
  try {
    const available = await window.menuAPI.getAvailableAnimations();
    animations = [...(available.idle || []), ...(available.click || []), ...(available.extra || [])];
  } catch (e) {
    console.warn('動作清單載入失敗:', e && e.message);
  }
  if (token !== showToken) return;
  if (animations.length > 0 && animations.length <= FLAT_LIST_LIMIT) {
    animationGroups = [];
    renderAnimations({ label: '選擇動作', items: animations });
    return;
  }
  animationGroups = groupAnimations(animations);
  renderAnimationGroups();
}

/** 進入「切換角色」：列出全部角色，目前的角色打勾 */
async function openCharacters() {
  const token = showToken;
  let characters = [];
  try {
    characters = await window.menuAPI.getCharacters();
  } catch (e) {
    console.warn('角色清單載入失敗:', e && e.message);
  }
  if (token !== showToken) return;
  elements.animationTitle.textContent = '切換角色';
  elements.animationList.innerHTML = characters.map((item) => (
    `<div class="menu-item" data-character="${escapeAttr(item.id)}" role="menuitemradio" aria-checked="${item.active}">` +
    `<span class="menu-icon">${escapeHtml(item.icon)}</span><span class="menu-label">${escapeHtml(item.name)}</span>` +
    `${item.active ? '<span class="menu-count">✓</span>' : ''}</div>`
  )).join('') + '<div class="menu-item" data-import="character" role="menuitem">' +
    '<span class="menu-icon">📦</span><span class="menu-label">匯入角色包…</span></div>';
  switchPage('characters');
}

/** 第一層：分組 */
function renderAnimationGroups() {
  elements.animationTitle.textContent = '選擇動作';
  elements.animationList.innerHTML = animationGroups.length === 0
    ? '<div class="menu-item"><span class="menu-label">沒有可用的動作</span></div>'
    : animationGroups.map((group, index) => (
      `<div class="menu-item" data-group="${index}" role="menuitem">` +
      `<span class="menu-icon">${group.icon}</span><span class="menu-label">${escapeHtml(group.label)}</span>` +
      `<span class="menu-count">${group.items.length}</span><span class="menu-arrow">›</span></div>`
    )).join('');
  switchPage('groups');
}

/** 第二層：分組裡的動作 */
function renderAnimations(group) {
  elements.animationTitle.textContent = group.label;
  elements.animationList.innerHTML = group.items.map((item) => {
    const label = escapeHtml(toAnimationDisplayName(item.name.replace(/\.webm$/i, '')));
    return `<div class="menu-item" data-animation="${escapeAttr(item.path)}" title="${label}" role="menuitem">` +
      `<span class="menu-label">${label}</span></div>`;
  }).join('');
  switchPage('animations');
}

/** 展開選單：渲染最新內容 → 量尺寸 → 回報主行程 */
async function showMenu() {
  showToken += 1;
  showPage('main');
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
  if (item === elements.animationBack) {
    if (elements.animationPage.dataset.page === 'animations' && animationGroups.length > 0) renderAnimationGroups();
    else switchPage('main');
  } else if (item.dataset.page === 'groups') {
    openAnimationGroups();
  } else if (item.dataset.page === 'characters') {
    openCharacters();
  } else if (item.dataset.import) {
    window.menuAPI.importCharacter();
  } else if (item.dataset.character) {
    window.menuAPI.setCharacter(item.dataset.character);
  } else if (item.dataset.group) {
    renderAnimations(animationGroups[Number(item.dataset.group)]);
  } else if (item.dataset.animation) {
    window.menuAPI.select({ animation: item.dataset.animation });
  } else if (item.dataset.pluginId) {
    window.menuAPI.select({ pluginId: item.dataset.pluginId, command: item.dataset.command || '' });
  } else if (item.dataset.action) {
    window.menuAPI.select({ action: item.dataset.action });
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
