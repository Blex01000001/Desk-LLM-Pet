/**
 * AI 對話外掛（主行程入口）
 * ============================================================================
 * 透過宿主 ctx 獲得全部能力（IPC / 儲存 / 視窗 / 設定），
 * 不直接依賴本體的任何模組，刪除本目錄即可完全下線該功能。
 */

const { requestChat, testConnection, resolveChatEndpoint } = require('./chat-client');
const { createConversationStore } = require('./conversations');
const { createChatWindow } = require('./chat-window');

/** 預設系統提示詞 */
const DEFAULT_SYSTEM_PROMPT =
  '你是 DeskLLMPet 的桌面寵物助手，名字叫「大肥魚」。回答簡潔、友好、有條理；能用列表就用列表。';

/** requestId -> { cancel } */
const pending = new Map();

// ============================================================================
// 配置解析
// ============================================================================

/** 讀取本體共享配置（唯讀，作為預設回退；拿不到就返回空物件） */
function sharedConfig(ctx) {
  try {
    const shared = ctx.host && typeof ctx.host.getSharedLLMConfig === 'function' ? ctx.host.getSharedLLMConfig() : null;
    return shared && typeof shared === 'object' ? shared : {};
  } catch (e) {
    return {};
  }
}

/**
 * 合併外掛自身設定與本體共享配置，得到一次請求所需的完整配置
 * @param {Object} ctx 外掛上下文
 * @param {Object} [override] 覆蓋值（設定頁未儲存的表單值）
 */
function buildConfig(ctx, override) {
  const stored = ctx.settings.get() || {};
  const shared = sharedConfig(ctx);
  const merged = { ...stored, ...(override && typeof override === 'object' ? override : {}) };

  const apiEndpoint = String(merged.apiEndpoint || shared.apiEndpoint || '').trim();
  const apiKey = String(merged.apiKey || shared.apiKey || '').trim();
  const model = String(merged.model || 'deepseek-chat').trim() || 'deepseek-chat';
  const systemPrompt = String(merged.systemPrompt || '').trim() || DEFAULT_SYSTEM_PROMPT;

  return {
    apiEndpoint,
    apiKey,
    model,
    maxTokens: merged.maxTokens,
    temperature: merged.temperature,
    stream: merged.stream !== false,
    systemPrompt
  };
}

/** 暴露給渲染行程的配置（不含 API Key 明文） */
function publicConfig(ctx) {
  const stored = ctx.settings.get() || {};
  const shared = sharedConfig(ctx);
  const cfg = buildConfig(ctx);

  let endpoint = cfg.apiEndpoint;
  try {
    endpoint = resolveChatEndpoint(cfg.apiEndpoint);
  } catch (e) { /* 地址非法時原樣展示，便於使用者排查 */ }

  const keyFrom = String(stored.apiKey || '').trim()
    ? 'plugin'
    : (String(shared.apiKey || '').trim() ? 'host' : 'none');

  return {
    model: cfg.model,
    endpoint,
    stream: cfg.stream,
    hasApiKey: !!cfg.apiKey,
    keyFrom
  };
}

/** 會話摘要（不含訊息體，用於側邊欄） */
function summaryOf(conversation) {
  if (!conversation) return null;
  return {
    id: conversation.id,
    title: conversation.title,
    createdAt: conversation.createdAt,
    updatedAt: conversation.updatedAt,
    messageCount: Array.isArray(conversation.messages) ? conversation.messages.length : 0
  };
}

function windowOf(ctx, event) {
  const BW = ctx.host && ctx.host.BrowserWindow;
  try {
    return BW && typeof BW.fromWebContents === 'function' ? BW.fromWebContents(event.sender) : null;
  } catch (e) {
    return null;
  }
}

// ============================================================================
// 啟用 / 解除安裝
// ============================================================================

let conversations = null;

