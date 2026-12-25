/**
 * 桌寵右鍵選單視窗
 *
 * 為什麼單獨開一個視窗：
 *   寵物視窗會按「視窗裁剪」收緊到只剩動畫主體（預設只有 165×165 像素），
 *   選單放在寵物視窗裡就會被視窗裁掉——外掛越加越多，靠下的「退出」就看不見了。
 *   所以選單用獨立的透明置頂視窗：視窗尺寸由選單內容決定，
 *   再按螢幕可用區域收斂；選單項多到螢幕都放不下時，在選單內部捲動，
 *   無論加多少個外掛和功能都不會被遮擋。
 */

const { BrowserWindow, screen } = require('electron');
const path = require('path');
const { getPetWindow } = require('./pet-window');

/** 選單視窗寬度上限（含 body 為陰影預留的內邊距，與 menu.css 的 max-width 對應） */
const MAX_WIDTH = 320;
/** 距離螢幕邊緣的最小留白 */
const SCREEN_MARGIN = 4;
/** 滑鼠位置與選單之間的間距 */
const ANCHOR_GAP = 2;
/** 內容尺寸還沒回報時的兜底尺寸 */
const FALLBACK_SIZE = { width: 180, height: 260 };

let menuWindow = null;
/** 選單內容尺寸（由選單渲染行程測量後回傳） */
let contentSize = { ...FALLBACK_SIZE };
/** 本次開啟的錨點（螢幕座標）；為 null 表示這次開啟不再需要顯示 */
let pendingAnchor = null;
/** 開啟序號：收起選單 / 重新開啟都會自增，用來作廢還沒走完的非同步流程 */
let openToken = 0;

const isMac = process.platform === 'darwin';

