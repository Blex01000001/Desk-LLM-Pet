/**
 * 設定視窗邏輯
 * 處理 API 餘額配置、動畫選擇、寵物設定等的視覺化配置
 * 外掛設定面板（contributes.settings）由外掛系統動態追加
 */

// ====== 狀態管理 ======
const state = {
  config: {
    llm: {},
    animations: {},
    balance: {},
    pet: {}
  },
  availableAnimations: { idle: [], click: [] },
  selectedIdle: [],
  selectedClick: []
};

// ====== DOM 元素 ======
const elements = {};

// ====== 初始化 ======
async function init() {
  // 平台檢測
  const isMac = navigator.userAgent.includes('Mac');
  document.body.className = isMac ? 'platform-mac' : 'platform-win';

  cacheElements();
  await loadAllConfig();
  setupTabNavigation();
  setupEventListeners();
  populateForms();

  // 顯示當前執行的程式碼目錄與版本，方便確認「跑的是哪份程式碼」
  try {
    const paths = await window.settingsAPI.getAppPath();
    const el = document.getElementById('about-code-root');
    if (el && paths && paths.projectRoot) el.textContent = paths.projectRoot;
    const versionEl = document.querySelector('#tab-about .version');
    if (versionEl && paths && paths.version) versionEl.textContent = `v${paths.version}`;
  } catch (e) { /* 忽略 */ }

  // 外掛設定面板（沒有外掛時什麼都不做）
  await renderPluginSections();
  // 外掛安裝/管理頁
  await initPluginManagement();

  console.log('⚙️ 設定視窗已就緒');
}

/**
 * 快取所有 DOM 元素
 */
function cacheElements() {
  elements.btnClose = document.getElementById('btn-close');

  // API 配置
  elements.apiEndpoint = document.getElementById('api-endpoint');
  elements.apiKey = document.getElementById('api-key');
  elements.balanceEndpoint = document.getElementById('balance-endpoint');
  elements.toggleApiKey = document.getElementById('toggle-api-key');
  elements.btnTestApi = document.getElementById('btn-test-api');
  elements.btnSaveApi = document.getElementById('btn-save-api');
  elements.apiTestResult = document.getElementById('api-test-result');

  // 動畫配置
  elements.idleAnimList = document.getElementById('idle-anim-list');
  elements.clickAnimList = document.getElementById('click-anim-list');
  elements.btnSelectAllIdle = document.getElementById('btn-select-all-idle');
  elements.btnSelectAllClick = document.getElementById('btn-select-all-click');
  elements.btnSaveAnimations = document.getElementById('btn-save-animations');

  // 寵物設定
  elements.petOpacity = document.getElementById('pet-opacity');
  elements.opacityValue = document.getElementById('opacity-value');
  elements.petScale = document.getElementById('pet-scale');
  elements.scaleValue = document.getElementById('scale-value');
  elements.scaleHint = document.getElementById('scale-hint');
  elements.petAutoStart = document.getElementById('pet-auto-start');
  elements.btnSavePet = document.getElementById('btn-save-pet');

  // 視窗裁剪
  elements.crop = document.getElementById('pet-crop');
  elements.cropValue = document.getElementById('crop-value');
  elements.cropX = document.getElementById('pet-crop-x');
  elements.cropXValue = document.getElementById('crop-x-value');
  elements.cropY = document.getElementById('pet-crop-y');
  elements.cropYValue = document.getElementById('crop-y-value');
  elements.btnResetCrop = document.getElementById('btn-reset-crop');

  // 氣泡
  elements.bubbleScale = document.getElementById('bubble-scale');
  elements.bubbleScaleValue = document.getElementById('bubble-scale-value');
  elements.bubbleOffsetX = document.getElementById('bubble-offset-x');
  elements.bubbleXValue = document.getElementById('bubble-x-value');
  elements.bubbleOffsetY = document.getElementById('bubble-offset-y');
  elements.bubbleYValue = document.getElementById('bubble-y-value');
  elements.btnPreviewBubble = document.getElementById('btn-preview-bubble');
  elements.btnResetBubble = document.getElementById('btn-reset-bubble');

  // 餘額氣泡
  elements.balanceEnabled = document.getElementById('balance-enabled');
  elements.balanceInterval = document.getElementById('balance-interval');
  elements.balancePhrases = document.getElementById('balance-phrases');
  elements.balancePhrasesHint = document.getElementById('balance-phrases-hint');
  elements.btnPreviewPhrase = document.getElementById('btn-preview-phrase');

  // 外掛管理
  elements.pluginDropzone = document.getElementById('plugin-dropzone');
  elements.pluginUserDir = document.getElementById('plugin-user-dir');
  elements.btnInstallPlugin = document.getElementById('btn-install-plugin');
  elements.btnOpenPluginDir = document.getElementById('btn-open-plugin-dir');
  elements.btnReloadPlugins = document.getElementById('btn-reload-plugins');
  elements.pluginInstallProgress = document.getElementById('plugin-install-progress');
  elements.pluginList = document.getElementById('plugin-list');
  elements.pluginCount = document.getElementById('plugin-count');
  elements.pluginModal = document.getElementById('plugin-modal');
  elements.pluginModalTitle = document.getElementById('plugin-modal-title');
  elements.pluginModalBody = document.getElementById('plugin-modal-body');
  elements.pluginTrustRow = document.getElementById('plugin-trust-row');
  elements.pluginTrustCheck = document.getElementById('plugin-trust-check');
  elements.pluginModalCancel = document.getElementById('plugin-modal-cancel');
  elements.pluginModalConfirm = document.getElementById('plugin-modal-confirm');
}

/**
 * 載入所有配置
 */
async function loadAllConfig() {
  try {
    const [config, animations] = await Promise.all([
      window.settingsAPI.getAllConfig(),
      window.settingsAPI.getAvailableAnimations()
    ]);

    state.config = config;
    state.availableAnimations = animations;
    state.selectedIdle = config.animations.idlePool || [];
    state.selectedClick = config.animations.clickPool || [];
  } catch (e) {
    console.error('載入配置失敗:', e);
  }
}

/**
 * 設定標籤導航
 * 用事件委託實現：外掛可以在初始化後動態追加標籤頁，無需重新繫結
 */
function setupTabNavigation() {
  const nav = document.getElementById('tab-nav');
  if (!nav) return;
  nav.addEventListener('click', (e) => {
    const btn = e.target.closest('.tab-btn');
    if (!btn || !btn.dataset.tab) return;
    switchTab(btn.dataset.tab);
  });
}

/** 切換到指定標籤頁（tabName 與面板 id 的 tab- 前綴對應） */
function switchTab(tabName) {
  document.querySelectorAll('#tab-nav .tab-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === tabName);
  });
  document.querySelectorAll('#tab-content .tab-panel').forEach((panel) => {
    panel.classList.toggle('active', panel.id === `tab-${tabName}`);
  });
}

/**
 * 設定事件監聽器
 */
