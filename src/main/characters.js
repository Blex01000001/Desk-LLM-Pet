/**
 * 桌寵角色
 * 預設角色「大肥魚」使用 assets/animations；其他角色各自放在 assets/characters/<id>/：
 *   character.json（name、icon）、idle/*.webm、click/*.webm
 * 純檔案掃描，不依賴 Electron，方便自檢直接覆蓋
 */

const path = require('path');
const fs = require('fs');
const { DEFAULT_CHARACTER } = require('../shared/store');

const PROJECT_ROOT = path.join(__dirname, '..', '..');

/** 列出目錄裡的 .webm；目錄不存在時返回空陣列 */
function listWebm(projectRoot, dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter((f) => f.endsWith('.webm'))
    .map((f) => ({ name: f, path: path.relative(projectRoot, path.join(dir, f)).replace(/\\/g, '/') }));
}

/**
 * 列出全部可用角色，預設角色固定排第一
 * 沒有 character.json、格式錯誤或沒有任何動畫的資料夾會被跳過
 * @returns {Array<{id: string, name: string, icon: string}>}
 */
function listCharacters(projectRoot = PROJECT_ROOT) {
  const characters = [{ id: DEFAULT_CHARACTER, name: '大肥魚', icon: '🐋' }];
  const root = path.join(projectRoot, 'assets', 'characters');
  if (!fs.existsSync(root)) return characters;

  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name === DEFAULT_CHARACTER) continue;
    try {
      const { name, icon } = JSON.parse(fs.readFileSync(path.join(root, entry.name, 'character.json'), 'utf8'));
      const { idle, click } = scanCharacterDir(projectRoot, entry.name);
      if (idle.length + click.length === 0) throw new Error('沒有 .webm 動畫');
      characters.push({ id: entry.name, name: String(name || entry.name), icon: String(icon || '🐾') });
    } catch (e) {
      console.warn(`角色 ${entry.name} 載入失敗，已跳過:`, e.message);
    }
  }
  return characters;
}

/** 已儲存的角色不存在時（例如資料夾被刪除）退回預設角色 */
function resolveCharacter(id, projectRoot = PROJECT_ROOT) {
  return listCharacters(projectRoot).some((c) => c.id === id) ? id : DEFAULT_CHARACTER;
}

function scanCharacterDir(projectRoot, id) {
  const dir = path.join(projectRoot, 'assets', 'characters', id);
  return {
    idle: listWebm(projectRoot, path.join(dir, 'idle')),
    click: listWebm(projectRoot, path.join(dir, 'click'))
  };
}

/** 掃描角色的動畫檔案；id 必須先經過 resolveCharacter */
function scanCharacterAnimations(id, projectRoot = PROJECT_ROOT) {
  const result = id === DEFAULT_CHARACTER
    ? scanDefaultAnimations(projectRoot)
    : scanCharacterDir(projectRoot, id);
  result.idle = deduplicateByName(result.idle);
  result.click = deduplicateByName(result.click);
  return result;
}

function scanDefaultAnimations(projectRoot) {
  const result = { idle: [], click: [] };
  const assets = path.join(projectRoot, 'assets');
  const candidates = [
    ...listWebm(projectRoot, path.join(assets, 'animations', 'idle')),
    ...listWebm(projectRoot, path.join(assets, 'thumb'))
  ];
  for (const animation of candidates) {
    // 關鍵詞比對的是素材檔名（簡體），不要改成繁體
    const isClickReaction = /点击回应|被吓|被鼠标|拖拽|炸毛|害羞|生气|开心跃动|傲娇/i.test(animation.name);
    result[isClickReaction ? 'click' : 'idle'].push(animation);
  }
  result.click.push(...listWebm(projectRoot, path.join(assets, 'animations', 'click')));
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
