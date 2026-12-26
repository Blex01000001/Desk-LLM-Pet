/**
 * 桌寵渲染行程邏輯
 * 拖曳移動、點擊反應、雙擊氣泡（餘額 / 自訂語句），以及外掛貢獻的右鍵選單（獨立選單視窗）
 */

// ====== 狀態管理 ======
const state = {
  currentIdleFile: null,
  currentClickFile: null,
  isPlayingClick: false,
  isPlayingDrag: false,       // 是否正在播放拖曳動畫

  idlePool: [],
  clickPool: [],
  dragAnimPath: null,          // 拖曳動畫路徑（角色沒有拖曳動畫時為 null，拖曳時維持目前動畫）
  character: 'default',
  extraAnims: [],              // 不隨機播放的動作（例如匯入角色的拖曳動畫）

  isDragging: false,
  dragStartX: 0,
  dragStartY: 0,
  hasMoved: false,
  dragAnimTriggered: false,    // 是否已觸發拖曳動畫
  lastClickAt: 0,              // 上一次單擊時間，用於判定雙擊

  balanceTimer: null,
  placeholderAnimId: null,
  loadingVideo: null,          // 正在背後載入、還沒換上來的影片元素
  playId: 0,                   // 每次播放加一，用來忽略已被取代的載入

  balance: {
    enabled: true,
    intervalMinutes: 30,
    customPhrases: [],         // 關閉餘額氣泡後，雙擊隨機展示的自訂語句
    fetching: false,           // 是否正在請求餘額
    lastText: '',              // 最近一次成功的餘額文案
    lastData: null,            // 最近一次成功的餘額資料（用於冷卻期內重繪卡片）
    lastError: '',             // 最近一次失敗文案
    lastOk: false,             // 最近一次是否成功
    lastFetchAt: 0             // 最近一次請求時間（用於避免連續點擊刷介面）
  },

  config: {
    opacity: 1.0,
    scale: 1.0,
    crop: 0.55,
    cropOffsetX: 0,
    cropOffsetY: 0
  },

  appPath: { assets: '', projectRoot: '' }
};

/** 餘額氣泡自動展示的初始延遲（毫秒） */
const BALANCE_FIRST_DELAY = 3000;
/** 手動點擊觸發餘額查詢的最小間隔（毫秒），避免連點刷介面 */
const BALANCE_MANUAL_COOLDOWN = 5000;
/** 動畫載入失敗後，換下一個閒置動畫前的等待時間（毫秒） */
const VIDEO_ERROR_RETRY_DELAY = 3000;
/** 換上新影片後，釋放舊影片前的等待時間（毫秒） */
const VIDEO_RELEASE_DELAY = 200;
/** 雙擊判定閾值（毫秒）：拿不到系統點擊次數時，兩次單擊間隔小於它算一次雙擊 */
const DOUBLE_CLICK_MS = 400;

/** 沒有自訂語句時使用的內建問候語 */
const DEFAULT_PHRASES = ['戳我幹嘛~', '嘿嘿 😊', '🐾 嗷嗚~嗷嗚~', '我在呢！', '❤️❤️❤️❤️❤️', '💭', '偷偷告訴你，雙擊我會說話哦', '🤗🤗🤗', '喵~喵~喵~', '別叫我藍色大肥魚！！！', '好睏 zZZ', '吃白飯🍚🍚🍚'];

// ====== DOM 元素 ======
const elements = {
  container: document.getElementById('pet-container'),
  videos: [...document.querySelectorAll('.pet-video')],
  video: document.querySelector('.pet-video.active')   // 目前顯示中的那一個
};

// ====== 初始化 ======
async function init() {
  await loadConfig();
  applyCrop();
  await loadAnimations();
  findDragAnimation();
  setupEventListeners();
  setupDropSafetyGuard();
  setupIpcListeners();
  playRandomIdle();
  startBalanceTimer();

  // 啟動後稍作延遲展示一次餘額，讓使用者確認配置是否生效
  if (state.balance.enabled) {
    setTimeout(() => showBalance({ silent: true }), BALANCE_FIRST_DELAY);
  }

  console.log('🐾 DeskLLMPet 就緒',
    `閒置:${state.idlePool.length} 點擊:${state.clickPool.length} 拖曳:${state.dragAnimPath ? '✓' : '✗'}`,
    `視窗裁剪:${Math.round((Number(state.config.crop) || 0.55) * 100)}%`,
    `自訂語句:${state.balance.customPhrases.length}`);
}