function setupEventListeners() {
  // 標題欄
  elements.btnClose.addEventListener('click', () => window.settingsAPI.closeWindow());

  // 顯示/隱藏 API Key
  elements.toggleApiKey.addEventListener('click', () => {
    const input = elements.apiKey;
    if (input.type === 'password') {
      input.type = 'text';
      elements.toggleApiKey.textContent = '🙈';
    } else {
      input.type = 'password';
      elements.toggleApiKey.textContent = '👁️';
    }
  });

  // 儲存 API 配置
  elements.btnSaveApi.addEventListener('click', () => saveApiConfig(true));

  // 測試 API 連線（查詢餘額）
  elements.btnTestApi.addEventListener('click', testApiConnection);

  // 寵物透明度
  elements.petOpacity.addEventListener('input', () => {
    elements.opacityValue.textContent = Math.round(elements.petOpacity.value * 100) + '%';
  });

  // 寵物大小：拖動即時預覽（防抖寫盤）
  elements.petScale.addEventListener('input', () => {
    state.config.pet.scale = parseFloat(elements.petScale.value);
    renderScaleValue();
    queueScalePreview();
  });
  // 切換角色或把桌寵移到別的螢幕後，上限可能不同，回到設定頁時重新取得
  window.addEventListener('focus', refreshSizeLimit);

  // 視窗裁剪：拖動即時預覽（防抖寫盤）
  elements.crop.addEventListener('input', () => {
    elements.cropValue.textContent = Math.round(parseFloat(elements.crop.value) * 100) + '%';
    queueCropPreview();
  });
  elements.cropX.addEventListener('input', () => {
    elements.cropXValue.textContent = Math.round(elements.cropX.value) + '%';
    queueCropPreview();
  });
  elements.cropY.addEventListener('input', () => {
    elements.cropYValue.textContent = Math.round(elements.cropY.value) + '%';
    queueCropPreview();
  });
  elements.btnResetCrop.addEventListener('click', () => {
    elements.crop.value = '0.55';
    elements.cropValue.textContent = '55%';
    elements.cropX.value = '0';
    elements.cropXValue.textContent = '0%';
    elements.cropY.value = '0';
    elements.cropYValue.textContent = '0%';
    queueCropPreview(0);
  });

  // 氣泡大小 / 位置：即時生效（防抖寫盤）
  elements.bubbleScale.addEventListener('input', () => {
    elements.bubbleScaleValue.textContent = parseFloat(elements.bubbleScale.value).toFixed(2) + 'x';
    queueBubblePreview();
  });
  elements.bubbleOffsetX.addEventListener('input', () => {
    elements.bubbleXValue.textContent = Math.round(elements.bubbleOffsetX.value) + 'px';
    queueBubblePreview();
  });
  elements.bubbleOffsetY.addEventListener('input', () => {
    elements.bubbleYValue.textContent = Math.round(elements.bubbleOffsetY.value) + 'px';
    queueBubblePreview();
  });
  elements.btnPreviewBubble.addEventListener('click', () => {
    window.settingsAPI.previewBubble();
  });
  elements.btnResetBubble.addEventListener('click', () => {
    elements.bubbleScale.value = '1';
    elements.bubbleScaleValue.textContent = '1.00x';
    elements.bubbleOffsetX.value = '0';
    elements.bubbleXValue.textContent = '0px';
    elements.bubbleOffsetY.value = '0';
    elements.bubbleYValue.textContent = '0px';
    queueBubblePreview(0);
  });

  // 儲存寵物設定
  elements.btnSavePet.addEventListener('click', savePetConfig);

  // 雙擊自訂語句：開關聯動提示 + 預覽
  elements.balanceEnabled.addEventListener('change', updatePhraseHint);
  elements.btnPreviewPhrase.addEventListener('click', previewPhrase);

  // 關於頁面 GitHub 連結
  const githubLink = document.getElementById('about-github-link');
  if (githubLink) {
    githubLink.addEventListener('click', (e) => {
      e.preventDefault();
      window.settingsAPI.openExternal?.('https://github.com/isKage/desk-llm-pet');
    });
  }

  // 動畫配置按鈕
  elements.btnSaveAnimations.addEventListener('click', saveAnimationConfig);
  if (elements.btnSelectAllIdle) elements.btnSelectAllIdle.addEventListener('click', () => selectAllAnimations('idle'));
  if (elements.btnSelectAllClick) elements.btnSelectAllClick.addEventListener('click', () => selectAllAnimations('click'));
}

/**
 * 填充表單
 */
function populateForms() {
  const { llm = {}, balance = {}, pet = {} } = state.config || {};

  // API 配置
  elements.apiEndpoint.value = llm.apiEndpoint || '';
  elements.apiKey.value = llm.apiKey || '';
  elements.balanceEndpoint.value = llm.balanceEndpoint || '';

  // 餘額氣泡
  elements.balanceEnabled.checked = balance.enabled !== false;
  elements.balanceInterval.value = Number.isFinite(Number(balance.intervalMinutes))
    ? Number(balance.intervalMinutes) : 30;
  // 雙擊自訂語句（每行一句）
  elements.balancePhrases.value = Array.isArray(balance.customPhrases)
    ? balance.customPhrases.join('\n')
    : '';
  updatePhraseHint();

  // 寵物設定
  elements.petOpacity.value = pet.opacity || 1;
  elements.opacityValue.textContent = Math.round((pet.opacity || 1) * 100) + '%';
  elements.petScale.value = pet.scale || 1;
  renderScaleValue();
  refreshSizeLimit();
  elements.petAutoStart.checked = pet.autoStart === true;

  // 視窗裁剪
  const crop = Number.isFinite(Number(pet.crop)) ? Number(pet.crop) : 0.55;
  elements.crop.value = String(crop);
  elements.cropValue.textContent = Math.round(crop * 100) + '%';
  const offsetX = Number.isFinite(Number(pet.cropOffsetX)) ? Number(pet.cropOffsetX) : 0;
  elements.cropX.value = String(offsetX);
  elements.cropXValue.textContent = Math.round(offsetX) + '%';
  const offsetY = Number.isFinite(Number(pet.cropOffsetY)) ? Number(pet.cropOffsetY) : 0;
  elements.cropY.value = String(offsetY);
  elements.cropYValue.textContent = Math.round(offsetY) + '%';

  // 氣泡
  const bubble = state.config.bubble || {};
  const bubbleScale = Number.isFinite(Number(bubble.scale)) ? Number(bubble.scale) : 1;
  elements.bubbleScale.value = String(bubbleScale);
  elements.bubbleScaleValue.textContent = bubbleScale.toFixed(2) + 'x';
  const bubbleX = Number.isFinite(Number(bubble.offsetX)) ? Number(bubble.offsetX) : 0;
  elements.bubbleOffsetX.value = String(bubbleX);
  elements.bubbleXValue.textContent = Math.round(bubbleX) + 'px';
  const bubbleY = Number.isFinite(Number(bubble.offsetY)) ? Number(bubble.offsetY) : 0;
  elements.bubbleOffsetY.value = String(bubbleY);
  elements.bubbleYValue.textContent = Math.round(bubbleY) + 'px';

  // 動畫列表
  renderAnimationList('idle');
  renderAnimationList('click');
}

