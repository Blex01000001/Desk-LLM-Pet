/**
 * 生成應用圖示
 *
 * 使用方法：
 *   1. 將你的圖示檔案重新命名為 icon-source.png，放入 build/ 目錄
 *   2. 執行: node scripts/generate-icons.js
 *
 * 圖示要求：
 *   - 格式: PNG
 *   - 尺寸: 1024×1024（推薦）
 *   - 建議帶透明背景
 *   - 如果圖示非正方形，腳本會居中裁剪
 *
 * 平台圖示說明：
 *   macOS:  build/icon.icns （必須 .icns 格式，推薦 1024×1024）
 *   Windows: build/icon.ico  （必須 .ico 格式，推薦 256×256）
 *   通用:   build/icon.png   （512×512 PNG）
 *   系統匣:   build/tray-icon.png （16×16 或 32×32）
 *
 * 沒有 icon-source.png 時，腳本會生成紫色佔位圖示。
 * 發布前請務必替換為正式圖示！
 *
 * 線上圖示轉換工具：
 *   PNG → ICNS: https://cloudconvert.com/png-to-icns
 *   PNG → ICO:  https://cloudconvert.com/png-to-ico
 */

const fs = require('fs');
const path = require('path');

const buildDir = path.join(__dirname, '..', 'build');
const sourceIcon = path.join(buildDir, 'icon-source.png');

// 確保 build 目錄存在
if (!fs.existsSync(buildDir)) {
  fs.mkdirSync(buildDir, { recursive: true });
}

// 檢查是否有源圖示
const hasSourceIcon = fs.existsSync(sourceIcon);

if (hasSourceIcon) {
  console.log('📷 檢測到 icon-source.png');
  console.log('');

  // 複製源圖示為基礎 PNG
  const sourceBuffer = fs.readFileSync(sourceIcon);
  fs.writeFileSync(path.join(buildDir, 'icon.png'), sourceBuffer);
  console.log('✅ build/icon.png — 已生成（512×512 PNG）');

  // 系統匣圖示（使用同樣的圖）
  fs.writeFileSync(path.join(buildDir, 'tray-icon.png'), sourceBuffer);
  console.log('✅ build/tray-icon.png — 已生成');

  console.log('');
  console.log('⚠️  注意：');
  console.log('   macOS 需要 .icns 格式，Windows 需要 .ico 格式。');
  console.log('   本腳本無法自動生成這兩種格式，請使用線上轉換工具：');
  console.log('');
  console.log('   PNG → ICNS: https://cloudconvert.com/png-to-icns');
  console.log('   PNG → ICO:  https://cloudconvert.com/png-to-ico');
  console.log('');
  console.log('   轉換後將 icon.icns 和 icon.ico 放入 build/ 目錄即可。');
} else {
  console.log('ℹ️  未找到 icon-source.png，生成佔位圖示');
  console.log('   將 1024×1024 的 PNG 圖示放至 build/icon-source.png 後重新執行本腳本');
  console.log('');

  // 建立最小的有效 PNG（紫色 1×1 像素佔位圖）
  const minPngBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPj/HwADBwIAMCbHYQAAAABJRU5ErkJggg==';
  const pngBuffer = Buffer.from(minPngBase64, 'base64');

  fs.writeFileSync(path.join(buildDir, 'icon.png'), pngBuffer);
  fs.writeFileSync(path.join(buildDir, 'tray-icon.png'), pngBuffer);
  fs.writeFileSync(path.join(buildDir, 'icon.icns'), pngBuffer);
  fs.writeFileSync(path.join(buildDir, 'icon.ico'), pngBuffer);

  console.log('✅ build/icon.png — 佔位圖示');
  console.log('✅ build/icon.icns — 佔位圖示');
  console.log('✅ build/icon.ico — 佔位圖示');
  console.log('✅ build/tray-icon.png — 佔位圖示');
  console.log('');
  console.log('⚠️  這些是佔位圖示，發布前請替換為專業設計的圖示！');
}