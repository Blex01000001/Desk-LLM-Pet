/**
 * IPC 通訊處理
 * 處理渲染行程與主行程之間的通訊
 */

const { ipcMain, dialog, app, BrowserWindow, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const {
  getLLMConfig, setLLMConfig,
  getBalanceConfig, setBalanceConfig,
  getAnimationConfig, setAnimationConfig,
  getPetConfig, setPetConfig,
  getBubbleConfig, setBubbleConfig,
  normalizeCustomPhrases, MAX_PHRASE_LENGTH,
  getAllConfig
} = require('../shared/store');
const { fetchBalance, formatBalanceText } = require('../shared/deepseek-api');
const { createSettingsWindow } = require('./settings-window');
const {
  togglePetWindow, setPetSize, setPetOpacity,
  getPetWindow, notifyGeometryChange, calcWindowSize, getPetSizeLimit, setPetVideoSize
} = require('./pet-window');
const { showBubble, hideBubble, applyBubbleSize, createBubbleWindow } = require('./bubble-window');
const {
  openMenuWindow, hideMenuWindow, applyMenuSize, sendMenuSelection
} = require('./menu-window');

/**
 * 向桌寵視窗傳送訊息（安全檢查）
 */
function sendToPet(channel, data) {
  const win = getPetWindow();
  if (win && win.webContents && !win.webContents.isDestroyed()) {
    win.webContents.send(channel, data);
  }
}

/**
 * 註冊所有 IPC 處理器
 */
function registerIpcHandlers() {
  // ====== API 配置（僅用於餘額查詢） ======

  ipcMain.handle('get-llm-config', () => getLLMConfig());

  ipcMain.handle('set-llm-config', (event, config) => {
    if (config && typeof config === 'object') {
      const next = {};
      for (const key of ['apiEndpoint', 'balanceEndpoint', 'apiKey']) {
        if (typeof config[key] === 'string') next[key] = config[key].trim();
      }
      setLLMConfig(next);
      // 通知桌寵：API 配置變化後重新整理一次餘額
      sendToPet('balance-config-changed', getBalanceConfig());
    }
    return { success: true };
  });

  // ====== API 餘額 ======

  ipcMain.handle('get-api-balance', async () => {
    try {
      const result = await fetchBalance(getLLMConfig());
      return { success: true, data: result, text: formatBalanceText(result) };
    } catch (e) {
      return { success: false, error: e.message };
    }
  });

  ipcMain.handle('get-balance-config', () => getBalanceConfig());

  ipcMain.handle('set-balance-config', (event, config) => {
    if (config && typeof config === 'object') {
      const next = {};
      if (config.enabled !== undefined) next.enabled = !!config.enabled;
      if (config.intervalMinutes !== undefined) {
        const minutes = Number(config.intervalMinutes);
        // 0 表示只在雙擊時展示；其餘限制在 1 ~ 1440 分鐘之間
        next.intervalMinutes = Number.isFinite(minutes) ? Math.min(1440, Math.max(0, minutes)) : 30;
      }
      // 自訂語句：關閉餘額氣泡後，雙擊桌寵隨機展示其中一句
      if (config.customPhrases !== undefined) {
        next.customPhrases = normalizeCustomPhrases(config.customPhrases);
      }
      setBalanceConfig(next);
      sendToPet('balance-config-changed', getBalanceConfig());
    }
    return { success: true };
  });

  // ====== 動畫配置 ======

  ipcMain.handle('get-animation-config', () => getAnimationConfig());

  // 更新動畫配置時，通知桌寵視窗即時重新載入動畫
  ipcMain.handle('set-animation-config', (event, config) => {
    setAnimationConfig(config);
    // 通知桌寵視窗重新載入動畫
    sendToPet('reload-animations', getAnimationConfig());
    return { success: true };
  });

  ipcMain.handle('get-available-animations', () => scanAnimationFiles());

  // ====== 寵物設定 ======

  ipcMain.handle('get-pet-config', () => getPetConfig());

  ipcMain.handle('set-pet-config', (event, config) => {
    if (config && typeof config === 'object') {
      setPetConfig(config);
      const pet = getPetConfig();
      // 寵物大小 / 視窗裁剪都會改變視窗尺寸
      if (config.scale !== undefined || config.crop !== undefined) {
        setPetSize(pet.scale, pet.crop);
      }
      if (config.opacity !== undefined) setPetOpacity(Number(config.opacity));
      // 通知桌寵配置變更（含裁剪參數）
      sendToPet('config-changed', pet);
    }
    return { success: true };
  });

  // 桌寵大小的上限 = 目前動畫素材的原始解析度
  ipcMain.handle('get-pet-size-limit', () => getPetSizeLimit());
  ipcMain.on('pet-video-size', (event, size) => setPetVideoSize(size));

  // ====== 氣泡（獨立懸浮視窗） ======

  ipcMain.handle('get-bubble-config', () => getBubbleConfig());

  ipcMain.handle('set-bubble-config', (event, config) => {
    if (config && typeof config === 'object') {
      const next = {};
      if (config.scale !== undefined) {
        const scale = Number(config.scale);
        next.scale = Number.isFinite(scale) ? Math.min(2, Math.max(0.5, scale)) : 1;
      }
      if (config.offsetX !== undefined) {
        const x = Number(config.offsetX);
        next.offsetX = Number.isFinite(x) ? Math.min(600, Math.max(-600, Math.round(x))) : 0;
      }
      if (config.offsetY !== undefined) {
        const y = Number(config.offsetY);
        next.offsetY = Number.isFinite(y) ? Math.min(600, Math.max(-600, Math.round(y))) : 0;
      }
      setBubbleConfig(next);
      // 位置變化時立刻把氣泡挪過去（如果正在顯示）
      notifyGeometryChange();
    }
    return { success: true };
  });

  // 桌寵渲染行程請求顯示氣泡
  ipcMain.handle('pet-show-bubble', (event, payload) => showBubble(payload || {}));

  // 預覽氣泡（設定頁使用）
  ipcMain.handle('preview-bubble', () => showBubble({
    kind: 'balance',
    data: {
      isAvailable: true,
      balances: [{ currency: 'CNY', totalBalance: '128.00', grantedBalance: '8.00', toppedUpBalance: '120.00' }]
    },
    duration: 4000
  }));

  // 氣泡渲染行程回報內容尺寸
  ipcMain.on('bubble-size', (event, size) => applyBubbleSize(size));
  // 氣泡展示結束
  ipcMain.on('bubble-hide', () => hideBubble());

  // 預覽雙擊自訂語句（設定頁使用，未儲存也能看效果）
  ipcMain.handle('preview-phrase', (event, payload) => {
    const raw = payload && typeof payload.text === 'string' ? payload.text : '';
    const text = raw.trim().slice(0, MAX_PHRASE_LENGTH);
    if (!text) return { success: false, error: '語句為空' };
    return showBubble({ kind: 'text', text, duration: 3200 });
  });

  // ====== 桌寵右鍵選單（獨立選單視窗） ======
  // 桌寵渲染行程把滑鼠位置（視窗內座標）報上來，這裡換算成螢幕座標後展開選單
  ipcMain.handle('open-pet-menu', (event, payload) => {
    const pet = getPetWindow();
    if (!pet || pet.isDestroyed() || !pet.isVisible()) return { success: false, reason: 'pet-hidden' };
    const [petX, petY] = pet.getPosition();
    const offsetX = Number(payload && payload.x) || 0;
    const offsetY = Number(payload && payload.y) || 0;
    return openMenuWindow({ anchor: { x: petX + offsetX, y: petY + offsetY } });
  });

  // 選單渲染行程回報內容尺寸 → 自適應視窗大小並貼到滑鼠位置
  ipcMain.on('menu-size', (event, size) => applyMenuSize(size));
  // 選中某一項 → 收起選單並轉交桌寵執行（本體動作 / 外掛命令）
  ipcMain.on('menu-select', (event, payload) => sendMenuSelection(payload));
  // 請求收起選單
  ipcMain.on('menu-close', () => hideMenuWindow());

  ipcMain.handle('get-all-config', () => getAllConfig());

  // ====== 視窗操作 ======

  ipcMain.handle('open-settings-window', () => { createSettingsWindow(); return { success: true }; });
  ipcMain.handle('hide-pet', () => { togglePetWindow(); return { success: true }; });

  // 移動桌寵視窗
  ipcMain.on('move-pet-window', (event, payload) => {
    const petWin = getPetWindow();
    if (!petWin) return;
    let deltaX, deltaY;
    if (payload && typeof payload === 'object') {
      deltaX = Math.round(Number(payload.deltaX) || 0);
      deltaY = Math.round(Number(payload.deltaY) || 0);
    }
    if (isNaN(deltaX) || isNaN(deltaY)) return;
    const [x, y] = petWin.getPosition();
    // 固定使用配置尺寸，避免 Windows 非整數 DPI 縮放下 setPosition 的取整誤差累積。
    const size = calcWindowSize(getPetConfig());
    petWin.setBounds({ x: x + deltaX, y: y + deltaY, width: size, height: size });
  });

  ipcMain.handle('quit-app', () => { app.quit(); return { success: true }; });

  // 視窗控制
  ipcMain.handle('close-settings-window', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (win) win.close();
  });

  // 開啟外部連結
  ipcMain.handle('open-external', (event, url) => {
    if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
      shell.openExternal(url);
    }
    return { success: true };
  });

  ipcMain.handle('select-animation-file', async () => {
    return await dialog.showOpenDialog({
      title: '選擇動畫檔案',
      filters: [
        { name: 'WebM 影片', extensions: ['webm'] },
        { name: '所有檔案', extensions: ['*'] }
      ],
      properties: ['openFile', 'multiSelections']
    });
  });

  ipcMain.handle('get-app-path', () => ({
    // 版本號取自 package.json，避免發布時忘記同步介面上的版本
    version: app.getVersion(),
    userData: app.getPath('userData'),
    appData: app.getPath('appData'),
    assets: path.join(__dirname, '..', '..', 'assets', 'animations'),
    projectRoot: path.join(__dirname, '..', '..')
  }));
}

