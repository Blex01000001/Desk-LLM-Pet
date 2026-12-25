/**
 * 氣泡視窗預載入腳本
 */

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('bubbleAPI', {
  // 主行程下發氣泡內容
  onShow: (callback) => {
    ipcRenderer.on('bubble-show', (event, payload) => callback(payload));
  },
  // 回報內容尺寸（主行程據此調整視窗大小與位置）
  reportSize: (size) => ipcRenderer.send('bubble-size', size),
  // 展示結束，通知主行程隱藏氣泡視窗
  hide: () => ipcRenderer.send('bubble-hide')
});