async function loadConfig() {
  try {
    const [petConfig, animConfig, balanceConfig, appPath] = await Promise.all([
      window.petAPI.getPetConfig(),
      window.petAPI.getAnimationConfig(),
      window.petAPI.getBalanceConfig(),
      window.petAPI.getAppPath()
    ]);
    state.config = { ...state.config, ...petConfig };
    state.appPath = appPath;
    state.character = animConfig.character;
    state._savedIdlePool = animConfig.idlePool || [];
    state._savedClickPool = animConfig.clickPool || [];
    applyBalanceConfig(balanceConfig);
  } catch (e) { console.error('載入配置失敗:', e); }
}

/**
 * 應用「視窗裁剪」設定
 * 動畫本身保持原大小（影片尺寸 = 視窗 / 裁剪比例），視窗變小後只顯示中間一塊，
 * 周圍不重要的背景被裁掉；偏移用來選擇顯示動畫的哪個區域
 */
function applyCrop() {
  const crop = clampNumber(state.config.crop, 0.25, 1, 0.55);
  const offsetX = clampNumber(state.config.cropOffsetX, -50, 50, 0);
  const offsetY = clampNumber(state.config.cropOffsetY, -50, 50, 0);
  const container = elements.container;
  if (!container) return;
  container.style.setProperty('--pet-crop', String(crop));
  container.style.setProperty('--pet-offset-x', `${offsetX}%`);
  container.style.setProperty('--pet-offset-y', `${offsetY}%`);
}

/** 數值裁剪，非法值回退預設值 */
function clampNumber(value, min, max, fallback) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

async function loadAnimations() {
  try {
    const animations = await window.petAPI.getAvailableAnimations();
    const allIdle = animations.idle || [];
    const allClick = animations.click || [];
    state.extraAnims = animations.extra || [];
    const savedIdle = state._savedIdlePool || [];
    const savedClick = state._savedClickPool || [];

    state.idlePool = (savedIdle.length > 0) ? allIdle.filter(a => savedIdle.includes(a.name)) : allIdle;
    state.clickPool = (savedClick.length > 0) ? allClick.filter(a => savedClick.includes(a.name)) : allClick;
    if (state.idlePool.length === 0) state.idlePool = allIdle;
    if (state.clickPool.length === 0) state.clickPool = allClick;

    // 重新尋找拖曳動畫
    findDragAnimation();

    delete state._savedIdlePool;
    delete state._savedClickPool;
  } catch (e) { console.error('載入動畫列表失敗:', e); }
}

/**
 * 尋找拖曳專用動畫（被鼠标拖拽悬空反馈.webm）
 */
function findDragAnimation() {
  // 在所有動畫中尋找拖曳動畫（素材檔名是簡體，不要改成繁體）
  const allAnims = [...state.idlePool, ...state.clickPool, ...state.extraAnims];
  // drag.webm 是匯入角色包時的固定檔名
  const dragAnim = allAnims.find(a => a.name === 'drag.webm' || /被鼠标拖拽|拖拽悬空/i.test(a.name));
  state.dragAnimPath = dragAnim ? dragAnim.path : null;
}

/**
 * 應用餘額氣泡配置並重啟定時器
 */
function applyBalanceConfig(config) {
  if (!config) return;
  if (config.enabled !== undefined) state.balance.enabled = !!config.enabled;
  if (config.intervalMinutes !== undefined) {
    const minutes = Number(config.intervalMinutes);
    state.balance.intervalMinutes = Number.isFinite(minutes) ? Math.max(0, minutes) : 30;
  }
  if (config.customPhrases !== undefined) {
    state.balance.customPhrases = normalizePhrases(config.customPhrases);
  }
  startBalanceTimer();
}

/** 自訂語句：只保留非空字串（主行程寫盤前已清洗過一次，這裡再兜一層） */
function normalizePhrases(input) {
  if (!Array.isArray(input)) return [];
  return input
    .filter((phrase) => typeof phrase === 'string' && phrase.trim())
    .map((phrase) => phrase.trim());
}

