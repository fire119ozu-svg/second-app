// template/template.xlsx を docs/template-data.js に埋め込みます。
// 様式を差し替えたら: node scripts/embed-template.mjs
import { readFileSync, writeFileSync } from 'node:fs';
const b64 = readFileSync(new URL('../template/template.xlsx', import.meta.url)).toString('base64');
writeFileSync(new URL('../docs/template-data.js', import.meta.url),
  "'use strict';\n// 自動生成ファイル（scripts/embed-template.mjs）。直接編集しないでください。\nwindow.TEMPLATE_XLSX_BASE64 = '" + b64 + "';\n");
console.log('embedded', b64.length, 'chars');
