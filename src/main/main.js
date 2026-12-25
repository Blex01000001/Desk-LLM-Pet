/**
 * Electron 主行程入口
 * 管理應用生命週期、視窗建立和 IPC 通訊
 * 外掛（src/plugins）透過外掛宿主按需載入，載入失敗不影響本體
 */

const electron = require('electron');
const { app, BrowserWindow, ipcMain, nativeTheme, nativeImage } = electron;
const path = require('path');
const {
  createPetWindow, getPetWindow, setPetGeometryListener
} = require('./pet-window');
const { createSettingsWindow, getSettingsWindow } = require('./settings-window');
const { createBubbleWindow, positionBubble, hideBubble } = require('./bubble-window');
const { createMenuWindow, hideMenuWindow } = require('./menu-window');
const { createTray, refreshTrayMenu } = require('./tray');
const { registerIpcHandlers } = require('./ipc-handlers');
const { getLLMConfig } = require('../shared/store');

// 外掛宿主按需載入：即使 src/plugins 缺失或損壞，本體也能照常啟動
let pluginManager = null;
try {
  pluginManager = require('../plugins/plugin-manager');
} catch (e) {
  console.warn('⚠️ 外掛系統載入失敗（本體功能不受影響）:', e.message);
}

// 開發模式標記
const isDev = process.argv.includes('--dev');
// 程式碼目錄與啟動參數，方便確認「跑的是哪份程式碼」
const CODE_ROOT = path.join(__dirname, '..', '..');

// 設定應用名稱（開發模式下 Dock/工作列顯示的名稱）
app.setName('DeskLLMPet');

// macOS: 修復 secure coding 警告
if (process.platform === 'darwin') {
  app.setAboutPanelOptions({
    applicationName: 'DeskLLMPet',
    applicationVersion: app.getVersion(),
    credits: '基於 Electron 構建的桌面寵物應用'
  });
}

// 禁止應用多開
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    // 使用者嘗試開啟第二個實例時，聚焦已有視窗
    console.warn('');
    console.warn('⚠️  已經有一個 DeskLLMPet 在執行，本次啟動被單一實例鎖攔截並已退出。');
    console.warn('    如果你剛改了程式碼，請先在系統匣選單點「退出」關掉舊實例，再重新啟動，');
    console.warn('    否則跑的還是舊程式碼，改動不會生效。');
    console.warn('');
    const petWin = getPetWindow();
    if (petWin) {
      petWin.show();
      petWin.focus();
    }
  });
}

/**
 * 應用初始化
 */
async function initApp() {
  console.log(`🚀 DeskLLMPet 啟動 v${app.getVersion()} | 程式碼目錄: ${CODE_ROOT} | 參數: ${process.argv.slice(1).join(' ') || '(無)'}`);

  // 註冊所有 IPC 處理器
  registerIpcHandlers();

  // 載入外掛（貢獻桌寵/系統匣選單、設定頁、獨立 IPC 與視窗）
  // 任何外掛出錯都只跳過該外掛，不影響本體
  await loadPlugins();

  // 建立桌寵視窗
  await createPetWindow(isDev);

  // 氣泡視窗（隱藏，用到時才顯示）
  createBubbleWindow();

  // 右鍵選單視窗（隱藏，用到時才顯示；獨立視窗才能按選單內容自適應大小）
  createMenuWindow();

  // 桌寵移動 / 縮放 / 顯隱時，氣泡跟著走，選單先收起來
  setPetGeometryListener(() => {
    hideMenuWindow();
    const petWin = getPetWindow();
    if (!petWin || petWin.isDestroyed() || !petWin.isVisible()) {
      hideBubble();
      return;
    }
    positionBubble();
  });

  // 建立系統匣（Windows 和 macOS 都可用）
  createTray();

  // macOS: 設定 Dock 圖示並確保可見
  if (process.platform === 'darwin') {
    // 設定 Dock 圖示（開發模式用 PNG，打包後用 icns）
    const iconPath = path.join(__dirname, '..', '..', 'assets', 'icon.png');
    try {
      const dockIcon = nativeImage.createFromPath(iconPath);
      if (!dockIcon.isEmpty()) {
        app.dock?.setIcon(dockIcon);
      }
    } catch (e) {
      // 圖示檔案不存在時靜默忽略，使用預設圖示
    }
    app.dock?.show();
  }

  // 監聽主題變化
  nativeTheme.on('updated', () => {
    const petWin = getPetWindow();
    if (petWin) {
      petWin.webContents.send('theme-changed', nativeTheme.shouldUseDarkColors ? 'dark' : 'light');
    }
  });
}

// 應用就緒
app.whenReady().then(initApp);

/**
 * 載入外掛系統
 * 外掛宿主只拿到「顯式注入」的能力：Electron 物件 + 兩個唯讀宿主服務，
 * 因此外掛無法反向修改本體的內部狀態，本體也不依賴任何具體外掛
 */
async function loadPlugins() {
  if (!pluginManager) return;
  try {
    const host = pluginManager.initPluginHost({
      electron,
      logger: console,
      hostServices: {
        // 唯讀共享配置：外掛預設時可回退使用本體的 API 配置
        getSharedLLMConfig: () => getLLMConfig(),
        // 開啟本體的設定視窗
        openSettings: () => { createSettingsWindow(); return true; }
      },
      // 安裝/解除安裝/啟用外掛後重新整理 Windows 系統匣選單（macOS 每次右鍵都會重建）
      onPluginsChanged: () => {
        try { refreshTrayMenu(); } catch (e) { /* 系統匣不可用時忽略 */ }
      }
    });
    const reports = await host.loadAll();
    const active = reports.filter((r) => r.status === 'active').length;
    const failed = reports.filter((r) => r.status === 'error').length;
    console.log(`🧩 外掛系統就緒：${active} 個已載入${failed ? `，${failed} 個失敗` : ''}`);
  } catch (e) {
    console.error('⚠️ 外掛系統初始化失敗（本體功能不受影響）:', e.message);
  }
}

// 所有視窗關閉時（macOS 不退出）
app.on('window-all-closed', () => {
  // macOS 下保持應用在 Dock 中執行
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

// macOS 啟用應用時（點擊 Dock 圖示）
app.on('activate', () => {
  const petWin = getPetWindow();
  if (petWin) {
    petWin.show();
  } else {
    createPetWindow(isDev);
  }
});

// 應用退出前清理
app.on('before-quit', () => {
  hideMenuWindow();
  const host = pluginManager && typeof pluginManager.getPluginHost === 'function'
    ? pluginManager.getPluginHost()
    : null;
  if (!host) return;
  // 解除安裝外掛：註銷其 IPC 通道、關閉其視窗
  Promise.resolve()
    .then(() => host.deactivateAll())
    .catch(() => { /* 退出流程中不阻塞 */ });
});