module.exports = {
  activate(ctx) {
    conversations = createConversationStore(ctx.createStore('data', {
      conversations: [],
      activeConversationId: null
    }));

    // ---------- 開啟視窗（來自桌寵右鍵選單 / 系統匣選單） ----------
    ctx.onCommand((command) => {
      if (command === 'open-chat') {
        createChatWindow(ctx);
        return;
      }
      ctx.warn(`未知命令: ${command}`);
    });

    // ---------- 渲染行程：讀取配置 ----------
    ctx.ipc.handle('get-config', () => publicConfig(ctx));

    // ---------- 渲染行程：會話管理 ----------
    ctx.ipc.handle('list-conversations', () => conversations.list());

    ctx.ipc.handle('get-active-conversation', () => {
      const active = conversations.getActive();
      if (active) return active;
      const first = conversations.list()[0];
      return first ? conversations.get(first.id) : null;
    });

    ctx.ipc.handle('create-conversation', (event, title) => {
      const conversation = conversations.create(typeof title === 'string' ? title : '新對話');
      return { conversation, list: conversations.list() };
    });

    ctx.ipc.handle('delete-conversation', (event, id) => {
      const list = conversations.remove(String(id || ''));
      const active = conversations.getActive() || (list.length ? conversations.get(list[0].id) : null);
      return { list, conversation: active };
    });

    ctx.ipc.handle('rename-conversation', (event, payload) => {
      const id = String((payload && payload.id) || '');
      const title = String((payload && payload.title) || '');
      conversations.rename(id, title);
      return { list: conversations.list() };
    });

    ctx.ipc.handle('set-active-conversation', (event, id) => {
      conversations.setActive(id ? String(id) : null);
      return conversations.getActive();
    });

    ctx.ipc.handle('clear-conversation', (event, id) => {
      const conversation = conversations.clearMessages(String(id || ''));
      return { conversation, list: conversations.list() };
    });

    // ---------- 渲染行程：傳送訊息（單向 + 事件回推） ----------
    ctx.ipc.on('send-message', (event, payload) => {
      handleSendMessage(ctx, payload).catch((e) => {
        ctx.warn('send-message 處理異常:', e.message);
        const requestId = String((payload && payload.requestId) || '');
        if (requestId) ctx.ipc.send('stream-error', { requestId, error: e.message });
      });
    });

    ctx.ipc.on('cancel-stream', (event, payload) => {
      const requestId = String((payload && payload.requestId) || '');
      const handle = pending.get(requestId);
      if (handle) handle.cancel();
    });

    // ---------- 渲染行程：視窗控制 ----------
    ctx.ipc.handle('minimize-window', (event) => {
      const win = windowOf(ctx, event);
      if (win) win.minimize();
      return { success: !!win };
    });

    ctx.ipc.handle('close-window', (event) => {
      const win = windowOf(ctx, event);
      if (win) win.close();
      return { success: !!win };
    });

    // ---------- 渲染行程：開啟本體設定頁 ----------
    ctx.ipc.handle('open-host-settings', () => {
      try {
        if (ctx.host && typeof ctx.host.openSettings === 'function') {
          ctx.host.openSettings();
          return { success: true };
        }
      } catch (e) { /* 忽略 */ }
      return { success: false, error: '當前宿主不支援開啟設定頁' };
    });

    // ---------- 設定頁動作：測試連線 ----------
    ctx.onSettingsAction(async (actionId, values) => {
      if (actionId !== 'test') return { success: false, error: `未實現的動作: ${actionId}` };
      const config = buildConfig(ctx, values);
      if (!config.apiKey) return { success: false, error: '請先填寫 API Key' };
      try {
        const reply = await testConnection(config);
        return { success: true, message: `✅ 連線成功，模型回覆：${reply || '(空回覆)'}` };
      } catch (e) {
        return { success: false, error: `❌ 連線失敗：${e.message}` };
      }
    });

    // ---------- 設定變更：同步給已開啟的對話視窗 ----------
    ctx.onSettingsChanged(() => {
      ctx.ipc.send('config-changed', publicConfig(ctx));
    });

    // ---------- 解除安裝清理 ----------
    ctx.onDeactivate(() => cancelAllPending());

    ctx.log('已就緒（對話視窗按需建立）');
  },

  deactivate() {
    cancelAllPending();
  }
};

/** 取消所有進行中的請求 */
function cancelAllPending() {
  for (const handle of pending.values()) {
    try { handle.cancel(); } catch (e) { /* 忽略 */ }
  }
  pending.clear();
}

/**
 * 處理一次傳送訊息：落庫 -> 組裝上下文 -> 請求 -> 事件回推
 */
async function handleSendMessage(ctx, payload) {
  const requestId = String((payload && payload.requestId) || '');
  const content = String((payload && payload.content) || '').trim();
  const requestedId = String((payload && payload.conversationId) || '');

  if (!requestId) throw new Error('缺少 requestId');
  if (!content) {
    ctx.ipc.send('stream-error', { requestId, error: '訊息內容為空' });
    return;
  }

  let conversation = requestedId ? conversations.get(requestedId) : null;
  if (!conversation) conversation = conversations.create('新對話');
  conversations.setActive(conversation.id);

  // 儲存使用者訊息
  const saved = conversations.addMessage(conversation.id, { role: 'user', content });
  ctx.ipc.send('conversation-updated', {
    conversationId: conversation.id,
    conversation: summaryOf(saved.conversation)
  });

  const config = buildConfig(ctx);
  if (!config.apiKey) {
    ctx.ipc.send('stream-error', {
      requestId,
      conversationId: conversation.id,
      error: '尚未配置 API Key，請在「設定 → AI 對話」中填寫'
    });
    return;
  }

  // 組裝請求上下文：系統提示詞 + 該會話全部歷史
  const history = conversations.get(conversation.id);
  const messages = [
    { role: 'system', content: config.systemPrompt },
    ...((history && history.messages) || []).map((m) => ({ role: m.role, content: m.content }))
  ];

  const handle = requestChat(config, messages, {
    stream: config.stream,
    onChunk: (chunk) => ctx.ipc.send('stream-chunk', { requestId, chunk })
  });
  pending.set(requestId, handle);

  try {
    const full = await handle.promise;
    const done = conversations.addMessage(conversation.id, { role: 'assistant', content: full });
    ctx.ipc.send('stream-done', {
      requestId,
      conversationId: conversation.id,
      message: done.message,
      conversation: summaryOf(done.conversation)
    });
  } catch (e) {
    if (e && e.canceled) {
      ctx.ipc.send('stream-done', { requestId, conversationId: conversation.id, canceled: true });
    } else {
      ctx.ipc.send('stream-error', {
        requestId,
        conversationId: conversation.id,
        error: (e && e.message) || '未知錯誤'
      });
    }
  } finally {
    pending.delete(requestId);
  }
}
