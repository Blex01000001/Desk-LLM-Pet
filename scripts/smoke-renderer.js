#!/usr/bin/env node
/**
 * 渲染行程冒煙測試（真實 Electron，不帶介面）
 * ============================================================================
 * 用真實的 preload / IPC / 外掛宿主把四個頁面各載入一次，確認：
 *   1. 桌寵頁面：右鍵改為請求獨立選單視窗（頁面內不再有會被裁掉的選單），
 *      雙擊判定與自訂語句狀態都已就緒
 *   2. 右鍵選單頁面：本體選單項 + 外掛選單項都渲染，並按內容回報自適應尺寸
 *   3. 設定頁面能動態渲染外掛設定面板，外掛管理頁可安裝/解除安裝 .dlmpet
 *   4. AI 對話外掛視窗能開啟，preload 橋可用，且「未配置 API Key」能在
 *      「渲染行程 → 主行程 → 渲染行程」整條鏈路上正確回報
 *   5. 外掛安裝後熱重載、設定面板出現；解除安裝後列表與面板同步移除
 *   6. 全程沒有渲染行程報錯（console.error / preload 異常 / 載入失敗）
 *
 * 用法：npm run check:renderer
 * 若所在環境的 Chromium 沙箱不可用，可追加 --no-sandbox
 */

const fs = require('fs');
const path = require('path');
const AdmZip = require('adm-zip');
const { app, BrowserWindow, ipcMain, shell, dialog, screen } = require('electron');

// 把 userData 放到工作區內，避免汙染真實配置；每次執行前清空，保證結果可重現
const SMOKE_USER_DATA = path.join(__dirname, '..', '.smoke-userdata');
fs.rmSync(SMOKE_USER_DATA, { recursive: true, force: true });
app.setPath('userData', SMOKE_USER_DATA);

const ROOT = path.join(__dirname, '..');
const results = [];

/** 生成一個最小夾具外掛包（無視窗、無 IPC，僅用於安裝/解除安裝鏈路測試） */
function createSmokePluginPackage() {
  const fixturesDir = path.join(SMOKE_USER_DATA, 'fixtures');
  fs.mkdirSync(fixturesDir, { recursive: true });
  const packagePath = path.join(fixturesDir, 'smoke-fixture-1.0.0.dlmpet');
  const zip = new AdmZip();
  zip.addFile('plugin.json', Buffer.from(JSON.stringify({
    id: 'smoke-fixture',
    name: '冒煙夾具外掛',
    version: '1.0.0',
    description: '僅用於冒煙測試',
    author: 'smoke',
    apiVersion: 1,
    main: 'main.js',
    contributes: {
      settings: {
        title: '冒煙夾具',
        icon: '🧪',
        fields: [{ key: 'value', label: '值', type: 'text', default: 'x' }]
      }
    }
  })));
  zip.addFile('main.js', Buffer.from('module.exports = { activate() {} };'));
  zip.writeZip(packagePath);
  return packagePath;
}

/** 把磁碟上的檔案拖到設定頁的外掛投放區，返回安裝預覽彈窗的狀態 */
async function dropFileOnPluginZone(win, filePath) {
  const cdp = win.webContents.debugger;
  cdp.attach('1.3');
  try {
    await win.webContents.executeJavaScript(`(() => {
      const input = document.createElement('input');
      input.type = 'file';
      input.id = 'smoke-drop-input';
      document.body.appendChild(input);
    })()`);
    const { root } = await cdp.sendCommand('DOM.getDocument');
    const { nodeId } = await cdp.sendCommand('DOM.querySelector', {
      nodeId: root.nodeId, selector: '#smoke-drop-input'
    });
    await cdp.sendCommand('DOM.setFileInputFiles', { nodeId, files: [filePath] });
  } finally {
    cdp.detach();
  }
  return win.webContents.executeJavaScript(`(async () => {
    const input = document.getElementById('smoke-drop-input');
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(input.files[0]);
    input.remove();
    document.getElementById('plugin-dropzone').dispatchEvent(
      new DragEvent('drop', { dataTransfer, bubbles: true, cancelable: true }));

    const modal = document.getElementById('plugin-modal');
    for (let i = 0; i < 50 && modal.classList.contains('hidden'); i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    const result = {
      modalShown: !modal.classList.contains('hidden'),
      modalText: document.getElementById('plugin-modal-body').textContent
    };
    document.getElementById('plugin-modal-cancel').click();
    return result;
  })()`);
}

