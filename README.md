# 出動報告書 入力アプリ（第３号様式）

iPhoneのSafari、またはホーム画面に追加したアプリで出動報告書を入力し、元のExcel様式（.xlsx）に書き込んで出力するWebアプリです。

## 外部送信について
- 入力したデータは、この端末のブラウザ内（IndexedDB）にだけ保存します。サーバーや外部サービスには一切送信しません。
- `index.html` のCSP（`connect-src 'none'`）で、ブラウザ側からも外部との通信を禁止しています。
- 外部のCDN、分析ツール、フォントは使っていません。必要なファイルはすべて `docs/` に入っています。
- メニューの「全データ消去」を使うと、報告書・下書き・設定をまとめて削除できます。

## 構成
| ファイル | 内容 |
|---|---|
| `docs/index.html` | 画面 |
| `docs/app.js` | 入力・保存・履歴・設定 |
| `docs/xlsx-writer.js` | 様式へ書き込む処理（指定セルと楕円の位置だけを変更） |
| `docs/config.js` | **項目とセル番地の対応表**、楕円の位置、選択肢の初期値 |
| `docs/template-data.js` | 様式を埋め込んだもの（自動生成） |
| `docs/vendor/jszip.min.js` | xlsxの読み書きに使うライブラリ（JSZip 3.10.1、MITライセンス） |
| `docs/import-parser.js` | 指令書・メモの文章から項目を取り出す処理（端末内で処理） |
| `docs/sw.js` | オフラインで動かすための処理 |
| `template/template.xlsx` | 元の様式（リンク・個人名・パスを削除済み） |

### 様式を差し替えるとき
1. `template/template.xlsx` を新しい様式に置き換えます。
2. `node scripts/embed-template.mjs` を実行します。
3. セル番地が変わった場合は、`docs/config.js` も修正します。
4. `docs/sw.js` の `VERSION` を上げます（例：`v1` → `v2`）。

## 動作確認
次のコマンドで、iPhone相当の画面を使って入力からExcel出力までを自動で確認できます。
```
node scripts/e2e-test.cjs <出力先フォルダ>
node scripts/parser-test.cjs   # 取り込み処理の確認
node scripts/digits-test.cjs   # 数字の全角・半角ルールの確認
```
