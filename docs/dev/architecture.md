# 技術架構

## 1. 總覽

DeskLLMPet 是一個 Electron 應用：

- **主行程**：視窗、系統匣、IPC、配置儲存、外掛宿主。
- **渲染行程**：桌寵、氣泡、右鍵選單、設定頁、外掛頁面，全部原生 HTML/CSS/JS。
- **preload**：透過 `contextBridge` 暴露最小 API；渲染行程不開 `nodeIntegration`。
- **外掛**：在主行程中執行，透過宿主注入的 `ctx` 使用選單、設定、IPC、視窗、儲存能力；外掛失敗只跳過該外掛。

```text
┌────────────── 主行程 ──────────────┐
│ main.js                            │
│  ├─ pet-window / bubble-window     │
│  ├─ menu-window / settings-window  │
│  ├─ tray                           │
│  ├─ ipc-handlers                   │
│  └─ plugins/plugin-manager         │
│       ├─ manifest.js               │
│       ├─ plugin-installer.js       │
│       └─ builtin plugins           │
└───────────────┬────────────────────┘
                │ IPC（contextBridge）
┌───────────────┴────────────────────┐
│ 渲染行程：pet / bubble / menu /    │
│ settings / 外掛自己的頁面           │
└────────────────────────────────────┘
```

## 2. 目錄結構

```text
DeskLLMPet/
├── src/
│   ├── main/                    # 主行程
│   │   ├── main.js              # 入口、生命週期、外掛初始化
│   │   ├── pet-window.js        # 桌寵透明視窗
│   │   ├── bubble-window.js     # 氣泡懸浮視窗
│   │   ├── menu-window.js       # 右鍵選單視窗（按內容自適應）
│   │   ├── settings-window.js   # 設定視窗
│   │   ├── tray.js              # 系統匣（含外掛選單項）
│   │   ├── characters.js        # 角色清單與動畫掃描
│   │   ├── character-importer.js # 角色包 zip 匯入
│   │   └── ipc-handlers.js      # 本體 IPC
│   ├── preload/                 # 各視窗 preload
│   ├── renderer/                # 各視窗頁面
│   │   ├── pet/
│   │   ├── bubble/
│   │   ├── menu/
│   │   └── settings/            # 設定頁（含外掛管理 + 外掛設定面板）
│   ├── shared/                  # 共享模組
│   │   ├── store.js             # 本體配置
│   │   └── deepseek-api.js      # 餘額查詢
│   └── plugins/                 # 內建外掛與宿主
│       ├── plugin-manager.js    # 發現/校驗/啟用/解除安裝/選單/設定/IPC
│       ├── manifest.js          # 清單規範化與校驗（純函式）
│       ├── plugin-installer.js  # 外掛包校驗、解壓、安裝、解除安裝
│       ├── README.md            # 指向 docs/plugins/development.md
│       └── llm-chat/            # 內建外掛：AI 對話
├── scripts/                     # 自檢、安裝器測試、文件檢查、打包
├── assets/                      # 執行時素材
├── build/                       # 構建期圖示
├── docs/                        # 全部說明文件
└── .github/                     # CI / Release 流水線
```

## 3. 視窗與行程

| 視窗 | 特點 |
|---|---|
| 桌寵 | 透明、無邊框、可拖曳、置頂；按裁剪比例調整視窗大小 |
| 氣泡 | 獨立透明視窗，浮在寵物上方，不攔截滑鼠；大小/偏移可配 |
| 右鍵選單 | 獨立視窗，按內容測量尺寸，貼在滑鼠處，超出螢幕時翻轉/內部捲動 |
| 設定 | 普通視窗；macOS 隱藏標題欄，Windows 自訂標題欄 |
| 外掛視窗 | 由外掛 `ctx.createWindow()` 建立；宿主注入 preload，並阻止導航到外掛目錄外 |

所有視窗位置/尺寸統一用 `setBounds`，避免 Windows 非整數 DPI 下 `setPosition` 取整誤差累積。

## 4. 外掛系統

### 4.1 來源

| 來源 | 路徑 | 可寫 | 說明 |
|---|---|---|---|
| 內建 | `src/plugins/<id>/`（打包後位於 `app.asar`） | 否 | 隨應用發布，可停用不可解除安裝 |
| 使用者安裝 | `app.getPath('userData')/plugins/<id>/` | 是 | 從 `.dlmpet` 安裝或手動放入 |

同 id 衝突時內建優先；使用者外掛被標記為錯誤並跳過。

### 4.2 外掛包

`.dlmpet` 是 ZIP 包，根目錄（或唯一一層包裝目錄）包含 `plugin.json`。安裝時：

1. 唯讀檢查中央目錄與清單，校驗 id / 版本 / `apiVersion` / 路徑安全 / 大小限制；
2. 解壓到 `userData/plugins/.staging/<隨機>`；
3. 再次校驗清單與入口檔案；
4. 舊版本目錄備份到 `.trash`，原子替換到 `plugins/<id>`；
5. 外掛包歸檔到 `.packages/`，狀態寫入 `plugins-state.json`；
6. 熱重載：解除安裝舊記錄、清 `require.cache`、重新發現並啟用。

### 4.3 外掛介面

- `plugin.json` 宣告選單（`contributes.petMenu` / `trayMenu`）、設定面板（`contributes.settings`）、入口 `main`、preload。
- 入口匯出 `activate(ctx)` / `deactivate(ctx)`。
- `ctx` 提供：`ipc.handle/on/send`、`createWindow`、`createStore`、`settings.get/set`、`onCommand`、`onSettingsAction`、`onSettingsChanged`、`onDeactivate`、`host.*`。
- 外掛 IPC 自動命名空間為 `plugin:<id>:<channel>`；宿主註冊表為 `plugins:*`。
- 外掛視窗禁止導航到外掛目錄之外，外鏈交給系統瀏覽器。

### 4.4 資料隔離

- 外掛程式碼：`userData/plugins/<id>/`
- 外掛資料：`userData/plugin-data/<id>/`（`ctx.settings`、`ctx.createStore` 都落在這裡）
- 安裝狀態：`userData/plugins-state.json`
- 本體配置：Electron Store 預設的 `config.json`

舊版本把外掛資料放在 `userData/plugins/<id>/`；升級後首次啟動會自動遷移到 `plugin-data/`。

## 5. IPC 與安全

- 渲染行程一律透過 preload + IPC，`contextIsolation: true`、`nodeIntegration: false`。
- 本體 IPC 通道集中在 `ipc-handlers.js`；外掛註冊表通道在 `plugin-manager.js`。
- 外掛管理（安裝/解除安裝/啟用/重新載入/開啟目錄）只允許設定視窗呼叫，主行程校驗 sender URL。
- 外掛本身不沙箱，擁有主行程 Node.js 權限；安裝前必須確認來源可信。
- API Key 只存本地，不上傳。

## 6. 相關文件

- [外掛開發指南](../plugins/development.md)
- [安裝與管理外掛](../plugins/installing.md)
- [本地開發與發布](development.md)