/**
 * 渲染動畫列表
 */
function renderAnimationList(type) {
  const listEl = type === 'idle' ? elements.idleAnimList : elements.clickAnimList;
  const animations = state.availableAnimations[type] || [];
  const selected = type === 'idle' ? state.selectedIdle : state.selectedClick;

  if (animations.length === 0) {
    listEl.innerHTML = `<div class="anim-empty">
      📁 暫無動畫檔案<br>
      <small>新增 .webm 動畫後重新開啟設定頁即可看到</small>
    </div>`;
    return;
  }

  listEl.innerHTML = animations.map(anim => {
    const isChecked = selected.length === 0 || selected.includes(anim.name);
    return `
      <div class="anim-item">
        <input type="checkbox"
               value="${escapeAttr(anim.name)}"
               data-type="${escapeAttr(type)}"
               ${isChecked ? 'checked' : ''}>
        <span class="anim-item-name">🎬 ${escapeHtml(toAnimationDisplayName(anim.name))}</span>
        <button class="anim-item-preview" data-path="${escapeAttr(anim.path)}">預覽</button>
      </div>
    `;
  }).join('');

  // 繫結核取方塊事件
  listEl.querySelectorAll('input[type="checkbox"]').forEach(cb => {
    cb.addEventListener('change', () => updateSelectedAnimations(type));
  });
}

/**
 * 更新選中的動畫列表
 */
function updateSelectedAnimations(type) {
  const listEl = type === 'idle' ? elements.idleAnimList : elements.clickAnimList;
  const checkboxes = listEl.querySelectorAll('input[type="checkbox"]:checked');
  const selected = Array.from(checkboxes).map(cb => cb.value);

  if (type === 'idle') {
    state.selectedIdle = selected;
  } else {
    state.selectedClick = selected;
  }
}

/**
 * 全選/取消全選
 */
function selectAllAnimations(type) {
  const listEl = type === 'idle' ? elements.idleAnimList : elements.clickAnimList;
  const checkboxes = listEl.querySelectorAll('input[type="checkbox"]');
  const allChecked = Array.from(checkboxes).every(cb => cb.checked);

  checkboxes.forEach(cb => {
    cb.checked = !allChecked;
  });

  updateSelectedAnimations(type);
}

/**
 * 新增動畫檔案
 */
async function addAnimationFile(type) {
  try {
    const result = await window.settingsAPI.selectAnimationFile();
    if (result.canceled || !result.filePaths || result.filePaths.length === 0) return;

    // 這裡只是通知使用者需要手動複製檔案
    alert('請把選中的 .webm 檔案新增到動畫目錄，然後重新開啟設定頁。');
  } catch (e) {
    console.error('選擇檔案失敗:', e);
  }
}

/**
 * 儲存 API 配置
 * @param {boolean} [notify] 是否彈出儲存成功提示
 * @returns {Promise<boolean>} 是否儲存成功
 */
async function saveApiConfig(notify = true) {
  const config = {
    apiEndpoint: elements.apiEndpoint.value.trim(),
    balanceEndpoint: elements.balanceEndpoint.value.trim(),
    apiKey: elements.apiKey.value.trim()
  };

  try {
    await window.settingsAPI.setLLMConfig(config);
    if (notify) showToast('✅ API 配置已儲存');
    return true;
  } catch (e) {
    showToast('❌ 儲存失敗: ' + e.message);
    return false;
  }
}

/**
 * 測試 API 連線（透過查詢餘額驗證 Key 是否可用）
 */
async function testApiConnection() {
  const resultEl = elements.apiTestResult;
  resultEl.classList.remove('hidden', 'success', 'error');
  resultEl.textContent = '⏳ 正在測試連線...';
  resultEl.className = 'test-result';

  // 先儲存配置，保證用最新參數測試
  const saved = await saveApiConfig(false);
  if (!saved) {
    resultEl.textContent = '❌ 儲存配置失敗，請重試';
    resultEl.className = 'test-result error';
    return;
  }

  try {
    const response = await window.settingsAPI.getApiBalance();
    if (response && response.success) {
      // response.text 形如 "💰 API 餘額\n¥110.00"，這裡只取餘額明細
      const detail = String(response.text || '').split('\n').slice(1).join(' / ').trim();
      resultEl.textContent = detail ? `✅ 連線成功！當前餘額：${detail}` : '✅ 連線成功！API Key 可用';
      resultEl.className = 'test-result success';
    } else {
      resultEl.textContent = '❌ 連線失敗: ' + ((response && response.error) || '未知錯誤');
      resultEl.className = 'test-result error';
    }
  } catch (e) {
    resultEl.textContent = '❌ 連線失敗: ' + e.message;
    resultEl.className = 'test-result error';
  }
}

/**
 * 儲存動畫配置
 */
async function saveAnimationConfig() {
  const config = {
    character: state.config.animations.character,
    idlePool: state.selectedIdle,
    clickPool: state.selectedClick
  };

  try {
    await window.settingsAPI.setAnimationConfig(config);
    showToast('✅ 動畫配置已儲存');
  } catch (e) {
    showToast('❌ 儲存失敗: ' + e.message);
  }
}

/** 桌寵大小上限（目前動畫的原始解析度）；還不知道時為 null */
let sizeLimit = null;

async function refreshSizeLimit() {
  try {
    sizeLimit = await window.settingsAPI.getPetSizeLimit();
  } catch (e) {
    console.warn('桌寵大小上限取得失敗:', e.message);
  }
  if (!sizeLimit) return;
  elements.petScale.min = String(Math.min(0.5, sizeLimit.maxScale));
  elements.petScale.max = String(sizeLimit.maxScale);
  // 儲存的大小可能超過目前上限；滑桿停在上限，但不改動儲存值，換回較大的素材時會恢復
  elements.petScale.value = String(state.config.pet.scale || 1);
  elements.scaleHint.textContent =
    `拖動時立即套用，最大為動畫的原始解析度 ${sizeLimit.width} × ${sizeLimit.height}。`;
  renderScaleValue();
}

/** 以原始解析度的百分比顯示目前大小 */
function renderScaleValue() {
  const scale = parseFloat(elements.petScale.value);
  elements.scaleValue.textContent = sizeLimit
    ? Math.round((scale / sizeLimit.maxScale) * 100) + '%'
    : scale.toFixed(1) + 'x';
}

let scalePreviewTimer = null;
function queueScalePreview(delay = 120) {
  if (scalePreviewTimer) clearTimeout(scalePreviewTimer);
  scalePreviewTimer = setTimeout(async () => {
    scalePreviewTimer = null;
    try {
      await window.settingsAPI.setPetConfig({ scale: state.config.pet.scale });
    } catch (e) {
      console.error('大小預覽失敗:', e);
    }
  }, delay);
}

/**
 * 畫面裁剪即時預覽（防抖，避免拖動滑桿時頻繁寫盤）
 */
