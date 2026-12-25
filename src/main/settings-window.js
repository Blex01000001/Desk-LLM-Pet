/**
 * 視覺化設定視窗管理
 * 提供 LLM API、動畫素材、寵物行為的視覺化配置
 * 根據平台自動選擇標題欄樣式
 */

const { BrowserWindow } = require('electron');
const path = require('path');

let settingsWindow = null;

/** 當前平台 */
const isMac = process.platform === 'darwin';

/**
 * 建立設定視窗
 */
function createSettingsWindow() {
  // 如果已存在，則聚焦
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.show();
    settingsWindow.focus();
    return settingsWindow;
  }

  const windowOpts = {
    width: 700,
    height: 650,
    minWidth: 600,
    minHeight: 500,
    title: 'DeskLLMPet - 設定',
    backgroundColor: '#1a1a2e',
    skipTaskbar: false,
    resizable: true,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'settings-preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  };

  if (isMac) {
    // macOS: 使用 hiddenInset 標題欄，紅綠燈自動浮在左上角
    windowOpts.titleBarStyle = 'hiddenInset';
    windowOpts.frame = true;
    windowOpts.vibrancy = 'under-window';
    windowOpts.visualEffectState = 'active';
    windowOpts.trafficLightPosition = { x: 12, y: 12 };
  } else {
    // Windows: 完全自訂標題欄
    windowOpts.frame = false;
    windowOpts.titleBarStyle = 'hidden';
  }

  settingsWindow = new BrowserWindow(windowOpts);

  // 載入設定頁面
  const settingsHtmlPath = path.join(__dirname, '..', 'renderer', 'settings', 'settings.html');
  settingsWindow.loadFile(settingsHtmlPath);

  // 傳遞平台資訊
  settingsWindow.webContents.on('did-finish-load', () => {
    settingsWindow.webContents.send('platform-info', { isMac });
  });

  // 視窗關閉時釋放引用
  settingsWindow.on('closed', () => {
    settingsWindow = null;
  });

  return settingsWindow;
}

/**
 * 取得設定視窗實例
 */
function getSettingsWindow() {
  return settingsWindow;
}

module.exports = {
  createSettingsWindow,
  getSettingsWindow
};