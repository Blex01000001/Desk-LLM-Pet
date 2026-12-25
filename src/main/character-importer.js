/**
 * 角色包匯入：把 dsh-pet 格式的 .zip 轉成使用者資料目錄裡的一個角色
 *
 * 角色包內容：<id>-config.json 與 <id>-animation/*.webm（可以包在一層資料夾裡）
 * zip 來自第三方，一律當作不可信：路徑、大小、符號連結由外掛安裝器的 openPackage 檢查，
 * 這裡只取出設定檔提到的角色動畫，確認是 WebM 後以自己組出的路徑寫入，其他檔案一律不解壓
 */

const fs = require('fs');
const path = require('path');
const { openPackage } = require('../plugins/plugin-installer');
const { DEFAULT_CHARACTER } = require('../shared/store');

const LIMITS = {
  maxPackageBytes: 300 * 1024 * 1024,
  maxTotalBytes: 400 * 1024 * 1024,
  maxFileBytes: 64 * 1024 * 1024,
  maxConfigBytes: 1024 * 1024,
  maxClips: 300
};
const CONFIG_SUFFIX = '-config.json';
/** 角色 id 會成為資料夾名稱 */
const ID_PATTERN = /^(?!(?:con|prn|aux|nul|com\d|lpt\d)$)[a-z0-9][a-z0-9_-]{0,63}$/i;
const WEBM_MAGIC = Buffer.from([0x1a, 0x45, 0xdf, 0xa3]);
const MAX_NAME_LENGTH = 40;

const strings = (value) => (Array.isArray(value) ? value.filter((item) => typeof item === 'string') : []);

/** 依設定檔決定每個動作放哪裡：拖曳 / 點擊 / 閒置隨機播放 / 只能從選單選 */
function classifyActions(animations = {}) {
  const drag = strings(animations.drag);
  const click = [...strings(animations.clicks), ...strings(animations.impacts)];
  const categories = Array.isArray(animations.categories) ? animations.categories : [];
  const idle = [...strings(animations.idle), ...categories.flatMap((c) => strings(c && c.actions))];
  return (name) => {
    if (drag.includes(name)) return 'drag';
    if (click.includes(name)) return 'click';
    if (idle.includes(name)) return 'idle';
    // 轉身、移動、入睡與醒來等銜接用的動作，單獨隨機播放會很突兀
    return 'extra';
  };
}

/** 讀出角色包內容並完成全部檢查，不寫入磁碟 */
function readPack(zipPath, limits) {
  const { entries } = openPackage(zipPath, { limits });
  const files = entries.filter((entry) => !entry.isDirectory && !entry.entryName.startsWith('__MACOSX/'));
  const configs = files.filter((entry) => entry.entryName.endsWith(CONFIG_SUFFIX));
  if (configs.length === 0) throw new Error('這不是角色包：找不到 <角色>-config.json');
  if (configs.length > 1) throw new Error('一個 zip 只能包含一個角色');

  const configPath = configs[0].entryName;
  const id = path.posix.basename(configPath).slice(0, -CONFIG_SUFFIX.length);
  if (!ID_PATTERN.test(id) || id === DEFAULT_CHARACTER) throw new Error('角色包的 id 不能使用');
  if (configs[0].header.size > limits.maxConfigBytes) throw new Error('角色包的設定檔過大');

  let config;
  try {
    config = JSON.parse(configs[0].getData().toString('utf8').replace(/^\uFEFF/, ''));
  } catch (e) {
    throw new Error('角色包的設定檔無法讀取');
  }

  const folder = path.posix.join(path.posix.dirname(configPath), `${id}-animation`);
  const clips = files.filter((entry) => (
    path.posix.dirname(entry.entryName) === folder && entry.entryName.endsWith('.webm')
  ));
  if (clips.length === 0) throw new Error('角色包裡沒有 .webm 動畫');
  if (clips.length > limits.maxClips) throw new Error('角色包的動畫太多');
  if (clips.reduce((sum, entry) => sum + entry.header.size, 0) > limits.maxTotalBytes) throw new Error('角色包解壓後過大');

  const pet = (config && Array.isArray(config.pets) && config.pets[0]) || {};
  const name = (typeof pet.name === 'string' && pet.name.trim().slice(0, MAX_NAME_LENGTH)) || id;
  return { id, name, clips, classify: classifyActions((config && config.animations) || {}) };
}

/**
 * 匯入角色包；同一個角色再次匯入會更新，但不會覆蓋使用者自己建立的同名資料夾
 * 先寫到暫存資料夾，全部成功才換上，失敗時原本的角色不受影響
 * @returns {{id: string, name: string, count: number}}
 */
function importCharacterPack(zipPath, charactersDir, overrides = {}) {
  const limits = { ...LIMITS, ...overrides };
  let pack;
  try {
    pack = readPack(zipPath, limits);
  } catch (e) {
    // openPackage 與外掛共用，訊息換成角色包的說法
    throw new Error(e.message.split('外掛包').join('角色包'));
  }

  const target = path.join(charactersDir, pack.id);
  if (fs.existsSync(target) && !isImported(target)) {
    throw new Error(`characters 裡已經有自己建立的「${pack.id}」資料夾`);
  }

  fs.mkdirSync(charactersDir, { recursive: true });
  const staging = fs.mkdtempSync(path.join(charactersDir, '.import-'));
  const backup = `${staging}-old`;
  try {
    let hasDrag = false;
    for (const entry of pack.clips) {
      const file = path.posix.basename(entry.entryName);
      const data = entry.getData();
      if (!data.subarray(0, 4).equals(WEBM_MAGIC)) throw new Error(`不是有效的 WebM 動畫: ${file}`);
      let type = pack.classify(file.slice(0, -'.webm'.length));
      let output = file;
      if (type === 'drag') {
        // 桌寵用固定檔名找拖曳動畫
        type = 'extra';
        if (!hasDrag) output = 'drag.webm';
        hasDrag = true;
      }
      fs.mkdirSync(path.join(staging, type), { recursive: true });
      fs.writeFileSync(path.join(staging, type, output), data, { flag: 'wx' });
    }
    fs.writeFileSync(path.join(staging, 'character.json'), JSON.stringify({ name: pack.name, imported: true }, null, 2));

    if (fs.existsSync(target)) fs.renameSync(target, backup);
    try {
      fs.renameSync(staging, target);
    } catch (e) {
      if (fs.existsSync(backup)) fs.renameSync(backup, target);
      throw e;
    }
  } finally {
    // 舊動畫可能正在播放而刪不掉（Windows）：留著點開頭的資料夾不影響使用
    for (const dir of [staging, backup]) {
      try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { console.warn('暫存資料夾清理失敗:', e.message); }
    }
  }
  return { id: pack.id, name: pack.name, count: pack.clips.length };
}

function isImported(dir) {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, 'character.json'), 'utf8')).imported === true;
  } catch (e) {
    return false;
  }
}

module.exports = { importCharacterPack };
