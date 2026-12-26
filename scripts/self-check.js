#!/usr/bin/env node
/**
 * 專案自檢（不需要啟動 Electron GUI）
 * ============================================================================
 *   1. 語法檢查：對 src 下所有 .js 逐個執行 node --check
 *   2. 外掛系統：用「假 Electron + 記憶體儲存」跑一遍宿主的發現/校驗/啟用/解除安裝
 *   3. 擴充點：桌寵選單、系統匣選單、設定面板、命令、設定動作是否都能拿到
 *   4. 獨立性：本體核心檔案不得引用任何具體外掛
 *   5. 回歸：已刪除的「檔案移入資源回收筒」不應殘留
 *
 * 用法：npm run check
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'src');

let passed = 0;
const failures = [];

function check(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  ✅ ${name}`);
  } catch (e) {
    failures.push({ name, error: e.message });
    console.log(`  ❌ ${name}\n     ${e.message}`);
  }
}

async function checkAsync(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  ✅ ${name}`);
  } catch (e) {
    failures.push({ name, error: e.message });
    console.log(`  ❌ ${name}\n     ${e.message}`);
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function assertEqual(actual, expected, message) {
  if (actual !== expected) {
    throw new Error(`${message}（期望 ${JSON.stringify(expected)}，實際 ${JSON.stringify(actual)}）`);
  }
}

function readFile(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

function listFiles(dir, filter, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) listFiles(full, filter, out);
    else if (filter(full)) out.push(full);
  }
  return out;
}

// ============================================================================
// 假 Electron / 記憶體儲存（讓宿主可以脫離 GUI 執行）
// ============================================================================

function createFakeElectron() {
  const windows = [];

  class FakeWebContents {
    constructor() {
      this.sent = [];
      this.destroyed = false;
      this.navigationsBlocked = [];
    }
    send(channel, payload) { this.sent.push({ channel, payload }); }
    isDestroyed() { return this.destroyed; }
    on(event, cb) { (this._events = this._events || {})[event] = cb; return this; }
    setWindowOpenHandler(handler) { this.windowOpenHandler = handler; }
  }

  class FakeBrowserWindow {
    constructor(options = {}) {
      this.options = options;
      this.webContents = new FakeWebContents();
      this.destroyed = false;
      this.visible = false;
      this.handlers = {};
      windows.push(this);
    }
    static fromWebContents(webContents) {
      return windows.find((win) => win.webContents === webContents) || null;
    }
    static getAllWindows() { return windows.slice(); }
    loadFile(file) { this.loadedFile = file; return Promise.resolve(); }
    on(event, cb) { (this.handlers[event] = this.handlers[event] || []).push(cb); return this; }
    once(event, cb) { return this.on(event, cb); }
    show() { this.visible = true; }
    hide() { this.visible = false; }
    focus() {}
    minimize() { this.minimized = true; }
    close() { this.destroy(); }
    destroy() {
      if (this.destroyed) return;
      this.destroyed = true;
      this.webContents.destroyed = true;
      (this.handlers.closed || []).forEach((cb) => cb());
    }
    isDestroyed() { return this.destroyed; }
    isVisible() { return this.visible; }
  }

  const handlers = new Map();
  const listeners = new Map();

  const ipcMain = {
    handle(channel, fn) { handlers.set(channel, fn); },
    on(channel, fn) { listeners.set(channel, fn); },
    removeHandler(channel) { handlers.delete(channel); },
    removeAllListeners(channel) { listeners.delete(channel); },
    // 供自檢使用
    _invoke: (channel, ...args) => {
      const fn = handlers.get(channel);
      if (!fn) throw new Error(`未註冊的 invoke 通道: ${channel}`);
      const sender = {
        getURL: () => 'file:///self-check/src/renderer/settings/settings.html'
      };
      return fn({ sender }, ...args);
    },
    _invokeWithUrl: (channel, url, ...args) => {
      const fn = handlers.get(channel);
      if (!fn) throw new Error(`未註冊的 invoke 通道: ${channel}`);
      return fn({ sender: { getURL: () => url } }, ...args);
    },
    _emit: (channel, event, ...args) => {
      const fn = listeners.get(channel);
      if (!fn) throw new Error(`未註冊的 on 通道: ${channel}`);
      return fn(event, ...args);
    },
    _channels: () => [...handlers.keys()],
    _listenerChannels: () => [...listeners.keys()]
  };

  return {
    app: {
      getPath: () => path.join(ROOT, '.tmp-selfcheck'),
      getVersion: () => '0.0.0-self-check'
    },
    ipcMain,
    BrowserWindow: FakeBrowserWindow,
    shell: {
      openExternal() {},
      openPath: async () => ''
    },
    dialog: {
      showMessageBox: async () => ({ response: 0 }),
      showOpenDialog: async () => ({ canceled: true, filePaths: [] })
    },
    _windows: windows
  };
}

function createMemoryStoreFactory() {
  const stores = new Map();
  return ({ name, cwd, defaults }) => {
    const key = `${cwd}::${name}`;
    if (!stores.has(key)) stores.set(key, JSON.parse(JSON.stringify(defaults || {})));
    const data = stores.get(key);
    return {
      get(key2) { return key2 === undefined ? data : data[key2]; },
      set(key2, value) { data[key2] = value; },
      has(key2) { return Object.prototype.hasOwnProperty.call(data, key2); }
    };
  };
}

async function main() {
// ============================================================================
// 1. 語法檢查
// ============================================================================

console.log('\n[1/6] 語法檢查 (node --check)');
const jsFiles = listFiles(SRC, (f) => f.endsWith('.js'));
check(`共 ${jsFiles.length} 個 JS 檔案語法正確`, () => {
  const broken = [];
  for (const file of jsFiles) {
    try {
      execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
    } catch (e) {
      broken.push(`${path.relative(ROOT, file)}: ${String(e.stderr || e.message).split('\n')[0]}`);
    }
  }
  assert(broken.length === 0, broken.join('; '));
});

// ============================================================================
// 2. 外掛宿主
// ============================================================================

console.log('\n[2/6] 外掛宿主');

const { createPluginManager, sanitizeFields, sanitizeMenuItems } = require('../src/plugins/plugin-manager');

const electron = createFakeElectron();
const CHECK_TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'deskllmpet-self-check-'));
const CHECK_USER_PLUGINS = path.join(CHECK_TMP, 'plugins');
const CHECK_PLUGIN_DATA = path.join(CHECK_TMP, 'plugin-data');
const host = createPluginManager({
  electron,
  logger: { log() {}, warn() {} },
  storeFactory: createMemoryStoreFactory(),
  userPluginsDir: CHECK_USER_PLUGINS,
  dataDir: CHECK_PLUGIN_DATA,
  hostServices: {
    getSharedLLMConfig: () => null,
    openSettings: () => true
  }
});

check('sanitizeFields 過濾非法欄位並補預設值', () => {
  const fields = sanitizeFields([
    { key: 'ok', type: 'number', default: 5, min: 0, max: 10 },
    { key: 'bad key!', type: 'text' },
    { key: 'stream', type: 'boolean' },
    { key: 'unknown', type: 'nope', default: 'x' },
    null
  ]);
  assertEqual(fields.length, 3, '欄位數量');
  assertEqual(fields[0].type, 'number', 'number 型別保留');
  assertEqual(fields[0].default, 5, 'number 預設值');
  assertEqual(fields[2].type, 'text', '未知型別回退為 text');
  assertEqual(fields[1].default, false, 'boolean 預設值強制為布林');
});

check('sanitizeMenuItems 過濾缺少 command 的項', () => {
  const items = sanitizeMenuItems([{ command: 'a', label: 'A' }, { label: '無命令' }, null]);
  assertEqual(items.length, 1, '選單項數量');
  assertEqual(items[0].icon, '🧩', '預設圖示');
});

let reports = [];
await checkAsync('loadAll 能載入本倉庫全部外掛', async () => {
  reports = await host.loadAll();
  const errors = reports.filter((r) => r.status === 'error');
  assert(errors.length === 0, `存在載入失敗的外掛: ${errors.map((e) => `${e.id}(${e.error})`).join(', ')}`);
  const active = reports.filter((r) => r.status === 'active');
  assert(active.length >= 1, '至少應載入 1 個外掛');
});

await checkAsync('重複 loadAll 冪等', async () => {
  const again = await host.loadAll();
  assertEqual(again.length, reports.length, '報告數量');
});

check('llm-chat 貢獻了桌寵選單與系統匣選單', () => {
  const pet = host.getPetMenuItems();
  const tray = host.getTrayMenuItems();
  assert(pet.some((i) => i.pluginId === 'llm-chat' && i.command === 'open-chat'), '缺少桌寵選單項');
  assert(tray.some((i) => i.pluginId === 'llm-chat' && i.command === 'open-chat'), '缺少系統匣選單項');
});

check('設定面板包含欄位與動作', () => {
  const sections = host.getSettingsSections();
  const section = sections.find((s) => s.pluginId === 'llm-chat');
  assert(section, '缺少 llm-chat 設定面板');
  assert(section.fields.length >= 5, `欄位過少: ${section.fields.length}`);
  assert(section.actions.some((a) => a.id === 'test'), '缺少測試連線動作');
});

check('外掛 IPC 通道已命名空間化註冊', () => {
  const channels = electron.ipcMain._channels();
  assert(channels.includes('plugin:llm-chat:get-config'), '缺少 plugin:llm-chat:get-config');
  assert(channels.includes('plugins:get-pet-menu'), '缺少宿主註冊表通道 plugins:get-pet-menu');
  assert(channels.includes('plugins:run-command'), '缺少宿主註冊表通道 plugins:run-command');
  // 不允許出現未命名空間化的裸通道
  const bare = channels.filter((c) => !c.startsWith('plugin:') && !c.startsWith('plugins:'));
  assertEqual(bare.length, 0, `存在未命名空間化的外掛通道: ${bare.join(', ')}`);
});

check('外掛設定可讀寫並按型別裁剪', () => {
  const saved = host.setPluginSettings('llm-chat', { temperature: 99, stream: false, model: 'deepseek-reasoner' });
  assert(saved.success, '儲存失敗');
  assertEqual(saved.values.temperature, 2, 'temperature 應被裁剪到上限 2');
  assertEqual(saved.values.stream, false, 'stream 應儲存為 false');
  assertEqual(host.getPluginSettings('llm-chat').model, 'deepseek-reasoner', 'model 讀取不一致');
  assertEqual(host.getPluginSettings('llm-chat').maxTokens, 2048, '未提供的欄位應保留預設值');
});

await checkAsync('設定動作：未宣告動作被拒絕，缺 Key 時給出明確提示', async () => {
  const unknown = await host.runSettingsAction('llm-chat', 'nope', {});
  assertEqual(unknown.success, false, '未宣告動作應失敗');

  const noKey = await host.runSettingsAction('llm-chat', 'test', { apiKey: '' });
  assertEqual(noKey.success, false, '缺少 API Key 時應失敗');
  assert(/API Key/.test(noKey.error || ''), `錯誤文案不明確: ${noKey.error}`);
});

await checkAsync('命令 open-chat 建立外掛視窗並注入 preload', async () => {
  const before = electron._windows.length;
  const result = await host.runCommand('llm-chat', 'open-chat', { source: 'self-check' });
  assert(result.success, `命令執行失敗: ${result.error}`);
  assertEqual(electron._windows.length, before + 1, '視窗數量');
  const win = electron._windows[electron._windows.length - 1];
  assert(win.options.webPreferences.preload.endsWith('preload.js'), '未注入外掛 preload');
  assertEqual(win.options.webPreferences.contextIsolation, true, 'contextIsolation 必須為 true');
  assertEqual(win.options.webPreferences.nodeIntegration, false, 'nodeIntegration 必須為 false');
  assert(win.loadedFile && win.loadedFile.endsWith('chat.html'), `視窗頁面錯誤: ${win.loadedFile}`);
  // 再次觸發應重複使用同一個視窗
  await host.runCommand('llm-chat', 'open-chat', {});
  assertEqual(electron._windows.length, before + 1, '重複開啟不應建立新視窗');
});

await checkAsync('缺失 API Key 時傳送訊息走錯誤事件（不發起網路請求）', async () => {
  const win = electron._windows[electron._windows.length - 1];
  win.webContents.sent.length = 0;

  electron.ipcMain._emit('plugin:llm-chat:send-message', { sender: win.webContents }, {
    requestId: 'test-req',
    content: '你好',
    conversationId: ''
  });
  await new Promise((resolve) => setTimeout(resolve, 20));

  const sent = win.webContents.sent.map((m) => m.channel);
  assert(sent.includes('plugin:llm-chat:conversation-updated'), `缺少會話更新事件: ${sent.join(',')}`);
  const errorEvent = win.webContents.sent.find((m) => m.channel === 'plugin:llm-chat:stream-error');
  assert(errorEvent, `缺少錯誤事件: ${sent.join(',')}`);
  assert(/API Key/.test(errorEvent.payload.error || ''), '錯誤文案未提示配置 API Key');
});

check('未註冊命令返回失敗而不是拋異常', async () => {
  const result = await host.runCommand('llm-chat', '不存在的命令', {});
  assertEqual(result.success, true, '未知命令應由外掛自行忽略');
  const missing = await host.runCommand('not-exist', 'x', {});
  assertEqual(missing.success, false, '不存在的外掛應返回失敗');
});

check('會話列表已持久化到外掛私有儲存', () => {
  const list = electron.ipcMain._invoke('plugin:llm-chat:list-conversations');
  assert(Array.isArray(list), '會話列表不是陣列');
  assert(list.length >= 1, '上一步傳送訊息應建立一個會話');
  assert(list[0].messageCount >= 1, '會話中應包含使用者訊息');
});

await checkAsync('deactivateAll 註銷通道並關閉外掛視窗', async () => {
  await host.deactivateAll();
  const channels = electron.ipcMain._channels();
  const leftover = channels.filter((c) => c.startsWith('plugin:llm-chat:'));
  assertEqual(leftover.length, 0, `仍有殘留通道: ${leftover.join(', ')}`);
  assert(electron._windows.every((w) => w.isDestroyed()), '外掛視窗未關閉');
  // 註冊表通道屬於宿主，應當保留
  assert(channels.includes('plugins:get-pet-menu'), '宿主註冊表通道被誤刪');
});

// ============================================================================
// 2b. 外掛管理（目錄 / 安裝 / 解除安裝 / 重新載入 / 安全）
// ============================================================================

const AdmZip = require('adm-zip');

function writeSelfCheckPackage(name, manifest, mainSource) {
  const packagePath = path.join(CHECK_TMP, `${name}.dlmpet`);
  const zip = new AdmZip();
  zip.addFile('plugin.json', Buffer.from(JSON.stringify(manifest)));
  zip.addFile('main.js', Buffer.from(mainSource));
  zip.writeZip(packagePath);
  return packagePath;
}

await checkAsync('外掛目錄包含內建外掛與來源資訊', async () => {
  await host.reloadAll();
  const list = host.listPlugins();
  const chat = list.find((item) => item.id === 'llm-chat');
  assert(chat, '列表裡缺少內建外掛 llm-chat');
  assertEqual(chat.origin, 'builtin', '內建外掛來源');
  assertEqual(chat.status, 'active', '內建外掛狀態');
  assert(chat.hasSettings === true, '內建外掛應有設定面板');
});

await checkAsync('舊版外掛資料會遷移到 plugin-data', async () => {
  const legacyDir = path.join(CHECK_USER_PLUGINS, 'legacy-demo');
  fs.mkdirSync(legacyDir, { recursive: true });
  fs.writeFileSync(path.join(legacyDir, 'settings.json'), '{"settings":{"x":1}}');
  await host.reloadAll();
  assert(!fs.existsSync(legacyDir), '舊資料目錄應被移走');
  const moved = path.join(CHECK_PLUGIN_DATA, 'legacy-demo', 'settings.json');
  assert(fs.existsSync(moved), '舊資料未遷移到 plugin-data');
});

await checkAsync('安裝外掛包 → 載入 → 解除安裝 → 註銷 IPC', async () => {
  const fixturePath = writeSelfCheckPackage(
    'self-check-fixture-1.0.0',
    {
      id: 'self-check-fixture',
      name: '自檢夾具',
      version: '1.0.0',
      description: 'self-check fixture',
      author: 'self-check',
      apiVersion: 1,
      main: 'main.js'
    },
    "module.exports = { activate(ctx) { ctx.ipc.handle('ping', () => ({ ok: true })); } };"
  );

  const inspected = host.inspectPackage(fixturePath);
  assert(inspected.ok === true, `預覽失敗: ${inspected.error}`);

  const result = await host.installFromPackage(fixturePath);
  assert(result.success === true, `安裝失敗: ${result.error}`);

  const installed = host.listPlugins().find((item) => item.id === 'self-check-fixture');
  assert(installed, '安裝後列表裡沒有外掛');
  assertEqual(installed.origin, 'package', '安裝來源');
  assertEqual(installed.status, 'active', '安裝後狀態');
  assert(electron.ipcMain._channels().includes('plugin:self-check-fixture:ping'), '外掛 IPC 未註冊');
  assertEqual(electron.ipcMain._invoke('plugin:self-check-fixture:ping').ok, true, '外掛 IPC 呼叫失敗');

  const uninstalled = await host.uninstallPlugin('self-check-fixture');
  assert(uninstalled.success === true, `解除安裝失敗: ${uninstalled.error}`);
  assert(!host.listPlugins().some((item) => item.id === 'self-check-fixture'), '解除安裝後列表仍有外掛');
  assert(!electron.ipcMain._channels().includes('plugin:self-check-fixture:ping'), '解除安裝後外掛 IPC 未註銷');
});

await checkAsync('放入外掛目錄的 .dlmpet 會在重新載入時自動安裝', async () => {
  const packagePath = writeSelfCheckPackage(
    'auto-scan-1.0.0',
    {
      id: 'auto-scan-check',
      name: '自動掃描夾具',
      version: '1.0.0',
      description: 'auto scan fixture',
      author: 'self-check',
      apiVersion: 1,
      main: 'main.js'
    },
    'module.exports = { activate() {} };'
  );
  const dropped = path.join(CHECK_USER_PLUGINS, 'auto-scan-check.dlmpet');
  fs.copyFileSync(packagePath, dropped);

  await host.reloadAll();
  const entry = host.listPlugins().find((item) => item.id === 'auto-scan-check');
  assert(entry, '放入外掛目錄的包沒有被自動安裝');
  assertEqual(entry.status, 'active', '自動安裝後狀態');
  assert(!fs.existsSync(dropped), '自動安裝後包應移入 .packages/.failed');

  const removed = await host.uninstallPlugin('auto-scan-check');
  assert(removed.success === true, `清理自動安裝夾具失敗: ${removed.error}`);
});

await checkAsync('啟用 / 停用外掛會重新載入選單與狀態', async () => {
  const disabled = await host.setPluginEnabled('llm-chat', false);
  assert(disabled.success === true, `停用失敗: ${disabled.error}`);
  assertEqual(host.listPlugins().find((item) => item.id === 'llm-chat').status, 'disabled', '停用狀態');
  assert(!host.getPetMenuItems().some((item) => item.pluginId === 'llm-chat'), '停用後選單應移除');

  const enabled = await host.setPluginEnabled('llm-chat', true);
  assert(enabled.success === true, `啟用失敗: ${enabled.error}`);
  assertEqual(host.listPlugins().find((item) => item.id === 'llm-chat').status, 'active', '啟用狀態');
  assert(host.getPetMenuItems().some((item) => item.pluginId === 'llm-chat'), '啟用後選單應恢復');
});

await check('外掛管理 IPC 只允許設定視窗呼叫', () => {
  const denied = { message: '' };
  try {
    electron.ipcMain._invokeWithUrl('plugins:inspect-package', 'file:///tmp/evil.html', '/tmp/x.dlmpet');
  } catch (e) {
    denied.message = e.message;
  }
  assert(/設定視窗/.test(denied.message), `非設定視窗未被拒絕: ${denied.message}`);

  const list = electron.ipcMain._invokeWithUrl(
    'plugins:list',
    'file:///self-check/src/renderer/settings/settings.html'
  );
  assert(Array.isArray(list) && list.some((item) => item.id === 'llm-chat'), '設定視窗讀取列表失敗');
});

// ============================================================================
// 3. 外掛內部純邏輯（對話客戶端 / 會話倉庫）
// ============================================================================

console.log('\n[3/6] 外掛內部邏輯');

const { resolveChatEndpoint, parseSseLine, createSseParser, requestChat } = require('../src/plugins/llm-chat/chat-client');
const { createConversationStore } = require('../src/plugins/llm-chat/conversations');

check('resolveChatEndpoint 規範化各種寫法', () => {
  assertEqual(resolveChatEndpoint(''), 'https://api.deepseek.com/v1/chat/completions', '空地址');
  assertEqual(resolveChatEndpoint('https://api.deepseek.com'), 'https://api.deepseek.com/v1/chat/completions', 'base 地址');
  assertEqual(resolveChatEndpoint('https://api.deepseek.com/v1/'), 'https://api.deepseek.com/v1/chat/completions', '帶 /v1');
  assertEqual(resolveChatEndpoint('https://api.openai.com/v1/chat/completions'), 'https://api.openai.com/v1/chat/completions', '完整端點');
  assertEqual(resolveChatEndpoint('localhost:11434/v1'), 'https://localhost:11434/v1/chat/completions', '自動補協議');
});

await checkAsync('對話請求會帶 User-Agent（避免 API 邊緣節點 ECONNRESET）', async () => {
  const http = require('http');
  let userAgent = '';
  const server = http.createServer((req, res) => {
    userAgent = req.headers['user-agent'] || '';
    req.resume();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'ok' } }] }));
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  try {
    const result = await requestChat(
      { apiKey: 'test-key', apiEndpoint: `http://127.0.0.1:${server.address().port}` },
      [{ role: 'user', content: '你好' }],
      { stream: false }
    ).promise;
    assertEqual(result, 'ok', '本地對話回應解析');
    assert(/DeskLLMPet/.test(userAgent), `請求缺少 User-Agent（${userAgent || '空'}）`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

check('SSE 解析：跨 chunk 拼接 + 忽略噪聲行', () => {
  const chunks = [];
  const parser = createSseParser((t) => chunks.push(t));
  parser.push('data: {"choices":[{"delta":{"content":"你"}}]}\n\ndata: {"choices":[{"delta":{"cont');
  parser.push('ent":"好"}}]}\n');
  parser.push('data: [DONE]\n');
  parser.flush();
  assertEqual(chunks.join(''), '你好', '增量內容拼接錯誤');
  assertEqual(parseSseLine('data: [DONE]').done, true, '[DONE] 未識別');
  assertEqual(parseSseLine(': keep-alive'), null, '註解行應被忽略');
  assertEqual(parseSseLine('event: ping'), null, '非 data 行應被忽略');
});

check('會話倉庫：建立 / 追加 / 自動標題 / 刪除', () => {
  const store = createMemoryStoreFactory()({ name: 'data', cwd: '/tmp/x', defaults: { conversations: [], activeConversationId: null } });
  const repo = createConversationStore(store);

  const created = repo.create('新對話');
  assert(created && created.id, '建立會話失敗');
  assertEqual(repo.getActiveId(), created.id, '活躍會話未切換');

  const first = repo.addMessage(created.id, { role: 'user', content: '幫我寫一個氣泡排序，要帶註解的' });
  assert(/氣泡排序/.test(first.conversation.title), `標題未自動生成: ${first.conversation.title}`);
  assert(first.conversation.title.length <= 25, '標題過長未截斷');

  repo.addMessage(created.id, { role: 'assistant', content: '好的' });
  assertEqual(repo.get(created.id).messages.length, 2, '訊息數量');

  const renamed = repo.rename(created.id, '排序演算法');
  assertEqual(renamed.title, '排序演算法', '重新命名失敗');

  const second = repo.create('第二個會話');
  assertEqual(repo.list().length, 2, '會話列表數量');
  assertEqual(repo.list()[0].id, second.id, '最近更新的會話應排在最前');

  repo.remove(created.id);
  assertEqual(repo.list().length, 1, '刪除後數量');
  assertEqual(repo.getActiveId(), second.id, '刪除活躍會話後應切到剩餘會話');
});

// ============================================================================
// 4. 右鍵選單 & 雙擊氣泡
// ============================================================================

console.log('\n[4/6] 右鍵選單與雙擊氣泡');

const { computeMenuBounds, MAX_WIDTH } = require('../src/main/menu-window');
const { normalizeCustomPhrases, MAX_PHRASE_LENGTH, MAX_PHRASE_COUNT } = require('../src/shared/store');

check('自訂語句寫盤前會被清洗（去空行 / 摺疊換行 / 去重 / 限長限量）', () => {
  assertEqual(normalizeCustomPhrases(null).length, 0, '非陣列應回退為空');
  assertEqual(normalizeCustomPhrases('你好').length, 0, '非陣列字串應被忽略');
  assertEqual(normalizeCustomPhrases([' 你好 ', '', '   ', '你好', 42, 'a\nb']).join('|'), '你好|a b', '清洗結果不一致');
  assertEqual(normalizeCustomPhrases(['x'.repeat(500)])[0].length, MAX_PHRASE_LENGTH, '超長語句未截斷');
  const many = Array.from({ length: MAX_PHRASE_COUNT + 20 }, (_, i) => `第 ${i} 句`);
  assertEqual(normalizeCustomPhrases(many).length, MAX_PHRASE_COUNT, '條數未限制');
});

check('右鍵選單：貼著滑鼠展開，且任何情況下都完整落在螢幕內', () => {
  const workArea = { x: 0, y: 0, width: 1440, height: 900 };
  const size = { width: 200, height: 260 };

  const normal = computeMenuBounds({ anchor: { x: 300, y: 200 }, size, workArea });
  assertEqual(`${normal.x},${normal.y},${normal.width},${normal.height}`, '302,202,200,260', '常規展開位置不對');

  // 螢幕右下角：翻到滑鼠左上側，仍然完整可見
  const corner = computeMenuBounds({ anchor: { x: 1436, y: 896 }, size, workArea });
  assert(corner.x >= workArea.x && corner.x + corner.width <= workArea.width, `橫向越界: ${JSON.stringify(corner)}`);
  assert(corner.y >= workArea.y && corner.y + corner.height <= workArea.height, `縱向越界: ${JSON.stringify(corner)}`);

  // 外掛選單項特別多：高度收斂在螢幕內（選單內部捲動），不會被裁掉
  const manyItems = computeMenuBounds({ anchor: { x: 100, y: 100 }, size: { width: 200, height: 5000 }, workArea });
  assert(manyItems.height <= workArea.height - 8, `高度未收斂: ${manyItems.height}`);
  assert(manyItems.y + manyItems.height <= workArea.height, `縱向越界: ${JSON.stringify(manyItems)}`);

  // 超長外掛名：寬度有上限（選單內用省略號）
  const wide = computeMenuBounds({ anchor: { x: 100, y: 100 }, size: { width: 3000, height: 120 }, workArea });
  assert(wide.width <= MAX_WIDTH, `寬度未收斂: ${wide.width}`);

  // 工作列在頂部（可用區域 y 不為 0）時同樣不能越界
  const shifted = { x: 0, y: 40, width: 1440, height: 860 };
  const onShifted = computeMenuBounds({ anchor: { x: 1000, y: 880 }, size, workArea: shifted });
  assert(onShifted.y + onShifted.height <= shifted.y + shifted.height, `越界: ${JSON.stringify(onShifted)}`);
});

check('右鍵選單：主行程與渲染行程的通道已經連線', () => {
  const petPreload = readFile('src/preload/pet-preload.js');
  const menuPreload = readFile('src/preload/menu-preload.js');
  const menuMain = readFile('src/main/menu-window.js');
  const ipc = readFile('src/main/ipc-handlers.js');

  assert(/ipcRenderer\.invoke\('open-pet-menu'/.test(petPreload), 'pet-preload 未暴露 openPetMenu');
  assert(/ipcRenderer\.on\('pet-menu-action'/.test(petPreload), 'pet-preload 未監聽 pet-menu-action');
  assert(/ipcMain\.handle\('open-pet-menu'/.test(ipc), '未註冊 open-pet-menu');
  assert(/webContents\.send\('pet-menu-action'/.test(menuMain), 'menu-window 未傳送 pet-menu-action');

  assert(/ipcRenderer\.on\('menu-show'/.test(menuPreload), 'menu-preload 未監聽 menu-show');
  assert(/webContents\.send\('menu-show'\)/.test(menuMain), 'menu-window 未傳送 menu-show');
  assert(/ipcRenderer\.send\('menu-size'/.test(menuPreload), 'menu-preload 未上報 menu-size');
  assert(/ipcMain\.on\('menu-size'/.test(ipc), '未註冊 menu-size');
  assert(/ipcMain\.on\('menu-select'/.test(ipc), '未註冊 menu-select');
  assert(/ipcMain\.on\('menu-close'/.test(ipc), '未註冊 menu-close');
  assert(/'renderer',\s*'menu',\s*'menu\.html'/.test(menuMain), '選單視窗未載入 menu.html');
});

check('桌寵頁面不再自帶會被視窗裁掉的右鍵選單', () => {
  assert(!/context-menu/.test(readFile('src/renderer/pet/pet.html')), 'pet.html 仍在頁面內渲染選單');
  assert(!/context-menu/.test(readFile('src/renderer/pet/pet.css')), 'pet.css 仍殘留頁面內選單樣式');
  assert(!/context-menu/.test(readFile('src/renderer/pet/pet.js')), 'pet.js 仍殘留頁面內選單邏輯');
  assert(/openPetMenu/.test(readFile('src/renderer/pet/pet.js')), 'pet.js 未改為請求獨立選單視窗');
});

check('桌寵：單擊只播動畫，雙擊才彈氣泡（餘額或自訂語句）', () => {
  const pet = readFile('src/renderer/pet/pet.js');
  assert(/const DOUBLE_CLICK_MS\s*=\s*\d+/.test(pet), '缺少雙擊判定閾值');
  assert(/function handlePetClick\(/.test(pet), '缺少單擊 / 雙擊分發入口');
  assert(/\} else \{\s*playClickReaction\(\);\s*\}/.test(pet), '單擊分支應當只播放點擊反應動畫');
  assert(/if \(isDoubleClick\) \{\s*triggerBubble\(\);/.test(pet), '雙擊分支未觸發氣泡');
  const randomBubble = pet.slice(pet.indexOf('function showRandomBubble()'));
  assert(/customPhrases/.test(randomBubble.slice(0, 400)), '隨機氣泡未接入自訂語句');

  const settingsHtml = readFile('src/renderer/settings/settings.html');
  assert(/id="balance-phrases"/.test(settingsHtml), '設定頁缺少自訂語句輸入框');
  assert(/id="btn-preview-phrase"/.test(settingsHtml), '設定頁缺少自訂語句預覽按鈕');
  assert(/previewPhrase/.test(readFile('src/preload/settings-preload.js')), 'settings-preload 未暴露 previewPhrase');
});

check('設定頁包含外掛管理入口與靜態元素', () => {
  const html = readFile('src/renderer/settings/settings.html');
  for (const id of [
    'tab-plugins', 'plugin-dropzone', 'plugin-user-dir',
    'btn-install-plugin', 'btn-open-plugin-dir', 'btn-reload-plugins',
    'plugin-install-progress', 'plugin-list', 'plugin-count',
    'plugin-modal', 'plugin-modal-title', 'plugin-modal-body',
    'plugin-trust-row', 'plugin-trust-check', 'plugin-modal-cancel', 'plugin-modal-confirm'
  ]) {
    assert(html.includes(`id="${id}"`), `設定頁缺少 #${id}`);
  }
  assert(/data-tab="plugins"/.test(html), '設定頁缺少外掛標籤');
  const preload = readFile('src/preload/settings-preload.js');
  for (const name of [
    'getPlugins', 'getPluginPaths', 'pickPluginPackage', 'inspectPluginPackage',
    'installPluginPackage', 'uninstallPlugin', 'setPluginEnabled', 'reloadPlugins',
    'openPluginsDir', 'openPluginDir', 'onPluginsChanged'
  ]) {
    assert(preload.includes(`${name}:`), `settings-preload 缺少 ${name}`);
  }
});

check('版本資訊單一來源：package.json / package-lock / CHANGELOG', () => {
  const pkg = JSON.parse(readFile('package.json'));
  assert(/^\d+\.\d+\.\d+$/.test(pkg.version), `package.json 版本號格式異常: ${pkg.version}`);

  const lock = JSON.parse(readFile('package-lock.json'));
  assertEqual(lock.version, pkg.version, 'package-lock.json 根版本號');
  assertEqual(lock.packages && lock.packages[''] && lock.packages[''].version, pkg.version,
    'package-lock.json packages[""] 版本號');

  const changelog = readFile('CHANGELOG.md');
  const { extractSection } = require('./release-notes');
  const section = extractSection(changelog, pkg.version);
  assert(section && section.includes(pkg.version), `CHANGELOG.md 缺少當前版本 ${pkg.version} 的段落`);

  // README / 設定頁不再寫死當前版本號
  const readme = readFile('README.md');
  assert(!readme.includes(`v${pkg.version}`), `README.md 不應寫死當前版本 v${pkg.version}`);
  const about = readFile('src/renderer/settings/settings.html');
  assert(!about.includes(`v${pkg.version}`), `設定頁不應寫死當前版本 v${pkg.version}`);
  assert(/getAppPath/.test(readFile('src/renderer/settings/settings.js')), '設定頁版本號應動態注入');

  // GitHub Release 正文由 CHANGELOG 提取，不能再依賴逐版本 RELEASE 檔案
  const workflow = readFile('.github/workflows/release.yml');
  assert(/release-notes\.js/.test(workflow), 'release workflow 未使用 scripts/release-notes.js');
  assert(!/RELEASE_v/.test(workflow), 'release workflow 仍引用舊 RELEASE_v*.md');
  const legacy = fs.readdirSync(ROOT).filter((name) => /^RELEASE_v.*\.md$/.test(name));
  assertEqual(legacy.length, 0, `仍存在舊發布說明檔案: ${legacy.join(', ')}`);
});

// ============================================================================
// 5. 獨立性 & 回歸
// ============================================================================

console.log('\n[5/6] 獨立性與回歸');

check('本體核心檔案不引用任何具體外掛（外掛化隔離）', () => {
  const coreFiles = [
    'src/main/main.js',
    'src/main/tray.js',
    'src/main/ipc-handlers.js',
    'src/main/pet-window.js',
    'src/main/settings-window.js',
    'src/preload/pet-preload.js',
    'src/preload/settings-preload.js',
    'src/renderer/pet/pet.js',
    'src/renderer/settings/settings.js'
  ];
  const offenders = [];
  for (const file of coreFiles) {
    const content = readFile(file);
    if (/llm-chat|src\/plugins\/(?!plugin-manager)/.test(content)) offenders.push(file);
  }
  assertEqual(offenders.length, 0, `以下檔案引用了具體外掛: ${offenders.join(', ')}`);
});

check('本體只透過 plugin-manager 存取外掛系統', () => {
  const files = [
    'src/main/main.js',
    'src/main/tray.js',
    'src/preload/pet-preload.js',
    'src/preload/settings-preload.js',
    'src/renderer/pet/pet.js',
    'src/renderer/settings/settings.js'
  ];
  const offenders = files.filter((file) => !/plugin/i.test(readFile(file)));
  assertEqual(offenders.length, 0, `以下檔案未接入外掛擴充點: ${offenders.join(', ')}`);
});

check('「檔案移入資源回收筒」功能已徹底移除', () => {
  const offenders = [];
  const patterns = [/trash-items/, /trashItem/, /trashItems/, /confirmTrash/, /檔案拖曳/, /移到資源回收筒/, /\[DnD\]/];
  for (const file of listFiles(SRC, (f) => /\.(js|html|css)$/.test(f))) {
    const content = fs.readFileSync(file, 'utf8');
    if (patterns.some((re) => re.test(content))) offenders.push(path.relative(ROOT, file));
  }
  assertEqual(offenders.length, 0, `仍殘留資源回收筒相關程式碼: ${offenders.join(', ')}`);
});

check('LLM 對話能力已遷入外掛目錄', () => {
  const required = [
    'src/plugins/llm-chat/plugin.json',
    'src/plugins/llm-chat/main.js',
    'src/plugins/llm-chat/preload.js',
    'src/plugins/llm-chat/chat-client.js',
    'src/plugins/llm-chat/conversations.js',
    'src/plugins/llm-chat/chat-window.js',
    'src/plugins/llm-chat/renderer/chat.html',
    'src/plugins/llm-chat/renderer/chat.js',
    'src/plugins/llm-chat/renderer/chat.css'
  ];
  const missing = required.filter((rel) => !fs.existsSync(path.join(ROOT, rel)));
  assertEqual(missing.length, 0, `缺少檔案: ${missing.join(', ')}`);
  // 舊的 chat 目錄不應復活
  assert(!fs.existsSync(path.join(SRC, 'renderer', 'chat')), '舊的 src/renderer/chat 不應存在');
  assert(!fs.existsSync(path.join(SRC, 'shared', 'llm-client.js')), '舊的 src/shared/llm-client.js 不應存在');
});

check('IPC 處理器與預載入腳本暴露的通道一一對應', () => {
  // 本體通道由 ipc-handlers.js 註冊；外掛註冊表通道由 plugin-manager.js 註冊
  const declared = new Set();
  for (const file of ['src/main/ipc-handlers.js', 'src/plugins/plugin-manager.js']) {
    for (const m of readFile(file).matchAll(/ipcMain\.(?:handle|on)\(\s*(?:`([^`]+)`|'([^']+)')/g)) {
      if (m[1]) {
        // 形如 `${CHANNEL_PREFIX}list` 的模板通道，還原成 plugins:list
        declared.add(m[1].replace('${CHANNEL_PREFIX}', 'plugins:').replace('${PLUGIN_CHANNEL_PREFIX}', 'plugin:'));
      } else {
        declared.add(m[2]);
      }
    }
  }
  const preloads = ['src/preload/pet-preload.js', 'src/preload/settings-preload.js', 'src/preload/menu-preload.js'];
  const used = new Set();
  for (const file of preloads) {
    for (const m of readFile(file).matchAll(/ipcRenderer\.(?:invoke|send)\('([^']+)'/g)) used.add(m[1]);
  }
  const missing = [...used].filter((channel) => !declared.has(channel));
  assertEqual(missing.length, 0, `預載入腳本呼叫了未註冊的通道: ${missing.join(', ')}`);
});

// ============================================================================
// 6. 結構一致性
// ============================================================================

console.log('\n[6/6] 結構一致性');

check('外掛清單與宿主校驗規則一致', () => {
  for (const dir of fs.readdirSync(SRC, { withFileTypes: true })) {
    if (!dir.isDirectory() || dir.name !== 'plugins') continue;
    const pluginsRoot = path.join(SRC, 'plugins');
    for (const entry of fs.readdirSync(pluginsRoot, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith('_') || entry.name.startsWith('.')) continue;
      const manifestPath = path.join(pluginsRoot, entry.name, 'plugin.json');
      if (!fs.existsSync(manifestPath)) continue;
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      assertEqual(manifest.id, entry.name, `${entry.name}/plugin.json 的 id 建議與目錄名一致`);
      for (const key of ['name', 'version', 'description']) {
        assert(manifest[key], `${entry.name}/plugin.json 缺少 ${key}`);
      }
    }
  }
});

check('動畫檔名維持簡體供比對，介面顯示為繁體', () => {
  const { toAnimationDisplayName } = require('../src/renderer/settings/animation-names');
  assertEqual(toAnimationDisplayName('点击回应-傲娇生气.webm'), '點擊回應-傲嬌生氣.webm', '逐字轉換');
  assertEqual(toAnimationDisplayName('被鼠标拖拽悬空反馈.webm'), '被滑鼠拖曳懸空回饋.webm', '詞語轉換');
  const dragFile = '被鼠标拖拽悬空反馈.webm';
  assert(fs.existsSync(path.join(ROOT, 'assets/animations/click', dragFile)), '缺少拖曳動畫素材');
  assert(readFile('src/renderer/pet/pet.js').includes('/被鼠标拖拽|拖拽悬空/i'), '拖曳動畫的檔名比對應維持簡體');
  assert(readFile('src/main/characters.js').includes('/点击回应|被吓|被鼠标|拖拽|'), '點擊反應的檔名比對應維持簡體');
});

check('右鍵選單的動作分組涵蓋全部內建動畫，且不重複', () => {
  const { groupAnimations } = require('../src/renderer/menu/animation-groups');
  const names = ['idle', 'click'].flatMap((dir) => (
    fs.readdirSync(path.join(ROOT, 'assets/animations', dir)).filter((f) => f.endsWith('.webm'))
  ));
  const groups = groupAnimations(names.map((name) => ({ name, path: name })));
  const grouped = groups.flatMap((group) => group.items.map((item) => item.name));
  assertEqual(grouped.length, names.length, '分組後的動作數量');
  assertEqual(new Set(grouped).size, names.length, '動作不應重複');
  assert(!groups.some((group) => group.label === '其他'), '內建動畫應有明確分組');
  assertEqual(groupAnimations([{ name: 'custom.webm', path: 'custom.webm' }])[0].label, '其他', '自訂動畫的分組');
});

check('使用者角色從資料目錄載入，不完整或不存在的角色退回大肥魚', () => {
  const { listCharacters, resolveCharacter, scanCharacterAnimations } = require('../src/main/characters');
  const dir = path.join(CHECK_TMP, 'characters');
  assertEqual(listCharacters(dir).length, 1, '目錄不存在時只有大肥魚');
  fs.mkdirSync(path.join(dir, 'puppy', 'idle'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'broken'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'puppy', 'character.json'), JSON.stringify({ name: '小白' }));
  fs.writeFileSync(path.join(dir, 'puppy', 'idle', '待機.webm'), '');
  assertEqual(listCharacters(dir).map((c) => c.name).join('|'), '大肥魚|小白', '角色清單');
  const { idle, click } = scanCharacterAnimations('puppy', dir);
  assertEqual(idle.length + click.length, 1, '動畫數量');
  assert(path.isAbsolute(idle[0].path) && fs.existsSync(idle[0].path), '使用者角色的動畫要用絕對路徑');
  assertEqual(resolveCharacter('broken', dir), 'default', '不完整的角色');
  assertEqual(resolveCharacter('../../src', dir), 'default', '不存在的角色');
  assert(!path.isAbsolute(scanCharacterAnimations('default', dir).idle[0].path), '大肥魚維持相對路徑');
});

check('角色包匯入：正確分類、可更新，拒絕危險或無效的 zip 且不留殘檔', () => {
  const AdmZip = require('adm-zip');
  const { importCharacterPack } = require('../src/main/character-importer');
  const { scanCharacterAnimations } = require('../src/main/characters');
  const dir = path.join(CHECK_TMP, 'imported');
  const webm = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.from('fixture')]);
  const config = {
    pets: [{ name: '測試狗' }],
    animations: { idle: ['idle'], drag: ['hang'], clicks: ['hop'], categories: [{ actions: ['hop', 'read'] }], turn: ['turn'] }
  };
  const pack = (file, { id = 'pup', names = ['idle', 'hang', 'hop', 'read', 'turn'], data = webm, tweak } = {}) => {
    const zip = new AdmZip();
    zip.addFile(`${id}-config.json`, Buffer.from(JSON.stringify(config)));
    for (const n of names) zip.addFile(`${id}-animation/${n}.webm`, data);
    zip.addFile('install.ps1', Buffer.from('不應被解壓'));
    if (tweak) tweak(zip);
    const out = path.join(CHECK_TMP, file);
    zip.writeZip(out);
    return out;
  };
  const list = () => (fs.existsSync(dir) ? fs.readdirSync(dir).sort().join('|') : '');
  const names = (items) => items.map((i) => i.name).sort().join('|');

  const result = importCharacterPack(pack('good.zip'), dir);
  assertEqual(`${result.id}/${result.name}/${result.count}`, 'pup/測試狗/5', '匯入結果');
  const scanned = scanCharacterAnimations('pup', dir);
  assertEqual(names(scanned.idle), 'idle.webm|read.webm', '閒置');
  assertEqual(names(scanned.click), 'hop.webm', '點擊');
  assertEqual(names(scanned.extra), 'drag.webm|turn.webm', '拖曳與銜接動作');
  assertEqual(fs.readdirSync(path.join(dir, 'pup')).sort().join('|'), 'character.json|click|extra|idle', '其他檔案不解壓');

  const rejects = (label, file, limits) => {
    let error = null;
    try { importCharacterPack(file, dir, limits); } catch (e) { error = e; }
    assert(error, `應該拒絕：${label}`);
    assertEqual(list(), 'pup', `拒絕後不留殘檔：${label}`);
    assertEqual(scanCharacterAnimations('pup', dir).idle.length, 2, `拒絕後原角色不變：${label}`);
  };
  rejects('路徑逃逸', pack('escape.zip', { tweak: (zip) => { zip.addFile('x', webm); zip.getEntry('x').entryName = '../../evil.webm'; } }));
  rejects('符號連結', pack('link.zip', { tweak: (zip) => { zip.addFile('pup-animation/l.webm', webm); zip.getEntry('pup-animation/l.webm').header.attr = (0o120777 << 16) >>> 0; } }));
  rejects('不是 WebM', pack('fake.zip', { data: Buffer.from('MZ not a video') }));
  rejects('覆蓋大肥魚', pack('default.zip', { id: 'default' }));
  rejects('Windows 保留名', pack('reserved.zip', { id: 'con' }));
  rejects('沒有動畫', pack('empty.zip', { names: [] }));
  rejects('多個角色', pack('two.zip', { tweak: (zip) => zip.addFile('b-config.json', Buffer.from('{}')) }));
  rejects('解壓後過大', pack('big.zip'), { maxTotalBytes: 20 });

  importCharacterPack(pack('update.zip', { names: ['idle'] }), dir);
  assertEqual(list(), 'pup', '更新後只有一份');
  assertEqual(fs.readdirSync(path.join(dir, 'pup')).join('|'), 'character.json|idle', '更新會換掉舊動畫');
  fs.writeFileSync(path.join(dir, 'pup', 'character.json'), '{"name":"自己做的"}');
  let refused = false;
  try { importCharacterPack(pack('good.zip'), dir); } catch (e) { refused = true; }
  assert(refused, '不覆蓋使用者自己建立的角色');
});

check('每個角色的動畫勾選分開儲存', () => {
  const Module = require('module');
  const originalLoad = Module._load;
  const storePath = require.resolve('../src/shared/store');
  const cached = require.cache[storePath];
  delete require.cache[storePath];
  let data = { animations: { idlePool: ['舊的勾選.webm'], clickPool: [] } };
  Module._load = function load(request, ...rest) {
    if (request === 'electron-store') return class { get(key) { return data[key]; } set(key, value) { data = { ...data, [key]: value }; } };
    return originalLoad.call(this, request, ...rest);
  };
  try {
    const store = require('../src/shared/store');
    assertEqual(store.getAnimationConfig().idlePool[0], '舊的勾選.webm', '舊配置仍屬於大肥魚');
    store.setCharacter('puppy');
    assertEqual(store.getAnimationConfig().idlePool.length, 0, '新角色預設全部啟用');
    store.setAnimationConfig({ character: 'puppy', idlePool: ['待機.webm'], clickPool: [] });
    // 設定頁載入時還是大肥魚，之後才換角色：要存回大肥魚
    store.setAnimationConfig({ character: 'default', idlePool: ['新的勾選.webm'], clickPool: [] });
    assertEqual(store.getAnimationConfig().idlePool[0], '待機.webm', '小白的勾選');
    store.setCharacter('default');
    assertEqual(store.getAnimationConfig().idlePool[0], '新的勾選.webm', '大肥魚的勾選');
  } finally {
    Module._load = originalLoad;
    delete require.cache[storePath];
    if (cached) require.cache[storePath] = cached;
  }
});

check('渲染行程頁面的資源引用存在', () => {
  const pages = listFiles(SRC, (f) => f.endsWith('.html'));
  const problems = [];
  for (const page of pages) {
    const html = fs.readFileSync(page, 'utf8');
    for (const m of html.matchAll(/(?:src|href)="([^"#:]+)"/g)) {
      const target = path.join(path.dirname(page), m[1]);
      if (!fs.existsSync(target)) problems.push(`${path.relative(ROOT, page)} -> ${m[1]}`);
    }
  }
  assertEqual(problems.length, 0, `引用缺失: ${problems.join(', ')}`);
});

check('渲染行程 getElementById 的 id 都真實存在', () => {
  // JS 與頁面一一對應；動態建立的節點（canvas / 串流氣泡）單獨放行
  const DYNAMIC_IDS = new Set(['placeholder-canvas', 'streaming-message']);
  const pairs = [
    ['src/renderer/pet/pet.js', 'src/renderer/pet/pet.html'],
    ['src/renderer/menu/menu.js', 'src/renderer/menu/menu.html'],
    ['src/renderer/settings/settings.js', 'src/renderer/settings/settings.html'],
    ['src/renderer/bubble/bubble.js', 'src/renderer/bubble/bubble.html'],
    ['src/plugins/llm-chat/renderer/chat.js', 'src/plugins/llm-chat/renderer/chat.html']
  ];
  const problems = [];
  for (const [jsRel, htmlRel] of pairs) {
    const js = readFile(jsRel);
    const html = readFile(htmlRel);
    const ids = new Set([...js.matchAll(/getElementById\('([^']+)'\)/g)].map((m) => m[1]));
    for (const id of ids) {
      if (DYNAMIC_IDS.has(id)) continue;
      if (html.includes(`id="${id}"`)) continue;
      if (new RegExp(`\\.id\\s*=\\s*['"]${id}['"]`).test(js)) continue;
      problems.push(`${jsRel} -> #${id}`);
    }
  }
  assertEqual(problems.length, 0, `引用了不存在的元素: ${problems.join(', ')}`);
});

check('外掛宣告的設定項與外掛程式碼使用的一致', () => {
  const manifest = JSON.parse(readFile('src/plugins/llm-chat/plugin.json'));
  const declared = new Set(manifest.contributes.settings.fields.map((f) => f.key));
  const code = readFile('src/plugins/llm-chat/main.js');
  const used = new Set([...code.matchAll(/merged\.([A-Za-z0-9_]+)/g)].map((m) => m[1]));

  const missing = [...used].filter((key) => !declared.has(key));
  assertEqual(missing.length, 0, `程式碼使用但未宣告的設定項: ${missing.join(', ')}`);
  const unused = [...declared].filter((key) => !used.has(key));
  assertEqual(unused.length, 0, `已宣告但程式碼未使用的設定項: ${unused.join(', ')}`);
});

check('使用者可見文案中不出現「資源回收筒」', () => {
  const files = [
    ...listFiles(SRC, (f) => /\.(js|html|json)$/.test(f)),
    path.join(ROOT, 'package.json')
  ];
  const offenders = files.filter((file) => fs.readFileSync(file, 'utf8').includes('資源回收筒'));
  assertEqual(offenders.length, 0, `仍有文案提到資源回收筒: ${offenders.map((f) => path.relative(ROOT, f)).join(', ')}`);
});

try {
  fs.rmSync(CHECK_TMP, { recursive: true, force: true });
} catch (e) { /* 臨時目錄清理失敗不影響結果 */ }

}

// ============================================================================
// 結果
// ============================================================================

main().then(() => {
console.log(`\n${'─'.repeat(60)}`);
if (failures.length === 0) {
  console.log(`✅ 自檢通過：${passed} 項全部通過`);
  process.exit(0);
} else {
  console.log(`❌ 自檢失敗：${passed} 項通過，${failures.length} 項失敗`);
  for (const f of failures) console.log(`   - ${f.name}: ${f.error}`);
  process.exit(1);
}
});
