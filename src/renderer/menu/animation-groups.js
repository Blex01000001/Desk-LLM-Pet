/**
 * 動作分組：右鍵選單「選擇動作」用，避免上百個動作擠在同一個清單
 * 比對的是素材檔名（簡體），不要改成繁體；由上往下，第一個符合的分組為準
 */
const ANIMATION_GROUPS = [
  { icon: '👆', label: '互動反應', pattern: /^(点击回应|碰撞回应|被吓|被鼠标)/ },
  { icon: '💻', label: '工作與思考', pattern: /^(工作状态|碎碎念|写代码|深度思考|轻快记录|原地敲击桌面)/ },
  { icon: '💰', label: '餘額', pattern: /^余额/ },
  { icon: '🎉', label: '節日', pattern: /中秋|福字|茱萸|红包|孔明灯|河灯|烟花|乞巧|舞狮|圣诞|南瓜灯|小幽灵|拆礼物/ },
  { icon: '🍚', label: '吃東西', pattern: /吃|开饭|火锅/ },
  { icon: '🎮', label: '玩樂與才藝', pattern: /抛接|五子棋|玩魔方|玩具汽车|吹气球|吹笛子|小提琴|哼歌|魔术|生花|变鸽子|陀螺|风筝|水枪|玩游戏|秋千|踢毽子|骑木马|堆雪人|撸猫/ },
  { icon: '💃', label: '跳舞與動作', pattern: /舞|屈膝|旋转|跑|踏步|跳跃|下蹲|走路|尾巴|换装/ },
  { icon: '😴', label: '休息與日常', pattern: /睡|小憩|哈欠|懒腰|待机|张望|东张西望|纳凉|刷牙|镜子/ },
  { icon: '✨', label: '特效', pattern: /环绕|蓝鲸|落叶|特效/ }
];

/** 沒有符合任何分組的動作（例如使用者自己加入的動畫） */
const OTHER_GROUP = { icon: '🐾', label: '其他' };

/**
 * 把動作依分組整理，沒有動作的分組不回傳
 * @param {Array<{name: string, path: string}>} animations
 * @returns {Array<{icon: string, label: string, items: Array<{name: string, path: string}>}>}
 */
function groupAnimations(animations) {
  const groups = [...ANIMATION_GROUPS, OTHER_GROUP].map(({ icon, label }) => ({ icon, label, items: [] }));
  for (const animation of animations) {
    const index = ANIMATION_GROUPS.findIndex(({ pattern }) => pattern.test(animation.name));
    groups[index < 0 ? groups.length - 1 : index].items.push(animation);
  }
  return groups.filter((group) => group.items.length > 0);
}

if (typeof module !== 'undefined') module.exports = { groupAnimations };
