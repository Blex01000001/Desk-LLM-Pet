/**
 * 對話視窗管理（外掛私有）
 * 視窗透過宿主 ctx.createWindow 建立：宿主統一注入 preload、上下文隔離與導航兜底
 */

const path = require('path');

const isMac = process.platform === 'darwin';

/** 單例視窗引用 */
let chatWindow = null;

/**
 * 建立 / 聚焦對話視窗
 * @param {Object} ctx 外掛上下文
 * @returns {Object} BrowserWindow
 */
function createChatWindow(ctx) {
  if (chatWindow && !chatWindow.isDestroyed()) {
    chatWindow.show();
    chatWindow.focus();
    return chatWindow;
  }

  const windowOptions = {
    width: 880,
    height: 640,
    minWidth: 520,
    minHeight: 420,
    title: 'DeskLLMPet - AI 對話',
    backgroundColor: '#1a1a2e',
    skipTaskbar: false,
    resizable: true,
    show: false
  };

  if (isMac) {
    // macOS：保留原生紅綠燈，標題欄內嵌
    windowOptions.titleBarStyle = 'hiddenInset';
    windowOptions.trafficLightPosition = { x: 12, y: 12 };
    windowOptions.vibrancy = 'under-window';
    windowOptions.visualEffectState = 'active';
  } else {
    // Windows / Linux：完全自訂標題欄
    windowOptions.frame = false;
    windowOptions.titleBarStyle = 'hidden';
  }

  const win = ctx.createWindow(windowOptions);
  win.loadFile(path.join(ctx.dir, 'renderer', 'chat.html'));

  win.once('ready-to-show', () => {
    if (!win.isDestroyed()) win.show();
  });
  win.on('closed', () => {
    if (chatWindow === win) chatWindow = null;
  });

  chatWindow = win;
  return win;
}

/** 當前視窗（可能為 null） */
function getChatWindow() {
  if (chatWindow && chatWindow.isDestroyed()) chatWindow = null;
  return chatWindow;
}

module.exports = { createChatWindow, getChatWindow };
