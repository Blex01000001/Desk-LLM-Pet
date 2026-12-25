# 本地開發與發布

## 1. 環境

- Node.js 22.12+（CI 使用 22，見 `.nvmrc`）
- Windows / macOS

```bash
npm install       # 安裝依賴並生成佔位素材目錄
npm start         # 啟動
npm run dev       # 開發模式
npm run dev:tools # 開發模式 + DevTools
```

> 應用是單一實例。改了程式碼後先在系統匣「退出」舊實例，再重新啟動，否則跑的還是舊程式碼。

## 2. 常用命令

| 命令 | 作用 |
|---|---|
| `npm run check` | 靜態自檢：語法、選單錨點、外掛安裝器、文件連結、外掛宿主與結構一致性 |
| `npm run check:renderer` | 真實 Electron 冒煙測試：桌寵/選單/設定/對話頁面 + IPC 往返 |
| `npm run check:docs` | 只檢查 Markdown/HTML 相對連結 |
| `npm run check:installer` | 只跑外掛安裝器測試（不需要 GUI） |
| `npm run clean` | 清理 `dist/`、`.smoke-userdata/`、`.DS_Store` 等本地生成物 |
| `npm run pack:plugin -- <外掛目錄>` | 打包 `.dlmpet` 外掛包 |
| `npm run release:prepare -- <版本>` | 更新版本號 + 插入 CHANGELOG 佔位 |
| `npm run release:notes -- v<版本>` | 從 CHANGELOG 提取 GitHub Release 正文 |

受限環境（容器 / 無 GUI 沙箱）跑冒煙測試可加 `--no-sandbox`：

```bash
npx electron scripts/smoke-renderer.js --no-sandbox
```

## 3. 程式碼約定

- 渲染行程不開 `nodeIntegration`，一律走 preload + IPC。
- 視窗位置/尺寸統一用 `setBounds`，不要重複使用系統取整後的實際尺寸。
- 外掛只透過宿主 `ctx` 使用本體能力；本體核心檔案不 import 具體外掛。
- 新增外掛安裝相關邏輯時，必須同時更新安裝器測試與 self-check。
- 新增依賴、修改 `postinstall` 或打包配置，需在 PR 說明中單獨列出。

## 4. 版本與發布

### 4.1 單一來源

- **版本號**：只改 `package.json` 的 `version`（由腳本同步 `package-lock.json`）。
- **發布歷史**：只維護 `CHANGELOG.md`。
- `README.md`、`settings.html` 不再寫死當前版本；設定頁版本號由主行程動態注入。
- GitHub Release 正文由 `.github/workflows/release.yml` 呼叫 `scripts/release-notes.js` 從 CHANGELOG 提取。

### 4.2 發布步驟

1. 更新版本號並插入 CHANGELOG 段落：

   ```bash
   npm run release:prepare -- 1.2.0
   ```

2. 補全 `CHANGELOG.md` 中 `## [1.2.0]` 的內容（新增/修復/變更/下載）。
3. 跑通：

   ```bash
   npm run check
   npm run check:renderer
   ```

4. 提交並推送 `main`。
5. 打 tag 並推送：

   ```bash
   git tag v1.2.0
   git push origin v1.2.0
   ```

6. tag 觸發 `release` workflow：構建 macOS / Windows 安裝包，從 CHANGELOG 提取正文，發布 GitHub Release。

> 維護者只有一個人，發布前請確認 README / CHANGELOG / Release 頁面資訊一致。

## 5. 發布檢查清單

- [ ] `package.json` 版本已更新，`package-lock.json` 同步
- [ ] `CHANGELOG.md` 有當前版本段落，內容完整
- [ ] `npm run check` 全綠
- [ ] `npm run check:renderer` 全綠（本機有 GUI 時）
- [ ] 至少一次打包驗證：`npm run build:mac` 或 `npm run build:win`
- [ ] 安裝包能啟動，設定頁版本號正確
- [ ] 內建外掛（AI 對話）能開啟，使用者外掛安裝/解除安裝正常
- [ ] tag 推送後 Release 正文來自 CHANGELOG

## 6. 相關文件

- [技術架構](architecture.md)
- [外掛開發指南](../plugins/development.md)
- [外掛打包](../plugins/packaging.md)
- [貢獻指南](../../CONTRIBUTING.md)
