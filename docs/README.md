# 📚 DeskLLMPet 文件

所有說明文件都在 `docs/` 下。新手建議按順序閱讀：先裝起來，再配置 API，最後按需看外掛和開發。

## 使用

| 文件 | 內容 |
|---|---|
| [安裝、升級與解除安裝](guide/install.md) | 下載哪個包、怎麼覆蓋升級、怎麼清理資料 |
| [API 與桌寵配置](guide/configure.md) | DeepSeek API Key、餘額氣泡、動畫池、寵物外觀、雙擊語句 |
| [自訂圖示與動畫](guide/customize.md) | 換圖示、放入 `.webm` 動畫、素材格式要求 |
| [常見問題](guide/faq.md) | 改了程式碼沒生效、單一實例、DevTools、平台差異 |

## 外掛

| 文件 | 內容 |
|---|---|
| [安裝與管理外掛](plugins/installing.md) | 設定頁選包/拖曳安裝、外掛目錄、啟用停用、解除安裝、安全提示 |
| [外掛市場（GitHub）](https://github.com/isKage/desk-llm-pet-plugins-market) | 瀏覽、下載更多可選外掛 |
| [打包外掛](plugins/packaging.md) | `npm run pack:plugin`、`.dlmpet` 包結構、發布到 GitHub Release |
| [外掛開發指南](plugins/development.md) | 清單欄位、`activate(ctx)`、選單/設定/IPC/視窗/儲存介面 |

## 開發與發布

| 文件 | 內容 |
|---|---|
| [技術架構](dev/architecture.md) | 行程/視窗劃分、目錄結構、外掛載入與 IPC 設計 |
| [本地開發與發布](dev/development.md) | 環境、執行、自檢、打包、版本與 Release 流程 |

## 其它

- [更新日誌](../CHANGELOG.md)
- [貢獻指南](../CONTRIBUTING.md)
- [返回專案主頁](../README.md)
