#!/usr/bin/env node
/**
 * 外掛安裝器回歸測試（不需要 Electron）
 * ============================================================================
 * 覆蓋：包校驗、路徑安全、大小限制、內建衝突、覆蓋安裝、解除安裝、自動掃描、
 * 舊版本/舊資料相容所需的基礎檔案操作。
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const AdmZip = require('adm-zip');
const installer = require('../src/plugins/plugin-installer');

let passed = 0;
const failures = [];

function check(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  ✅ ${name}`);
  } catch (e) {
    failures.push({ name, error: e.message });
    console.log(`  ❌ ${name}\n     ${e.message}`);
  }
}

async function checkAsync(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  ✅ ${name}`);
  } catch (e) {
    failures.push({ name, error: e.message });
    console.log(`  ❌ ${name}\n     ${e.message}`);
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function assertCode(fn, code, label) {
  try {
    fn();
  } catch (e) {
    assert(e.code === code, `${label}: 期望 ${code}，實際 ${e.code || e.message}`);
    return;
  }
  throw new Error(`${label}: 期望拋錯 ${code}`);
}

function makeManifest(overrides = {}) {
  return {
    id: 'demo-plugin',
    name: 'Demo 外掛',
    version: '1.0.0',
    description: '測試外掛',
    author: 'tester',
    apiVersion: 1,
    main: 'main.js',
    contributes: {
      settings: {
        title: 'Demo',
        fields: [{ key: 'value', label: '值', type: 'text', default: 'x' }]
      }
    },
    ...overrides
  };
}

function writePackage(packagePath, files) {
  const zip = new AdmZip();
  for (const [name, content] of Object.entries(files)) {
    zip.addFile(name, Buffer.from(String(content)));
  }
  zip.writeZip(packagePath);
}

function makePackage(dir, name, manifest, extra = {}) {
  const packagePath = path.join(dir, `${name}.dlmpet`);
  writePackage(packagePath, {
    'plugin.json': JSON.stringify(manifest),
    'main.js': 'module.exports = { activate() {} };',
    ...extra
  });
  return packagePath;
}

async function main() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'deskllmpet-installer-'));
  const packagesDir = path.join(root, 'packages');
  const userDir = path.join(root, 'user-plugins');
  const dataDir = path.join(root, 'plugin-data');
  fs.mkdirSync(packagesDir, { recursive: true });

  try {
    console.log('\n[外掛安裝器]');

    check('inspectPackage 讀取合法外掛包', () => {
      const pkg = makePackage(packagesDir, 'demo-1.0.0', makeManifest());
      const info = installer.inspectPackage(pkg);
      assert(info.ok === true, 'ok 應為 true');
      assert(info.manifest.id === 'demo-plugin', 'id 解析錯誤');
      assert(info.manifest.version === '1.0.0', 'version 解析錯誤');
      assert(info.fileCount === 2, `檔案數錯誤: ${info.fileCount}`);
      assert(/^[0-9a-f]{64}$/.test(info.packageHash), '缺少 sha256');
    });

    check('非法路徑 / Windows 保留名被拒絕', () => {
      for (const bad of ['../evil', '/abs', 'a\\b', 'C:/x', 'con/x', 'a./x', 'a /x', 'a//b']) {
        assert(installer.normalizeEntryName(bad) === null, `應拒絕: ${bad}`);
      }
      assert(installer.normalizeEntryName('renderer/index.js') === 'renderer/index.js', '合法路徑被誤傷');
      assert(installer.normalizeEntryName('./main.js') === 'main.js', '沒有去掉 ./ 前綴');
    });

    check('symlink 條目能被識別', () => {
      const fake = { header: { attr: (0o120777 << 16) >>> 0 } };
      assert(installer.isSymlinkEntry(fake) === true, 'symlink 未識別');
    });

    check('缺少 plugin.json 時拒絕', () => {
      const pkg = path.join(packagesDir, 'no-manifest.dlmpet');
      writePackage(pkg, { 'main.js': 'module.exports = {};' });
      assertCode(() => installer.inspectPackage(pkg), 'INVALID_PACKAGE', '缺清單');
    });

    check('清單宣告的入口不存在時拒絕', () => {
      const pkg = path.join(packagesDir, 'no-main.dlmpet');
      writePackage(pkg, { 'plugin.json': JSON.stringify(makeManifest()) });
      assertCode(() => installer.inspectPackage(pkg), 'INVALID_PACKAGE', '缺入口');
    });

    check('apiVersion 過高時拒絕', () => {
      const pkg = makePackage(packagesDir, 'future', makeManifest({ apiVersion: 99 }));
      assertCode(() => installer.inspectPackage(pkg), 'INVALID_PACKAGE', 'apiVersion');
    });

    check('包大小限制生效', () => {
      const pkg = makePackage(packagesDir, 'limit', makeManifest());
      assertCode(
        () => installer.inspectPackage(pkg, { limits: { maxPackageBytes: 10 } }),
        'TOO_LARGE',
        '包大小'
      );
    });

    check('唯一包裝目錄會自動識別', () => {
      const pkg = path.join(packagesDir, 'wrapped.dlmpet');
      writePackage(pkg, {
        'demo/plugin.json': JSON.stringify(makeManifest()),
        'demo/main.js': 'module.exports = { activate() {} };'
      });
      const info = installer.inspectPackage(pkg);
      assert(info.rootPrefix === 'demo/', `rootPrefix 錯誤: ${info.rootPrefix}`);
    });

    await checkAsync('安裝 / 覆蓋 / 解除安裝完整鏈路', async () => {
      const pkg = makePackage(packagesDir, 'demo-1.0.0', makeManifest());
      const result = installer.installPackage(pkg, { userPluginsDir: userDir, builtinIds: ['llm-chat'] });
      assert(result.ok === true, '安裝失敗');
      assert(fs.existsSync(path.join(userDir, 'demo-plugin', 'main.js')), '入口未安裝');
      assert(fs.existsSync(path.join(userDir, '.packages', 'demo-plugin-1.0.0.dlmpet')), '外掛包未歸檔');

      const v2 = makePackage(packagesDir, 'demo-2.0.0', makeManifest({ version: '2.0.0' }));
      assertCode(
        () => installer.installPackage(v2, { userPluginsDir: userDir, builtinIds: [] }),
        'ALREADY_INSTALLED',
        '未確認覆蓋'
      );
      const upgraded = installer.installPackage(v2, {
        userPluginsDir: userDir,
        builtinIds: [],
        overwrite: true
      });
      assert(upgraded.version === '2.0.0', '覆蓋安裝後版本未更新');
      assert(fs.existsSync(path.join(userDir, '.packages', 'demo-plugin-2.0.0.dlmpet')), '新包未歸檔');

      installer.uninstallPackage({
        userPluginsDir: userDir,
        pluginDir: path.join(userDir, 'demo-plugin'),
        dataDir,
        id: 'demo-plugin',
        deleteData: false
      });
      assert(!fs.existsSync(path.join(userDir, 'demo-plugin')), '外掛目錄未刪除');
    });

    await checkAsync('與內建外掛 id 衝突時拒絕', async () => {
      const pkg = makePackage(packagesDir, 'conflict', makeManifest({ id: 'llm-chat' }));
      assertCode(
        () => installer.installPackage(pkg, { userPluginsDir: userDir, builtinIds: ['llm-chat'] }),
        'ID_CONFLICT',
        '內建衝突'
      );
    });

    await checkAsync('scanPendingPackages 安裝合法包並隔離壞包', async () => {
      const scanRoot = path.join(root, 'scan-user');
      fs.mkdirSync(scanRoot, { recursive: true });
      makePackage(scanRoot, 'scan-plugin', makeManifest({ id: 'scan-plugin' }));
      const bad = path.join(scanRoot, 'broken.dlmpet');
      fs.writeFileSync(bad, 'not a zip');

      const result = installer.scanPendingPackages({ userPluginsDir: scanRoot, builtinIds: [] });
      assert(result.installed.length === 1, `安裝數量錯誤: ${result.installed.length}`);
      assert(result.failed.length === 1, `失敗數量錯誤: ${result.failed.length}`);
      assert(fs.existsSync(path.join(scanRoot, 'scan-plugin', 'plugin.json')), '掃描安裝未落盤');
      assert(fs.readdirSync(path.join(scanRoot, '.failed')).some((name) => name.endsWith('.error.txt')), '缺少失敗原因');
      assert(!fs.existsSync(path.join(scanRoot, 'broken.dlmpet')), '壞包應移入 .failed');
    });

    await checkAsync('解除安裝時可選擇刪除外掛資料', async () => {
      const deleteRoot = path.join(root, 'delete-user');
      const deleteDataDir = path.join(root, 'delete-data');
      const pkg = makePackage(packagesDir, 'delete-demo', makeManifest({ id: 'delete-demo' }));
      installer.installPackage(pkg, { userPluginsDir: deleteRoot, builtinIds: [] });
      const dataPath = path.join(deleteDataDir, 'delete-demo');
      fs.mkdirSync(dataPath, { recursive: true });
      fs.writeFileSync(path.join(dataPath, 'data.json'), '{}');

      installer.uninstallPackage({
        userPluginsDir: deleteRoot,
        pluginDir: path.join(deleteRoot, 'delete-demo'),
        dataDir: deleteDataDir,
        id: 'delete-demo',
        deleteData: true
      });
      assert(!fs.existsSync(dataPath), '外掛資料未刪除');
    });
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }

  console.log(`\n${'─'.repeat(60)}`);
  if (failures.length) {
    console.error(`❌ 外掛安裝器測試失敗：${passed} 項通過，${failures.length} 項失敗`);
    for (const failure of failures) console.error(`   - ${failure.name}: ${failure.error}`);
    process.exit(1);
  }
  console.log(`✅ 外掛安裝器測試通過：${passed} 項`);
}

main().catch((e) => {
  console.error('❌ 測試異常:', e && e.stack ? e.stack : e);
  process.exit(1);
});
