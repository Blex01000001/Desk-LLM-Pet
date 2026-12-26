/**
 * 右鍵選單視窗預載入腳本
 * 安全地暴露主行程 API 到渲染行程
 */

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('menuAPI', {
  // 主行程通知：選單要展開了（此時才渲染選單項，保證顯示的是最新內容）
  onShow: (callback) => {
    ipcRenderer.on('menu-show', () => callback());
  },
  // 渲染完成後把選單內容尺寸報給主行程，由主行程調整視窗大小與位置
  reportSize: (size) => ipcRenderer.send('menu-size', size),
  // 選中某項（本體動作或外掛命令）後交給主行程 → 桌寵執行
  select: (payload) => ipcRenderer.send('menu-select', payload),
  // 請求收起選單（Esc / 空白處點擊）
  close: () => ipcRenderer.send('menu-close'),
  // 「切換角色」
  getCharacters: () => ipcRenderer.invoke('get-characters'),
  setCharacter: (id) => ipcRenderer.invoke('set-character', id),
  importCharacter: () => ipcRenderer.invoke('import-character'),
  // 「選擇動作」用的目前角色全部動畫（不受設定頁的隨機播放勾選影響）
  getAvailableAnimations: () => ipcRenderer.invoke('get-available-animations'),

  // 外掛貢獻的桌寵右鍵選單項（外掛系統不可用時返回空陣列）
  getPluginMenuItems: () => ipcRenderer.invoke('plugins:get-pet-menu')
});
