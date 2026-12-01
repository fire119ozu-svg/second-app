// 取り込み処理の確認: node scripts/parser-test.cjs
const assert = require('assert');
const P = require('../docs/import-parser.js');

// 指令書（架空の内容。iPhoneの読み取り結果を想定し全角のまま）
const shirei = `＊＊＊指令書（救急）＊＊＊
住宅地図ページ　高知冊１０４頁０枝Ｅ５４８
災害種別　救　急　　災害分類　急病　　　覚知種別　１１９携帯　　チャネル　活動波４
覚知時刻　２０２６年１１月３０日　２１時２６分
入電時刻　２０２６年１１月３０日　２１時２６分
予告時刻　２０２６年１１月３０日　２１時２７分
指令時刻　２０２６年１１月３０日　２１時３１分

出動場所　高知市試験町１丁目２番３号　テストマンション１０１号
目標物　テスト公園北側
持病かかりつけ：聴取できず
※

出動車両
－特命１次－
中央署　中央３号`;
const r1 = P.parse(shirei);
console.log(r1);
assert.strictEqual(r1.kakuchi, '2026-11-30T21:26');
assert.strictEqual(r1.shirei, '2026-11-30T21:31');
assert.strictEqual(r1.kakuchiType, '119携帯');
assert.strictEqual(r1.shireiType, '救急（急病）');
assert.strictEqual(r1.place, '高知市試験町1丁目2番3号 テストマンション101号');
assert.deepStrictEqual(r1.cars, ['中央3号']);

// 指令書＋手書き活動記録（帰署は時が省略）
const r2 = P.parse(shirei + '\n入電 :\n出動 21:33\n現着 :\n引揚 21:35\n帰署 :40');
console.log(r2);
assert.strictEqual(r2.shutsudo, '2026-11-30T21:33');
assert.strictEqual(r2.kisho, '21:40');
assert.deepStrictEqual(r2.cars, ['中央3号']);
assert.deepStrictEqual(P.parse('出動車両\n中央署　中央３号　　中央救急１\n東署 東1号').cars, ['中央3号', '中央救急1', '東1号']);

// 日付をまたぐ場合・帰署の時が繰り上がる場合
const r3 = P.parse('指令時刻 2026年11月30日 23時58分\n出動 0:02\n引揚 0:50\n帰署 :05');
assert.strictEqual(r3.shutsudo, '2026-12-01T00:02');
assert.strictEqual(r3.kisho, '01:05');

// 何も無い文章
assert.deepStrictEqual(P.parse('関係のないメモ'), {});
console.log('OK');
