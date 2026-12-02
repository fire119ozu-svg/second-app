// 数字の全角・半角ルールの確認: node scripts/digits-test.cjs
const assert = require('assert');
global.window = { REPORT_CONFIG: {} };
require('../docs/xlsx-writer.js');
const f = window.XlsxWriter.formatDigits;
const cases = [
  ['高知市試験町1丁目2番3号', '高知市試験町１丁目２番３号'],
  ['１１９番通報', '119番通報'],
  ['119携帯', '119携帯'],
  ['中央3号', '中央３号'],
  ['中央救急12', '中央救急12'],
  ['21時5分', '21時５分'],
  ['距離5.3m', '距離5.3m'],
  ['５０代男性', '50代男性'],
  ['数字なし', '数字なし'],
  ['', ''],
];
for (const [a, b] of cases) assert.strictEqual(f(a), b, a);
assert.strictEqual(f(8), '８');
assert.strictEqual(f(0), '０');
assert.strictEqual(f(11), 11);
assert.strictEqual(f(30), 30);
console.log('OK');
