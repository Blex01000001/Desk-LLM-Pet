/**
 * 對話資料管理（外掛私有）
 * 資料存放在外掛自己的儲存裡（<userData>/plugins/llm-chat/data.json），
 * 與本體 DeskLLMPet 的配置完全隔離
 */

/** 單個對話儲存的訊息上限（防止無限增長撐爆配置檔案） */
const MAX_MESSAGES_PER_CONVERSATION = 500;
/** 對話數量上限（超出時丟棄最久未更新的） */
const MAX_CONVERSATIONS = 100;

function genId() {
  return `conv_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

/** 用第一條使用者訊息生成標題 */
function inferTitle(content) {
  const text = String(content || '').replace(/\s+/g, ' ').trim();
  if (!text) return '新對話';
  return text.length > 24 ? `${text.slice(0, 24)}…` : text;
}

function normalizeMessage(message) {
  const role = message && ['user', 'assistant', 'system'].includes(message.role) ? message.role : 'user';
  return {
    role,
    content: String((message && message.content) || ''),
    timestamp: Number.isFinite(Number(message && message.timestamp)) ? Number(message.timestamp) : Date.now()
  };
}

/**
 * 建立對話倉庫
 * @param {Object} store 外掛儲存（需實現 get/set）
 */
function createConversationStore(store) {
  function readAll() {
    const list = store.get('conversations');
    return Array.isArray(list) ? list : [];
  }

  function writeAll(list) {
    store.set('conversations', list.slice(0, MAX_CONVERSATIONS));
  }

  function list() {
    return readAll()
      .map((conv) => ({
        id: conv.id,
        title: conv.title || '新對話',
        createdAt: conv.createdAt || 0,
        updatedAt: conv.updatedAt || 0,
        messageCount: Array.isArray(conv.messages) ? conv.messages.length : 0
      }))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  function get(id) {
    const conv = readAll().find((c) => c.id === id);
    if (!conv) return null;
    return {
      id: conv.id,
      title: conv.title || '新對話',
      createdAt: conv.createdAt || 0,
      updatedAt: conv.updatedAt || 0,
      messages: (Array.isArray(conv.messages) ? conv.messages : []).map(normalizeMessage)
    };
  }

  function create(title) {
    const now = Date.now();
    const conv = {
      id: genId(),
      title: String(title || '新對話').trim() || '新對話',
      createdAt: now,
      updatedAt: now,
      messages: []
    };
    const all = readAll();
    all.unshift(conv);
    writeAll(all);
    store.set('activeConversationId', conv.id);
    return get(conv.id);
  }

  function remove(id) {
    const all = readAll().filter((c) => c.id !== id);
    writeAll(all);
    if (store.get('activeConversationId') === id) {
      store.set('activeConversationId', all.length ? all[0].id : null);
    }
    return list();
  }

  function rename(id, title) {
    const clean = String(title || '').trim();
    if (!clean) return null;
    const all = readAll();
    const idx = all.findIndex((c) => c.id === id);
    if (idx < 0) return null;
    all[idx].title = clean.slice(0, 60);
    all[idx].updatedAt = Date.now();
    writeAll(all);
    return get(id);
  }

  function getActiveId() {
    return store.get('activeConversationId') || null;
  }

  function setActive(id) {
    store.set('activeConversationId', id || null);
    return getActiveId();
  }

  function getActive() {
    const id = getActiveId();
    return id ? get(id) : null;
  }

  /**
   * 追加一條訊息
   * @returns {{ conversation: Object|null, message: Object|null }}
   */
  function addMessage(id, message) {
    const all = readAll();
    const idx = all.findIndex((c) => c.id === id);
    if (idx < 0) return { conversation: null, message: null };

    const normalized = normalizeMessage(message);
    const messages = Array.isArray(all[idx].messages) ? all[idx].messages : [];
    messages.push(normalized);
    if (messages.length > MAX_MESSAGES_PER_CONVERSATION) {
      messages.splice(0, messages.length - MAX_MESSAGES_PER_CONVERSATION);
    }
    all[idx].messages = messages;
    all[idx].updatedAt = normalized.timestamp;
    // 舊版存下的預設標題是簡體「新对话」，一併視為未命名
    if ((!all[idx].title || ['新對話', '新对话'].includes(all[idx].title)) && normalized.role === 'user') {
      all[idx].title = inferTitle(normalized.content);
    }

    const [updated] = all.splice(idx, 1);
    all.unshift(updated);
    writeAll(all);
    return { conversation: get(id), message: normalized };
  }

  function clearMessages(id) {
    const all = readAll();
    const idx = all.findIndex((c) => c.id === id);
    if (idx < 0) return null;
    all[idx].messages = [];
    all[idx].updatedAt = Date.now();
    writeAll(all);
    return get(id);
  }

  return { list, get, create, remove, rename, getActiveId, setActive, getActive, addMessage, clearMessages };
}

module.exports = { createConversationStore, inferTitle, MAX_MESSAGES_PER_CONVERSATION, MAX_CONVERSATIONS };
