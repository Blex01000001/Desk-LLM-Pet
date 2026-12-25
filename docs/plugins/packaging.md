# 打包外掛

外掛包是一個 ZIP 檔案，推薦使用 `.dlmpet` 副檔名。應用會校驗包結構、清單、路徑安全和大小限制。

## 1. 目錄結構

```text
my-plugin/
├── plugin.json          # 必需
├── main.js              # 主行程入口（預設）
├── preload.js           # 可選
├── renderer/            # 可選，外掛自己的頁面
│   ├── index.html
│   ├── index.js
│   └── index.css
└── LICENSE / README.md  # 可選
```

`plugin.json` 必須在包根目錄，或位於唯一一層包裝目錄中；不要出現兩個 `plugin.json`，也不要根目錄與包裝目錄混放。

## 2. 清單範例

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
    "petMenu": [{ "command": "open", "label": "開啟我的外掛", "icon": "🧩", "order": 10 }],
    "trayMenu": [{ "command": "open", "label": "開啟我的外掛", "icon": "🧩" }],
    "settings": {
      "title": "我的外掛",
      "icon": "🧩",
      "description": "面板說明",
      "fields": [
        { "key": "apiKey", "label": "API Key", "type": "password", "default": "" }
      ],
      "actions": [{ "id": "test", "label": "🔗 測試連線", "style": "secondary" }]
    }
  }
}
```

欄位說明見 [外掛開發指南](development.md)。

## 3. 使用打包腳本

```bash
# 預設輸出到 dist-plugins/
npm run pack:plugin -- path/to/my-plugin

# 指定輸出目錄
node scripts/pack-plugin.js path/to/my-plugin --out ./release-plugins
```

輸出檔名：`<id>-<version>.dlmpet`。

腳本會：

1. 讀取並校驗 `plugin.json`；
2. 排除 `node_modules/`、`.git/`、`.DS_Store`、日誌等無關檔案；
3. 生成 ZIP；
4. 立即呼叫安裝器的 `inspectPackage()` 做一次自校驗；
5. 校驗失敗則刪除產物並以非 0 退出。

> `dist-plugins/` 已在 `.gitignore` 中。不要把外掛包提交進主倉庫；發布時作為 GitHub Release 的附件上傳。

## 4. 本地測試安裝

1. 設定 → 🧩 外掛 → 選擇剛生成的 `.dlmpet`；
2. 預覽並安裝；
3. 測試選單、設定面板、視窗、IPC；
4. 解除安裝後重新安裝，確認資料保留/清理符合預期；
5. 在 Windows 和 macOS 各測一次（路徑大小寫、檔案佔用）。

也可以直接把包放進外掛目錄，重啟或點「重新掃描」測試自動安裝。

## 5. 發布到 GitHub Release 與外掛市場

1. 在外掛自己的倉庫/Release 中上傳 `<id>-<version>.dlmpet`；
2. 在說明裡寫清：支援的 DeskLLMPet 版本（`apiVersion`）、安裝方法、權限/網路存取說明；
3. 使用者下載後在設定頁安裝即可；
4. 也可以把外掛提交到 [DeskLLMPet 外掛市場](https://github.com/isKage/desk-llm-pet-plugins-market)，讓使用者在應用外發現；提交方式與索引格式以市場倉庫說明為準。

## 6. 包大小與安全限制

| 項 | 限制 |
|---|---|
| 包大小 | ≤ 20MB |
| 解壓總量 | ≤ 100MB |
| 條目數 | ≤ 2000 |
| 單檔案 | ≤ 32MB |
| 路徑 | 禁止絕對路徑、`..`、反斜槓、symlink、加密條目 |
| 名稱 | 禁止 Windows 保留名、尾隨點/空格、重複路徑（大小寫不敏感） |

外掛包不攜帶簽名；安裝頁只顯示 SHA-256 前 12 位。請從可信渠道分發。

## 7. 相關文件

- [DeskLLMPet 外掛市場](https://github.com/isKage/desk-llm-pet-plugins-market)
- [安裝與管理外掛](installing.md)
- [外掛開發指南](development.md)