function setupIpcListeners() {
  window.petAPI.onReloadAnimations(async (animConfig) => {
    console.log('🔄 動畫配置變更，即時重新載入');
    const characterChanged = state.character !== animConfig.character;
    state.character = animConfig.character;
    state._savedIdlePool = animConfig.idlePool || [];
    state._savedClickPool = animConfig.clickPool || [];
    await loadAnimations();
    // 換角色時不等點擊動畫播完，立刻換上新角色
    if (characterChanged) state.isPlayingClick = false;
    if (!state.isPlayingClick && !state.isPlayingDrag) playRandomIdle();
  });

  window.petAPI.onConfigChanged((config) => {
    if (config.scale !== undefined) state.config.scale = config.scale;
    if (config.opacity !== undefined) state.config.opacity = config.opacity;
    if (config.crop !== undefined) state.config.crop = config.crop;
    if (config.cropOffsetX !== undefined) state.config.cropOffsetX = config.cropOffsetX;
    if (config.cropOffsetY !== undefined) state.config.cropOffsetY = config.cropOffsetY;
    applyCrop();
  });

  // 餘額配置變更（設定頁面儲存後立即生效）
  window.petAPI.onBalanceConfigChanged((config) => {
    applyBalanceConfig(config);
    // 配置剛被修改，順手重新整理一次讓使用者看到效果（未啟用時忽略）
    if (state.balance.enabled) showBalance();
  });

  // 系統匣選單：立即檢視餘額
  window.petAPI.onShowBalance(() => {
    showBalance({ force: true });
  });

  // 右鍵選單選中了某一項（選單在獨立視窗裡，選中後由主行程回傳）
  if (typeof window.petAPI.onMenuAction === 'function') {
    window.petAPI.onMenuAction((payload) => {
      if (!payload) return;
      if (payload.pluginId) runPluginCommand(payload.pluginId, payload.command);
      else if (payload.animation) playChosenAnimation(payload.animation);
      else handleMenuAction(payload.action);
    });
  }

  window.petAPI.onThemeChanged((theme) => {
    document.body.setAttribute('data-theme', theme);
  });
}

function setupEventListeners() {
  const { container } = elements;

  container.addEventListener('mousedown', onMouseDown);
  document.addEventListener('mousemove', onMouseMove);
  document.addEventListener('mouseup', onMouseUp);
  container.addEventListener('contextmenu', onContextMenu);

  elements.videos.forEach((video) => {
    video.addEventListener('error', onVideoError);
    video.addEventListener('loadedmetadata', () => {
      window.petAPI.reportVideoSize({ width: video.videoWidth, height: video.videoHeight });
    });
  });
  document.addEventListener('keydown', onKeyDown);
}

// ====== 拖曳處理 ======

function onMouseDown(e) {
  if (e.button !== 0) return;
  state.isDragging = true;
  state.hasMoved = false;
  state.dragAnimTriggered = false;
  state.dragStartX = e.screenX;
  state.dragStartY = e.screenY;
  e.preventDefault();
}

function onMouseMove(e) {
  if (!state.isDragging) return;
  const deltaX = e.screenX - state.dragStartX;
  const deltaY = e.screenY - state.dragStartY;

  if (Math.abs(deltaX) > 3 || Math.abs(deltaY) > 3) {
    // 進入拖曳模式
    if (!state.hasMoved) {
      state.hasMoved = true;
      // 觸發拖曳動畫
      triggerDragAnimation();
    }
    window.petAPI.moveWindow({ deltaX: Math.round(deltaX), deltaY: Math.round(deltaY) });
    state.dragStartX = e.screenX;
    state.dragStartY = e.screenY;
  }
}

function onMouseUp(e) {
  if (!state.isDragging) return;
  state.isDragging = false;

  if (state.hasMoved) {
    // 拖曳結束
    state.isPlayingDrag = false;
    // 恢復閒置動畫
    if (!state.isPlayingClick) playRandomIdle();
  } else {
    // 沒有移動 → 單擊 / 雙擊
    handlePetClick(e);
  }
}

// ====== 拖曳動畫 ======

function triggerDragAnimation() {
  if (state.isPlayingDrag) return;
  state.isPlayingDrag = true;
  state.dragAnimTriggered = true;

  // 如果正在播放點擊動畫，優先拖曳動畫
  state.isPlayingClick = false;

  if (state.dragAnimPath) playVideo(state.dragAnimPath, true);
}