let cropPreviewTimer = null;
function queueCropPreview(delay = 120) {
  if (cropPreviewTimer) clearTimeout(cropPreviewTimer);
  cropPreviewTimer = setTimeout(async () => {
    cropPreviewTimer = null;
    try {
      await window.settingsAPI.setPetConfig(readCropConfig());
    } catch (e) {
      console.error('裁剪預覽失敗:', e);
    }
  }, delay);
}

/** 讀取視窗裁剪表單值 */
function readCropConfig() {
  const crop = Math.min(1, Math.max(0.25, parseFloat(elements.crop.value) || 0.55));
  const offsetX = Math.min(40, Math.max(-40, parseFloat(elements.cropX.value) || 0));
  const offsetY = Math.min(40, Math.max(-40, parseFloat(elements.cropY.value) || 0));
  return { crop, cropOffsetX: offsetX, cropOffsetY: offsetY };
}

/**
 * 氣泡大小 / 位置即時預覽（防抖）
 */
let bubblePreviewTimer = null;
function queueBubblePreview(delay = 120) {
  if (bubblePreviewTimer) clearTimeout(bubblePreviewTimer);
  bubblePreviewTimer = setTimeout(async () => {
    bubblePreviewTimer = null;
    try {
      await window.settingsAPI.setBubbleConfig(readBubbleConfig());
    } catch (e) {
      console.error('氣泡預覽失敗:', e);
    }
  }, delay);
}

/** 讀取氣泡表單值 */
function readBubbleConfig() {
  const scale = Math.min(1.6, Math.max(0.6, parseFloat(elements.bubbleScale.value) || 1));
  const offsetX = Math.min(200, Math.max(-200, parseFloat(elements.bubbleOffsetX.value) || 0));
  const offsetY = Math.min(200, Math.max(-120, parseFloat(elements.bubbleOffsetY.value) || 0));
  return { scale, offsetX, offsetY };
}

/**
 * 讀取「雙擊自訂語句」輸入框（每行一句，忽略空行）
 * @returns {string[]}
 */
function readCustomPhrases() {
  return String(elements.balancePhrases.value || '')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

/** 根據餘額氣泡開關更新自訂語句的提示與樣式 */
function updatePhraseHint() {
  const enabled = elements.balanceEnabled.checked;
  elements.balancePhrases.classList.toggle('inactive', enabled);
  elements.balancePhrasesHint.textContent = enabled
    ? '啟用餘額氣泡時，這些語句暫不生效。'
    : '雙擊桌寵時隨機展示其中一句；留空則使用內建語句。';
}

/** 預覽一句自訂語句（隨機挑一句，未儲存也能看效果） */
function previewPhrase() {
  const phrases = readCustomPhrases();
  if (phrases.length === 0) {
    showToast('先寫一句自訂語句再預覽吧');
    return;
  }
  const text = phrases[Math.floor(Math.random() * phrases.length)];
  window.settingsAPI.previewPhrase(text).then((result) => {
    if (result && result.success === false) {
      showToast(result.reason === 'pet-hidden' ? '桌寵已隱藏，先顯示桌寵再預覽' : '預覽失敗，請稍後再試');
    }
  }).catch(() => { /* 預覽失敗不影響儲存 */ });
}

/**
 * 儲存寵物設定 + 餘額氣泡設定
 */
async function savePetConfig() {
  const config = {
    opacity: parseFloat(elements.petOpacity.value),
    scale: state.config.pet.scale,
    autoStart: elements.petAutoStart.checked,
    ...readCropConfig()
  };

  const rawInterval = Number(elements.balanceInterval.value);
  const intervalMinutes = Number.isFinite(rawInterval) ? Math.min(1440, Math.max(0, Math.round(rawInterval))) : 30;
  const balanceConfig = {
    enabled: elements.balanceEnabled.checked,
    intervalMinutes,
    customPhrases: readCustomPhrases()
  };

  try {
    await window.settingsAPI.setPetConfig(config);
    await window.settingsAPI.setBalanceConfig(balanceConfig);
    await window.settingsAPI.setBubbleConfig(readBubbleConfig());
    elements.balanceInterval.value = intervalMinutes;
    updatePhraseHint();
    showToast('✅ 寵物設定已儲存');
  } catch (e) {
    showToast('❌ 儲存失敗: ' + e.message);
  }
}

/**
 * 顯示 Toast 提示
 */
function showToast(message) {
  // 移除已有的 toast
  const existing = document.querySelector('.settings-toast');
  if (existing) existing.remove();

  const toast = document.createElement('div');
  toast.className = 'settings-toast';
  toast.textContent = message;
  toast.style.cssText = `
    position: fixed;
    bottom: 20px;
    left: 50%;
    transform: translateX(-50%);
    padding: 10px 20px;
    background: rgba(30, 30, 50, 0.95);
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 8px;
    color: #e0e0e0;
    font-size: 13px;
    z-index: 1000;
    animation: toastIn 0.3s ease-out;
    backdrop-filter: blur(10px);
  `;

  document.body.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transition = 'opacity 0.3s';
    setTimeout(() => toast.remove(), 300);
  }, 2000);
}

/**
 * HTML 轉義
 */
function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text == null ? '' : String(text);
  return div.innerHTML;
}

