/**
 * 設定視窗預載入腳本
 * 安全地暴露主行程 API 到渲染行程
 */

const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('settingsAPI', {
  // 取得所有配置
  getAllConfig: () => ipcRenderer.invoke('get-all-config'),
  // 取得 / 更新 API 配置（僅用於餘額查詢）
  getLLMConfig: () => ipcRenderer.invoke('get-llm-config'),
  setLLMConfig: (config) => ipcRenderer.invoke('set-llm-config', config),
  // 查詢 API 餘額（同時用於測試 API Key 是否可用）
  getApiBalance: () => ipcRenderer.invoke('get-api-balance'),
  // 取得 / 更新余額氣泡配置
  getBalanceConfig: () => ipcRenderer.invoke('get-balance-config'),
  setBalanceConfig: (config) => ipcRenderer.invoke('set-balance-config', config),
  // 氣泡視窗的大小 / 位置
  getBubbleConfig: () => ipcRenderer.invoke('get-bubble-config'),
  setBubbleConfig: (config) => ipcRenderer.invoke('set-bubble-config', config),
  // 預覽氣泡
  previewBubble: () => ipcRenderer.invoke('preview-bubble'),
  // 預覽雙擊自訂語句
  previewPhrase: (text) => ipcRenderer.invoke('preview-phrase', { text }),
  // 取得動畫配置
  getAnimationConfig: () => ipcRenderer.invoke('get-animation-config'),
  // 更新動畫配置
  setAnimationConfig: (config) => ipcRenderer.invoke('set-animation-config', config),
  // 取得可用動畫列表
  getAvailableAnimations: () => ipcRenderer.invoke('get-available-animations'),
  // 取得寵物設定
  getPetConfig: () => ipcRenderer.invoke('get-pet-config'),
  // 更新寵物設定
  setPetConfig: (config) => ipcRenderer.invoke('set-pet-config', config),
  // 桌寵大小的上限（{ width, height, maxScale }，素材還沒載入時為 null）
  getPetSizeLimit: () => ipcRenderer.invoke('get-pet-size-limit'),
  // 選擇動畫檔案
  selectAnimationFile: () => ipcRenderer.invoke('select-animation-file'),
  // 取得應用路徑
  getAppPath: () => ipcRenderer.invoke('get-app-path'),

  // 視窗控制
  closeWindow: () => ipcRenderer.invoke('close-settings-window'),

  // 開啟外部連結
  openExternal: (url) => ipcRenderer.invoke('open-external', url),

  // ====== 外掛擴充點 ======
  // 已載入的外掛列表（含內建/已安裝/手動放入、狀態、錯誤資訊）
  getPlugins: () => ipcRenderer.invoke('plugins:list'),
  // 外掛目錄 / 資料目錄
  getPluginPaths: () => ipcRenderer.invoke('plugins:get-paths'),
  // 選擇外掛包（只負責開啟檔案對話方塊，不安裝）
  pickPluginPackage: () => ipcRenderer.invoke('plugins:pick-package'),
  // 取得拖入檔案的本機路徑（Electron 32 起移除了 File.path）
  getPathForFile: (file) => webUtils.getPathForFile(file),
  // 預覽外掛包（唯讀校驗）
  inspectPluginPackage: (filePath) => ipcRenderer.invoke('plugins:inspect-package', filePath),
  // 安裝外掛包
  installPluginPackage: (filePath, options) => ipcRenderer.invoke('plugins:install-package', filePath, options),
  // 解除安裝外掛（options.deleteData 控制是否同時刪除 plugin-data）
  uninstallPlugin: (pluginId, options) => ipcRenderer.invoke('plugins:uninstall', pluginId, options),
  // 啟用 / 停用外掛
  setPluginEnabled: (pluginId, enabled) => ipcRenderer.invoke('plugins:set-enabled', pluginId, enabled),
  // 重新掃描外掛目錄並熱重載
  reloadPlugins: () => ipcRenderer.invoke('plugins:reload'),
  // 開啟外掛目錄 / 某個外掛的目錄
  openPluginsDir: () => ipcRenderer.invoke('plugins:open-dir'),
  openPluginDir: (pluginId) => ipcRenderer.invoke('plugins:open-plugin-dir', pluginId),
  // 監聽：外掛載入狀態變化（安裝/解除安裝/重新載入後重新整理列表與設定面板）
  onPluginsChanged: (callback) => {
    ipcRenderer.on('plugins:changed', (event, payload) => callback(payload));
  },
  // 外掛宣告的設定面板（title / fields / actions）
  getPluginSettingsSections: () => ipcRenderer.invoke('plugins:get-settings-sections'),
  // 讀取 / 儲存某個外掛的設定
  getPluginSettings: (pluginId) => ipcRenderer.invoke('plugins:get-settings', pluginId),
  setPluginSettings: (pluginId, values) => ipcRenderer.invoke('plugins:set-settings', pluginId, values),
  // 觸發外掛設定頁上的動作按鈕（例如「測試連線」）
  runPluginSettingsAction: (pluginId, actionId, values) =>
    ipcRenderer.invoke('plugins:run-settings-action', pluginId, actionId, values)
});
