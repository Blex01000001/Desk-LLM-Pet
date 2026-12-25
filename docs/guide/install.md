# 安裝、升級與解除安裝

## 1. 下載安裝包（推薦）

從 [Releases](https://github.com/isKage/desk-llm-pet/releases/latest) 頁面下載對應平台的安裝包。檔名會帶當前版本號：

macOS 需要 macOS 13（Ventura）或更高版本，Windows 需要 Windows 10 或更高版本。

| 平台 | 檔案 |
|---|---|
| 🍎 macOS（Apple Silicon / M1–M4） | `DeskLLMPet-<version>-arm64.dmg` |
| 🍎 macOS（Intel） | `DeskLLMPet-<version>.dmg` |
| 🪟 Windows x64 | `DeskLLMPet Setup <version>.exe` |

> 本地打包產物檔名裡是空格，上傳到 GitHub 後通常顯示成點（`DeskLLMPet.Setup.<version>.exe`），是同一個檔案。

### macOS

1. 下載 `.dmg`，雙擊掛載。
2. 把 `DeskLLMPet.app` 拖進「應用程式」。
3. 首次開啟如果提示「無法驗證開發者」，到 **系統設定 → 隱私與安全性** 點 **仍要開啟**。
4. 啟動後桌面上會出現桌寵。

### Windows

1. 下載 `.exe`，雙擊執行。
2. 選擇安裝路徑，依安裝精靈完成。
3. 安裝完成後會自動建立桌面和開始選單捷徑。

> 安裝包未做程式碼簽名 / 公證：macOS 可能需要右鍵 → 開啟，Windows 可能彈 SmartScreen（更多資訊 → 仍要執行）。

## 2. 從原始碼執行

要求 Node.js 22.12+（CI 使用 Node 22）。

```bash
git clone https://github.com/isKage/desk-llm-pet.git
cd DeskLLMPet
npm install
npm run dev
```

打包：

```bash
npm run build:mac   # macOS：x64 + arm64
npm run build:win   # Windows：NSIS x64
npm run build:all   # 兩個平台
```

產物在 `dist/`，檔名取自 `package.json` 的 `version`。發布前用 `npm run release:prepare -- <version>` 統一更新版本號與 `CHANGELOG.md`。

> macOS 包必須在 macOS 上打；Windows 安裝包可以在 macOS 交叉打包。預設不簽名，使用者首次開啟會看到系統提示。

### Windows：一鍵更新並啟動

雙擊專案根目錄的 `update-and-start.bat`：從 GitHub 下載最新程式碼，依賴有變動時重新安裝，然後啟動桌寵。正在執行的桌寵會先被關閉，再以新版本開啟。

- 需要先裝好 Git 和 Node.js，並且專案是用 `git clone` 下載的。
- 所在分支已經合併到 `main`，或已在 GitHub 上刪除時，會自動切換到 `main`。
- 沒有網路或更新失敗時，會顯示原因，並啟動現有版本。
- 桌寵的執行日誌寫在專案根目錄的 `desk-pet.log`。

## 3. 升級（覆蓋安裝即可）

已安裝舊版本時不需要先解除安裝，配置與外掛資料都會保留：

- **Windows**：直接雙擊新版 `.exe`，安裝程式會識別舊版本並原地覆蓋升級。桌寵正在執行時先退出應用。
- **macOS**：雙擊新 `.dmg` → 把 `DeskLLMPet.app` 拖進「應用程式」→ 提示已存在時選 **替換**。

應用是單一實例：升級前先在系統匣選單點「退出」，否則新實例會被單一實例鎖攔截。

配置與使用者外掛位於 Electron 的 `userData` 目錄：

| 平台 | 路徑 |
|---|---|
| macOS | `~/Library/Application Support/DeskLLMPet`（具體以設定頁顯示的路徑為準） |
| Windows | `%APPDATA%\DeskLLMPet`（具體以設定頁顯示的路徑為準） |

> 不同版本 / 不同安裝方式下應用名可能是 `DeskLLMPet` 或 `deskllmpet`；設定 → 外掛 裡會顯示實際路徑。

> 目前沒有內建自動更新，需要到 Releases 頁面手動下載覆蓋安裝。

## 4. 解除安裝與清理

### macOS

```bash
# 1. 系統匣選單 → 退出
# 2. 刪除應用
rm -rf /Applications/DeskLLMPet.app
# 3. 清理配置、外掛與外掛資料（可選）
rm -rf ~/Library/Application\ Support/DeskLLMPet
```

### Windows

1. **控制面板 → 程式和功能**（或 **設定 → 應用**）找到 `DeskLLMPet` → 解除安裝。
2. 手動清理殘留資料（可選）：刪除 `%APPDATA%\DeskLLMPet`。

> 刪除 `userData` 會同時刪除 API Key、設定、已安裝外掛和外掛資料（如 AI 對話記錄）。只想重置設定時，先備份該目錄。

## 5. 相關文件

- [API 與桌寵配置](configure.md)
- [安裝與管理外掛](../plugins/installing.md)
- [常見問題](faq.md)
