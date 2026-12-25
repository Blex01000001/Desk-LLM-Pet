/**
 * 外掛清單（plugin.json）規範化與校驗
 * ============================================================================
 * 這裡的函式是純函式 / 只依賴 fs，不依賴 Electron，方便安裝器與自檢直接重複使用。
 * 宿主（plugin-manager）與安裝器（plugin-installer）共用同一套規則，避免
 * 「安裝時通過、載入時拒絕」或反過來。
 */

const fs = require('fs');
const path = require('path');

/** 宿主外掛 API 版本：清單裡的 apiVersion 大於它時拒絕載入 */
const PLUGIN_API_VERSION = 1;

/** 外掛 id 規範：小寫字母/數字開頭，允許 . _ - */
const SAFE_ID = /^[a-z0-9][a-z0-9._-]*$/;
/** 設定欄位 key 規範：只允許字母數字 _ -（可直接用於 DOM 選擇器） */
const SAFE_KEY = /^[a-z0-9_-]+$/i;
/** 允許的設定欄位型別 */
const FIELD_TYPES = ['text', 'password', 'number', 'boolean', 'textarea', 'select'];
/** 不允許作為外掛 id 的保留名 */
const RESERVED_IDS = new Set(['node_modules', 'plugins', 'plugin-data', 'package.json']);

/** 確保目標路徑位於目錄內部（阻止 ../ 逃逸）；允許 target 等於 dir 時由呼叫方決定 */
function isPathInside(dir, target) {
  const rel = path.relative(path.resolve(dir), path.resolve(target));
  return !!rel && !rel.startsWith('..') && !path.isAbsolute(rel);
}

/** 解析 semver（支援 x.y.z 與 x.y.z-prerelease），失敗返回 null */
function parseSemver(value) {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/.exec(String(value || '').trim());
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4] || ''
  };
}

/** 是否是合法 semver */
function isValidSemver(value) {
  return parseSemver(value) !== null;
}

/**
 * 比較兩個版本號；a > b 返回正數，a < b 返回負數，相等返回 0。
 * 非 semver 時退化為字串比較（內建外掛相容）。
 */
function compareVersions(a, b) {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) return String(a || '').localeCompare(String(b || ''));
  for (const key of ['major', 'minor', 'patch']) {
    if (pa[key] !== pb[key]) return pa[key] - pb[key];
  }
  // 沒有 prerelease 的版本更高
  if (!pa.prerelease && pb.prerelease) return 1;
  if (pa.prerelease && !pb.prerelease) return -1;
  return pa.prerelease.localeCompare(pb.prerelease);
}

// ============================================================================
// 貢獻點清洗（純函式，便於單測）
// ============================================================================

/** 規範化設定欄位列表 */
function sanitizeFields(rawFields) {
  if (!Array.isArray(rawFields)) return [];
  const seen = new Set();
  const out = [];
  for (const raw of rawFields) {
    if (!raw || typeof raw !== 'object') continue;
    const key = typeof raw.key === 'string' ? raw.key.trim() : '';
    if (!key || !SAFE_KEY.test(key) || seen.has(key)) continue;
    const type = FIELD_TYPES.includes(raw.type) ? raw.type : 'text';
    seen.add(key);
    const field = {
      key,
      label: raw.label || key,
      type,
      default: raw.default,
      hint: raw.hint || '',
      placeholder: raw.placeholder || ''
    };
    if (type === 'number') {
      if (Number.isFinite(Number(raw.min))) field.min = Number(raw.min);
      if (Number.isFinite(Number(raw.max))) field.max = Number(raw.max);
      if (Number.isFinite(Number(raw.step))) field.step = Number(raw.step);
      if (!Number.isFinite(Number(field.default))) field.default = 0;
    }
    if (type === 'boolean') field.default = raw.default === true;
    if (type === 'textarea') field.rows = Number.isFinite(Number(raw.rows)) ? Number(raw.rows) : 3;
    if (type === 'select') {
      field.options = (Array.isArray(raw.options) ? raw.options : [])
        .filter((o) => o && typeof o === 'object' && o.value !== undefined)
        .map((o) => ({ value: String(o.value), label: o.label ? String(o.label) : String(o.value) }));
      if (!field.options.length) field.options = [{ value: '', label: '（無選項）' }];
      const values = field.options.map((o) => o.value);
      field.default = values.includes(String(field.default)) ? String(field.default) : values[0];
    }
    if (typeof field.default !== 'string' && field.type !== 'number' && field.type !== 'boolean') {
      field.default = field.default === undefined || field.default === null ? '' : String(field.default);
    }
    out.push(field);
  }
  return out;
}

/** 規範化設定動作列表 */
function sanitizeActions(rawActions) {
  if (!Array.isArray(rawActions)) return [];
  const seen = new Set();
  const out = [];
  for (const raw of rawActions) {
    if (!raw || typeof raw !== 'object') continue;
    const id = typeof raw.id === 'string' ? raw.id.trim() : '';
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, label: raw.label || id, style: raw.style === 'primary' ? 'primary' : 'secondary' });
  }
  return out;
}

