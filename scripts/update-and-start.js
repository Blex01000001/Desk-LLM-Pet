#!/usr/bin/env node
/**
 * 更新并启动桌宠（由根目录的 update-and-start.bat 调用）
 * ============================================================================
 *   1. 从 GitHub 获取最新代码；所在分支已合并或已删除时切换到 main
 *   2. 关闭从本目录启动的旧桌宠（否则会被单实例锁拦截，也会锁住 node_modules）
 *   3. package-lock.json 有变动时重新安装依赖
 *   4. 启动桌宠，本窗口随即可以关闭
 *
 * 更新失败（例如没有网络）时仍会启动现有版本，但以非 0 退出，让 .bat 停住显示原因。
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

/** 执行 git 并返回输出；失败时返回 null */
function gitRead(...args) {
  const result = spawnSync('git', args, { cwd: ROOT, encoding: 'utf8' });
  return result.status === 0 ? result.stdout.trim() : null;
}

/** 执行 git，输出直接显示在窗口里；失败时抛出 message */
function gitRun(message, ...args) {
  const result = spawnSync('git', args, { cwd: ROOT, stdio: 'inherit' });
  if (result.status !== 0) throw new Error(message);
}

/**
 * 当前分支的内容是否已经全部在 origin/main 里。
 * 把两者试着合并，结果与 origin/main 相同就是已合并；squash 合并也能识别。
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

/** 只关闭从本目录启动的桌宠，不影响其他 Electron 程序 */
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
      // 锁文件里的下载地址是镜像站，这里统一改用 npm 官方源，并且不执行安装脚本
      execSync(
        'npm ci --ignore-scripts --no-audit --no-fund --registry=https://registry.npmjs.org/ --replace-registry-host=always',
        { cwd: ROOT, stdio: 'inherit' }
      );
    } catch {
      throw new Error('套件安裝失敗。');
    }
    fs.writeFileSync(LOCK_STAMP, lockHash);
  }

  // 安装脚本被跳过，所以在这里下载 Electron 本体；已经下载过时会立即结束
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
    // 桌宠会一直运行，所以撑过这段时间就算启动成功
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