// ====== 互動處理 ======

/**
 * 單擊 / 雙擊分發
 * 單擊：只播放點擊反應動畫（不再彈氣泡）
 * 雙擊：彈氣泡 —— 啟用餘額時展示餘額，否則隨機展示一句自訂語句
 *
 * 雙擊優先用瀏覽器給的點擊次數（跟系統雙擊速度設定一致），
 * 拿不到時退回到時間間隔判斷
 * @param {MouseEvent} [e] mouseup 事件
 */
function handlePetClick(e) {
  const now = Date.now();
  const isDoubleClick = Number(e && e.detail) === 2 || (now - state.lastClickAt <= DOUBLE_CLICK_MS);
  // 雙擊後清零，避免連點三下被判定成兩次雙擊
  state.lastClickAt = isDoubleClick ? 0 : now;

  if (isDoubleClick) {
    triggerBubble();
  } else {
    playClickReaction();
  }
}

/** 單擊反應：播放點擊動畫（沒有點擊動畫時抖一下） */
function playClickReaction() {
  if (state.isPlayingClick || state.isPlayingDrag) return;
  if (state.clickPool.length > 0) {
    playClickAnimation();
  } else {
    shakePet();
  }
}

/** 雙擊觸發的氣泡：餘額氣泡（啟用時）或自訂語句氣泡 */
function triggerBubble() {
  if (state.balance.enabled) {
    showBalance();
  } else {
    showRandomBubble();
  }
}

function shakePet() {
  const c = elements.container;
  c.style.transition = 'transform 0.1s ease';
  c.style.transform = 'translateX(-5px)';
  setTimeout(() => { c.style.transform = 'translateX(5px)'; }, 100);
  setTimeout(() => { c.style.transform = 'translateX(-3px)'; }, 200);
  setTimeout(() => { c.style.transform = 'translateX(0)'; }, 300);
}

function onContextMenu(e) {
  e.preventDefault();
  // 選單放在獨立的透明視窗裡：寵物視窗太小，選單放在視窗內會被裁掉
  if (typeof window.petAPI.openPetMenu !== 'function') return;
  window.petAPI.openPetMenu({ x: e.clientX, y: e.clientY }).catch((err) => {
    console.warn('右鍵選單開啟失敗:', err && err.message);
  });
}

function handleMenuAction(action) {
  switch (action) {
    case 'balance': showBalance({ force: true }); break;
    case 'settings': window.petAPI.openSettings(); showBubble('⚙️ 開啟設定', 1500); break;
    case 'hide': window.petAPI.hidePet(); break;
    case 'quit': showBubble('👋 再見！', 1000); setTimeout(() => window.petAPI.quitApp(), 800); break;
  }
}

function onKeyDown(e) {
  if ((e.ctrlKey || e.metaKey) && e.key === 'h') {
    e.preventDefault(); window.petAPI.hidePet();
  }
}

// ====== API 餘額氣泡 ======

/**
 * 啟動/重啟餘額定時展示
 * intervalMinutes = 0 表示不自動展示，僅點擊觸發
 */
function startBalanceTimer() {
  if (state.balanceTimer) {
    clearInterval(state.balanceTimer);
    state.balanceTimer = null;
  }
  if (!state.balance.enabled) return;
  if (!(state.balance.intervalMinutes > 0)) return;

  const intervalMs = state.balance.intervalMinutes * 60 * 1000;
  state.balanceTimer = setInterval(() => {
    // 正在拖曳寵物時不打擾
    if (state.isDragging) return;
    showBalance({ silent: true });
  }, intervalMs);
}

/**
 * 展示 API 餘額氣泡
 * @param {Object} [options]
 * @param {boolean} [options.force] 忽略冷卻時間（右鍵選單/系統匣觸發）
 * @param {boolean} [options.silent] 定時觸發時，失敗不打擾使用者
 * @returns {Promise<boolean>} 是否成功取到餘額
 */