/** HTML 屬性轉義（轉義引號，避免拼進屬性時逃逸） */
function escapeAttr(text) {
  return escapeHtml(text)
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// ============================================================================
// 外掛設定面板（contributes.settings）
// 外掛透過在 plugin.json 裡宣告欄位，由這裡渲染成通用表單；
// 沒有任何外掛時，以下邏輯完全不執行，設定頁與原來完全一致
// ============================================================================

const PLUGIN_FIELD_TYPES = ['text', 'password', 'number', 'boolean', 'textarea', 'select'];

/** 欄位 id：只包含安全字元，可直接用於 getElementById */
function pluginFieldId(pluginId, key) {
  return `plugin-${pluginId}-${key}`;
}

// 清空動態外掛設定標籤/面板（解除安裝或重新載入後避免重複）
function clearPluginSections() {
  document.querySelectorAll('#tab-nav .tab-btn[data-plugin-tab="1"]').forEach((el) => el.remove());
  document.querySelectorAll('#tab-content .tab-panel[data-plugin-tab="1"]').forEach((el) => el.remove());
}

/** 拉取所有外掛的設定面板並插入到標籤欄（可重複呼叫，自動去重） */
async function renderPluginSections() {
  if (typeof window.settingsAPI.getPluginSettingsSections !== 'function') return;

  const activeTab = document.querySelector('#tab-nav .tab-btn.active')?.dataset.tab || '';
  clearPluginSections();

  let sections = [];
  try {
    sections = await window.settingsAPI.getPluginSettingsSections();
  } catch (e) {
    console.warn('外掛設定載入失敗（不影響本體）:', e.message);
    if (activeTab.startsWith('plugin-')) switchTab('plugins');
    return;
  }
  if (!Array.isArray(sections) || sections.length === 0) {
    if (activeTab.startsWith('plugin-')) switchTab('plugins');
    return;
  }

  const nav = document.getElementById('tab-nav');
  const content = document.getElementById('tab-content');
  if (!nav || !content) return;

  // 外掛設定標籤統一插到「關於」前面，保持使用類標籤在前、外掛配置在後
  const aboutBtn = nav.querySelector('.tab-btn[data-tab="about"]');
  const aboutPanel = document.getElementById('tab-about');

  for (const section of sections) {
    if (!section || !section.pluginId) continue;
    const tabName = `plugin-${section.pluginId}`;

    const btn = document.createElement('button');
    btn.className = 'tab-btn';
    btn.dataset.tab = tabName;
    btn.dataset.pluginTab = '1';
    btn.textContent = `${section.icon || '🧩'} ${section.title || section.pluginId}`;
    nav.insertBefore(btn, aboutBtn || null);

    const panel = document.createElement('section');
    panel.className = 'tab-panel';
    panel.id = `tab-${tabName}`;
    panel.dataset.pluginTab = '1';
    panel.innerHTML = buildPluginPanelHtml(section);
    content.insertBefore(panel, aboutPanel || null);

    try {
      await bindPluginPanel(section, panel);
    } catch (e) {
      console.warn(`外掛設定面板初始化失敗 [${section.pluginId}]:`, e.message);
    }
  }

  // 之前停留的外掛標籤：還在就重新啟用，被解除安裝了就回到外掛管理頁
  if (activeTab.startsWith('plugin-')) {
    if (document.getElementById(`tab-${activeTab}`)) switchTab(activeTab);
    else switchTab('plugins');
  }

  console.log(`🧩 已載入 ${sections.length} 個外掛設定面板`);
}

/** 生成外掛設定面板的 HTML */
function buildPluginPanelHtml(section) {
  const fields = (Array.isArray(section.fields) ? section.fields : [])
    .filter((field) => field && typeof field.key === 'string' && PLUGIN_FIELD_TYPES.includes(field.type))
    .map((field) => {
      const id = pluginFieldId(section.pluginId, field.key);
      const attrs = `id="${escapeAttr(id)}" data-field-key="${escapeAttr(field.key)}" data-field-type="${escapeAttr(field.type)}"`;
      const hint = field.hint ? `<span class="form-hint">${escapeHtml(field.hint)}</span>` : '';
      const placeholder = field.placeholder ? ` placeholder="${escapeAttr(field.placeholder)}"` : '';

      if (field.type === 'boolean') {
        return `<div class="form-group">
          <label class="switch-label">
            <span>${escapeHtml(field.label)}</span>
            <label class="switch">
              <input type="checkbox" ${attrs}>
              <span class="switch-slider"></span>
            </label>
          </label>
          ${hint}
        </div>`;
      }

      let control;
      switch (field.type) {
        case 'textarea':
          control = `<textarea ${attrs} rows="${Number.isFinite(Number(field.rows)) ? Number(field.rows) : 3}"${placeholder}></textarea>`;
          break;
        case 'select': {
          const options = (Array.isArray(field.options) ? field.options : [])
            .map((opt) => `<option value="${escapeAttr(opt.value)}">${escapeHtml(opt.label)}</option>`)
            .join('');
          control = `<select ${attrs}>${options}</select>`;
          break;
        }
        case 'number': {
          const min = Number.isFinite(Number(field.min)) ? ` min="${Number(field.min)}"` : '';
          const max = Number.isFinite(Number(field.max)) ? ` max="${Number(field.max)}"` : '';
          const step = Number.isFinite(Number(field.step)) ? ` step="${Number(field.step)}"` : '';
          control = `<input type="number" ${attrs}${min}${max}${step}${placeholder}>`;
          break;
        }
        case 'password':
          control = `<input type="password" ${attrs}${placeholder}>`;
          break;
        default:
          control = `<input type="text" ${attrs}${placeholder}>`;
      }

      return `<div class="form-group">
        <label for="${escapeAttr(id)}">${escapeHtml(field.label)}</label>
        ${control}
        ${hint}
      </div>`;
    })
    .join('');

  const actions = (Array.isArray(section.actions) ? section.actions : [])
    .map((action) => `<button class="btn ${action.style === 'primary' ? 'btn-primary' : 'btn-secondary'}" data-plugin-action="${escapeAttr(action.id)}">${escapeHtml(action.label)}</button>`)
    .join('');

  return `<div class="setting-group" data-plugin-id="${escapeAttr(section.pluginId)}">
    <h3>${escapeHtml(section.title || section.pluginId)}</h3>
    <p class="setting-desc">${escapeHtml(section.description || '')}</p>
    ${fields}
    <div class="form-actions">
      <button class="btn btn-primary" data-plugin-save="1">💾 儲存</button>
      ${actions}
    </div>
    <div class="test-result hidden" data-plugin-result="1"></div>
  </div>`;
}

/** 填充已儲存的值並繫結按鈕 */
async function bindPluginPanel(section, panel) {
  let values = {};
  try {
    values = (await window.settingsAPI.getPluginSettings(section.pluginId)) || {};
  } catch (e) {
    console.warn(`讀取外掛設定失敗 [${section.pluginId}]:`, e.message);
  }

  for (const field of section.fields || []) {
    const input = panel.querySelector(`[data-field-key="${field.key}"]`);
    if (!input) continue;
    if (field.type === 'boolean') {
      input.checked = values[field.key] === true;
    } else {
      const value = values[field.key];
      input.value = value === undefined || value === null ? '' : String(value);
    }
  }

  panel.querySelector('[data-plugin-save]')?.addEventListener('click', () => savePluginSettings(section, panel));
  panel.querySelectorAll('[data-plugin-action]').forEach((btn) => {
    btn.addEventListener('click', () => runPluginAction(section, panel, btn.dataset.pluginAction));
  });
}

/** 讀取面板上的表單值 */
function collectPluginValues(section, panel) {
  const values = {};
  for (const field of section.fields || []) {
    const input = panel.querySelector(`[data-field-key="${field.key}"]`);
    if (!input) continue;
    if (field.type === 'boolean') {
      values[field.key] = input.checked;
    } else if (field.type === 'number') {
      const num = Number(input.value);
      if (Number.isFinite(num)) values[field.key] = num;
    } else {
      values[field.key] = input.value;
    }
  }
  return values;
}

async function savePluginSettings(section, panel) {
  try {
    const result = await window.settingsAPI.setPluginSettings(section.pluginId, collectPluginValues(section, panel));
    if (result && result.success) {
      showToast('✅ 外掛設定已儲存');
      showPluginResult(panel, true, '✅ 已儲存');
    } else {
      showPluginResult(panel, false, `❌ 儲存失敗：${(result && result.error) || '未知錯誤'}`);
    }
  } catch (e) {
    showPluginResult(panel, false, `❌ 儲存失敗：${e.message}`);
  }
}

async function runPluginAction(section, panel, actionId) {
  showPluginResult(panel, true, '⏳ 執行中...');
  try {
    const result = await window.settingsAPI.runPluginSettingsAction(
      section.pluginId,
      actionId,
      collectPluginValues(section, panel)
    );
    const ok = !!(result && result.success);
    showPluginResult(panel, ok, (result && (result.message || result.error)) || (ok ? '✅ 完成' : '❌ 執行失敗'));
  } catch (e) {
    showPluginResult(panel, false, `❌ 執行失敗：${e.message}`);
  }
}

function showPluginResult(panel, ok, text) {
  const el = panel.querySelector('[data-plugin-result]');
  if (!el) return;
  el.className = `test-result ${ok ? 'success' : 'error'}`;
  el.textContent = text;
}


// ============================================================================
// 外掛管理（安裝 / 啟用 / 解除安裝 / 重新掃描）
// ============================================================================

state.plugins = [];
state.pluginPaths = {};
state.pluginBusy = false;
state.pluginModalAction = null;
let pluginRefreshTimer = null;
let pluginRefreshSeq = 0;

/** 初始化外掛管理頁：繫結事件、載入列表、監聽外掛變化 */
async function initPluginManagement() {
  if (!elements.pluginList) return;
  bindPluginManagement();
  await refreshPluginUi();
  if (typeof window.settingsAPI.onPluginsChanged === 'function') {
    window.settingsAPI.onPluginsChanged(() => schedulePluginRefresh());
  }
}

/** 外掛變化後防抖重新整理，避免重新載入期間多次拉取 */
function schedulePluginRefresh() {
  if (pluginRefreshTimer) clearTimeout(pluginRefreshTimer);
  pluginRefreshTimer = setTimeout(() => {
    pluginRefreshTimer = null;
    refreshPluginUi().catch(() => { /* 頁面關閉時忽略 */ });
  }, 200);
}

/** 重新整理外掛列表 + 外掛設定標籤（用序號丟棄過期的並行重新整理） */
async function refreshPluginUi() {
  const seq = ++pluginRefreshSeq;
  await refreshPluginList(seq);
  if (seq !== pluginRefreshSeq) return;
  await renderPluginSections();
}

/** 拉取外掛目錄、路徑並渲染列表 */
async function refreshPluginList(seq) {
  if (!elements.pluginList) return;
  try {
    const [plugins, paths] = await Promise.all([
      typeof window.settingsAPI.getPlugins === 'function' ? window.settingsAPI.getPlugins() : [],
      typeof window.settingsAPI.getPluginPaths === 'function' ? window.settingsAPI.getPluginPaths() : null
    ]);
    if (seq !== undefined && seq !== pluginRefreshSeq) return;
    state.plugins = Array.isArray(plugins) ? plugins : [];
    state.pluginPaths = paths || {};
    if (elements.pluginUserDir) {
      elements.pluginUserDir.textContent = `外掛目錄：${state.pluginPaths.userPluginsDir || '未知'}`;
    }
    renderPluginList();
  } catch (e) {
    console.warn('讀取外掛列表失敗:', e.message);
    elements.pluginList.innerHTML = `<div class="plugin-empty">外掛列表讀取失敗：${escapeHtml(e.message)}</div>`;
  }
}

/** 渲染外掛卡片列表 */
function renderPluginList() {
  const list = elements.pluginList;
  if (!list) return;
  if (!state.plugins.length) {
    list.innerHTML = `<div class="plugin-empty">
      🧩 還沒有外掛<br>
      <small>下載 .dlmpet 後點「選擇外掛包」，或把檔案放進外掛目錄再點「重新掃描」</small>
    </div>`;
    if (elements.pluginCount) elements.pluginCount.textContent = '0 個';
    return;
  }

  if (elements.pluginCount) elements.pluginCount.textContent = `${state.plugins.length} 個`;

  list.innerHTML = state.plugins.map((plugin) => {
    const origin = plugin.origin || 'package';
    const originText = origin === 'builtin' ? '內建' : origin === 'manual' ? '手動放入' : '已安裝';
    const statusText = plugin.status === 'active' ? '已啟用'
      : plugin.status === 'error' ? '載入失敗' : '已停用';
    const statusClass = plugin.status === 'active' ? 'active'
      : plugin.status === 'error' ? 'error' : 'disabled';
    const canUninstall = origin !== 'builtin';
    const canOpenFolder = origin !== 'builtin';
    const canSettings = plugin.hasSettings && plugin.status === 'active';
    const toggleDisabled = plugin.locked ? 'disabled' : '';
    const toggleTitle = plugin.locked ? '作者在 plugin.json 中停用了該外掛' : '';

    return `
      <div class="plugin-item" data-plugin-id="${escapeAttr(plugin.id)}">
        <div class="plugin-item-icon">🧩</div>
        <div class="plugin-item-main">
          <div class="plugin-item-head">
            <span class="plugin-item-name">${escapeHtml(plugin.name || plugin.id)}</span>
            ${plugin.version ? `<span class="plugin-version">v${escapeHtml(plugin.version)}</span>` : ''}
            <span class="plugin-badge ${escapeAttr(origin)}">${originText}</span>
            <span class="plugin-status ${escapeAttr(statusClass)}">${statusText}</span>
          </div>
          <div class="plugin-item-desc">${escapeHtml(plugin.description || '（沒有填寫描述）')}</div>
          <div class="plugin-item-meta">
            ${plugin.author ? `<span>作者: ${escapeHtml(plugin.author)}</span>` : ''}
            ${plugin.error ? `<span class="plugin-error" title="${escapeAttr(plugin.error)}">⚠ ${escapeHtml(plugin.error)}</span>` : ''}
          </div>
        </div>
        <div class="plugin-item-actions">
          <button class="plugin-action" data-plugin-action="toggle" ${toggleDisabled} title="${escapeAttr(toggleTitle)}">
            ${plugin.enabled ? '停用' : '啟用'}
          </button>
          <button class="plugin-action" data-plugin-action="settings" ${canSettings ? '' : 'disabled'} title="${canSettings ? '開啟該外掛的設定面板' : '該外掛沒有設定面板'}">設定</button>
          ${canOpenFolder ? '<button class="plugin-action" data-plugin-action="folder">目錄</button>' : ''}
          ${canUninstall ? '<button class="plugin-action danger" data-plugin-action="uninstall">解除安裝</button>' : ''}
        </div>
      </div>`;
  }).join('');
}

/** 繫結外掛管理頁的所有事件（只繫結一次） */
function bindPluginManagement() {
  elements.btnInstallPlugin?.addEventListener('click', openPluginPicker);
  elements.btnOpenPluginDir?.addEventListener('click', openPluginsDirectory);
  elements.btnReloadPlugins?.addEventListener('click', reloadPluginsFromUi);

  if (elements.pluginDropzone) {
    elements.pluginDropzone.addEventListener('click', () => {
      if (!state.pluginBusy) openPluginPicker();
    });
    elements.pluginDropzone.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && !state.pluginBusy) {
        e.preventDefault();
        openPluginPicker();
      }
    });
    elements.pluginDropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      elements.pluginDropzone.classList.add('dragover');
    });
    elements.pluginDropzone.addEventListener('dragleave', () => {
      elements.pluginDropzone.classList.remove('dragover');
    });
    elements.pluginDropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      elements.pluginDropzone.classList.remove('dragover');
      if (state.pluginBusy) return;
      const files = Array.from((e.dataTransfer && e.dataTransfer.files) || []);
      if (files.length === 0) return;
      if (files.length > 1) {
        showToast('一次只能安裝一個外掛包');
        return;
      }
      const filePath = window.settingsAPI.getPathForFile(files[0]);
      if (!filePath) {
        showToast('無法讀取拖入檔案路徑，請用「選擇外掛包」按鈕');
        return;
      }
      inspectAndPreview(filePath).catch((err) => showPluginProgress('error', `❌ 校驗失敗：${err.message}`));
    });
  }

  elements.pluginList?.addEventListener('click', onPluginListClick);
  elements.pluginModalCancel?.addEventListener('click', closePluginModal);
  elements.pluginModal?.querySelector('[data-modal-close]')?.addEventListener('click', closePluginModal);
  elements.pluginTrustCheck?.addEventListener('change', updatePluginModalConfirm);
  elements.pluginModalConfirm?.addEventListener('click', () => {
    const action = state.pluginModalAction;
    if (typeof action === 'function') action();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && elements.pluginModal && !elements.pluginModal.classList.contains('hidden')) {
      closePluginModal();
    }
  });

  // 防止檔案拖到頁面其他地方時瀏覽器直接開啟檔案
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => e.preventDefault());
}

