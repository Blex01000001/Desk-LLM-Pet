# 貢獻指南

歡迎 Issue 和 PR。這個專案是一個 Electron 桌面寵物，維護者只有一個人，所以下面幾條能顯著減少來回溝通。

## 開發環境

- Node.js 22.12+（CI 使用 22）
- `npm install`：安裝依賴並生成佔位素材目錄
- `npm start`：啟動應用
- `npm run dev`：開發模式
- `npm run dev:tools`：開發模式並開啟 DevTools

## 提交前必須跑通

```bash
npm run check
```

`npm run check` 會依次執行選單錨點回歸、外掛安裝器測試、文件連結檢查和 `scripts/self-check.js`（靜態結構檢查），CI 也會執行同一條命令。提 PR 前請確認全綠；本機有 GUI 時再跑一次 `npm run check:renderer`。

### 修 Bug 請帶一個會失敗的測試

如果修的是邏輯問題，請新增 `scripts/check-<名字>.js` 並接進 `npm run check`。要求：

1. 用假 Electron / `vm` 載入真實原始碼，不啟動 GUI；
2. **在未修復的程式碼上會失敗**，在修復後通過（提交說明裡寫一句反向驗證結果即可）；
3. 不依賴網路和本機配置。

視窗、DPI、系統匣這類必須在真機驗證的問題，測試之外還要在 PR 裡寫清楚：系統版本、顯示縮放、重現步驟，最好附上螢幕錄影。

## PR 規範

- 一個 PR 只做一件事，不要夾帶無關重構、格式化或版本號改動。
- 說明「改了什麼 / 為什麼 / 怎麼驗證」，並關聯 Issue（`Fixes #123`）。
- 新增依賴、修改 `postinstall` 或打包配置必須在 PR 裡單獨說明。
- 程式碼或測試由 AI 輔助生成時，請在 PR 裡註明工具和人工驗證方式。
- 介面改動請附截圖或 GIF。

## 程式碼結構

| 目錄 | 說明 |
|---|---|
| `src/main/` | 主行程：視窗、系統匣、IPC、選單 |
| `src/preload/` | 各視窗的預載入腳本（僅暴露必要 API） |
| `src/renderer/` | 各視窗頁面（原生 HTML/CSS/JS） |
| `src/shared/` | 主行程共享模組：儲存、DeepSeek API |
| `src/plugins/` | 外掛宿主、清單校驗、外掛安裝器與內建外掛 |
| `docs/` | 使用、外掛、開發與發布文件 |
| `scripts/` | 自檢、回歸、安裝器測試、文件檢查、打包腳本 |

約定：渲染行程不開 `nodeIntegration`，一律走 preload + IPC；視窗位置/尺寸統一用 `setBounds`，不要重複使用系統取整後的實際尺寸。

## 發布流程（維護者）

1. 更新版本號並插入 CHANGELOG 段落：`npm run release:prepare -- <版本>`。
2. 補全 `CHANGELOG.md` 對應版本的內容（新增/修復/變更/下載）。
3. 跑通 `npm run check`（有 GUI 時再跑 `npm run check:renderer`）。
4. 提交並推送 `main`，然後打 tag：`git tag v<版本> && git push origin v<版本>`。
5. tag 會觸發 `release` workflow：自動構建 macOS / Windows 安裝包，並用 `scripts/release-notes.js` 從 `CHANGELOG.md` 提取發布正文。

版本號只以 `package.json` 為準，發布歷史只維護 `CHANGELOG.md`；README 和設定頁不再寫死版本號。詳見 [本地開發與發布](docs/dev/development.md)。

## 安全問題

涉及 API Key、任意程式碼執行、越權 IPC 的問題請不要公開提 Issue，先寄電子郵件到 `iskage@126.com`。
