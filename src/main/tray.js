/**
 * 系統匣管理
 * - 單擊：直接顯示/隱藏桌寵
 * - 右鍵/Ctrl+單擊：彈出選單
 * - 雙擊：顯示桌寵
 * - 外掛可透過 contributes.trayMenu 往選單里加條目
 */

const { Tray, Menu, app, nativeImage } = require('electron');
const path = require('path');
const { togglePetWindow, getPetWindow } = require('./pet-window');
const { createSettingsWindow } = require('./settings-window');

// 外掛宿主按需載入：外掛系統不可用時系統匣選單保持原樣
let pluginManager = null;
try {
  pluginManager = require('../plugins/plugin-manager');
} catch (e) {
  pluginManager = null;
}

let tray = null;
const isMac = process.platform === 'darwin';

/** 安全取得外掛貢獻的系統匣選單項（外掛系統不可用時返回空陣列） */
function pluginTrayItems() {
  try {
    if (!pluginManager || typeof pluginManager.getPluginHost !== 'function') return [];
    const host = pluginManager.getPluginHost();
    return host ? host.getTrayMenuItems() : [];
  } catch (e) {
    return [];
  }
}

/** 觸發外掛命令，失敗只打日誌，不影響系統匣本身 */
function runPluginCommand(pluginId, command) {
  if (!pluginManager || typeof pluginManager.getPluginHost !== 'function') return;
  const host = pluginManager.getPluginHost();
  if (!host) return;
  Promise.resolve(host.runCommand(pluginId, command, { source: 'tray-menu' }))
    .then((result) => {
      if (result && result.success === false) {
        console.warn('⚠️ 外掛命令執行失敗:', result.error);
      }
    })
    .catch((e) => console.warn('⚠️ 外掛命令異常:', e.message));
}

/**
 * 構建選單（用於右鍵彈出）
 */
function buildMenu() {
  const template = [
    {
      label: '顯示/隱藏桌寵',
      click: () => togglePetWindow()
    },
    {
      label: '立即檢視 API 餘額',
      click: () => {
        const petWin = getPetWindow();
        if (!petWin) return;
        if (!petWin.isVisible()) petWin.show();
        petWin.webContents.send('show-balance');
      }
    }
  ];

  // 外掛貢獻的選單項
  const items = pluginTrayItems();
  if (items.length > 0) {
    template.push({ type: 'separator' });
    for (const item of items) {
      template.push({
        label: `${item.icon} ${item.label}`,
        click: () => runPluginCommand(item.pluginId, item.command)
      });
    }
  }

  template.push(
    { type: 'separator' },
    {
      label: '設定',
      click: () => createSettingsWindow()
    },
    { type: 'separator' },
    {
      label: '關於 DeskLLMPet',
      click: () => {
        const { dialog, shell } = require('electron');
        dialog.showMessageBox({
          type: 'info',
          title: '關於 DeskLLMPet',
          message: `DeskLLMPet v${app.getVersion()}`,
          detail: '一款支援 API 餘額氣泡、可外掛化擴充的桌面寵物應用。\n\n基於 Electron 構建，支援 Windows 和 macOS。\n\n🔗 GitHub: https://github.com/isKage/desk-llm-pet',
          buttons: ['確定', '前往 GitHub'],
          defaultId: 0,
          cancelId: 0
        }).then(({ response }) => {
          if (response === 1) {
            shell.openExternal('https://github.com/isKage/desk-llm-pet');
          }
        });
      }
    },
    { type: 'separator' },
    {
      label: '退出',
      click: () => app.quit()
    }
  );

  return Menu.buildFromTemplate(template);
}

/**
 * 建立系統匣
 */
function createTray() {
  const iconPath = path.join(__dirname, '..', '..', 'assets', 'tray-icon.png');
  const fs = require('fs');

  if (fs.existsSync(iconPath)) {
    tray = new Tray(iconPath);
  } else {
    tray = new Tray(createDefaultIcon());
  }

  tray.setToolTip('DeskLLMPet - 桌面寵物 | 單擊切換 | 右鍵選單');

  if (isMac) {
    // macOS：左鍵單擊 → 切換桌寵顯示
    tray.on('click', () => {
      const petWin = getPetWindow();
      if (petWin && petWin.isVisible()) {
        petWin.hide();
      } else if (petWin) {
        petWin.show();
      }
    });
    // 右鍵 → 彈出選單
    tray.on('right-click', () => {
      tray.popUpContextMenu(buildMenu());
    });
  } else {
    // Windows/Linux：設定右鍵選單，左鍵單擊切換
    tray.setContextMenu(buildMenu());
    tray.on('click', () => {
      const petWin = getPetWindow();
      if (petWin && petWin.isVisible()) {
        petWin.hide();
      } else if (petWin) {
        petWin.show();
      }
    });
  }

  // 雙擊系統匣 → 顯示桌寵
  tray.on('double-click', () => {
    const petWin = getPetWindow();
    if (petWin && !petWin.isVisible()) {
      petWin.show();
    }
  });

  return tray;
}

/**
 * 生成預設系統匣圖示
 */
function createDefaultIcon() {
  const size = 16;
  const buffer = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const cx = size / 2, cy = size / 2;
      const dist = Math.sqrt((x - cx) ** 2 + (y - cy) ** 2);
      if (dist < size / 2 - 1) {
        buffer[idx] = 138;
        buffer[idx + 1] = 43;
        buffer[idx + 2] = 226;
        buffer[idx + 3] = 255;
      } else {
        buffer[idx + 3] = 0;
      }
    }
  }
  return nativeImage.createFromBuffer(buffer, { width: size, height: size });
}

function getTray() { return tray; }

/**
 * 重新整理系統匣選單（外掛安裝/解除安裝/啟用後呼叫）。
 * macOS 的右鍵選單每次都是 popUpContextMenu(buildMenu())，無需重新整理；
 * Windows 需要重新 setContextMenu。
 */
function refreshTrayMenu() {
  if (!tray || isMac) return;
  try {
    tray.setContextMenu(buildMenu());
  } catch (e) {
    // 系統匣已銷毀時忽略
  }
}

module.exports = { createTray, getTray, refreshTrayMenu };
