#!/usr/bin/env node
/**
 * 更新並啟動桌寵（由根目錄的 update-and-start.bat 呼叫）
 * ============================================================================
 *   1. 從 GitHub 取得最新程式碼；所在分支已合併或已刪除時切換到 main
 *   2. 關閉從本目錄啟動的舊桌寵（否則會被單一實例鎖攔截，也會鎖住 node_modules）
 *   3. package-lock.json 有變動時重新安裝依賴
 *   4. 啟動桌寵，本視窗隨即可以關閉
 *
 * 更新失敗（例如沒有網路）時仍會啟動現有版本，但以非 0 退出，讓 .bat 停住顯示原因。
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn, spawnSync, execSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const MAIN = 'main';
const ELECTRON_DIR = path.join(ROOT, 'node_modules', 'electron');
const LOCK_STAMP = path.join(ROOT, 'node_modules', '.desk-pet-lock-hash');
const LOG_FILE = path.join(ROOT, 'desk-pet.log');
const STARTUP_CHECK_MS = 4000;

/** 執行 git 並返回輸出；失敗時返回 null */
function gitRead(...args) {
  const result = spawnSync('git', args, { cwd: ROOT, encoding: 'utf8' });
  return result.status === 0 ? result.stdout.trim() : null;
}

/** 執行 git，輸出直接顯示在視窗裡；失敗時拋出 message */
function gitRun(message, ...args) {
  const result = spawnSync('git', args, { cwd: ROOT, stdio: 'inherit' });
  if (result.status !== 0) throw new Error(message);
}

/**
 * 當前分支的內容是否已經全部在 origin/main 裡。
 * 把兩者試著合併，結果與 origin/main 相同就是已合併；squash 合併也能識別。
 */
function isMergedIntoMain() {
  const merged = gitRead('merge-tree', '--write-tree', `origin/${MAIN}`, 'HEAD');
  return merged !== null && merged === gitRead('rev-parse', `origin/${MAIN}^{tree}`);
}

function updateCode() {
  if (gitRead('rev-parse', '--git-dir') === null) {
    throw new Error('這個資料夾不是用 git clone 下載的，無法更新。');
  }
  const before = gitRead('rev-parse', 'HEAD');
  gitRun('無法從 GitHub 下載更新，請檢查網路連線。', 'fetch', '--prune', 'origin');

  let branch = gitRead('symbolic-ref', '--short', '-q', 'HEAD');
  if (!branch) throw new Error('目前不在任何分支上，無法更新。');

  if (branch !== MAIN) {
    const isTracking = gitRead('config', `branch.${branch}.merge`) !== null;
    const upstreamGone = isTracking && gitRead('rev-parse', '--verify', '-q', '@{upstream}') === null;
    if (upstreamGone || isMergedIntoMain()) {
      console.log(`分支 ${branch} 已經合併或刪除，切換到 ${MAIN}。`);
      gitRun(`無法切換到 ${MAIN}，可能是你改過的檔案有衝突。`, 'switch', MAIN);
      branch = MAIN;
    }
  }

  gitRun('無法套用更新，可能是你改過的檔案有衝突。', 'merge', '--ff-only', '@{upstream}');

  if (gitRead('rev-parse', 'HEAD') === before) {
    console.log('已經是最新版本。');
  } else {
    console.log('已更新到最新版本：');
    console.log(gitRead('log', '--oneline', '--no-decorate', '-5'));
  }
}

/** 只關閉從本目錄啟動的桌寵，不影響其他 Electron 程式 */
function stopRunningPet() {
  if (process.platform !== 'win32') return;
  const script = [
    "$ErrorActionPreference = 'Stop'",
    "$pets = @(Get-Process -Name electron -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $env:DESK_PET_EXE })",
    'if ($pets.Count -gt 0) {',
    '  $pets | Stop-Process -Force -ErrorAction SilentlyContinue',
    '  $pets | Wait-Process -Timeout 10',
    '}'
  ].join('\n');
  const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    stdio: ['ignore', 'ignore', 'inherit'],
    env: { ...process.env, DESK_PET_EXE: path.join(ELECTRON_DIR, 'dist', 'electron.exe') }
  });
  if (result.status !== 0) {
    throw new Error('無法關閉正在執行的桌寵，請從系統匣圖示按「退出」後再試一次。');
  }
}

function installDependencies() {
  const lock = fs.readFileSync(path.join(ROOT, 'package-lock.json'));
  const lockHash = crypto.createHash('sha256').update(lock).digest('hex');
  const installedHash = fs.existsSync(LOCK_STAMP) ? fs.readFileSync(LOCK_STAMP, 'utf8') : '';

  if (installedHash !== lockHash) {
    console.log('正在安裝套件，請稍候……');
    try {
      // 鎖檔案裡的下載地址是鏡像站，這裡統一改用 npm 官方源，並且不執行安裝腳本
      execSync(
        'npm ci --ignore-scripts --no-audit --no-fund --registry=https://registry.npmjs.org/ --replace-registry-host=always',
        { cwd: ROOT, stdio: 'inherit' }
      );
    } catch {
      throw new Error('套件安裝失敗。');
    }
    fs.writeFileSync(LOCK_STAMP, lockHash);
  }

  // 安裝腳本被跳過，所以在這裡下載 Electron 本體；已經下載過時會立即結束
  const result = spawnSync(process.execPath, [path.join(ELECTRON_DIR, 'install.js')], {
    cwd: ROOT,
    stdio: 'inherit'
  });
  if (result.status !== 0) throw new Error('Electron 下載失敗，請檢查網路連線。');
}

function startPet() {
  const log = fs.openSync(LOG_FILE, 'w');
  return new Promise((resolve, reject) => {
    const pet = spawn(require(ELECTRON_DIR), [ROOT], {
      cwd: ROOT,
      detached: true,
      stdio: ['ignore', log, log]
    });
    // 桌寵會一直執行，所以撐過這段時間就算啟動成功
    const timer = setTimeout(() => {
      pet.unref();
      resolve();
    }, STARTUP_CHECK_MS);
    pet.on('error', (error) => {
      clearTimeout(timer);
      reject(new Error(`桌寵無法啟動：${error.message}`));
    });
    pet.on('exit', () => {
      clearTimeout(timer);
      reject(new Error(`桌寵啟動後就結束了。可能有另一個桌寵正在執行，或是發生錯誤，詳情請看 ${LOG_FILE}`));
    });
  });
}

async function main() {
  let updateFailed = false;

  console.log('正在檢查更新……');
  try {
    updateCode();
  } catch (error) {
    updateFailed = true;
    console.error(`\n更新失敗：${error.message}\n改為啟動現有的版本。\n`);
  }

  stopRunningPet();
  installDependencies();
  console.log('正在開啟桌寵……');
  await startPet();
  console.log('桌寵已開啟，可以關閉這個視窗。');

  if (updateFailed) process.exitCode = 1;
}

main().catch((error) => {
  console.error(`\n${error.message}`);
  process.exitCode = 1;
});
