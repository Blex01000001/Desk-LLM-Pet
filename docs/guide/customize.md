# 自訂圖示與動畫

## 1. 更換應用圖示

圖示分兩套：

| 目錄 | 用途 | 檔案 |
|---|---|---|
| `build/` | electron-builder 打包用 | `icon-source.png`、`icon.icns`、`icon.ico` |
| `assets/` | 執行時 Dock / 系統匣 | `icon.png`、`tray-icon.png` |

### 步驟

1. 準備一張 **1024×1024** 的 PNG（建議透明背景），放到 `build/icon-source.png`。
2. 生成 `build/icon.png` 和 `build/tray-icon.png`：

   ```bash
   node scripts/generate-icons.js
   ```

3. 把 `build/icon.png` 複製為 `assets/icon.png`，把 `build/tray-icon.png` 複製為 `assets/tray-icon.png`（執行時讀取的是 `assets/`）。
4. 用線上工具或設計軟體生成：
   - PNG → ICNS：<https://cloudconvert.com/png-to-icns> → `build/icon.icns`
   - PNG → ICO：<https://cloudconvert.com/png-to-ico>（256×256）→ `build/icon.ico`
5. 重新打包。

> `scripts/generate-icons.js` 只負責生成 PNG；`.icns` / `.ico` 需要自行轉換。

## 2. 新增動畫素材

把 `.webm` 檔案放到：

```text
assets/animations/idle/    # 閒置動畫
assets/animations/click/   # 點擊反應動畫
```

應用啟動和開啟設定頁時會掃描這些目錄。也可以在設定 → 動畫素材裡勾選啟用哪些檔案。

### 格式要求

- 格式：WebM（VP8 / VP9 編碼）；
- 建議啟用透明通道（Alpha），使用 `yuva420p`；
- 解析度建議 512×512 以內；
- 單個檔案建議 < 5MB。

### 用 FFmpeg 轉換

```bash
ffmpeg -i input.mov -c:v vp9 -pix_fmt yuva420p output.webm
```

或使用 Adobe After Effects、Blender 等工具匯出帶透明通道的 WebM。

> 專案內建 dsh-pet 的全部 115 個動畫（約 56 MB），出處與授權見 [CREDITS.md](../../assets/animations/CREDITS.md)。

## 3. 新增角色

### 匯入角色包

右鍵桌寵 → 切換角色 → **匯入角色包…**，選擇下載好的 `.zip`（不用先解壓），桌寵會立刻換成新角色。支援 dsh-pet 格式：`<id>-config.json` 加上 `<id>-animation/*.webm`。

- 閒置、點擊和拖曳動畫依角色包的設定分類；轉身、移動、入睡等銜接動作不會隨機播放，但可以在「選擇動作」裡選。
- 重新匯入同一個角色會更新它；更新前請先換成別的角色，Windows 不能替換正在播放的檔案。要移除角色，刪掉下面 `characters/` 裡對應的資料夾即可。

### 自己建立角色

在使用者資料目錄的 `characters/` 裡建立一個資料夾（名稱用英文）。Windows 是 `%APPDATA%\deskllmpet\characters\`，macOS 是 `~/Library/Application Support/deskllmpet/characters/`；`characters` 不存在時請自己建立。

```text
characters/<id>/character.json   # {"name": "小白", "icon": "🐶"}
characters/<id>/idle/*.webm      # 閒置動畫
characters/<id>/click/*.webm     # 點擊反應動畫
characters/<id>/extra/*.webm     # 可省略：只能從「選擇動作」播放
```

下次開啟右鍵選單 → 切換角色就會列出它。檔名就是選單上的動作名稱，格式要求同上；檔名含「被鼠标拖拽」的動畫會在拖曳時播放，沒有的話拖曳時維持目前動畫。

這些檔案只留在你的電腦，不在專案資料夾裡，更新程式不會動到，也不會被提交到 GitHub。使用別人設計的角色前，請先確認作者的使用條件。

## 4. 動畫池與點擊判定

- 閒置動畫池：桌寵空閒時隨機播放。
- 點擊反應動畫池：單擊桌寵時隨機播放。
- 雙擊才彈氣泡；檔名裡帶「点击回应 / 被吓 / 被鼠标 / 拖拽 / 炸毛 / 害羞 / 生气 / 开心跃动 / 傲娇」等關鍵詞的動畫會被自動歸到點擊反應池（`assets/thumb/` 掃描規則同理）。

## 5. 相關文件

- [API 與桌寵配置](configure.md)
- [外掛開發指南](../plugins/development.md)
