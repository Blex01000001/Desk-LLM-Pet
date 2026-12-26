/**
 * 桌寵角色
 * 預設角色「大肥魚」使用專案的 assets/animations；使用者加入的角色放在使用者資料目錄的 characters/<id>/：
 *   character.json（name、icon）、idle/*.webm、click/*.webm，以及 extra/*.webm（只能從選單選，不隨機播放）
 * 放在專案外面，更新程式時不會被動到，也不會被 git 提交
 * 純檔案掃描，不依賴 Electron（目錄由呼叫端傳入），方便自檢直接覆蓋
 */

const path = require('path');
const fs = require('fs');
const { DEFAULT_CHARACTER } = require('../shared/store');

const PROJECT_ROOT = path.join(__dirname, '..', '..');

/**
 * 列出目錄裡的 .webm；目錄不存在時返回空陣列
 * path 在專案內是相對路徑（沿用既有格式），在使用者資料目錄是絕對路徑
 */
function listWebm(dir) {
  if (!fs.existsSync(dir)) return [];
  const relative = path.relative(PROJECT_ROOT, dir);
  const base = relative.startsWith('..') || path.isAbsolute(relative) ? dir : relative;
  return fs.readdirSync(dir)
    .filter((f) => f.endsWith('.webm'))
    .map((f) => ({ name: f, path: path.join(base, f).replace(/\\/g, '/') }));
}

/**
 * 列出全部可用角色，預設角色固定排第一
 * 沒有 character.json、格式錯誤或沒有任何動畫的資料夾會被跳過
 * @param {string} charactersDir 使用者角色目錄
 * @returns {Array<{id: string, name: string, icon: string}>}
 */
function listCharacters(charactersDir) {
  const characters = [{ id: DEFAULT_CHARACTER, name: '大肥魚', icon: '🐋' }];
  if (!fs.existsSync(charactersDir)) return characters;

  for (const entry of fs.readdirSync(charactersDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith('.') || entry.name === DEFAULT_CHARACTER) continue;
    try {
      const dir = path.join(charactersDir, entry.name);
      const { name, icon } = JSON.parse(fs.readFileSync(path.join(dir, 'character.json'), 'utf8'));
      const { idle, click } = scanCharacterDir(dir);
      if (idle.length + click.length === 0) throw new Error('沒有 .webm 動畫');
      characters.push({ id: entry.name, name: String(name || entry.name), icon: String(icon || '🐾') });
    } catch (e) {
      console.warn(`角色 ${entry.name} 載入失敗，已跳過:`, e.message);
    }
  }
  return characters;
}

/** 已儲存的角色不存在時（例如資料夾被刪除）退回預設角色 */
function resolveCharacter(id, charactersDir) {
  return listCharacters(charactersDir).some((c) => c.id === id) ? id : DEFAULT_CHARACTER;
}

function scanCharacterDir(dir) {
  return { idle: listWebm(path.join(dir, 'idle')), click: listWebm(path.join(dir, 'click')), extra: listWebm(path.join(dir, 'extra')) };
}

/** 掃描角色的動畫檔案；id 必須先經過 resolveCharacter */
function scanCharacterAnimations(id, charactersDir) {
  const result = id === DEFAULT_CHARACTER ? scanDefaultAnimations() : scanCharacterDir(path.join(charactersDir, id));
  result.idle = deduplicateByName(result.idle);
  result.click = deduplicateByName(result.click);
  return result;
}

function scanDefaultAnimations() {
  const result = { idle: [], click: [] };
  const assets = path.join(PROJECT_ROOT, 'assets');
  const candidates = [
    ...listWebm(path.join(assets, 'animations', 'idle')),
    ...listWebm(path.join(assets, 'thumb'))
  ];
  for (const animation of candidates) {
    // 關鍵詞比對的是素材檔名（簡體），不要改成繁體
    const isClickReaction = /点击回应|被吓|被鼠标|拖拽|炸毛|害羞|生气|开心跃动|傲娇/i.test(animation.name);
    result[isClickReaction ? 'click' : 'idle'].push(animation);
  }
  result.click.push(...listWebm(path.join(assets, 'animations', 'click')));
  return result;
}

function deduplicateByName(list) {
  const seen = new Set();
  return list.filter((item) => {
    if (seen.has(item.name)) return false;
    seen.add(item.name);
    return true;
  });
}

module.exports = { listCharacters, resolveCharacter, scanCharacterAnimations };