/** 讀取清單中的選單貢獻 */
function sanitizeMenuItems(rawItems) {
  if (!Array.isArray(rawItems)) return [];
  return rawItems
    .filter((item) => item && typeof item === 'object' && typeof item.command === 'string' && item.command.trim())
    .map((item) => ({
      command: item.command.trim(),
      label: item.label ? String(item.label) : item.command.trim(),
      icon: item.icon ? String(item.icon) : '🧩',
      order: Number.isFinite(Number(item.order)) ? Number(item.order) : 0
    }));
}

// ============================================================================
// 清單規範化
// ============================================================================

/**
 * 規範化清單。校驗失敗拋錯（只影響該外掛）。
 * @param {Object} raw plugin.json 解析後的物件
 * @param {{fallbackId?: string}} [options] 清單缺少 id 時用目錄名兜底
 * @returns {Object} 規範化後的清單
 */
function normalizeManifest(raw, options = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('plugin.json 內容必須是物件');
  }

  const id = String(raw.id || options.fallbackId || '').trim();
  if (!id) throw new Error('缺少 id');
  if (!SAFE_ID.test(id)) throw new Error(`id 非法（只允許小寫字母數字 . _ -，且以字母/數字開頭）: ${id}`);
  if (RESERVED_IDS.has(id)) throw new Error(`id 是保留名: ${id}`);

  const normalizeRel = (value) => String(value || '').trim().replace(/\\/g, '/').replace(/^\.\//, '');
  const main = normalizeRel(raw.main || 'main.js');
  if (!main) throw new Error('main 不能為空');
  const preload = raw.preload ? normalizeRel(raw.preload) : '';
  if (raw.preload !== undefined && !preload) throw new Error('preload 不能為空字串');

  const apiVersion = raw.apiVersion === undefined ? PLUGIN_API_VERSION : Number(raw.apiVersion);
  if (!Number.isInteger(apiVersion) || apiVersion < 1) throw new Error(`apiVersion 非法: ${raw.apiVersion}`);
  if (apiVersion > PLUGIN_API_VERSION) {
    throw new Error(`外掛需要更新的 DeskLLMPet（apiVersion ${apiVersion} > 宿主 ${PLUGIN_API_VERSION}）`);
  }

  const contributes = raw.contributes && typeof raw.contributes === 'object' && !Array.isArray(raw.contributes)
    ? raw.contributes
    : {};
  for (const key of ['petMenu', 'trayMenu']) {
    if (contributes[key] !== undefined && !Array.isArray(contributes[key])) {
      throw new Error(`contributes.${key} 必須是陣列`);
    }
  }
  if (contributes.settings !== undefined) {
    const settings = contributes.settings;
    if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
      throw new Error('contributes.settings 必須是物件');
    }
    if (settings.fields !== undefined && !Array.isArray(settings.fields)) {
      throw new Error('contributes.settings.fields 必須是陣列');
    }
    if (settings.actions !== undefined && !Array.isArray(settings.actions)) {
      throw new Error('contributes.settings.actions 必須是陣列');
    }
  }

  return {
    ...raw,
    id,
    name: String(raw.name || id).trim() || id,
    version: String(raw.version || '0.0.0').trim() || '0.0.0',
    description: String(raw.description || '').trim(),
    author: String(raw.author || '').trim(),
    apiVersion,
    main,
    preload,
    enabled: raw.enabled !== false,
    contributes
  };
}

/**
 * 校驗清單裡的入口檔案位於外掛目錄內、存在且不是 symlink 逃逸。
 * @param {Object} manifest 已 normalize 的清單
 * @param {string} dir 外掛目錄
 * @returns {{mainPath: string, preloadPath: string|null}}
 */
function validateManifestPaths(manifest, dir) {
  const root = path.resolve(dir);
  const realRoot = safeRealpath(root);

  function resolveFile(rel, label) {
    const target = path.resolve(root, rel);
    if (!isPathInside(root, target)) throw new Error(`${label} 必須位於外掛目錄內`);
    if (!fs.existsSync(target)) throw new Error(`${label} 不存在: ${rel}`);
    const stat = fs.lstatSync(target);
    if (stat.isSymbolicLink()) throw new Error(`${label} 不允許是符號連結: ${rel}`);
    if (!stat.isFile()) throw new Error(`${label} 不是普通檔案: ${rel}`);
    const realTarget = safeRealpath(target);
    if (realRoot && realTarget && !isPathInside(realRoot, realTarget)) {
      throw new Error(`${label} 指向外掛目錄之外: ${rel}`);
    }
    return target;
  }

  const mainPath = resolveFile(manifest.main, 'main');
  const preloadPath = manifest.preload ? resolveFile(manifest.preload, 'preload') : null;
  return { mainPath, preloadPath };
}

/** realpath 失敗時返回空字串（asar/受限環境兜底） */
function safeRealpath(target) {
  try {
    return fs.realpathSync(target);
  } catch (e) {
    return '';
  }
}

module.exports = {
  PLUGIN_API_VERSION,
  SAFE_ID,
  SAFE_KEY,
  FIELD_TYPES,
  RESERVED_IDS,
  isPathInside,
  isValidSemver,
  parseSemver,
  compareVersions,
  sanitizeFields,
  sanitizeActions,
  sanitizeMenuItems,
  normalizeManifest,
  validateManifestPaths
};