function record(name, ok, detail = '') {
  results.push({ name, ok });
  console.log(`${ok ? '✅' : '❌'} ${name}${detail ? `\n     ${detail}` : ''}`);
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

/** 收集頁面錯誤（console.error / preload 異常 / 載入失敗） */
function watchPage(win, label) {
  const errors = [];
  win.webContents.on('console-message', ({ level, message }) => {
    if (level === 'error') errors.push(`${label} console.error: ${message}`);
  });
  win.webContents.on('preload-error', (event, preloadPath, error) => {
    errors.push(`${label} preload 異常 (${path.basename(preloadPath)}): ${error.message}`);
  });
  win.webContents.on('did-fail-load', (event, code, desc, url, isMainFrame) => {
    if (isMainFrame) errors.push(`${label} 載入失敗 ${code} ${desc}: ${url}`);
  });
  win.webContents.on('render-process-gone', (event, details) => {
    errors.push(`${label} 渲染行程退出: ${details.reason}`);
  });
  return errors;
}

/**
 * 等待頁面載入完成
 * 用輪詢而不是事件：外掛視窗是在命令裡同步開始載入的，
 * 事件可能在監聽器掛上之前就已經觸發過
 */
async function waitUntilLoaded(win, label, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (win.isDestroyed()) throw new Error(`${label} 視窗已關閉`);
    if (!win.webContents.isLoading() && win.webContents.getURL()) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`${label} 載入超時`);
}

