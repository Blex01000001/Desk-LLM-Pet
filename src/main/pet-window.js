/**
 * 桌寵視窗管理
 * 透明、無邊框、置頂、所有桌面顯示
 *
 * 視窗尺寸 = 300 * 寵物大小(scale) * 視窗裁剪(crop)
 * 動畫本身按 300 * scale 渲染，視窗只裁剪掉周圍背景，所以裁剪越小視窗越小、寵物大小不變
 * 動畫最大只放到素材的原始解析度（按螢幕實際像素計算），不會被放大到模糊
 */

const { BrowserWindow, screen } = require('electron');
const path = require('path');
const { keepOnTop } = require('./window-level');
const { getWindowPosition, saveWindowPosition, getPetConfig } = require('../shared/store');

/** scale = 1 時動畫的長邊（邏輯像素） */
const BASE_SIZE = 300;

let petWindow = null;

/** 目前動畫素材的原始解析度（由桌寵頁面回報）；還沒載入影片時為 null */
let videoSize = null;

/** 寵物幾何變化（移動 / 縮放 / 顯示隱藏）時的回呼，用於同步氣泡位置 */
let geometryListener = null;

function setPetGeometryListener(fn) { geometryListener = fn; }
function notifyGeometryChange() {
  if (typeof geometryListener === 'function') {
    try { geometryListener(); } catch (e) { /* 忽略 */ }
  }
}

/**
 * 桌寵大小的上限；還不知道素材解析度時返回 null（不限制）
 * 以視窗左上角判斷所在螢幕：視窗從左上角縮放，跨螢幕拖曳時才不會來回跳動
 */
function getPetSizeLimit() {
  if (!videoSize) return null;
  const [x, y] = petWindow ? petWindow.getPosition() : [0, 0];
  const { scaleFactor } = screen.getDisplayNearestPoint({ x, y });
  return {
    ...videoSize,
    maxScale: Math.max(videoSize.width, videoSize.height) / (scaleFactor || 1) / BASE_SIZE
  };
}

/** 桌寵頁面回報目前動畫的原始解析度，超過上限的桌寵會立刻縮回來 */
function setPetVideoSize(size) {
  const width = Math.round(Number(size && size.width));
  const height = Math.round(Number(size && size.height));
  if (!(width > 0 && height > 0)) return;
  if (videoSize && videoSize.width === width && videoSize.height === height) return;
  videoSize = { width, height };
  const { scale, crop } = getPetConfig();
  setPetSize(scale, crop);
}

/** 根據配置計算視窗邊長 */
function calcWindowSize(petConfig) {
  const limit = getPetSizeLimit();
  const scale = Math.min(Number(petConfig.scale) || 1, limit ? limit.maxScale : Infinity);
  const crop = Number(petConfig.crop);
  const safeCrop = Number.isFinite(crop) ? Math.min(1, Math.max(0.25, crop)) : 0.55;
  return Math.max(80, Math.round(BASE_SIZE * scale * safeCrop));
}

async function createPetWindow(isDev = false) {
  const savedPosition = getWindowPosition();
  const primaryDisplay = screen.getPrimaryDisplay();
  const { width: screenWidth, height: screenHeight } = primaryDisplay.workArea;
  const petConfig = getPetConfig();
  const windowSize = calcWindowSize(petConfig);

  const defaultX = savedPosition?.petX ?? screenWidth - windowSize - 40;
  const defaultY = savedPosition?.petY ?? screenHeight - windowSize - 40;

  petWindow = new BrowserWindow({
    width: windowSize,
    height: windowSize,
    x: defaultX,
    y: defaultY,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    hasShadow: false,
    // 視窗在背景（未啟用）時也接受第一次滑鼠/拖曳操作
    acceptFirstMouse: true,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'pet-preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  await petWindow.loadFile(path.join(__dirname, '..', 'renderer', 'pet', 'pet.html'));

  keepOnTop(petWindow);
  // 所有桌面可見（放在建立之後呼叫，避免構造參數在 macOS 上的已知怪異行為）
  petWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

  // 啟動時應用儲存的透明度
  const savedOpacity = Number(petConfig.opacity);
  if (!isNaN(savedOpacity) && savedOpacity > 0) {
    petWindow.setOpacity(savedOpacity);
  }

  // 開發模式不再自動開啟開發者工具（那個視窗會去 Google 的 devtools 前端地址載入頁面）
  if (isDev) {
    console.log('🛠  開發模式：如需除錯按 ⌥⌘I，或使用 npm run dev:tools');
  }
  if (process.argv.includes('--devtools')) {
    petWindow.webContents.openDevTools({ mode: 'detach' });
  }

  // 安全網：任何情況下都不允許桌寵視窗跳轉（例如把檔案拖進來時瀏覽器預設的導航行為）
  const petPagePath = path.join(__dirname, '..', 'renderer', 'pet', 'pet.html');
  const petPageUrl = require('url').pathToFileURL(petPagePath).href;
  petWindow.webContents.on('will-navigate', (event, url) => {
    if (url !== petPageUrl) {
      event.preventDefault();
      console.warn('⚠️ 已阻止桌寵視窗跳轉到:', url);
    }
  });

  petWindow.on('moved', () => {
    if (petWindow) {
      const [x, y] = petWindow.getPosition();
      saveWindowPosition(x, y);
    }
    notifyGeometryChange();
  });

  petWindow.on('show', notifyGeometryChange);
  petWindow.on('hide', notifyGeometryChange);
  petWindow.on('closed', () => { petWindow = null; notifyGeometryChange(); });

  return petWindow;
}

function getPetWindow() { return petWindow; }

function togglePetWindow() {
  if (!petWindow) return;
  if (petWindow.isVisible()) petWindow.hide();
  else petWindow.show();
}

/** 縮放後的新座標：原本完整在工作區內的桌寵，放大後也不會超出工作區 */
function keepInside(start, oldSize, nextStart, nextSize, areaStart, areaSize) {
  const wasInside = start >= areaStart && start + oldSize <= areaStart + areaSize;
  if (!wasInside) return nextStart;
  return Math.max(areaStart, Math.min(nextStart, areaStart + areaSize - nextSize));
}

/**
 * 應用寵物大小 / 視窗裁剪：改變視窗邊長，底部中央（桌寵站的位置）保持不動
 */
function setPetSize(scale, crop) {
  if (!petWindow) return;
  const size = calcWindowSize({ scale, crop });
  const old = petWindow.getBounds();
  if (old.width === size && old.height === size) return;
  const { workArea } = screen.getDisplayMatching(old);
  const x = keepInside(old.x, old.width, Math.round(old.x + (old.width - size) / 2), size, workArea.x, workArea.width);
  const y = keepInside(old.y, old.height, old.y + old.height - size, size, workArea.y, workArea.height);
  petWindow.setBounds({ x, y, width: size, height: size });
  saveWindowPosition(x, y);
  notifyGeometryChange();
}

function setPetOpacity(opacity) {
  if (!petWindow) return;
  petWindow.setOpacity(Number(opacity) || 1);
}

module.exports = {
  createPetWindow, getPetWindow, togglePetWindow,
  setPetSize, setPetOpacity, calcWindowSize, getPetSizeLimit, setPetVideoSize,
  setPetGeometryListener, notifyGeometryChange
};
