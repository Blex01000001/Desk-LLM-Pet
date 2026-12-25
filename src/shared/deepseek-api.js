/**
 * DeepSeek 開放平台 API 客戶端（僅餘額查詢）
 *
 * 官方餘額介面：GET https://api.deepseek.com/user/balance
 * 回應範例：
 * {
 *   "is_available": true,
 *   "balance_infos": [
 *     { "currency": "CNY", "total_balance": "110.00",
 *       "granted_balance": "10.00", "topped_up_balance": "100.00" }
 *   ]
 * }
 */

const https = require('https');
const http = require('http');

/** DeepSeek 官方餘額查詢地址（預設值） */
const DEFAULT_BALANCE_ENDPOINT = 'https://api.deepseek.com/user/balance';

/**
 * 補全協議前綴
 * @param {string} url
 * @returns {string}
 */
function normalizeUrl(url) {
  const trimmed = String(url || '').trim();
  if (!trimmed) return '';
  if (!/^https?:\/\//i.test(trimmed)) return 'https://' + trimmed;
  return trimmed;
}

/**
 * 解析餘額查詢地址
 * 優先順序：配置的 balanceEndpoint > 由 apiEndpoint 推導（域名 + /user/balance）> 官方預設地址
 * @param {Object} config - LLM 配置 { apiEndpoint, balanceEndpoint }
 * @returns {string}
 */
function resolveBalanceEndpoint(config) {
  const override = normalizeUrl(config && config.balanceEndpoint);
  if (override) return override;

  const apiEndpoint = normalizeUrl(config && config.apiEndpoint);
  if (apiEndpoint) {
    try {
      const parsed = new URL(apiEndpoint);
      return `${parsed.origin}/user/balance`;
    } catch (e) {
      // 地址無效時回退到官方預設地址
    }
  }
  return DEFAULT_BALANCE_ENDPOINT;
}

/**
 * 查詢 API 餘額
 * @param {Object} config - LLM 配置 { apiKey, apiEndpoint, balanceEndpoint }
 * @returns {Promise<Object>} { isAvailable, balances: [{ currency, totalBalance, grantedBalance, toppedUpBalance }] }
 */
function fetchBalance(config) {
  return new Promise((resolve, reject) => {
    const apiKey = String((config && config.apiKey) || '').trim();
    if (!apiKey) {
      reject(new Error('尚未配置 API Key，請在設定中填寫'));
      return;
    }

    let targetUrl;
    try {
      targetUrl = new URL(resolveBalanceEndpoint(config));
    } catch (e) {
      reject(new Error('餘額查詢地址格式無效'));
      return;
    }

    const isHttps = targetUrl.protocol === 'https:';
    const transport = isHttps ? https : http;

    const req = transport.request({
      hostname: targetUrl.hostname,
      port: targetUrl.port || (isHttps ? 443 : 80),
      path: targetUrl.pathname + targetUrl.search,
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'User-Agent': 'DeskLLMPet',
        'Accept': 'application/json'
      },
      timeout: 15000
    }, (res) => {
      let raw = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => { raw += chunk; });
      res.on('end', () => {
        if (res.statusCode !== 200) {
          let message = `餘額查詢失敗 (HTTP ${res.statusCode})`;
          try {
            const parsed = JSON.parse(raw);
            message = parsed.error?.message || parsed.message || message;
          } catch (e) { /* 忽略解析錯誤 */ }
          if (res.statusCode === 401) message = 'API Key 無效或已過期 (401)';
          if (res.statusCode === 404) message = '餘額介面不存在 (404)，請檢查餘額查詢地址';
          reject(new Error(message));
          return;
        }

        let parsed;
        try {
          parsed = JSON.parse(raw);
        } catch (e) {
          reject(new Error('餘額回應解析失敗'));
          return;
        }

        const infos = Array.isArray(parsed.balance_infos) ? parsed.balance_infos : [];
        if (infos.length === 0) {
          reject(new Error('餘額資訊為空'));
          return;
        }

        resolve({
          isAvailable: parsed.is_available !== false,
          balances: infos.map((info) => ({
            currency: info.currency || '',
            totalBalance: String(info.total_balance ?? '0'),
            grantedBalance: String(info.granted_balance ?? '0'),
            toppedUpBalance: String(info.topped_up_balance ?? '0')
          }))
        });
      });
      res.on('error', (e) => reject(new Error(`餘額回應錯誤: ${e.message}`)));
    });

    req.on('error', (e) => reject(new Error(`網路請求失敗: ${e.message}`)));
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('餘額查詢超時（15 秒）'));
    });

    req.end();
  });
}

/**
 * 把餘額結果格式化為氣泡文案
 * @param {Object} result - fetchBalance 的返回值
 * @returns {string}
 */
function formatBalanceText(result) {
  if (!result || !Array.isArray(result.balances) || result.balances.length === 0) {
    return '💰 暫無餘額資訊';
  }

  const lines = result.balances.map((b) => {
    const symbol = b.currency === 'CNY' ? '¥' : (b.currency === 'USD' ? '$' : `${b.currency} `);
    const granted = Number(b.grantedBalance) > 0 ? `（含贈送 ${symbol}${b.grantedBalance}）` : '';
    return `${symbol}${b.totalBalance}${granted}`;
  });

  const head = result.isAvailable ? '💰 API 餘額' : '⚠️ 餘額不足';
  return `${head}\n${lines.join('\n')}`;
}

module.exports = {
  DEFAULT_BALANCE_ENDPOINT,
  resolveBalanceEndpoint,
  fetchBalance,
  formatBalanceText
};