function createPage(htmlRel, preloadRel, label) {
  const win = new BrowserWindow({
    width: 900,
    height: 700,
    show: false,
    webPreferences: {
      preload: path.join(ROOT, preloadRel),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  const errors = watchPage(win, label);
  return { win, errors, load: () => win.loadFile(path.join(ROOT, htmlRel)) };
}

async function main() {
  const { registerIpcHandlers } = require('../src/main/ipc-handlers');
  const { createPluginManager } = require('../src/plugins/plugin-manager');

  registerIpcHandlers();

  const host = createPluginManager({
    electron: { app, ipcMain, BrowserWindow, shell, dialog },
    logger: console,
    userPluginsDir: path.join(SMOKE_USER_DATA, 'plugins'),
    dataDir: path.join(SMOKE_USER_DATA, 'plugin-data'),
    hostServices: {
      getSharedLLMConfig: () => null,   // 保證「未配置」分支可重現
      openSettings: () => true
    }
  });
  const reports = await host.loadAll();
  record('外掛載入', reports.every((r) => r.status !== 'error'),
    reports.map((r) => `${r.id}:${r.status}`).join(', '));

  const allErrors = [];

  // ---------- 1. 桌寵頁面 ----------
  const pet = createPage('src/renderer/pet/pet.html', 'src/preload/pet-preload.js', '桌寵');
  await pet.load();
  await new Promise((r) => setTimeout(r, 800));   // 等 init() 完成

  const petPage = await pet.win.webContents.executeJavaScript(
    `({
       openPetMenu: typeof window.petAPI.openPetMenu,
       onMenuAction: typeof window.petAPI.onMenuAction,
       inlineMenu: !!document.getElementById('context-menu') || !!document.getElementById('plugin-menu-items'),
       doubleClickReady: !!(window.petState && typeof window.petState.lastClickAt === 'number'),
       phrasesReady: !!(window.petState && Array.isArray(window.petState.balance.customPhrases))
     })`
  ).catch((e) => ({ error: e.message }));

  record('桌寵頁面：右鍵選單改由獨立視窗負責（頁面內不再有會被裁掉的選單）',
    petPage.openPetMenu === 'function' && petPage.onMenuAction === 'function' &&
    petPage.inlineMenu === false && petPage.doubleClickReady === true && petPage.phrasesReady === true,
    JSON.stringify(petPage));

  // 桌寵視窗不存在（或已隱藏）時，右鍵請求必須安全失敗而不是拋異常
  // 換動作時，顯示中的影片必須一直有畫面，直到下一個載入好才換上
  const switching = await pet.win.webContents.executeJavaScript(`(async () => {
    const active = () => document.querySelector('.pet-video.active');
    const wait = async (done) => {
      for (let i = 0; i < 200 && !done(); i += 1) await new Promise((r) => setTimeout(r, 10));
    };
    await wait(() => active().readyState >= 2);
    const before = active();
    let blank = 0;
    playRandomIdle();
    await wait(() => {
      if (active().readyState < 2 || getComputedStyle(active()).opacity !== '1') blank += 1;
      return active() !== before;
    });
    return { switched: active() !== before, blank };
  })()`).catch((e) => ({ error: e.message }));
  record('桌寵頁面：換動作時畫面不中斷', switching.switched === true && switching.blank === 0, JSON.stringify(switching));

  const petMenuOffline = await pet.win.webContents.executeJavaScript(
    `window.petAPI.openPetMenu({ x: 5, y: 5 })`
  ).catch((e) => ({ error: e.message }));
  record('桌寵頁面：沒有桌寵視窗時右鍵請求安全失敗',
    petMenuOffline && petMenuOffline.success === false,
    JSON.stringify(petMenuOffline));

  // ---------- 2. 右鍵選單頁面 ----------
  const menu = createPage('src/renderer/menu/menu.html', 'src/preload/menu-preload.js', '選單');
  let reportedMenuSize = null;
  ipcMain.on('menu-size', (event, size) => { reportedMenuSize = size; });
  await menu.load();
  await new Promise((r) => setTimeout(r, 300));

  // 模擬主行程展開選單（真實路徑：open-pet-menu → menu-show）
  menu.win.webContents.send('menu-show');
  for (let i = 0; i < 30 && !reportedMenuSize; i += 1) await new Promise((r) => setTimeout(r, 100));

  const menuDom = await menu.win.webContents.executeJavaScript(
    `({
       labels: [...document.querySelectorAll('#main-page .menu-item .menu-label')].map((el) => el.textContent.trim()),
       items: document.querySelectorAll('#main-page .menu-item').length,
       separators: document.querySelectorAll('#main-page .menu-separator').length
     })`
  ).catch((e) => ({ error: e.message }));

  record('右鍵選單頁面：本體項 + 外掛項都渲染，並按內容回報自適應尺寸',
    menuDom.items === 7 && menuDom.labels.includes('選擇動作') && menuDom.labels.includes('切換角色') && menuDom.labels.includes('AI 對話') && menuDom.labels.includes('退出') &&
    reportedMenuSize && reportedMenuSize.width > 60 && reportedMenuSize.height > 100,
    `items=${menuDom.items} size=${JSON.stringify(reportedMenuSize)} labels=${JSON.stringify(menuDom.labels)}`);

  // 切換角色：從選單選中後，桌寵改播新角色的動畫，選擇動作也只列新角色的動作
  // 用大肥魚的動畫組一個測試角色；資料夾名與檔名帶空白和中文，順便驗證絕對路徑的編碼
  const fixtureDir = path.join(SMOKE_USER_DATA, 'characters', 'smoke pet');
  const defaultAssets = path.join(ROOT, 'assets', 'animations');
  for (const [type, count] of [['idle', 2], ['click', 1]]) {
    fs.mkdirSync(path.join(fixtureDir, type), { recursive: true });
    fs.readdirSync(path.join(defaultAssets, type)).filter((f) => f.endsWith('.webm')).slice(0, count)
      .forEach((f, i) => fs.copyFileSync(path.join(defaultAssets, type, f), path.join(fixtureDir, type, `動作 ${i}.webm`)));
  }
  fs.writeFileSync(path.join(fixtureDir, 'character.json'), JSON.stringify({ name: '測試角色' }));
  const pickCharacter = async (id) => {
    await menu.win.webContents.executeJavaScript(`(async () => {
      const wait = async (selector) => {
        for (let i = 0; i < 30 && !document.querySelector(selector); i += 1) await new Promise((r) => setTimeout(r, 50));
        return document.querySelector(selector);
      };
      document.getElementById('animation-list').innerHTML = '';
      document.querySelector('[data-page="characters"]').click();
      (await wait('[data-character="${id}"]')).click();
    })()`);
  };
  const petWindowModule = require('../src/main/pet-window');
  const sendToPet = async () => {
    // 冒煙測試沒有真實桌寵視窗，由這裡代為轉發主行程的通知
    const { getAnimationConfig } = require('../src/shared/store');
    pet.win.webContents.send('reload-animations', getAnimationConfig());
    await new Promise((r) => setTimeout(r, 600));
    return pet.win.webContents.executeJavaScript(
      `({ src: decodeURIComponent(document.querySelector('.pet-video.active').src), ready: document.querySelector('.pet-video.active').readyState,
          idle: window.petState.idlePool.length, click: window.petState.clickPool.length, drag: window.petState.dragAnimPath })`);
  };
  let characterState = {};
  try {
    assert(!petWindowModule.getPetWindow(), '冒煙測試不應有真實桌寵視窗');
    await pickCharacter('smoke pet');
    const switched = await sendToPet();
    const actions = await menu.win.webContents.executeJavaScript(`(async () => {
      document.querySelector('[data-page="groups"]').click();
      await new Promise((r) => setTimeout(r, 300));
      return [...document.querySelectorAll('#animation-list [data-animation]')].map((el) => el.textContent.trim());
    })()`);
    await pickCharacter('default');
    const restored = await sendToPet();
    characterState = { switched, actions, restored };
  } catch (e) { characterState = { error: e.message }; }
  record('切換角色：桌寵與選擇動作都換成新角色，且能換回大肥魚',
    !characterState.error && characterState.switched.src.includes('/characters/smoke pet/idle/') &&
    characterState.switched.ready >= 2 && characterState.switched.idle === 2 && characterState.switched.click === 1 &&
    characterState.switched.drag === null && characterState.actions.length === 3 &&
    characterState.restored.src.includes('/assets/animations/idle/') && !!characterState.restored.drag,
    JSON.stringify(characterState));

  // 匯入角色包：從選單按下匯入，換上新角色並用上包裡的拖曳動畫
  let importState = {};
  const originalOpenDialog = dialog.showOpenDialog;
  try {
    const clip = (type, index) => path.join(fixtureDir, type, `動作 ${index}.webm`);
    const zip = new AdmZip();
    zip.addFile('smoke-pack-config.json', Buffer.from(JSON.stringify({
      pets: [{ name: '匯入角色' }], animations: { idle: ['stand'], clicks: ['hop'], drag: ['hang'] }
    })));
    zip.addLocalFile(clip('idle', 0), 'smoke-pack-animation', 'stand.webm');
    zip.addLocalFile(clip('click', 0), 'smoke-pack-animation', 'hop.webm');
    zip.addLocalFile(clip('idle', 1), 'smoke-pack-animation', 'hang.webm');
    const zipPath = path.join(SMOKE_USER_DATA, 'smoke-pack.zip');
    zip.writeZip(zipPath);
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [zipPath] });
    const imported = await menu.win.webContents.executeJavaScript(`(async () => {
      document.querySelector('[data-page="characters"]').click();
      await new Promise((r) => setTimeout(r, 300));
      const button = document.querySelector('[data-import]');
      return { button: !!button, result: await window.menuAPI.importCharacter() };
    })()`);
    importState = { imported, pet: await sendToPet() };
    await pickCharacter('default');
    await sendToPet();
  } catch (e) { importState = { error: e.message }; } finally { dialog.showOpenDialog = originalOpenDialog; }
  record('匯入角色包：立刻換上新角色，拖曳動畫也可用',
    !importState.error && importState.imported.button && importState.imported.result.success === true &&
    importState.pet.src.includes('/characters/smoke-pack/idle/stand.webm') && importState.pet.ready >= 2 &&
    /smoke-pack\/extra\/drag\.webm$/.test(importState.pet.drag || ''),
    JSON.stringify(importState));

  // ---------- 3. 設定頁面 ----------
  const settings = createPage('src/renderer/settings/settings.html', 'src/preload/settings-preload.js', '設定');
  await settings.load();
  await new Promise((r) => setTimeout(r, 800));   // 等外掛面板渲染

  const settingsPanel = await settings.win.webContents.executeJavaScript(
    `(() => {
       const btn = document.querySelector('#tab-nav .tab-btn[data-tab="plugin-llm-chat"]');
       const panel = document.getElementById('tab-plugin-llm-chat');
       const group = panel && panel.querySelector('[data-plugin-id="llm-chat"]');
       return {
         tab: !!btn,
         tabText: btn ? btn.textContent.trim() : '',
         panel: !!panel,
         fields: group ? group.querySelectorAll('[data-field-key]').length : 0,
         saveBtn: group ? !!group.querySelector('[data-plugin-save]') : false,
         actions: group ? group.querySelectorAll('[data-plugin-action]').length : 0,
         modelValue: group ? (group.querySelector('[data-field-key="model"]') || {}).value : ''
       };
     })()`
  ).catch((e) => ({ error: e.message }));

  record('設定頁面：外掛設定面板已動態生成',
    settingsPanel.tab && settingsPanel.panel && settingsPanel.fields >= 7 &&
    settingsPanel.saveBtn && settingsPanel.actions >= 1 && settingsPanel.modelValue === 'deepseek-chat',
    JSON.stringify(settingsPanel));

  const pluginUi = await settings.win.webContents.executeJavaScript(
    `(async () => {
       const list = await window.settingsAPI.getPlugins();
       const paths = await window.settingsAPI.getPluginPaths();
       return {
         tab: !!document.querySelector('#tab-nav .tab-btn[data-tab="plugins"]'),
         dropzone: !!document.getElementById('plugin-dropzone'),
         listEl: !!document.getElementById('plugin-list'),
         api: typeof window.settingsAPI.installPluginPackage,
         listHasChat: Array.isArray(list) && list.some((p) => p.id === 'llm-chat' && p.origin === 'builtin'),
         userDir: paths && paths.userPluginsDir
       };
     })()`
  ).catch((e) => ({ error: e.message }));

  record('設定頁面：外掛管理頁與內建外掛列表可用',
    pluginUi.tab === true && pluginUi.dropzone === true && pluginUi.listEl === true &&
    pluginUi.api === 'function' && pluginUi.listHasChat === true && !!pluginUi.userDir,
    JSON.stringify(pluginUi));

  const phraseUi = await settings.win.webContents.executeJavaScript(
    `(() => {
       const hint = document.getElementById('balance-phrases-hint');
       return {
         box: !!document.getElementById('balance-phrases'),
         preview: !!document.getElementById('btn-preview-phrase'),
         hint: hint ? hint.textContent : ''
       };
     })()`
  ).catch((e) => ({ error: e.message }));

  record('設定頁面：雙擊自訂語句可編輯、可預覽、有狀態提示',
    phraseUi.box === true && phraseUi.preview === true && /餘額/.test(phraseUi.hint || ''),
    JSON.stringify(phraseUi));

  // 桌寵頁面載入動畫後回報解析度，設定頁的滑桿上限要等於它（除以螢幕縮放）
  const sizeUi = await settings.win.webContents.executeJavaScript(
    `(async () => {
       await refreshSizeLimit();
       const slider = document.getElementById('pet-scale');
       slider.value = '99';
       slider.dispatchEvent(new Event('input'));
       return {
         limit: await window.settingsAPI.getPetSizeLimit(),
         value: Number(slider.value),
         label: document.getElementById('scale-value').textContent
       };
     })()`
  ).catch((e) => ({ error: e.message }));
  const expectedMax = 640 / screen.getPrimaryDisplay().scaleFactor / 300;
  record('設定頁面：桌寵大小最大為動畫的原始解析度',
    !!sizeUi.limit && sizeUi.limit.width === 640 && sizeUi.limit.height === 360 &&
    Math.abs(sizeUi.value - expectedMax) < 0.001 && sizeUi.label === '100%',
    JSON.stringify(sizeUi));

  // 關於頁版本號應當來自主行程（真實應用裡 = package.json 的 version；
  // 冒煙測試是 `electron script.js` 直接跑腳本，主行程只能報到 Electron 自己的版本）
  const aboutVersion = await settings.win.webContents.executeJavaScript(
    `(async () => ({
       shown: ((document.querySelector('#tab-about .version') || {}).textContent || '').trim(),
       reported: (await window.settingsAPI.getAppPath()).version
     }))()`
  ).catch(() => ({}));
  record('設定頁面：關於頁版本號動態跟隨主行程（不再寫死）',
    !!aboutVersion.reported && aboutVersion.shown === `v${aboutVersion.reported}`,
    JSON.stringify(aboutVersion));

  // ---------- 4. AI 對話外掛視窗 ----------
  const before = BrowserWindow.getAllWindows().length;
  const command = await host.runCommand('llm-chat', 'open-chat', { source: 'smoke' });
  const chatWin = BrowserWindow.getAllWindows().find(
    (w) => w !== pet.win && w !== settings.win && w !== menu.win && !w.isDestroyed()
  );
  chatWin?.hide();   // 冒煙測試不打擾桌面

  const chatWindowOk = command.success && !!chatWin && BrowserWindow.getAllWindows().length === before + 1;
  record('AI 對話視窗由外掛命令建立', chatWindowOk, command.error || '');

  let chatResult = { error: '視窗未建立' };
  if (chatWin) {
    const errors = watchPage(chatWin, '對話');
    try {
      await waitUntilLoaded(chatWin, '對話');
      chatWin.hide();
      await new Promise((r) => setTimeout(r, 600));
      chatResult = await chatWin.webContents.executeJavaScript(
        `(async () => {
           const config = await window.chatAPI.getConfig();
           const list = await window.chatAPI.listConversations();

           // 走真實 UI 路徑：填輸入框 → 點傳送按鈕
           document.getElementById('message-input').value = '你好';
           document.getElementById('btn-send').click();

           // 等錯誤氣泡出現（未配置 API Key）
           const start = Date.now();
           while (Date.now() - start < 8000) {
             if (document.querySelector('.message.assistant.error')) break;
             await new Promise((resolve) => setTimeout(resolve, 100));
           }

           return {
             bridge: typeof window.chatAPI.sendMessage === 'function',
             modal: config.model,
             endpoint: config.endpoint,
             hasApiKey: config.hasApiKey,
             listCount: Array.isArray(list) ? list.length : -1,
             welcomeGone: !document.querySelector('.welcome-message'),
             userBubbles: document.querySelectorAll('.message.user').length,
             errorBubbles: document.querySelectorAll('.message.assistant.error').length,
             errorText: (document.querySelector('.message.assistant.error .message-content') || {}).textContent || '',
             sendButtonReset: !document.getElementById('btn-send').classList.contains('stop'),
             sidebarItems: document.querySelectorAll('.conv-item').length
           };
         })()`
      );
    } catch (e) {
      chatResult = { error: e.message };
    }
    allErrors.push(...errors);
  }

  record('對話頁面：preload 橋與首屏渲染正常',
    chatResult.bridge === true && chatResult.modal === 'deepseek-chat' && chatResult.listCount === 0,
    JSON.stringify({ bridge: chatResult.bridge, model: chatResult.modal, endpoint: chatResult.endpoint }));

  record('對話頁面：點擊傳送後 UI 與錯誤鏈路都正確',
    chatResult.welcomeGone === true && chatResult.userBubbles === 1 && chatResult.errorBubbles === 1 &&
    /API Key/.test(chatResult.errorText || '') && chatResult.sendButtonReset === true,
    JSON.stringify({
      welcomeGone: chatResult.welcomeGone,
      userBubbles: chatResult.userBubbles,
      errorBubbles: chatResult.errorBubbles,
      errorText: chatResult.errorText,
      sendButtonReset: chatResult.sendButtonReset
    }));

  // 會話應當已落庫
  const persisted = await chatWin?.webContents.executeJavaScript('window.chatAPI.listConversations()').catch(() => null);
  record('對話頁面：傳送後會話已持久化',
    Array.isArray(persisted) && persisted.length === 1 && persisted[0].messageCount === 1,
    JSON.stringify(persisted));

  // ---------- 4b. 外掛安裝 / 解除安裝（真實 UI 鏈路） ----------
  const fixturePath = createSmokePluginPackage();

  // 拖入安裝：用 CDP 造出帶真實磁碟路徑的 File，走一遍 drop → 取路徑 → 校驗 → 預覽
  const dropResult = await dropFileOnPluginZone(settings.win, fixturePath)
    .catch((e) => ({ error: e.message }));
  record('外掛拖入：能讀取拖入檔案路徑並彈出安裝預覽',
    dropResult.modalShown === true && /冒煙夾具外掛/.test(dropResult.modalText || ''),
    JSON.stringify(dropResult));

  const installResult = await settings.win.webContents.executeJavaScript(
    `window.settingsAPI.installPluginPackage(${JSON.stringify(fixturePath)}, { overwrite: true })`
  ).catch((e) => ({ success: false, error: e.message }));

  const readFixtureState = () => settings.win.webContents.executeJavaScript(
    `(async () => {
       const list = await window.settingsAPI.getPlugins();
       return {
         installed: list.some((p) => p.id === 'smoke-fixture' && p.status === 'active'),
         tab: !!document.querySelector('#tab-nav .tab-btn[data-tab="plugin-smoke-fixture"]'),
         listText: (document.getElementById('plugin-list') || {}).textContent || ''
       };
     })()`
  ).catch((e) => ({ error: e.message }));

  let fixtureState = await readFixtureState();
  for (let i = 0; i < 30 && !(fixtureState.installed && fixtureState.tab); i += 1) {
    await new Promise((r) => setTimeout(r, 100));
    fixtureState = await readFixtureState();
  }

  record('外掛安裝：設定頁安裝 .dlmpet 後熱重載並出現設定面板',
    !!(installResult && installResult.success) && fixtureState.installed === true &&
    fixtureState.tab === true && /冒煙夾具外掛/.test(fixtureState.listText || ''),
    JSON.stringify({ install: installResult, state: fixtureState }));

  const uninstallResult = await settings.win.webContents.executeJavaScript(
    `window.settingsAPI.uninstallPlugin('smoke-fixture', { deleteData: true })`
  ).catch((e) => ({ success: false, error: e.message }));

  let afterUninstall = await readFixtureState();
  for (let i = 0; i < 30 && (afterUninstall.installed || afterUninstall.tab); i += 1) {
    await new Promise((r) => setTimeout(r, 100));
    afterUninstall = await readFixtureState();
  }

  record('外掛解除安裝：列表與設定面板同步移除',
    !!(uninstallResult && uninstallResult.success) && afterUninstall.installed === false &&
    afterUninstall.tab === false &&
    !/冒煙夾具外掛/.test(afterUninstall.listText || ''),
    JSON.stringify({ uninstall: uninstallResult, state: afterUninstall }));

  // ---------- 5. 右鍵選單視窗（真實視窗，全程不顯示到桌面） ----------
  const {
    createMenuWindow, getMenuWindow, openMenuWindow, hideMenuWindow, computeMenuBounds
  } = require('../src/main/menu-window');

  let realMenuError = '';
  const realMenuErrors = [];
  try {
    createMenuWindow();
    const realMenuWin = getMenuWindow();
    realMenuErrors.push(...watchPage(realMenuWin, '選單視窗'));

    // 冒煙測試不打擾桌面：攔下 show()，只驗證「按內容自適應尺寸 + 位置收斂 + 渲染」
    let menuShown = 0;
    realMenuWin.show = () => { menuShown += 1; };
    realMenuWin.focus = () => {};

    let reportedSize = null;
    ipcMain.on('menu-size', (event, size) => { reportedSize = size; });
    const waitForSize = async () => {
      for (let i = 0; i < 30 && !reportedSize; i += 1) await new Promise((r) => setTimeout(r, 100));
      return reportedSize;
    };
    const inWorkArea = (bounds, area) =>
      bounds.x >= area.x && bounds.y >= area.y &&
      bounds.x + bounds.width <= area.x + area.width &&
      bounds.y + bounds.height <= area.y + area.height;

    await waitUntilLoaded(realMenuWin, '選單視窗');

    // (1) 常規位置：視窗尺寸 = 選單內容尺寸，位置貼在滑鼠處
    const anchor = { x: 60, y: 60 };
    const workArea = screen.getDisplayNearestPoint(anchor).workArea;
    const opened = openMenuWindow({ anchor });
    const normalSize = await waitForSize();
    const normalBounds = realMenuWin.getBounds();
    const expected = normalSize
      ? computeMenuBounds({ anchor, size: normalSize, workArea })
      : null;
    const itemCount = await realMenuWin.webContents.executeJavaScript(
      `document.querySelectorAll('#main-page .menu-item').length`
    ).catch(() => 0);

    record('右鍵選單視窗：按選單內容自適應尺寸，並貼在滑鼠位置',
      opened.success === true && !!expected && itemCount === 7 && menuShown === 1 &&
      normalBounds.width === expected.width && normalBounds.height === expected.height &&
      normalBounds.x === expected.x && normalBounds.y === expected.y,
      `size=${JSON.stringify(normalSize)} bounds=${JSON.stringify(normalBounds)} items=${itemCount}`);

    // (2) 螢幕右下角：整塊翻到滑鼠左上側，不會跑出螢幕
    reportedSize = null;
    openMenuWindow({ anchor: { x: workArea.x + workArea.width - 2, y: workArea.y + workArea.height - 2 } });
    const cornerSize = await waitForSize();
    const cornerBounds = realMenuWin.getBounds();
    record('右鍵選單視窗：貼著螢幕角落時整體翻轉，不會超出螢幕',
      !!cornerSize && inWorkArea(cornerBounds, workArea) &&
      cornerBounds.width === normalBounds.width && cornerBounds.height === normalBounds.height,
      `bounds=${JSON.stringify(cornerBounds)} workArea=${JSON.stringify(workArea)}`);

    // (3) 選單項多到超過一屏：視窗收斂在螢幕內，選單內部捲動到底也能點到「退出」
    const hugeHeight = workArea.height * 3;
    await realMenuWin.webContents.executeJavaScript(
      `(() => {
         const host = document.getElementById('plugin-menu-items');
         host.classList.remove('hidden');
         host.innerHTML = Array.from({ length: 80 }, (_, i) =>
           '<div class="menu-item" data-action="fake"><span class="menu-icon">🧩</span><span class="menu-label">外掛選單項 ' + i + '</span></div>').join('');
         window.menuAPI.reportSize({ width: 220, height: ${hugeHeight} });
       })()`
    );
    await waitForSize();
    const hugeBounds = realMenuWin.getBounds();
    const scrollState = await realMenuWin.webContents.executeJavaScript(
      `(() => {
         const menu = document.getElementById('menu');
         return {
           overflowY: getComputedStyle(menu).overflowY,
           scrollable: menu.scrollHeight > menu.clientHeight + 1,
           items: menu.querySelectorAll('.menu-item').length
         };
       })()`
    );
    record('右鍵選單視窗：選單項超過一屏時收斂在螢幕內，且可以捲動看完最後一項',
      hugeBounds.height <= workArea.height - 8 && inWorkArea(hugeBounds, workArea) &&
      scrollState.scrollable === true && scrollState.overflowY === 'auto' && scrollState.items >= 80,
      `bounds=${JSON.stringify(hugeBounds)} scroll=${JSON.stringify(scrollState)}`);
  } catch (e) {
    realMenuError = e.message;
    record('右鍵選單視窗：按選單內容自適應尺寸，且完整落在螢幕可用區域內', false, e.message);
  } finally {
    hideMenuWindow();
  }
  if (realMenuError) console.log(`     ⚠️ 選單視窗用例異常: ${realMenuError}`);
  allErrors.push(...realMenuErrors);

  // ---------- 6. 頁面錯誤 ----------
  allErrors.push(...pet.errors, ...menu.errors, ...settings.errors);
  record('四個頁面均無渲染錯誤', allErrors.length === 0, allErrors.join(' | '));

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${'─'.repeat(60)}`);
  console.log(failed.length === 0
    ? `✅ 渲染行程冒煙測試通過：${results.length} 項`
    : `❌ 渲染行程冒煙測試失敗：${failed.length}/${results.length} 項`);
  app.exit(failed.length === 0 ? 0 : 1);
}

app.whenReady()
  .then(main)
  .catch((e) => {
    console.error('❌ 冒煙測試異常:', e && e.stack ? e.stack : e);
    app.exit(1);
  });