async function showBalance(options = {}) {
  const { force = false, silent = false } = options;
  if (state.balance.fetching) return false;

  // 冷卻期內重複使用最近一次結果（成功或失敗），避免連續點擊頻繁請求介面
  if (!force && state.balance.lastFetchAt &&
      Date.now() - state.balance.lastFetchAt < BALANCE_MANUAL_COOLDOWN) {
    if (state.balance.lastOk && state.balance.lastData) {
      showBalanceCard(state.balance.lastData);
      return true;
    }
    const cached = state.balance.lastOk ? state.balance.lastText : state.balance.lastError;
    if (cached) {
      showBubble(cached, 4000);
      return state.balance.lastOk;
    }
  }

  state.balance.fetching = true;
  if (!state.balance.lastText) showBubble('💰 查詢餘額中...', 8000);

  let result = null;
  try {
    result = await window.petAPI.getApiBalance();
  } catch (e) {
    result = { success: false, error: e.message };
  } finally {
    state.balance.fetching = false;
  }

  state.balance.lastFetchAt = Date.now();

  if (result && result.success) {
    state.balance.lastOk = true;
    state.balance.lastError = '';
    state.balance.lastText = result.text || '💰 暫無餘額資訊';
    state.balance.lastData = result.data || null;
    if (result.data) {
      showBalanceCard(result.data);
    } else {
      showBubble(state.balance.lastText, 5000);
    }
    console.log('💰 餘額氣泡已更新:', state.balance.lastText.replace(/\n/g, ' '));
    return true;
  }

  const errorText = `⚠️ 餘額查詢失敗：${(result && result.error) || '未知錯誤'}`;
  state.balance.lastOk = false;
  state.balance.lastError = errorText;
  if (silent) {
    // 定時展示失敗時只在控制台提示，避免頻繁打擾
    console.warn(errorText);
  } else {
    showBubble(errorText, 4000);
  }
  return false;
}

// ====== 外掛貢獻的右鍵選單 ======

/** 觸發外掛命令（例如開啟外掛視窗） */
async function runPluginCommand(pluginId, command) {
  if (typeof window.petAPI.runPluginCommand !== 'function') return;
  try {
    const result = await window.petAPI.runPluginCommand(pluginId, command, { source: 'pet-menu' });
    if (result && result.success === false) {
      showBubble(`⚠️ 外掛執行失敗：${result.error || '未知錯誤'}`, 3000);
    }
  } catch (e) {
    showBubble(`⚠️ 外掛執行失敗：${e.message}`, 3000);
  }
}

// ====== 拖曳安全兜底 ======
// 檔案拖入功能已移除；這裡只阻止視窗被瀏覽器預設行為導航到被拖入的檔案，
// 不做任何檔案操作，保證桌寵視窗始終停留在 pet.html。
function setupDropSafetyGuard() {
  const block = (e) => { e.preventDefault(); };
  window.addEventListener('dragover', block, true);
  window.addEventListener('drop', (e) => {
    e.preventDefault();
    e.stopPropagation();
    showBubble('🐾 我暫時不接收檔案哦', 2000);
  }, true);
}

// ====== 動畫控制 ======

/** 隨機播放一個閒置動畫：只播一遍，播完接著換下一個 */
function playRandomIdle() {
  if (state.idlePool.length === 0) { createPlaceholderAnimation(); return; }
  let idx;
  if (state.idlePool.length === 1) idx = 0;
  else { do { idx = Math.floor(Math.random() * state.idlePool.length); } while (state.idlePool[idx].name === state.currentIdleFile); }
  const anim = state.idlePool[idx];
  state.currentIdleFile = anim.name;
  // 只有一個閒置動畫時沒有下一個可換，直接循環
  if (state.idlePool.length === 1) playVideo(anim.path, true);
  else playVideo(anim.path, false, playRandomIdle);
}

/** 播放點擊反應動畫：完整播完一遍後回到閒置動畫 */
function playClickAnimation() {
  if (state.clickPool.length === 0) return;
  state.isPlayingClick = true;

  const idx = Math.floor(Math.random() * state.clickPool.length);
  const anim = state.clickPool[idx];
  state.currentClickFile = anim.name;
  playVideo(anim.path, false, () => {
    state.isPlayingClick = false;
    playRandomIdle();
  });
}

/**
 * 播放使用者在右鍵選單選中的動作：播完一遍後回到閒置動畫
 * @param {string} filePath 相對於專案根目錄的影片路徑
 */
