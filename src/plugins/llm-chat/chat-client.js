/**
 * LLM 對話客戶端（OpenAI 相容 /chat/completions）
 * 僅依賴 Node 內建模組，不依賴 Electron，可單獨測試
 *
 * 支援：
 *   - 串流（SSE）與非串流兩種模式
 *   - 中途取消（cancel）
 *   - 自訂 endpoint / model / temperature / max_tokens
 */

const https = require('https');
const http = require('http');

/** 預設對話介面地址（DeepSeek 與 OpenAI 相容） */
const DEFAULT_CHAT_ENDPOINT = 'https://api.deepseek.com/v1/chat/completions';
/** 請求超時（毫秒） */
const REQUEST_TIMEOUT = 120000;

/** 構造「已取消」錯誤 */
function canceledError() {
  const err = new Error('已取消生成');
  err.canceled = true;
  return err;
}

/** 補全協議前綴 */
function normalizeBaseUrl(url) {
  const trimmed = String(url || '').trim();
  if (!trimmed) return '';
  if (!/^https?:\/\//i.test(trimmed)) return `https://${trimmed}`;
  return trimmed;
}

/**
 * 把使用者填寫的地址規範成 chat/completions 端點
 *   ''                                   -> https://api.deepseek.com/v1/chat/completions
 *   https://api.deepseek.com             -> https://api.deepseek.com/v1/chat/completions
 *   https://api.deepseek.com/v1          -> https://api.deepseek.com/v1/chat/completions
 *   https://api.openai.com/v1/chat/completions -> 原樣使用
 *   http://localhost:11434/v1            -> http://localhost:11434/v1/chat/completions
 * @param {string} endpoint
 * @returns {string}
 */
function resolveChatEndpoint(endpoint) {
  const raw = normalizeBaseUrl(endpoint);
  if (!raw) return DEFAULT_CHAT_ENDPOINT;

  const parsed = new URL(raw);
  let pathname = parsed.pathname.replace(/\/+$/, '');
  if (/\/chat\/completions$/i.test(pathname)) {
    // 已經是完整端點
  } else if (!pathname) {
    pathname = '/v1/chat/completions';
  } else {
    pathname = `${pathname}/chat/completions`;
  }
  return `${parsed.origin}${pathname}`;
}

function clampNumber(value, min, max, fallback) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

/**
 * 解析一行 SSE 資料
 * @returns {null | { done: boolean, content: string }}
 */
function parseSseLine(line) {
  const trimmed = String(line == null ? '' : line).trim();
  if (!trimmed || trimmed.startsWith(':') || !trimmed.startsWith('data:')) return null;
  const data = trimmed.slice(5).trim();
  if (!data) return null;
  if (data === '[DONE]') return { done: true, content: '' };
  try {
    const parsed = JSON.parse(data);
    const choice = Array.isArray(parsed.choices) ? parsed.choices[0] : null;
    const content = (choice && choice.delta && choice.delta.content) || '';
    return { done: false, content: String(content) };
  } catch (e) {
    return null;
  }
}

/** SSE 增量解析器（按行切分，跨 chunk 保留殘行） */
function createSseParser(onDelta) {
  let buffer = '';
  return {
    push(chunk) {
      buffer += chunk;
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const line of lines) {
        const event = parseSseLine(line);
        if (!event) continue;
        if (!event.done && event.content) onDelta(event.content);
      }
    },
    flush() {
      if (!buffer) return;
      const event = parseSseLine(buffer);
      buffer = '';
      if (event && !event.done && event.content) onDelta(event.content);
    }
  };
}

/**
 * 發起一次對話請求
 * @param {Object} config { apiKey, apiEndpoint, model, maxTokens, temperature }
 * @param {Array<{role: string, content: string}>} messages
 * @param {Object} [options] { stream?: boolean, onChunk?: (text: string) => void }
 * @returns {{ promise: Promise<string>, cancel: () => void }}
 */
