/**
 * 持久化儲存模組
 * 使用 electron-store 管理應用配置
 */

const Store = require('electron-store');

/** 預設角色：使用 assets/animations 的大肥魚 */
const DEFAULT_CHARACTER = 'default';

const defaults = {
  llm: {
    apiEndpoint: 'https://api.deepseek.com',
    balanceEndpoint: '',
    apiKey: ''
  },
  animations: {
    idlePool: [],
    clickPool: [],
    currentIdleIndex: 0,
    character: DEFAULT_CHARACTER,
    // 其他角色的勾選：{ [角色 id]: { idlePool, clickPool } }；預設角色沿用上面的 idlePool / clickPool
    characterPools: {}
  },
  balance: {
    enabled: true,
    intervalMinutes: 30,
    // 關閉餘額氣泡後，雙擊桌寵隨機展示的自訂語句（每行一句）
    customPhrases: []
  },
  pet: {
    opacity: 1.0,
    scale: 1.0,
    autoStart: false,
    theme: 'dark',
    // 視窗裁剪：視窗 = 300 * scale * crop，動畫本身保持原大小，只裁掉周圍背景
    crop: 0.55,
    cropOffsetX: 0,
    cropOffsetY: 0
  },
  // 氣泡（獨立懸浮視窗）設定
  bubble: {
    scale: 1.0,      // 氣泡整體大小倍率
    offsetX: 0,      // 相對寵物中心的水平偏移（像素）
    offsetY: 0       // 相對預設位置（寵物正上方）的垂直偏移（像素，負值更靠上）
  },
  windowPosition: { petX: null, petY: null },
  firstRun: true
};

let _store = null;

function getStore() {
  if (!_store) _store = new Store({ defaults });
  return _store;
}

// ====== LLM 配置（僅用於餘額查詢） ======
function getLLMConfig() { return { ...defaults.llm, ...getStore().get('llm') }; }
function setLLMConfig(config) { getStore().set('llm', { ...getLLMConfig(), ...config }); }

// ====== 餘額氣泡配置 ======

/** 單條自訂語句的最大長度 */
const MAX_PHRASE_LENGTH = 200;
/** 自訂語句最多條數 */
const MAX_PHRASE_COUNT = 50;

/**
 * 清洗自訂語句：去掉空行、合併換行、去重、限長限量
 * 純函式，寫盤前統一用它，避免髒資料落到配置裡
 */
function normalizeCustomPhrases(input) {
  if (!Array.isArray(input)) return [];
  const result = [];
  for (const raw of input) {
    if (typeof raw !== 'string') continue;
    const text = raw.replace(/\s+/g, ' ').trim().slice(0, MAX_PHRASE_LENGTH);
    if (!text || result.includes(text)) continue;
    result.push(text);
    if (result.length >= MAX_PHRASE_COUNT) break;
  }
  return result;
}

function getBalanceConfig() { return { ...defaults.balance, ...getStore().get('balance') }; }

function setBalanceConfig(config) {
  const next = { ...getBalanceConfig(), ...config };
  if (config && config.customPhrases !== undefined) {
    next.customPhrases = normalizeCustomPhrases(config.customPhrases);
  }
  getStore().set('balance', next);
}

// ====== 動畫配置 ======
function getStoredAnimations() { return { ...defaults.animations, ...getStore().get('animations') }; }

/** 目前角色的動畫配置：idlePool / clickPool 是這個角色自己的勾選 */
function getAnimationConfig() {
  const stored = getStoredAnimations();
  if (stored.character === DEFAULT_CHARACTER) return stored;
  const pools = stored.characterPools[stored.character] || {};
  return { ...stored, idlePool: pools.idlePool || [], clickPool: pools.clickPool || [] };
}

/**
 * 儲存某個角色的動畫勾選
 * character 是設定頁載入清單時的角色：設定頁開著時換了角色，也不會存到別的角色上
 */
function setAnimationConfig({ character, idlePool = [], clickPool = [] }) {
  const stored = getStoredAnimations();
  const target = character || stored.character;
  if (target === DEFAULT_CHARACTER) {
    getStore().set('animations', { ...stored, idlePool, clickPool });
  } else {
    getStore().set('animations', {
      ...stored,
      characterPools: { ...stored.characterPools, [target]: { idlePool, clickPool } }
    });
  }
}

function setCharacter(character) { getStore().set('animations', { ...getStoredAnimations(), character }); }

// ====== 寵物設定 ======
function getPetConfig() { return { ...defaults.pet, ...getStore().get('pet') }; }
function setPetConfig(config) { getStore().set('pet', { ...getPetConfig(), ...config }); }

// ====== 氣泡設定 ======
function getBubbleConfig() { return { ...defaults.bubble, ...getStore().get('bubble') }; }
function setBubbleConfig(config) { getStore().set('bubble', { ...getBubbleConfig(), ...config }); }

// ====== 視窗位置 ======
function saveWindowPosition(x, y) { getStore().set('windowPosition', { petX: x, petY: y }); }
function getWindowPosition() { return getStore().get('windowPosition'); }

// ====== 所有配置 ======
function getAllConfig() {
  return {
    llm: getLLMConfig(),
    animations: getAnimationConfig(),
    balance: getBalanceConfig(),
    pet: getPetConfig(),
    bubble: getBubbleConfig()
  };
}

module.exports = {
  getLLMConfig, setLLMConfig,
  getBalanceConfig, setBalanceConfig,
  normalizeCustomPhrases, MAX_PHRASE_LENGTH, MAX_PHRASE_COUNT,
  DEFAULT_CHARACTER, getAnimationConfig, setAnimationConfig, setCharacter,
  getPetConfig, setPetConfig,
  getBubbleConfig, setBubbleConfig,
  saveWindowPosition, getWindowPosition,
  getAllConfig,
  getStore
};
