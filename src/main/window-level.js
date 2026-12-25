/**
 * 悬浮窗口（桌宠 / 气泡 / 右键菜单）的置顶
 *
 * 统一用 screen-saver 级别，不能用 floating：
 *   Windows 上 Electron 会把 floating 窗口插到任务栏正后方（获得焦点时再插一次）。
 *   任务栏当时若不是置顶状态（例如有全屏窗口），Windows 会连带取消该窗口的置顶，
 *   之后它就一直被普通窗口挡住，而 isAlwaysOnTop() 仍可能返回 true。
 */
function keepOnTop(win) {
  win.setAlwaysOnTop(true, 'screen-saver');
}

module.exports = { keepOnTop };
