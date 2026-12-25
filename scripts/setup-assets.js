/**
 * 生成預設動畫素材的腳本
 * 在沒有實際 webm 檔案時，應用將使用 Canvas 繪製的佔位動畫
 *
 * 如需新增自訂動畫，請將 .webm 檔案放入以下目錄：
 *   - assets/animations/idle/   (閒置動畫)
 *   - assets/animations/click/  (點擊反應動畫)
 *
 * 推薦使用支援透明通道的 WebM 格式（VP8/VP9 + Alpha）
 * 推薦工具：Adobe After Effects、Blender、FFmpeg
 *
 * 使用 FFmpeg 轉換範例：
 *   ffmpeg -i input.mov -c:v vp9 -pix_fmt yuva420p output.webm
 */

const fs = require('fs');
const path = require('path');

// 確保動畫目錄存在
const idleDir = path.join(__dirname, '..', 'assets', 'animations', 'idle');
const clickDir = path.join(__dirname, '..', 'assets', 'animations', 'click');
const buildDir = path.join(__dirname, '..', 'build');

[idleDir, clickDir, buildDir].forEach(dir => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
});

// 建立佔位檔案說明
const readmeContent = `# 動畫素材目錄

請將 .webm 格式的動畫檔案放入對應目錄：

## 閒置動畫 (idle/)
桌寵空閒時隨機播放的動畫，建議 3-5 秒循環影片。

## 點擊反應動畫 (click/)
點擊桌寵時播放的反應動畫，建議 1-3 秒單次播放。

## 格式要求
- 格式: WebM (VP8/VP9 編碼)
- 建議啟用透明通道 (Alpha)
- 解析度: 建議 512x512 以內
- 大小: 每個檔案建議 < 5MB

## 取得動畫素材
- 自行製作：使用 After Effects、Blender 等工具
- 線上資源：搜尋 "animated pet webm" 或 "live2d webm"
- 社群分享：加入我們的社群取得更多素材
`;

fs.writeFileSync(path.join(idleDir, 'README.md'), readmeContent);
fs.writeFileSync(path.join(clickDir, 'README.md'), readmeContent);

console.log('✅ 動畫素材目錄已就緒');
console.log(`  閒置動畫: ${idleDir}`);
console.log(`  點擊動畫: ${clickDir}`);
console.log('');
console.log('💡 提示: 應用內建了 Canvas 佔位動畫，無需 .webm 檔案也能執行');
console.log('   新增 .webm 檔案後將自動使用真實動畫素材');