async function playChosenAnimation(filePath) {
  let anim = null;
  try {
    const { idle = [], click = [], extra = [] } = await window.petAPI.getAvailableAnimations();
    anim = [...idle, ...click, ...extra].find((a) => a.path === filePath);
  } catch (e) { console.error('載入動畫列表失敗:', e); }
  if (!anim) { showBubble('⚠️ 找不到這個動作', 2000); return; }
  if (state.isDragging) return;

  state.isPlayingClick = false;
  state.isPlayingDrag = false;
  state.currentIdleFile = anim.name;
  playVideo(anim.path, false, playRandomIdle);
}

/**
 * 播放影片（循環或單次）
 * 新影片在背後的 video 載入，第一幀準備好才換上來；在那之前目前的畫面留著，
 * 所以換動作時桌寵不會消失或變透明
 * @param {string} filePath 相對於專案根目錄的影片路徑
 * @param {boolean} [loop] 是否循環
 * @param {Function|null} [onEnded] 單次播放結束後的回呼
 */
function playVideo(filePath, loop = true, onEnded = null) {
  const video = elements.videos.find((v) => v !== elements.video);
  // 目前的影片即將被換掉，它的結束回呼不能再觸發
  elements.video.onended = null;

  const playId = ++state.playId;
  const show = () => {
    // 載入期間又換了別的影片時，這次就不算數
    if (state.loadingVideo === video && state.playId === playId) showVideo(video);
  };
  state.loadingVideo = video;
  video.loop = loop;
  video.onended = () => {
    show();   // 視窗隱藏時幀回呼會延遲，很短的影片可能先播完
    if (onEnded) onEnded();
  };
  video.src = getAssetPath(filePath);
  video.requestVideoFrameCallback(show);
  video.play().catch((e) => {
    console.warn('影片播放失敗:', filePath, e.message);
  });
}

/** 把載入好的影片換到前面，並釋放原本那一個 */
function showVideo(video) {
  const previous = elements.video;
  state.loadingVideo = null;
  elements.video = video;
  video.classList.add('active');
  previous.classList.remove('active');
  hidePlaceholder();

  previous.pause();
  // 等新畫面真的顯示出來再釋放，否則舊畫面會先消失
  setTimeout(() => {
    if (previous === elements.video || previous === state.loadingVideo) return;
    previous.removeAttribute('src');
    previous.load();
  }, VIDEO_RELEASE_DELAY);
}

/**
 * 取得 file:// URL（正確處理中文檔名）
 * 使用者加入的角色在專案外面，給的是絕對路徑；其餘相對於專案根目錄
 */
function getAssetPath(relativePath) {
  if (/^([a-zA-Z]:)?\//.test(relativePath)) {
    const encoded = relativePath.split('/').map((part) => (/^[a-zA-Z]:$/.test(part) ? part : encodeURIComponent(part))).join('/');
    return `file://${encoded.startsWith('/') ? '' : '/'}${encoded}`;
  }
  const projectRoot = state.appPath.projectRoot || '';
  const cleanPath = relativePath.replace(/\\/g, '/');
  const lastSlash = cleanPath.lastIndexOf('/');
  const dirPart = lastSlash >= 0 ? cleanPath.substring(0, lastSlash) : '';
  const filePart = lastSlash >= 0 ? cleanPath.substring(lastSlash + 1) : cleanPath;
  const encodedFile = encodeURIComponent(filePart);
  return `file://${projectRoot}/${dirPart}/${encodedFile}`;
}

function onVideoError(e) {
  const video = e.currentTarget;
  // 已經在載入別的影片時，舊影片的錯誤不用處理
  if (video !== (state.loadingVideo || elements.video)) return;
  const src = video.src || '';
  console.warn('影片載入錯誤:', decodeURIComponent(src.substring(src.lastIndexOf('/') + 1)));
  if (!src || src === 'file:///' || src === 'file://') {
    createPlaceholderAnimation();
    return;
  }

  // 載入失敗的影片不會觸發 ended，稍後主動換下一個，避免桌寵停住
  setTimeout(() => {
    if (video !== (state.loadingVideo || elements.video)) return;
    if (!video.error || video.src !== src || state.isPlayingDrag) return;
    state.isPlayingClick = false;
    playRandomIdle();
  }, VIDEO_ERROR_RETRY_DELAY);
}

// ====== Canvas 佔位動畫 ======