/** 建立（或重複使用）選單視窗 */
function createMenuWindow() {
  if (menuWindow && !menuWindow.isDestroyed()) return menuWindow;

  menuWindow = new BrowserWindow({
    width: contentSize.width,
    height: contentSize.height,
    show: false,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    // 選單需要拿到焦點：這樣點到別處時會自動收起（與系統右鍵選單一致）
    focusable: true,
    // 應用還沒啟用時，第一次點擊也要能選中選單項
    acceptFirstMouse: true,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'menu-preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  menuWindow.setAlwaysOnTop(true, isMac ? 'screen-saver' : 'floating');
  menuWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

  menuWindow.loadFile(path.join(__dirname, '..', 'renderer', 'menu', 'menu.html'));

  // 失去焦點說明使用者點到別處了 → 收起選單
  menuWindow.on('blur', () => hideMenuWindow());
  menuWindow.on('closed', () => { menuWindow = null; });
  // 頁面載入失敗時不顯示空選單
  menuWindow.webContents.on('did-fail-load', () => { pendingAnchor = null; });

  return menuWindow;
}

/** 取得可用（未銷毀）的選單視窗 */
function getMenuWindow() {
  return menuWindow && !menuWindow.isDestroyed() ? menuWindow : null;
}

/**
 * 計算選單視窗的位置與尺寸：貼著滑鼠展開，並整體收斂在螢幕可用區域內
 * 純函式（不依賴 Electron），方便自檢直接覆蓋各種邊界情況
 *
 * @param {Object} params
 * @param {{x:number,y:number}} params.anchor 滑鼠位置（螢幕座標）
 * @param {{width:number,height:number}} params.size 選單內容尺寸
 * @param {{x:number,y:number,width:number,height:number}} params.workArea 螢幕可用區域
 * @returns {{x:number,y:number,width:number,height:number}}
 */
function computeMenuBounds({ anchor, size, workArea }) {
  const maxWidth = Math.max(1, workArea.width - SCREEN_MARGIN * 2);
  const maxHeight = Math.max(1, workArea.height - SCREEN_MARGIN * 2);
  const width = Math.min(Math.max(1, Math.round(Number(size && size.width) || 0)), MAX_WIDTH, maxWidth);
  const height = Math.min(Math.max(1, Math.round(Number(size && size.height) || 0)), maxHeight);

  const anchorX = Math.round(Number(anchor && anchor.x) || 0);
  const anchorY = Math.round(Number(anchor && anchor.y) || 0);

  // 預設在滑鼠右下方展開；右邊 / 下邊放不下就翻到滑鼠的左側 / 上方
  let x = anchorX + ANCHOR_GAP;
  let y = anchorY + ANCHOR_GAP;
  if (x + width > workArea.x + workArea.width - SCREEN_MARGIN) x = anchorX - width - ANCHOR_GAP;
  if (y + height > workArea.y + workArea.height - SCREEN_MARGIN) y = anchorY - height - ANCHOR_GAP;

  // 最後再收斂一次：無論滑鼠在哪，選單都完整落在螢幕內
  x = Math.min(Math.max(x, workArea.x + SCREEN_MARGIN), workArea.x + workArea.width - width - SCREEN_MARGIN);
  y = Math.min(Math.max(y, workArea.y + SCREEN_MARGIN), workArea.y + workArea.height - height - SCREEN_MARGIN);

  return { x, y, width, height };
}

/**
 * 開啟右鍵選單（貼在錨點處）
 * @param {{anchor?: {x:number, y:number}}} [payload] 錨點為螢幕座標，由 ipc-handlers 把滑鼠位置換算好
 * @returns {{success: boolean, error?: string}}
 */
function openMenuWindow(payload = {}) {
  const anchor = payload.anchor || {};
  const anchorX = Number(anchor.x);
  const anchorY = Number(anchor.y);
  if (!Number.isFinite(anchorX) || !Number.isFinite(anchorY)) {
    return { success: false, error: '缺少選單錨點' };
  }

  const win = createMenuWindow();
  if (!win) return { success: false, error: '選單視窗不可用' };

  pendingAnchor = { x: Math.round(anchorX), y: Math.round(anchorY) };
  const token = ++openToken;

  // 渲染行程載入完成後再讓它渲染選單項並測量尺寸
  const dispatch = () => {
    if (token !== openToken || !pendingAnchor) return;
    const target = getMenuWindow();
    if (target) target.webContents.send('menu-show');
  };

  if (win.webContents.isLoading()) win.webContents.once('did-finish-load', dispatch);
  else dispatch();

  // 兜底：渲染行程萬一沒回報尺寸，也要按上次的尺寸把選單顯示出來
  setTimeout(() => {
    if (token !== openToken || !pendingAnchor) return;
    applyMenuSize(contentSize);
  }, 250);

  return { success: true };
}

/**
 * 選單渲染行程回報內容尺寸 → 調整視窗大小、貼到錨點並顯示
 * @param {{width:number,height:number}} size
 */
function applyMenuSize(size) {
  const width = Number(size && size.width);
  const height = Number(size && size.height);
  if (Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0) {
    contentSize = { width: Math.round(width), height: Math.round(height) };
  }

  const win = getMenuWindow();
  if (!win || !pendingAnchor) return;

  const anchor = pendingAnchor;
  const display = screen.getDisplayNearestPoint({ x: anchor.x, y: anchor.y });
  win.setBounds(computeMenuBounds({ anchor, size: contentSize, workArea: display.workArea }));

  if (!win.isVisible()) {
    win.show();
    win.focus();
  }
}

/** 收起選單（點擊別處 / 選中選單項 / 寵物隱藏時呼叫，可重複呼叫） */
function hideMenuWindow() {
  pendingAnchor = null;
  openToken += 1;
  const win = getMenuWindow();
  if (win && win.isVisible()) win.hide();
}

/**
 * 選單渲染行程選中了某一項 → 收起選單並轉交桌寵執行
 * （動作語義只在 pet.js 裡實現一份，避免兩處邏輯不一致）
 * @param {{action?: string, pluginId?: string, command?: string}} payload
 */
function sendMenuSelection(payload) {
  hideMenuWindow();
  const pet = getPetWindow();
  if (!pet || pet.isDestroyed()) return;
  pet.webContents.send('pet-menu-action', payload && typeof payload === 'object' ? payload : {});
}

module.exports = {
  createMenuWindow,
  getMenuWindow,
  openMenuWindow,
  hideMenuWindow,
  applyMenuSize,
  sendMenuSelection,
  computeMenuBounds,
  MAX_WIDTH
};
