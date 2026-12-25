/**
 * 桌寵視窗預載入腳本
 * 安全地暴露主行程 API 到渲染行程
 */

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('petAPI', {
  // 取得配置
  getAnimationConfig: () => ipcRenderer.invoke('get-animation-config'),
  getAvailableAnimations: () => ipcRenderer.invoke('get-available-animations'),
  getPetConfig: () => ipcRenderer.invoke('get-pet-config'),
  getBalanceConfig: () => ipcRenderer.invoke('get-balance-config'),
  getAppPath: () => ipcRenderer.invoke('get-app-path'),

  // API 餘額
  getApiBalance: () => ipcRenderer.invoke('get-api-balance'),

  // 氣泡（由獨立的氣泡視窗顯示）
  showBubble: (payload) => ipcRenderer.invoke('pet-show-bubble', payload),

  // 回報目前動畫的原始解析度（桌寵大小的上限）
  reportVideoSize: (size) => ipcRenderer.send('pet-video-size', size),

  // 視窗操作
  moveWindow: (payload) => ipcRenderer.send('move-pet-window', payload),
  openSettings: () => ipcRenderer.invoke('open-settings-window'),
  hidePet: () => ipcRenderer.invoke('hide-pet'),
  quitApp: () => ipcRenderer.invoke('quit-app'),

  // 右鍵選單：請求在滑鼠位置展開獨立選單視窗
  openPetMenu: (position) => ipcRenderer.invoke('open-pet-menu', position),
  // 選單選中某一項後由主行程回傳（本體動作 / 外掛命令）
  onMenuAction: (callback) => {
    ipcRenderer.on('pet-menu-action', (event, payload) => callback(payload));
  },

  // ====== 外掛擴充點 ======
  // 觸發外掛命令（例如開啟外掛的視窗）
  runPluginCommand: (pluginId, command, payload) =>
    ipcRenderer.invoke('plugins:run-command', pluginId, command, payload),

  // 監聽：動畫配置變更（設定頁面儲存後即時生效）
  onReloadAnimations: (callback) => {
    ipcRenderer.on('reload-animations', (event, config) => callback(config));
  },
  // 監聽：寵物配置變更
  onConfigChanged: (callback) => {
    ipcRenderer.on('config-changed', (event, config) => callback(config));
  },
  // 監聽：餘額配置變更
  onBalanceConfigChanged: (callback) => {
    ipcRenderer.on('balance-config-changed', (event, config) => callback(config));
  },
  // 監聽：手動觸發餘額展示（系統匣選單）
  onShowBalance: (callback) => {
    ipcRenderer.on('show-balance', () => callback());
  },
  // 監聽：視窗移動
  onWindowMoved: (callback) => {
    ipcRenderer.on('window-moved', (event, pos) => callback(pos));
  },
  // 監聽：主題變化
  onThemeChanged: (callback) => {
    ipcRenderer.on('theme-changed', (event, theme) => callback(theme));
  }
});
