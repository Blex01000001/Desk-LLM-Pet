# 🧩 外掛目錄

完整開發文件已移到 **[docs/plugins/development.md](../../docs/plugins/development.md)**。

本目錄包含：

| 檔案/目錄 | 說明 |
|---|---|
| `plugin-manager.js` | 外掛宿主：發現、校驗、啟用、解除安裝、選單、設定、IPC |
| `manifest.js` | 清單規範化與校驗（純函式，可脫離 Electron 測試） |
| `plugin-installer.js` | `.dlmpet` 外掛包校驗、解壓、安裝、解除安裝 |
| `llm-chat/` | 內建外掛：AI 對話 |

相關文件：

- 安裝/管理外掛：`docs/plugins/installing.md`
- 打包外掛：`docs/plugins/packaging.md`
- 外掛開發：`docs/plugins/development.md`

> 使用者安裝的外掛不在本目錄，而在 Electron 的 `userData/plugins/` 下；設定 → 🧩 外掛 裡可檢視實際路徑。