function hidePlaceholder() {
  const canvas = document.getElementById('placeholder-canvas');
  if (canvas) canvas.style.display = 'none';
  if (state.placeholderAnimId) { cancelAnimationFrame(state.placeholderAnimId); state.placeholderAnimId = null; }
}

function createPlaceholderAnimation() {
  const container = elements.container;
  state.loadingVideo = null;
  elements.videos.forEach((video) => {
    video.onended = null;
    video.pause();
    video.classList.remove('active');
  });

  let canvas = document.getElementById('placeholder-canvas');
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.id = 'placeholder-canvas';
    canvas.width = 200; canvas.height = 200;
    canvas.style.cssText = 'width:100%;height:100%;object-fit:contain;';
    container.insertBefore(canvas, container.firstChild);
  }
  canvas.style.display = 'block';
  const ctx = canvas.getContext('2d');
  let frame = 0;
  if (state.placeholderAnimId) cancelAnimationFrame(state.placeholderAnimId);

  function animate() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const cx = canvas.width / 2, cy = canvas.height / 2;
    const bounce = Math.sin(frame * 0.1) * 10;
    const bodyY = cy + bounce;
    ctx.fillStyle = '#8a2be2';
    ctx.beginPath(); ctx.arc(cx, bodyY, 50, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(cx - 15, bodyY - 10, 12, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + 15, bodyY - 10, 12, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#1a1a2e';
    ctx.beginPath(); ctx.arc(cx - 15, bodyY - 10, 5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + 15, bodyY - 10, 5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#1a1a2e'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(cx, bodyY + 5, 20, 0.1 * Math.PI, 0.9 * Math.PI); ctx.stroke();
    ctx.fillStyle = '#7b2d8e';
    ctx.beginPath(); ctx.arc(cx - 30, bodyY - 45, 15, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + 30, bodyY - 45, 15, 0, Math.PI * 2); ctx.fill();
    frame++;
    state.placeholderAnimId = requestAnimationFrame(animate);
  }
  animate();
}

// ====== 氣泡（交給獨立的氣泡視窗顯示） ======

/**
 * 顯示普通文字氣泡
 * @param {string} text 支援 \n 換行的多行文案
 * @param {number} [duration] 展示時長（毫秒）
 */
function showBubble(text, duration = 2000) {
  try {
    window.petAPI.showBubble({ kind: 'text', text: String(text), duration });
  } catch (e) {
    console.warn('氣泡顯示失敗:', e.message);
  }
}

/**
 * 顯示餘額卡片（由氣泡視窗渲染，比文字氣泡更大更醒目）
 * @param {Object} data - 主行程返回的餘額資料
 * @param {number} [duration] 展示時長（毫秒），預設 6 秒
 */
function showBalanceCard(data, duration = 6000) {
  try {
    window.petAPI.showBubble({ kind: 'balance', data, duration });
  } catch (e) {
    console.warn('餘額氣泡顯示失敗:', e.message);
    showBubble(formatBalancePlain(data), duration);
  }
}

/** 卡片不可用時的純文字兜底 */
function formatBalancePlain(data) {
  const balances = (data && Array.isArray(data.balances)) ? data.balances : [];
  const symbolOf = (currency) => (currency === 'CNY' ? '¥' : (currency === 'USD' ? '$' : `${currency || ''} `));
  if (balances.length === 0) return '💰 暫無餘額資訊';
  const head = (!data || data.isAvailable !== false) ? '💰 API 餘額' : '⚠️ 餘額不足';
  return head + '\n' + balances.map((b) => `${symbolOf(b.currency)}${b.totalBalance}`).join('\n');
}

/**
 * 隨機展示一句自訂語句（沒配置時用內建問候語）
 * 只在關閉餘額氣泡後由雙擊觸發
 */
function showRandomBubble() {
  const custom = state.balance.customPhrases;
  // 自稱大肥魚的那句只給預設角色用
  const builtin = state.character === 'default' ? DEFAULT_PHRASES : DEFAULT_PHRASES.filter((p) => !p.includes('大肥魚'));
  const phrases = custom.length > 0 ? custom : builtin;
  showBubble(phrases[Math.floor(Math.random() * phrases.length)], 2500);
}

// ====== 啟動 ======
document.addEventListener('DOMContentLoaded', init);
window.petState = state;
