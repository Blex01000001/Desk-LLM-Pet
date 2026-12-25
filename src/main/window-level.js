/**
 * 懸浮視窗（桌寵 / 氣泡 / 右鍵選單）的置頂
 *
 * 統一用 screen-saver 級別，不能用 floating：
 *   Windows 上 Electron 會把 floating 視窗插到工作列正後方（獲得焦點時再插一次）。
 *   工作列當時若不是置頂狀態（例如有全螢幕視窗），Windows 會連帶取消該視窗的置頂，
 *   之後它就一直被普通視窗擋住。
 */
function keepOnTop(win) {
  win.setAlwaysOnTop(true, 'screen-saver');
}

module.exports = { keepOnTop };
