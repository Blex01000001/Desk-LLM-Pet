/**
 * 動畫顯示名稱：把素材的簡體檔名轉成繁體，只用於介面顯示
 * 素材檔名沿用來源專案 dsh-pet 的簡體名稱，掃描分類、拖曳動畫與已儲存的勾選都靠它比對，不能改名
 */

// 逐字轉換會出錯或需要換成台灣用語的詞，先處理
const ANIMATION_NAME_PHRASES = [
  ['被鼠标拖拽悬空反馈', '被滑鼠拖曳懸空回饋'],
  ['写代码', '寫程式'],
  ['叮当', '叮噹'],
  ['长寿面', '長壽麵'],
  ['饭团', '飯糰'],
  ['荡秋千', '盪鞦韆']
];

const SIMPLIFIED_CHARS = '点击应娇气挥惊讶开跃动挠痒晕额吓标悬馈抛东张赏饼优仆余数皱当钱满侧写码凭环绕专转头顶车压缩变鸽爱闸汤圆饭芦腊阳长寿团饺连礼仪状态叹归档庆机闲扑术摇纳凉撸猫红灯烟风筝体换装试么间锅镜枪游戏败坏鲸鱼觉来发对针狮荡灵蓝现叶没圣诞树讨懒轻摆记录骑马';
const TRADITIONAL_CHARS = '點擊應嬌氣揮驚訝開躍動撓癢暈額嚇標懸饋拋東張賞餅優僕餘數皺當錢滿側寫碼憑環繞專轉頭頂車壓縮變鴿愛閘湯圓飯蘆臘陽長壽團餃連禮儀狀態嘆歸檔慶機閒撲術搖納涼擼貓紅燈煙風箏體換裝試麼間鍋鏡槍遊戲敗壞鯨魚覺來發對針獅盪靈藍現葉沒聖誕樹討懶輕擺記錄騎馬';

/** 取得動畫的繁體顯示名稱；沒有對應的字保持原樣 */
function toAnimationDisplayName(name) {
  let text = String(name || '');
  for (const [from, to] of ANIMATION_NAME_PHRASES) text = text.split(from).join(to);
  return Array.from(text, (char) => {
    const index = SIMPLIFIED_CHARS.indexOf(char);
    return index < 0 ? char : TRADITIONAL_CHARS[index];
  }).join('');
}

if (typeof module !== 'undefined') module.exports = { toAnimationDisplayName };