/** 外掛卡片上的按鈕點擊 */
function onPluginListClick(e) {
  if (state.pluginBusy) return;
  const button = e.target.closest('button[data-plugin-action]');
  if (!button) return;
  const item = button.closest('[data-plugin-id]');
  if (!item) return;
  const plugin = state.plugins.find((p) => p.id === item.dataset.pluginId);
  if (!plugin) return;
  const action = button.dataset.pluginAction;

  if (action === 'toggle') togglePlugin(plugin);
  else if (action === 'settings') openPluginSettings(plugin);
  else if (action === 'folder') openPluginFolder(plugin);
  else if (action === 'uninstall') confirmUninstallPlugin(plugin);
}

/** 選擇外掛包 → 預覽 */
async function openPluginPicker() {
  if (state.pluginBusy) return;
  if (typeof window.settingsAPI.pickPluginPackage !== 'function') {
    showToast('當前版本不支援外掛安裝');
    return;
  }
  try {
    const picked = await window.settingsAPI.pickPluginPackage();
    if (!picked || picked.canceled) return;
    if (picked.error) {
      showToast(`❌ ${picked.error}`);
      return;
    }
    if (picked.filePath) await inspectAndPreview(picked.filePath);
  } catch (e) {
    showPluginProgress('error', `❌ 選擇檔案失敗：${e.message}`);
  }
}