function requestChat(config, messages, options = {}) {
  const stream = options.stream !== false;
  const onChunk = typeof options.onChunk === 'function' ? options.onChunk : null;

  let canceled = false;
  let req = null;
  let settled = false;

  const finish = (fn, value) => {
    if (settled) return;
    settled = true;
    fn(value);
  };

  const promise = new Promise((resolve, reject) => {
    const apiKey = String((config && config.apiKey) || '').trim();
    if (!apiKey) {
      reject(new Error('尚未配置 API Key，請在「設定 → AI 對話」中填寫'));
      return;
    }

    let target;
    try {
      target = new URL(resolveChatEndpoint(config && config.apiEndpoint));
    } catch (e) {
      reject(new Error(`API 地址格式無效: ${(config && config.apiEndpoint) || ''}`));
      return;
    }

    const isHttps = target.protocol === 'https:';
    const transport = isHttps ? https : http;
    const model = String((config && config.model) || 'deepseek-chat').trim() || 'deepseek-chat';
    const maxTokens = Math.round(clampNumber(config && config.maxTokens, 1, 200000, 2048));
    const temperature = clampNumber(config && config.temperature, 0, 2, 0.7);

    const body = JSON.stringify({
      model,
      messages: Array.isArray(messages) ? messages : [],
      max_tokens: maxTokens,
      temperature,
      stream: !!stream
    });

    req = transport.request({
      hostname: target.hostname,
      port: target.port || (isHttps ? 443 : 80),
      path: `${target.pathname}${target.search}`,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        // DeepSeek 的邊緣節點會重置「沒有 User-Agent」的 POST 請求（read ECONNRESET），
        // 這裡顯式帶上客戶端標識，避免被誤判為異常流量。
        'User-Agent': 'DeskLLMPet',
        Accept: stream ? 'text/event-stream' : 'application/json',
        'Content-Length': Buffer.byteLength(body)
      },
      timeout: REQUEST_TIMEOUT
    }, (res) => {
      if (res.statusCode !== 200) {
        let raw = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => { raw += chunk; });
        res.on('end', () => {
          if (canceled) { finish(reject, canceledError()); return; }
          let message = `請求失敗 (HTTP ${res.statusCode})`;
          try {
            const parsed = JSON.parse(raw);
            message = (parsed.error && parsed.error.message) || parsed.message || message;
          } catch (e) { /* 保留預設文案 */ }
          if (res.statusCode === 401) message = 'API Key 無效或已過期 (401)';
          if (res.statusCode === 402) message = '帳戶餘額不足 (402)';
          if (res.statusCode === 404) message = '介面不存在 (404)，請檢查 API 地址';
          if (res.statusCode === 429) message = '請求過於頻繁或額度不足 (429)';
          finish(reject, new Error(message));
        });
        res.on('error', (e) => finish(reject, new Error(`回應錯誤: ${e.message}`)));
        return;
      }

      if (stream) {
        let full = '';
        const parser = createSseParser((text) => {
          full += text;
          if (onChunk) {
            try { onChunk(text); } catch (e) { /* 忽略渲染回呼異常 */ }
          }
        });
        res.setEncoding('utf8');
        res.on('data', (chunk) => parser.push(chunk));
        res.on('end', () => {
          if (canceled) { finish(reject, canceledError()); return; }
          parser.flush();
          finish(resolve, full);
        });
        res.on('error', (e) => {
          if (canceled) { finish(reject, canceledError()); return; }
          finish(reject, new Error(`串流回應中斷: ${e.message}`));
        });
        return;
      }

      let raw = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => { raw += chunk; });
      res.on('end', () => {
        if (canceled) { finish(reject, canceledError()); return; }
        try {
          const parsed = JSON.parse(raw);
          const choice = Array.isArray(parsed.choices) ? parsed.choices[0] : null;
          const content = (choice && choice.message && choice.message.content) || '';
          finish(resolve, String(content));
        } catch (e) {
          finish(reject, new Error('解析回應失敗'));
        }
      });
      res.on('error', (e) => finish(reject, new Error(`回應錯誤: ${e.message}`)));
    });

    req.on('error', (e) => {
      if (canceled) { finish(reject, canceledError()); return; }
      finish(reject, new Error(`網路請求失敗: ${e.message}`));
    });

    req.on('timeout', () => {
      try { req.destroy(); } catch (e) { /* 忽略 */ }
      finish(reject, new Error('請求超時（120 秒）'));
    });

    req.write(body);
    req.end();
  });

  return {
    promise,
    cancel() {
      canceled = true;
      try { if (req) req.destroy(); } catch (e) { /* 忽略 */ }
    }
  };
}

/**
 * 測試連線：發一條極短的對話，返回模型回覆
 * @param {Object} config
 * @returns {Promise<string>}
 */
function testConnection(config) {
  return requestChat(config, [
    { role: 'user', content: '你好，請只回復四個字：連線成功' }
  ], { stream: false }).promise;
}

module.exports = {
  DEFAULT_CHAT_ENDPOINT,
  resolveChatEndpoint,
  parseSseLine,
  createSseParser,
  requestChat,
  testConnection
};
