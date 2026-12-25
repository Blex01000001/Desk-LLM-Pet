/**
 * 氣泡視窗渲染邏輯
 * 只負責顯示內容、按設定縮放、回報尺寸，展示時長結束後通知主行程隱藏
 */

const elements = {
  root: document.getElementById('bubble-root'),
  card: document.getElementById('bubble-card'),
  title: document.getElementById('balance-title'),
  badge: document.getElementById('balance-badge'),
  value: document.getElementById('balance-value'),
  sub: document.getElementById('balance-sub'),
  text: document.getElementById('bubble-text')
};

let hideTimer = null;

/** 貨幣符號 */
function currencySymbol(currency) {
  if (currency === 'CNY') return '¥';
  if (currency === 'USD') return '$';
  return currency ? `${currency} ` : '';
}

/** 渲染普通文字氣泡 */
function renderText(text) {
  elements.card.classList.add('hidden');
  elements.text.classList.remove('hidden');
  elements.text.textContent = text;
}

/** 渲染餘額卡片 */
function renderCard(data) {
  const balances = (data && Array.isArray(data.balances)) ? data.balances : [];
  const available = !data || data.isAvailable !== false;
  const primary = balances[0] || { currency: 'CNY', totalBalance: '0.00' };

  elements.text.classList.add('hidden');
  elements.card.classList.remove('hidden');

  elements.value.innerHTML = '';
  const symbolEl = document.createElement('span');
  symbolEl.className = 'currency';
  symbolEl.textContent = currencySymbol(primary.currency);
  const amountEl = document.createElement('span');
  amountEl.className = 'amount';
  amountEl.textContent = primary.totalBalance;
  elements.value.appendChild(symbolEl);
  elements.value.appendChild(amountEl);

  elements.sub.innerHTML = '';
  const items = [];
  if (Number(primary.toppedUpBalance) > 0) items.push(`充值 ${currencySymbol(primary.currency)}${primary.toppedUpBalance}`);
  if (Number(primary.grantedBalance) > 0) items.push(`贈送 ${currencySymbol(primary.currency)}${primary.grantedBalance}`);
  for (const extra of balances.slice(1)) items.push(`${extra.currency} ${extra.totalBalance}`);
  for (const item of items) {
    const span = document.createElement('span');
    span.className = 'item';
    span.textContent = item;
    elements.sub.appendChild(span);
  }
  elements.sub.style.display = items.length ? '' : 'none';

  elements.title.textContent = available ? 'API 餘額' : '餘額不足';
  elements.badge.textContent = available ? 'DeepSeek' : '需充值';
  elements.card.classList.toggle('warn', !available);
}

/** 測量並回報內容尺寸（主行程據此調整視窗大小與位置） */
function reportSize() {
  const rect = elements.root.getBoundingClientRect();
  const style = getComputedStyle(document.body);
  const padX = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
  const padY = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
  // 尾巴與陰影已經在 body 的 padding 裡預留
  window.bubbleAPI.reportSize({
    width: Math.ceil(rect.width + padX + 2),
    height: Math.ceil(rect.height + padY + 2)
  });
}

/** 收到主行程的氣泡內容 */
window.bubbleAPI.onShow((payload) => {
  if (hideTimer) { clearTimeout(hideTimer); hideTimer = null; }

  const scale = Number(payload.scale) > 0 ? Number(payload.scale) : 1;
  document.documentElement.style.setProperty('--bubble-scale', String(scale));

  if (payload.kind === 'balance' && payload.data) {
    renderCard(payload.data);
  } else {
    renderText(payload.text || '');
  }

  elements.root.classList.remove('hidden');
  // 先測量（此時視窗還隱藏著），主行程拿到尺寸後定位再顯示
  requestAnimationFrame(() => {
    reportSize();
    const duration = Number(payload.duration) || 2500;
    hideTimer = setTimeout(() => {
      hideTimer = null;
      elements.root.classList.add('hidden');
      window.bubbleAPI.hide();
    }, duration);
  });
});

// 視窗尺寸變化（例如使用者改了氣泡大小設定後重現）時重新測量
window.addEventListener('resize', () => {
  if (!elements.root.classList.contains('hidden')) reportSize();
});