/** 唯讀校驗外掛包並開啟預覽 */
async function inspectAndPreview(filePath) {
  showPluginProgress('info', '⏳ 正在校驗外掛包...');
  const info = await window.settingsAPI.inspectPluginPackage(filePath);
  if (!info || !info.ok) {
    showPluginProgress('error', `❌ 外掛包校驗失敗：${(info && info.error) || '未知錯誤'}`);
    return;
  }
  clearPluginProgress();
  showInstallPreview(filePath, info);
}

/** 生成外掛包資訊行 */
function makeInfoRow(label, value) {
  const row = document.createElement('div');
  row.className = 'plugin-info-row';
  const labelEl = document.createElement('span');
  labelEl.className = 'plugin-info-label';
  labelEl.textContent = label;
  const valueEl = document.createElement('span');
  valueEl.className = 'plugin-info-value';
  valueEl.textContent = value == null ? '' : String(value);
  row.append(labelEl, valueEl);
  return row;
}

/** 安裝預覽模態框 */
function showInstallPreview(filePath, info) {
  const manifest = info.manifest || {};
  const body = document.createElement('div');

  body.appendChild(makeInfoRow('名稱', manifest.name || manifest.id || ''));
  body.appendChild(makeInfoRow('版本', manifest.version || ''));
  body.appendChild(makeInfoRow('作者', manifest.author || '（未填寫）'));
  body.appendChild(makeInfoRow('說明', manifest.description || '（未填寫）'));
  body.appendChild(makeInfoRow('檔案', `${info.fileCount || 0} 個 / ${formatPluginBytes(info.totalBytes || 0)}`));

  const warnings = [];
  if (Array.isArray(info.warnings)) warnings.push(...info.warnings);
  if (info.installed) {
    warnings.push(`已安裝 v${info.installed.version}，將覆蓋舊版本，外掛資料保留。`);
  }
  if (info.downgrade) {
    warnings.push('這是降級安裝：新版本低於已安裝版本');
  }
  if (info.conflict) {
    warnings.push('外掛 id 與內建外掛衝突，不能安裝');
  }

  if (warnings.length) {
    const wrap = document.createElement('div');
    wrap.className = 'plugin-warnings';
    for (const text of warnings) {
      const p = document.createElement('div');
      p.className = 'plugin-warning-item';
      p.textContent = `⚠ ${text}`;
      wrap.appendChild(p);
    }
    body.appendChild(wrap);
  }

  openPluginModal({
    title: '安裝外掛',
    body,
    trust: !info.conflict,
    confirmLabel: '安裝',
    confirmEnabled: !info.conflict,
    onConfirm: async () => {
      if (info.conflict) return;
      if (elements.pluginTrustCheck && !elements.pluginTrustCheck.checked) return;
      closePluginModal();
      setPluginBusy(true, '⏳ 正在安裝外掛...');
      try {
        const result = await window.settingsAPI.installPluginPackage(filePath, {
          overwrite: !!info.installed
        });
        if (result && result.success) {
          showPluginProgress('success', `✅ 已安裝 ${result.plugin ? result.plugin.name : manifest.name || ''}`);
          showToast('✅ 外掛已安裝');
        } else {
          showPluginProgress('error', `❌ 安裝失敗：${(result && result.error) || '未知錯誤'}`);
        }
      } catch (e) {
        showPluginProgress('error', `❌ 安裝失敗：${e.message}`);
      } finally {
        setPluginBusy(false);
        await refreshPluginUi().catch(() => {});
      }
    }
  });
}

/** 開啟統一模態框 */
function openPluginModal({ title, body, trust = false, confirmLabel = '確定', confirmEnabled = true, onConfirm }) {
  if (!elements.pluginModal) return;
  elements.pluginModalTitle.textContent = title || '';
  elements.pluginModalBody.innerHTML = '';
  if (body) elements.pluginModalBody.appendChild(body);
  elements.pluginTrustRow.classList.toggle('hidden', !trust);
  if (elements.pluginTrustCheck) elements.pluginTrustCheck.checked = false;
  elements.pluginModalConfirm.textContent = confirmLabel;
  elements.pluginModalConfirm.disabled = !confirmEnabled || (trust && !(elements.pluginTrustCheck && elements.pluginTrustCheck.checked));
  state.pluginModalAction = typeof onConfirm === 'function' ? onConfirm : null;
  elements.pluginModal.classList.remove('hidden');
  setTimeout(() => {
    (trust ? elements.pluginTrustCheck : elements.pluginModalConfirm)?.focus();
  }, 30);
}

