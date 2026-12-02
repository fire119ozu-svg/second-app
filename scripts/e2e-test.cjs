// 動作確認用: node scripts/e2e-test.cjs <出力先フォルダ>
// docs/ を localhost で配信し、iPhone相当の画面で入力→Excel出力を行います。
const { chromium, devices } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', 'docs');
const outDir = process.argv[2] || '.';
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

(async () => {
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p.endsWith('/')) p += 'index.html';
    const f = path.join(root, p);
    if (!f.startsWith(root) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  }).listen(0);
  const base = 'http://localhost:' + server.address().port + '/';

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 13'], acceptDownloads: true });
  const page = await ctx.newPage();
  const external = [], problems = [];
  page.on('request', r => { if (!r.url().startsWith(base) && !r.url().startsWith('blob:') && !r.url().startsWith('data:')) external.push(r.url()); });
  page.on('console', m => { if (m.type() === 'error' || /Content Security Policy/.test(m.text())) problems.push(m.text()); });
  page.on('pageerror', e => problems.push(String(e)));

  await page.goto(base);
  await page.waitForSelector('[data-bind="place"]');
  await page.screenshot({ path: path.join(outDir, 'shot-empty.png') });

  // 指令書の取り込み（架空の内容）
  await page.click('.btn-import');
  const importFocused = await page.evaluate(() => document.activeElement && document.activeElement.id);
  await page.fill('#importText', '災害種別　救　急　　災害分類　急病　　覚知種別　１１９携帯\n覚知時刻　２０２６年１１月３０日　２１時２６分\n指令時刻　２０２６年１１月３０日　２１時３１分\n出動場所　高知市試験町１丁目２番３号\n出動車両\n中央署　中央３号\n出動 21:33\n引揚 21:35\n帰署 :40');
  await page.waitForSelector('.imp-row'); // 自動で読み取られる
  await page.screenshot({ path: path.join(outDir, 'shot-import.png') });
  await page.click('#btnImportApply');
  const imported = await page.evaluate(() => ['kakuchi', 'shirei', 'shutsudo', 'kisho', 'kakuchiType', 'shireiType', 'place', 'units.0.car']
    .map(k => document.querySelector('[data-bind="' + k + '"]').value));
  const importTextLeft = await page.inputValue('#importText');

  await page.click('[data-chips="area"] .chip[data-value="応援"]');
  await page.click('[data-chips="kind"] .chip[data-value="誤報"]');
  await page.fill('[data-bind="place"]', '中央町1丁目2-3 付近');
  await page.fill('[data-bind="kakuchi"]', '2026-11-30T14:05');
  await page.click('[data-chips="kakuchiType"] .chip >> nth=1');
  await page.click('[data-field="shirei"] .btn-mini:has-text("覚知と同じ")');
  await page.fill('[data-bind="shireiType"]', '警戒出動');
  await page.fill('[data-bind="shutsudo"]', '2026-11-30T14:07');
  await page.fill('[data-bind="kisho"]', '15:20');
  await page.fill('[data-bind="units.0.car"]', '中央ポンプ1');
  await page.fill('[data-bind="units.0.chief"]', '山田 一郎');
  await page.fill('[data-bind="units.0.engineer"]', '鈴木 二郎');
  await page.fill('[data-bind="units.0.m1"]', '佐々木 三郎');
  await page.fill('[data-bind="units.0.m3"]', '田中 四郎');
  await page.click('[data-unit="1"] summary');
  await page.fill('[data-bind="units.1.car"]', '中央タンク1');
  await page.fill('[data-bind="units.1.chief"]', '高橋 五郎');
  await page.fill('[data-bind="units.1.count"]', '3');
  await page.click('textarea[data-bind="situation"]');
  await page.click('#phraseChips .chip >> nth=1');
  await page.click('#phraseChips .chip >> nth=3');
  await page.fill('[data-bind="remarks"]', '備考1行目\n備考2行目 <&> テスト');
  await page.fill('[data-bind="repDept"]', '中央消防署特別消防第２係');
  await page.fill('[data-bind="repTitle"]', '主査');
  await page.fill('[data-bind="repName"]', '試験 花子');

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  const badges = await page.$$eval('[data-navbadge]', els => els.map(e => e.textContent));
  await page.screenshot({ path: path.join(outDir, 'shot-filled.png'), fullPage: true });

  await page.click('#btnSave');
  await page.click('#btnExport');
  await page.waitForSelector('#dlgExport[open]');
  await page.screenshot({ path: path.join(outDir, 'shot-export.png') });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#lnkDownload')]);
  const name = dl.suggestedFilename();
  const attr = await page.$eval('#lnkDownload', a => a.download + ' | ' + a.href.slice(0, 30));
  await dl.saveAs(path.join(outDir, 'out.xlsx'));
  await page.click('#dlgExport [data-close]');

  // 再読み込み後も残っているか
  await page.reload();
  await page.waitForSelector('[data-bind="place"]');
  const kept = await page.inputValue('[data-bind="place"]');

  // 履歴・複製
  await page.click('#btnMenu');
  await page.click('[data-act="history"]');
  await page.waitForSelector('#dlgHistory[open] .hist');
  const histCount = await page.$$eval('.hist', l => l.length);
  await page.click('.hist .btn:has-text("複製")');
  await page.click('#btnMenu');
  await page.click('[data-act="history"]');
  await page.waitForSelector('#dlgHistory[open] .hist');
  const histCount2 = await page.$$eval('.hist', l => l.length);
  await page.screenshot({ path: path.join(outDir, 'shot-history.png') });
  await page.click('#dlgHistory [data-close]');

  // 全消去
  await page.click('#btnMenu');
  await page.click('[data-act="wipe"]');
  await page.click('#confirmYes');
  await page.waitForLoadState('load');
  await page.waitForSelector('[data-bind="place"]');
  await page.waitForTimeout(300);
  const afterWipe = await page.inputValue('[data-bind="place"]');
  await page.click('#btnMenu');
  await page.click('[data-act="history"]');
  await page.waitForSelector('#dlgHistory[open] li');
  const histAfter = await page.$$eval('.hist', l => l.length);

  console.log(JSON.stringify({ importFocused, imported, importTextLeft, name, attr, overflow, badges, kept, histCount, histCount2, afterWipe, histAfter, external, problems }, null, 1));
  await browser.close();
  server.close();
})();