/**
 * 掃描動畫檔案目錄
 */
function scanAnimationFiles() {
  const projectRoot = path.join(__dirname, '..', '..');
  const result = { idle: [], click: [] };

  const scanDirs = [
    { idle: path.join(projectRoot, 'assets', 'animations', 'idle'), click: path.join(projectRoot, 'assets', 'animations', 'click') },
    { idle: path.join(projectRoot, 'assets', 'thumb'), click: null }
  ];

  for (const dirs of scanDirs) {
    if (dirs.idle && fs.existsSync(dirs.idle)) {
      const files = fs.readdirSync(dirs.idle).filter(f => f.endsWith('.webm'));
      for (const f of files) {
        // 關鍵詞比對的是素材檔名（簡體），不要改成繁體
        const isClickReaction = /点击回应|被吓|被鼠标|拖拽|炸毛|害羞|生气|开心跃动|傲娇/i.test(f);
        const category = isClickReaction ? 'click' : 'idle';
        const relativePath = path.relative(projectRoot, path.join(dirs.idle, f));
        result[category].push({ name: f, path: relativePath.replace(/\\/g, '/') });
      }
    }
    if (dirs.click && fs.existsSync(dirs.click)) {
      const files = fs.readdirSync(dirs.click).filter(f => f.endsWith('.webm'));
      for (const f of files) {
        const relativePath = path.relative(projectRoot, path.join(dirs.click, f));
        result.click.push({ name: f, path: relativePath.replace(/\\/g, '/') });
      }
    }
  }

  result.idle = deduplicateByName(result.idle);
  result.click = deduplicateByName(result.click);
  console.log(`📁 掃描動畫: ${result.idle.length} 個閒置, ${result.click.length} 個點擊反應`);
  return result;
}

function deduplicateByName(list) {
  const seen = new Set();
  return list.filter(item => {
    if (seen.has(item.name)) return false;
    seen.add(item.name);
    return true;
  });
}

module.exports = { registerIpcHandlers };
