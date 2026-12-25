/**
 * 氣泡懸浮視窗
 *
 * 為什麼單獨開一個視窗：
 *   寵物視窗會按「視窗裁剪」收緊到只剩動畫主體，視窗很小；
 *   氣泡放在寵物視窗裡就會又小又擋住寵物。
 *   所以氣泡用獨立的透明置頂視窗，可以任意大小、任意位置，並且滑鼠完全穿透。
 */

const { BrowserWindow, screen } = require('electron');
const path = require('path');
const { getBubbleConfig } = require('../shared/store');
const { getPetWindow } = require('./pet-window');

let bubbleWindow = null;
/** 氣泡內容尺寸（由氣泡渲染行程測量後回傳） */
let contentSize = { width: 280, height: 90 };
/** 是否有待顯示的內容（等尺寸回傳後再顯示，避免閃一下） */
let pendingShow = false;

const isMac = process.platform === 'darwin';

/** 建立（或重複使用）氣泡視窗 */
function createBubbleWindow() {
  if (bubbleWindow && !bubbleWindow.isDestroyed()) return bubbleWindow;

  bubbleWindow = new BrowserWindow({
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
    // 不搶焦點：氣泡是純展示，絕不能打斷使用者正在做的事
    focusable: false,
    skipTaskbar: true,
    hasShadow: false,
    acceptFirstMouse: true,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'bubble-preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  bubbleWindow.setAlwaysOnTop(true, isMac ? 'screen-saver' : 'floating');
  bubbleWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  // 完全滑鼠穿透，氣泡永遠不會擋住點擊 / 拖曳寵物
  bubbleWindow.setIgnoreMouseEvents(true);

  bubbleWindow.loadFile(path.join(__dirname, '..', 'renderer', 'bubble', 'bubble.html'));

  bubbleWindow.on('closed', () => { bubbleWindow = null; });

  return bubbleWindow;
}

function getBubbleWindow() {
  return bubbleWindow && !bubbleWindow.isDestroyed() ? bubbleWindow : null;
}

/**
 * 把氣泡視窗擺到寵物正上方（可按設定偏移），並限制在螢幕內
 */
function positionBubble() {
  const win = getBubbleWindow();
  const pet = getPetWindow();
  if (!win || !pet || pet.isDestroyed()) return;

  const cfg = getBubbleConfig();
  const [petX, petY] = pet.getPosition();
  const [petW, petH] = pet.getSize();
  const { width: bw, height: bh } = contentSize;

  const display = screen.getDisplayNearestPoint({ x: petX, y: petY });
  const area = display.workArea;

  // 預設：氣泡底邊貼著寵物頂邊，水平置中對齊寵物
  let x = Math.round(petX + petW / 2 - bw / 2 + (Number(cfg.offsetX) || 0));
  let y = Math.round(petY - bh + (Number(cfg.offsetY) || 0));

  // 上方放不下就貼著寵物頂部（而不是跑出螢幕）
  if (y < area.y + 4) y = Math.max(area.y + 4, petY + 4);

  x = Math.min(Math.max(x, area.x + 4), area.x + area.width - bw - 4);
  y = Math.min(Math.max(y, area.y + 4), area.y + area.height - bh - 4);

  win.setBounds({ x, y, width: bw, height: bh });
}

/**
 * 顯示氣泡
 * @param {Object} payload { kind: 'text'|'balance', text, data, duration }
 */
function showBubble(payload) {
  // 寵物被隱藏時不彈氣泡（例如系統匣裡點了「隱藏桌寵」）
  const pet = getPetWindow();
  if (!pet || pet.isDestroyed() || !pet.isVisible()) {
    return { success: false, reason: 'pet-hidden' };
  }

  const win = createBubbleWindow();
  const cfg = getBubbleConfig();
  const message = {
    kind: payload.kind || 'text',
    text: payload.text || '',
    data: payload.data || null,
    duration: Number(payload.duration) || 2500,
    scale: Number(cfg.scale) || 1
  };

  const dispatch = () => {
    if (!win || win.isDestroyed()) return;
    pendingShow = true;
    win.webContents.send('bubble-show', message);
    // 兜底：渲染行程萬一沒回報尺寸，也要把氣泡顯示出來
    setTimeout(() => {
      if (pendingShow) {
        pendingShow = false;
        if (getBubbleWindow()) {
          positionBubble();
          getBubbleWindow().showInactive();
        }
      }
    }, 200);
  };

  if (win.webContents.isLoading()) {
    win.webContents.once('did-finish-load', dispatch);
  } else {
    dispatch();
  }
  return { success: true };
}

/** 隱藏氣泡 */
function hideBubble() {
  pendingShow = false;
  const win = getBubbleWindow();
  if (win && win.isVisible()) win.hide();
}

/**
 * 氣泡渲染行程回報內容尺寸 → 調整視窗大小並重新定位
 * @param {{width:number,height:number}} size
 */
function applyBubbleSize(size) {
  const width = Math.min(460, Math.max(80, Math.round(Number(size && size.width) || 0)));
  const height = Math.min(340, Math.max(40, Math.round(Number(size && size.height) || 0)));
  contentSize = { width, height };

  const win = getBubbleWindow();
  if (!win) return;
  win.setSize(width, height);
  positionBubble();

  if (pendingShow) {
    pendingShow = false;
    win.showInactive();
  }
}

module.exports = {
  createBubbleWindow,
  getBubbleWindow,
  showBubble,
  hideBubble,
  positionBubble,
  applyBubbleSize
};
