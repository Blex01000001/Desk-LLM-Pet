# 🧩 DeskLLMPet 外掛開發指南

本文件介紹 DeskLLMPet 的**外掛宿主**與外掛開發介面。所有「可選功能」都以外掛形式存在：

- 外掛出錯 / 缺失 / 被停用，**本體功能完全不受影響**；
- 本體程式碼不 import 任何具體外掛，外掛也只透過宿主提供的 `ctx` 使用本體能力；
- 刪除某個外掛目錄即可徹底下線該功能，不需要改動一行本體程式碼。

內建外掛：

| 外掛 | 說明 |
|------|------|
| [`llm-chat`](../../src/plugins/llm-chat) | AI 對話視窗（多會話、串流回覆、獨立配置） |

> 🛒 更多可選外掛與收錄資訊見 [DeskLLMPet 外掛市場](https://github.com/isKage/desk-llm-pet-plugins-market)。

---

## 1. 目錄結構

```
src/plugins/                     # 內建外掛（唯讀，隨應用打包）
├── plugin-manager.js            # 宿主：發現 / 校驗 / 啟用 / 解除安裝 / 選單 / 設定 / IPC
├── manifest.js                  # 清單規範化與校驗（純函式）
├── plugin-installer.js          # 外掛包校驗、解壓、安裝、解除安裝
├── README.md                    # 指向本文件
└── <builtin-plugin>/            # 一個目錄 = 一個外掛
    ├── plugin.json              # 清單（必需）
    ├── main.js                  # 主行程入口（必需）
    ├── preload.js               # 渲染行程橋（可選）
    └── renderer/                # 外掛頁面（可選）

<userData>/plugins/<plugin-id>/   # 使用者安裝/手動放入的外掛
<userData>/plugin-data/<plugin-id>/ # 外掛私有資料
```

> 以 `_` 或 `.` 開頭的目錄會被宿主忽略，可用來放外掛共用的工具程式碼。使用者外掛從 `.dlmpet` 安裝後也使用同一套目錄結構。

---

## 2. 清單 `plugin.json`

```json
{
  "id": "my-plugin",
  "name": "我的外掛",
  "version": "1.0.0",
  "description": "一句話說明",
  "author": "you",
  "apiVersion": 1,
  "main": "main.js",
  "preload": "preload.js",
  "enabled": true,
  "contributes": {
    "petMenu":  [{ "command": "open", "label": "開啟我的外掛", "icon": "🧩", "order": 10 }],
    "trayMenu": [{ "command": "open", "label": "開啟我的外掛", "icon": "🧩" }],
    "settings": {
      "title": "我的外掛",
      "icon": "🧩",
      "description": "面板頂部的說明文字",
      "fields": [
        { "key": "apiKey",     "label": "API Key", "type": "password", "default": "" },
        { "key": "model",      "label": "模型",     "type": "text",     "default": "deepseek-chat" },
        { "key": "temperature","label": "隨機性",   "type": "number",   "default": 0.7, "min": 0, "max": 2, "step": 0.1 },
        { "key": "stream",     "label": "串流輸出", "type": "boolean",  "default": true },
        { "key": "prompt",     "label": "提示詞",   "type": "textarea", "default": "", "rows": 3 },
        { "key": "mode",       "label": "模式",     "type": "select",   "default": "a",
          "options": [{ "value": "a", "label": "模式 A" }, { "value": "b", "label": "模式 B" }] }
      ],
      "actions": [{ "id": "test", "label": "🔗 測試連線", "style": "secondary" }]
    }
  }
}
```

欄位說明：

| 欄位 | 必填 | 說明 |
|------|:---:|------|
| `id` | ✅ | 外掛唯一標識，小寫，只允許字母數字和 `. _ -`，且必須以字母/數字開頭 |
| `name` / `version` / `description` | ✅ | 展示資訊；`version` 使用 semver（如 `1.0.0`） |
| `author` | | 作者名，顯示在外掛管理列表 |
| `apiVersion` | | 宿主 API 版本，預設為 `1`；大於宿主版本時拒絕載入 |
| `main` | | 主行程入口，預設 `main.js`，必須位於外掛目錄內 |
| `preload` | | 外掛視窗的預載入腳本，由宿主統一注入到 `ctx.createWindow` 建立的視窗 |
| `enabled` | | 顯式設為 `false` 可整體停用該外掛（UI 中不可開啟） |
| `contributes.petMenu` | | 桌寵右鍵選單項，`command` 為命令標識 |
| `contributes.trayMenu` | | 系統匣選單項 |
| `contributes.settings` | | 設定頁面板（通用表單，本體負責渲染與存取） |

> 任何一項校驗失敗只會讓**該外掛**被跳過，終端會列印 `⚠️ 外掛載入失敗 [id]: 原因`。

---

## 3. 主行程入口 `main.js`

```js
module.exports = {
  /** 啟用：註冊 IPC、監聽命令、準備資源；應儘快返回，不要在這裡做網路請求 */
  activate(ctx) {
    ctx.ipc.handle('ping', () => ({ pong: Date.now() }));

    ctx.onCommand((command, payload) => {
      if (command === 'open') openMyWindow(ctx);
    });

    ctx.onSettingsAction(async (actionId, values) => {
      if (actionId !== 'test') return { success: false, error: '未知動作' };
      return { success: true, message: '✅ 連線成功' };
    });

    ctx.onDeactivate(() => { /* 清理定時器 / 取消請求 */ });
  },

  /** 可選：宿主解除安裝外掛時呼叫 */
  deactivate(ctx) {}
};
```

### `ctx` 能力總覽

| 成員 | 說明 |
|------|------|
| `ctx.id / name / version / description / author / apiVersion / origin / dir / manifest` | 基本資訊、來源與外掛目錄 |
| `ctx.log(...) / ctx.warn(...)` | 帶外掛前綴的日誌 |
| `ctx.resolve(...paths)` | 解析外掛目錄內的絕對路徑 |
| `ctx.ipc.handle(channel, handler)` | 註冊 `invoke` 處理器，真實通道為 `plugin:<id>:<channel>` |
| `ctx.ipc.on(channel, handler)` | 註冊單向訊息處理器（同樣自動命名空間化） |
| `ctx.ipc.send(channel, payload)` | 向**本外掛建立的所有視窗**廣播訊息 |
| `ctx.dataDir` | 外掛私有資料目錄 `<userData>/plugin-data/<id>/` |
| `ctx.resolveData(...paths)` | 解析外掛資料目錄內的絕對路徑 |
| `ctx.createStore(name, defaults)` | 外掛私有儲存，落在 `<userData>/plugin-data/<id>/<name>.json` |
| `ctx.createWindow(options)` | 建立外掛視窗，宿主自動注入 `preload`、`contextIsolation: true`、`nodeIntegration: false`，並阻止視窗導航到外掛目錄之外 |
| `ctx.settings.get()` | 讀取本外掛設定（已按清單 `fields` 校驗/裁剪/型別轉換） |
| `ctx.settings.set(values)` | 儲存設定並通知 `onSettingsChanged` |
| `ctx.onCommand(fn)` | 選單項點擊：`fn(command, payload)` |
| `ctx.onSettingsAction(fn)` | 設定頁動作按鈕：`fn(actionId, values)`，可返回 `{ success, message }` |
| `ctx.onSettingsChanged(fn)` | 設定儲存後：`fn(values)` |
| `ctx.onDeactivate(fn)` | 解除安裝回呼 |
| `ctx.host.app / BrowserWindow / shell / dialog` | Electron 物件（宿主注入，便於脫離 GUI 自檢） |
| `ctx.host.getSharedLLMConfig()` | 唯讀共享 LLM 配置，可用於預設回退；拿不到時返回 `null` |
| `ctx.host.openSettings()` | 開啟本體設定視窗，返回是否成功（可能為 `null`） |

**約定**

1. `activate` 必須是**冪等且快速**的：只註冊處理器，網路請求等重活留到使用者真正觸發時再做。
2. 通道名不要帶 `plugin:` / `plugins:` 前綴，宿主會自動加。
3. 所有外部依賴都要兜底：`ctx.host.*` 的服務可能不存在。
4. 不要在外掛裡修改本體的配置檔案 —— 唯讀宿主服務已經夠用。

---

## 4. 渲染行程

`preload.js` 裡的通道名需要與主行程一致：

```js
const { contextBridge, ipcRenderer } = require('electron');
const channel = (name) => `plugin:my-plugin:${name}`;

contextBridge.exposeInMainWorld('myAPI', {
  ping: () => ipcRenderer.invoke(channel('ping')),
  onSomething: (cb) => ipcRenderer.on(channel('something'), (e, data) => cb(data))
});
```

視窗由外掛自己在主行程建立：

```js
const path = require('path');
const win = ctx.createWindow({ width: 800, height: 600, show: false });
win.loadFile(path.join(ctx.dir, 'renderer', 'index.html'));
win.once('ready-to-show', () => win.show());
```

---

## 5. 宿主註冊表 IPC（本體 ↔ 外掛）

本體渲染行程（桌寵 / 設定頁）透過這些通道消費外掛貢獻，外掛無需關心：

| 通道 | 用途 |
|------|------|
| `plugins:list` | 已載入的外掛列表 |
| `plugins:get-pet-menu` | 桌寵右鍵選單項 |
| `plugins:get-tray-menu` | 系統匣選單項 |
| `plugins:run-command` | 觸發外掛命令 `(pluginId, command, payload)` |
| `plugins:get-settings-sections` | 設定面板定義（標題 / 欄位 / 動作） |
| `plugins:get-settings` / `plugins:set-settings` | 讀寫外掛設定 |
| `plugins:run-settings-action` | 觸發設定頁動作按鈕 |
| `plugins:changed`（主→渲染） | 外掛載入變化，渲染行程可據此重新整理選單 |

---

## 6. 發布與外掛市場

外掛開發完成、本地測試通過後：

1. 用 `npm run pack:plugin -- <外掛目錄>` 生成 `.dlmpet`；
2. 在外掛自己的倉庫 / GitHub Release 上傳外掛包；
3. 到 [DeskLLMPet 外掛市場](https://github.com/isKage/desk-llm-pet-plugins-market) 提交收錄或發布資訊；
4. 使用者即可在 **設定 → 🧩 外掛** 中安裝。

發布時建議寫清楚：

- 適用版本（`apiVersion` / 最低主程式版本）；
- 外掛用途、權限與網路存取說明；
- 安裝/解除安裝後是否需要保留資料；
- 更新日誌與問題回饋地址。

> 外掛市場目前是 GitHub 倉庫形式；提交方式、索引格式與審核規則以市場倉庫說明為準。

## 7. 自檢

```bash
npm run check           # 靜態自檢（不需要 GUI，秒級）
npm run check:renderer  # 真實 Electron 渲染行程冒煙測試（會短暫建立隱藏視窗）
```

`npm run check` 會做這些事：

1. 對 `src` 下所有 `.js` 執行 `node --check`（語法檢查）；
2. 用假 Electron / 記憶體儲存啟動宿主，校驗所有 `plugin.json`；
3. 模擬載入外掛、拉取選單與設定面板、派發命令與設定動作，確認擴充點可用；
4. 斷言本體核心檔案**不引用任何具體外掛**（外掛化隔離），且資源回收筒功能已徹底移除；
5. 校驗 IPC 通道與預載入腳本一一對應、頁面元素引用存在；
6. 執行外掛安裝器測試（包校驗、路徑安全、安裝/解除安裝、舊資料遷移）；
7. 校驗文件相對連結有效。

`npm run check:renderer` 會真正載入桌寵 / 設定 / 對話三個頁面，驗證
preload 橋、外掛選單注入、設定面板動態渲染與整條 IPC 往返鏈路。
若所在環境的 Chromium 沙箱不可用（例如容器或受限終端），追加 `--no-sandbox`：

```bash
npx electron scripts/smoke-renderer.js --no-sandbox
```

新增外掛後請至少跑一次 `npm run check`，確保不會拖垮宿主。

外掛打包與發布見 [打包外掛](packaging.md)；使用者安裝/管理見 [安裝與管理外掛](installing.md)。