/** 關閉模態框 */
function closePluginModal() {
  if (!elements.pluginModal) return;
  elements.pluginModal.classList.add('hidden');
  state.pluginModalAction = null;
}

/** 只有勾選「可信來源」後才允許安裝 */
function updatePluginModalConfirm() {
  if (!elements.pluginModalConfirm) return;
  const trust = elements.pluginTrustRow && !elements.pluginTrustRow.classList.contains('hidden');
  elements.pluginModalConfirm.disabled = !!trust && !(elements.pluginTrustCheck && elements.pluginTrustCheck.checked);
}

/** 解除安裝確認 */
function confirmUninstallPlugin(plugin) {
  const body = document.createElement('div');
  const text = document.createElement('p');
  text.className = 'plugin-modal-text';
  text.textContent = `確定解除安裝「${plugin.name || plugin.id}」嗎？外掛視窗會被關閉。`;
  body.appendChild(text);

  const label = document.createElement('label');
  label.className = 'plugin-modal-check';
  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.dataset.pluginDeleteData = '1';
  const span = document.createElement('span');
  span.textContent = '同時刪除外掛資料（如對話歷史，預設保留）';
  label.append(checkbox, span);
  body.appendChild(label);

  openPluginModal({
    title: '解除安裝外掛',
    body,
    trust: false,
    confirmLabel: '解除安裝',
    onConfirm: async () => {
      const deleteData = !!(elements.pluginModalBody.querySelector('[data-plugin-delete-data]') || {}).checked;
      closePluginModal();
      setPluginBusy(true, '⏳ 正在解除安裝外掛...');
      try {
        const result = await window.settingsAPI.uninstallPlugin(plugin.id, { deleteData });
        if (result && result.success) {
          showPluginProgress('success', `✅ 已解除安裝 ${plugin.name || plugin.id}`);
          showToast('✅ 外掛已解除安裝');
        } else {
          showPluginProgress('error', `❌ 解除安裝失敗：${(result && result.error) || '未知錯誤'}`);
        }
      } catch (e) {
        showPluginProgress('error', `❌ 解除安裝失敗：${e.message}`);
      } finally {
        setPluginBusy(false);
        await refreshPluginUi().catch(() => {});
      }
    }
  });
}

/** 啟用 / 停用 */
async function togglePlugin(plugin) {
  if (state.pluginBusy || plugin.locked) return;
  const next = !plugin.enabled;
  setPluginBusy(true, next ? '⏳ 正在啟用外掛...' : '⏳ 正在停用外掛...');
  try {
    const result = await window.settingsAPI.setPluginEnabled(plugin.id, next);
    if (result && result.success) {
      showPluginProgress('success', next ? `✅ 已啟用 ${plugin.name || plugin.id}` : `✅ 已停用 ${plugin.name || plugin.id}`);
    } else {
      showPluginProgress('error', `❌ 操作失敗：${(result && result.error) || '未知錯誤'}`);
    }
  } catch (e) {
    showPluginProgress('error', `❌ 操作失敗：${e.message}`);
  } finally {
    setPluginBusy(false);
    await refreshPluginUi().catch(() => {});
  }
}

/** 跳到外掛的設定面板 */
function openPluginSettings(plugin) {
  const tabName = `plugin-${plugin.id}`;
  const panel = document.getElementById(`tab-${tabName}`);
  if (panel) switchTab(tabName);
  else showToast('該外掛沒有可用的設定面板');
}

/** 開啟某個外掛的目錄 */
async function openPluginFolder(plugin) {
  try {
    const result = await window.settingsAPI.openPluginDir(plugin.id);
    if (!result || !result.success) showToast(`❌ ${(result && result.error) || '無法開啟目錄'}`);
  } catch (e) {
    showToast(`❌ 無法開啟目錄：${e.message}`);
  }
}

/** 開啟外掛目錄 */
async function openPluginsDirectory() {
  try {
    const result = await window.settingsAPI.openPluginsDir();
    if (!result || !result.success) showToast(`❌ ${(result && result.error) || '無法開啟目錄'}`);
  } catch (e) {
    showToast(`❌ 無法開啟目錄：${e.message}`);
  }
}

/** 重新掃描 + 熱重載 */
async function reloadPluginsFromUi() {
  if (state.pluginBusy) return;
  setPluginBusy(true, '⏳ 正在重新掃描外掛目錄...');
  try {
    const result = await window.settingsAPI.reloadPlugins();
    if (result && result.success) {
      const scan = result.scan || {};
      const parts = [];
      if (scan.installed && scan.installed.length) parts.push(`安裝 ${scan.installed.length} 個`);
      if (scan.failed && scan.failed.length) parts.push(`失敗 ${scan.failed.length} 個`);
      showPluginProgress(
        scan.failed && scan.failed.length ? 'error' : 'success',
        `✅ 已重新掃描${parts.length ? `：${parts.join('，')}` : ''}`
      );
    } else {
      showPluginProgress('error', `❌ 重新掃描失敗：${(result && result.error) || '未知錯誤'}`);
    }
  } catch (e) {
    showPluginProgress('error', `❌ 重新掃描失敗：${e.message}`);
  } finally {
    setPluginBusy(false);
    await refreshPluginUi().catch(() => {});
  }
}

/** 安裝/解除安裝期間停用操作按鈕 */
function setPluginBusy(busy, text = '') {
  state.pluginBusy = !!busy;
  for (const el of [elements.btnInstallPlugin, elements.btnOpenPluginDir, elements.btnReloadPlugins]) {
    if (el) el.disabled = !!busy;
  }
  if (elements.pluginDropzone) elements.pluginDropzone.classList.toggle('busy', !!busy);
  if (busy && text) showPluginProgress('info', text);
}

/** 顯示安裝/解除安裝進度 */
function showPluginProgress(kind, text) {
  if (!elements.pluginInstallProgress) return;
  elements.pluginInstallProgress.className = `test-result ${kind}`;
  elements.pluginInstallProgress.textContent = text;
}

/** 清空進度 */
function clearPluginProgress() {
  if (!elements.pluginInstallProgress) return;
  elements.pluginInstallProgress.className = 'test-result hidden';
  elements.pluginInstallProgress.textContent = '';
}

/** 外掛包大小格式化 */
function formatPluginBytes(bytes) {
  const num = Number(bytes) || 0;
  if (num < 1024) return `${num}B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)}KB`;
  return `${(num / (1024 * 1024)).toFixed(1)}MB`;
}

// 新增 toast 動畫樣式
const style = document.createElement('style');
style.textContent = `
  @keyframes toastIn {
    from { opacity: 0; transform: translateX(-50%) translateY(10px); }
    to { opacity: 1; transform: translateX(-50%) translateY(0); }
  }
`;
document.head.appendChild(style);

// ====== 應用啟動 ======
document.addEventListener('DOMContentLoaded', init);