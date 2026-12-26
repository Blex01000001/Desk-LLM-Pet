# 更新日誌

本檔案是 DeskLLMPet **唯一的版本與發布記錄**。版本號以 [`package.json`](package.json) 的 `version` 為準，發布時由 `npm run release:prepare -- <版本>` 同步更新；GitHub Release 的正文由 `scripts/release-notes.js` 從本檔案提取。

格式參考 [Keep a Changelog](https://keepachangelog.com/zh-TW/1.1.0/)，版本號遵循 [Semantic Versioning](https://semver.org/lang/zh-TW/)。

## [Unreleased]

### 新增

- 內建 [dsh-pet](https://github.com/PC2005-cloud/dsh-pet) 的全部 115 個動畫：閒置 107 個、點擊反應 8 個（形象授權 CC BY-NC-SA 4.0，不得商用）。
- 右鍵選單新增「選擇動作」：先選分組再選動作，桌寵會立刻播放一遍，播完回到隨機閒置動畫。
- 「寵物大小」改為拖動時立即套用，以原始解析度的百分比顯示；最大為目前動畫的原始解析度（按螢幕實際像素計算），原本設得更大的會自動縮到上限。縮放時桌寵腳下的位置保持不動。

- 右鍵選單新增「切換角色」；每個角色的動畫勾選分開儲存，自己的角色放在使用者資料目錄的 `characters/`，更新程式不會動到。
- 「切換角色」可以匯入 dsh-pet 格式的角色包 `.zip`，匯入後立刻換上。

### 變更

- 介面、AI 對話外掛、程式註解與文件全部改為繁體中文（台灣用語）；動畫素材檔名不變，設定頁以繁體顯示。
- **Electron 28 → 45**：Electron 28 早已停止維護，存在已公開的高風險漏洞；升級到仍受官方支援的版本。
- macOS 最低系統版本提高到 **macOS 13（Ventura）**；Windows 仍為 Windows 10 及以上。
- 從原始碼執行需要 Node.js 22.12+，CI 同步改用 Node 22。
- Electron 不再透過 `postinstall` 下載，改為第一次執行 `npm start` 時下載。
- 選擇動畫檔案和外掛包的對話方塊，每次都從「下載」目錄開啟（Electron 43 起的預設行為）。

### 修復

- 每次換動作時桌寵會短暫變透明再出現的問題；現在下一個動作準備好才換上，中間不中斷。
- 右鍵選單沒有超出螢幕時也會出現捲軸、較長的文字被截斷的問題。
- Windows 上桌寵、氣泡和右鍵選單可能失去置頂、一直被其他視窗擋住的問題；現在它們也會顯示在工作列之上。
- 拖入 `.dlmpet` 安裝外掛改用 `webUtils.getPathForFile` 讀取路徑（新版 Electron 已移除 `File.path`）。

### 安全

- 升級 `adm-zip` 至 0.6.1：修復惡意外掛包可借符號連結覆蓋任意檔案、或以虛報的解壓大小耗盡記憶體的漏洞。
- 升級 `fast-uri` 與打包工具 `electron-builder`（24 → 26），`npm audit --omit=dev` 不再報告漏洞。

## [1.2.0] - 2026-11-03

> [對比 v1.1.1 的完整變更](https://github.com/isKage/desk-llm-pet/compare/v1.1.1...v1.2.0)

這一版的核心是**外掛框架**：外掛可以像 Minecraft 模組一樣打包成 `.dlmpet`，在設定頁選擇或拖入即可安裝，安裝後立即生效，不需要改專案程式碼。同時修復了內建 AI 對話請求偶發 `read ECONNRESET` 的問題。

### 新增

- 🧩 **外掛框架**：內建/使用者外掛雙目錄發現、啟用/停用、熱重載、安裝/解除安裝、舊資料遷移。
- 📦 **一鍵安裝外掛**：設定 → 🧩 外掛，選擇或拖入 `.dlmpet` 外掛包；也可以放進外掛目錄後點「重新掃描」自動安裝。
- 🔍 **安裝前校驗**：預覽名稱/版本/作者/大小，校驗包結構、路徑安全、大小限制與來源；解除安裝時可選擇保留外掛資料。
- 📚 **外掛開發與打包**：新增外掛開發/安裝/打包文件與 `npm run pack:plugin`，可選外掛可以獨立打包裝進主程式。
- 🐾 **可選範例外掛**：多桌寵克隆（`dlp-multi-pets`），支援克隆多個桌寵、共享主程式設定、右鍵刪除克隆體；該外掛不隨主程式內建，需單獨安裝。
- 🧹 文件統一收斂到 `docs/`，新增 `npm run clean`、文件連結檢查與外掛安裝器回歸測試。

### 修復

- **AI 對話網路請求失敗（`read ECONNRESET`）**：對話請求補充 `User-Agent`，避免被 API 邊緣節點當作異常流量重置連線；餘額查詢請求也補上同樣標識。
- 聊天視窗的網路錯誤提示改為「請檢查網路連線，或稍後重試」，不再一律提示檢查配置。

### 變更

- 版本號只由 `package.json` 決定，發布歷史只維護 `CHANGELOG.md`；Release 正文由 `release-notes.js` 從本檔案提取。
- 設定頁文案精簡，去掉檔案路徑、公式和實現細節；設定頁「關於」版本號改為執行時讀取。
- 移除打包配置中未使用的 `extraResources`，避免安裝包重複攜帶素材。

### 下載與升級

- 安裝包：[GitHub Release v1.2.0](https://github.com/isKage/desk-llm-pet/releases/tag/v1.2.0)
  - macOS（Apple Silicon）：`DeskLLMPet-1.2.0-arm64.dmg`
  - macOS（Intel）：`DeskLLMPet-1.2.0.dmg`
  - Windows x64：`DeskLLMPet.Setup.1.2.0.exe`
- **Windows**：雙擊新版 `.exe` 原地覆蓋升級；**macOS**：雙擊 `.dmg`，把應用拖進「應用程式」選 **替換**。
- 配置、內建外掛資料與已安裝外掛都會保留；升級前先在系統匣「退出」舊版本（應用是單一實例）。
- 安裝包仍未做程式碼簽名 / 公證：macOS 首次開啟需右鍵 → 開啟，Windows 可能彈 SmartScreen。

## [1.1.1] - 2026-11-02

> [對比 v1.1.0 的完整變更](https://github.com/isKage/desk-llm-pet/compare/v1.1.0...v1.1.1)

這一版是兩個社群貢獻的修復，沒有新增功能，建議所有使用者升級：Windows 高 DPI 縮放下拖動桌寵會越來越大的問題，以及右鍵選單偶爾跳到螢幕左上角的問題。

### 修復

- 🪟 **Windows 非整數 DPI 縮放下拖動桌寵尺寸累積增大**（[#1](https://github.com/isKage/desk-llm-pet/issues/1) / [#2](https://github.com/isKage/desk-llm-pet/pull/2)，感謝 [@fine259](https://github.com/fine259)）
  150% 等縮放下，拖動時重複使用系統取整後的實際視窗尺寸會產生累積誤差，拖幾次寵物就明顯膨脹。現在每次移動都按 scale/crop 重新計算尺寸，連續 200 次移動後視窗仍保持原尺寸。
- 🖱 **右鍵選單跳到螢幕左上角**（[#4](https://github.com/isKage/desk-llm-pet/pull/4)，感謝 [@kudoumakoto6523-design](https://github.com/kudoumakoto6523-design)）
  首次展示後選單錨點被清空，遲到的尺寸回報或 250ms 兜底定時器會把選單定位到 (0,0)。現在保留本次開啟的錨點，只有尺寸真正變化時才重新貼回滑鼠位置。

### 工程化

- 新增 `scripts/check-menu-anchor.js` 回歸測試並接入 `npm run check`（反向驗證：還原修復後測試會失敗）。
- 新增 GitHub Actions：PR 自動執行 `npm run check`；推送 `v*` tag 自動構建 macOS / Windows 安裝包並發布 Release。
- 新增 `CONTRIBUTING.md` 與 Issue / PR 模板。

### 下載與升級

- 安裝包：[GitHub Release v1.1.1](https://github.com/isKage/desk-llm-pet/releases/tag/v1.1.1)
  - macOS（Apple Silicon）：`DeskLLMPet-1.1.1-arm64.dmg`
  - macOS（Intel）：`DeskLLMPet-1.1.1.dmg`
  - Windows x64：`DeskLLMPet.Setup.1.1.1.exe`
- **Windows**：直接雙擊新版 `.exe`，安裝程式會原地覆蓋升級，配置在 `%APPDATA%\deskllmpet` 不會丟。
- **macOS**：雙擊 `.dmg` 掛載 → 把 `DeskLLMPet.app` 拖進「應用程式」→ 提示已存在時選 **替換**，配置在 `~/Library/Application Support/deskllmpet` 不會丟。
- ⚠️ 仍然**沒有內建自動更新**，請到 Release 頁面手動下載覆蓋安裝；升級前先在系統匣「退出」舊版本（應用是單一實例）。
- ⚠️ 安裝包**未做程式碼簽名 / 公證**：macOS 首次開啟需「右鍵 → 開啟」或在隱私與安全性裡允許，Windows 可能彈 SmartScreen（更多資訊 → 仍要執行）。

## [1.1.0] - 2026-09-27

> [對比 v1.0.0 的完整變更](https://github.com/isKage/desk-llm-pet/compare/v1.0.0...v1.1.0)

這一版把桌寵升級成**可外掛化擴充**的桌寵：新增 API 餘額氣泡、雙擊互動 + 自訂語句、視窗裁剪，重做了右鍵選單，AI 對話改造為內建外掛。

### 新增

- 🧩 **外掛化架構**：選單 / 系統匣 / 設定頁 / IPC / 獨立視窗 / 獨立儲存都可被外掛擴充；外掛出錯只跳過它，本體照常執行。
- 💰 **API 餘額氣泡**：獨立氣泡視窗，雙擊桌寵查詢並展示 DeepSeek 餘額卡片；支援定時展示、氣泡大小與位置調節、失敗提示。
- 💬 **雙擊互動 + 自訂語句**：單擊只播反應動畫，**雙擊**才彈氣泡；關閉餘額展示後，雙擊隨機說一句你自己寫的語句（設定 → 寵物設定 → 餘額氣泡，可編輯可預覽）。
- ✂️ **視窗裁剪**：視窗只保留動畫主體，寵物大小不變，桌面佔用更小（支援畫面偏移）。

### 下載與升級

- 安裝包：[GitHub Release v1.1.0](https://github.com/isKage/desk-llm-pet/releases/tag/v1.1.0)
  - macOS（Apple Silicon）：`DeskLLMPet-1.1.0-arm64.dmg`
  - macOS（Intel）：`DeskLLMPet-1.1.0.dmg`
  - Windows x64：`DeskLLMPet.Setup.1.1.0.exe`
- **Windows**：直接雙擊新版 `.exe`，安裝程式會**原地覆蓋升級**（沿用上次的安裝目錄，不會多出應用條目）；桌寵在執行會提示先關閉。配置在 `%APPDATA%\deskllmpet`，不會丟。
- **macOS**：雙擊 `.dmg` 掛載 → 把 `DeskLLMPet.app` 拖進「應用程式」→ 提示已存在時選 **替換**。配置在 `~/Library/Application Support/deskllmpet`，不會丟。
- ⚠️ 目前**沒有內建自動更新**，請到 Release 頁面手動下載覆蓋安裝；升級前先在系統匣「退出」舊版本（應用是單一實例）。
- ⚠️ 從 v1.0.0 升級：舊版「AI 對話」的歷史記錄不會自動遷移；模型 / 溫度等參數改到「設定 → AI 對話」，API Key 與動畫配置繼續沿用。

## [1.0.0] - 2026-08-20

首個公開版本。

### 新增

- 透明桌面寵物視窗、WebM 動畫播放、隨機閒置動畫、點擊反應、拖曳移動。
- 右鍵選單、系統匣、視覺化設定頁。
- DeepSeek API 餘額查詢與氣泡展示。
- 內建 AI 對話（多會話、串流回覆、本地儲存）。
- Windows / macOS 安裝包。

### 已知說明

- 安裝包未做程式碼簽名 / 公證；macOS 首次開啟需「右鍵 → 開啟」或在隱私與安全性裡允許，Windows 可能彈 SmartScreen。
- 需要自備 DeepSeek API Key；系統要求 macOS 10.15+ / Windows 10、11 x64。
