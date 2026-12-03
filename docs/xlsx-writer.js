/*
 * 様式（.xlsx）に値を書き込む処理。
 * 指定セルの値と楕円の位置だけを書き換え、罫線・結合セル・書式などは一切変更しません。
 * 通信は行いません（様式は template-data.js に同梱）。
 */
'use strict';

(function () {
  const CFG = window.REPORT_CONFIG;
  const COL_EMU = 60960;   // 1列の幅（EMU）
  const ROW_EMU = 62865;   // 1行の高さ（4.95pt）
  const X0 = 434340;       // B列の左端（EMU）
  const Y23 = 1577340;     // 24行目の上端（EMU）

  function base64ToBytes(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function escXml(s) {
    return String(s)
      // XMLで使えない制御文字を除去（改行・タブは残す）
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '')
      .replace(/\r\n?/g, '\n')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  // 既存セル <c r="REF" ...>...</c> または <c r="REF" .../> を見つける
  function findCell(xml, ref) {
    const open = new RegExp('<c r="' + ref + '"([^>]*?)(/?)>');
    const m = open.exec(xml);
    if (!m) return null;
    const start = m.index;
    let end = start + m[0].length;
    if (m[2] !== '/') {
      const close = xml.indexOf('</c>', end);
      if (close < 0) return null;
      end = close + 4;
    }
    const attrs = m[1];
    const sm = / s="(\d+)"/.exec(attrs);
    return { start, end, style: sm ? sm[1] : null };
  }

  function cellXml(ref, style, value) {
    const s = style != null ? ' s="' + style + '"' : '';
    if (value === null || value === undefined || value === '') {
      return '<c r="' + ref + '"' + s + '/>';
    }
    if (typeof value === 'number' && isFinite(value)) {
      return '<c r="' + ref + '"' + s + '><v>' + value + '</v></c>';
    }
    return '<c r="' + ref + '"' + s + ' t="inlineStr"><is><t xml:space="preserve">' +
      escXml(value) + '</t></is></c>';
  }

  /*
   * 数字の書き方：1桁は全角、2桁以上は半角（例：１丁目２番３号、119番、11月、５分）。
   * 「5.3」のように区切りを含む数は、数字の合計桁数で判断する。
   */
  const FW = '０１２３４５６７８９';
  function formatDigits(value) {
    if (typeof value === 'number') {
      return Number.isInteger(value) && value >= 0 && value <= 9 ? FW[value] : value;
    }
    if (typeof value !== 'string' || !value) return value;
    const half = value.replace(/[０-９]/g, ch => String(ch.charCodeAt(0) - 0xFF10));
    return half.replace(/\d+(?:[.．,，]\d+)*/g, tok => {
      const digits = tok.replace(/[^\d]/g, '');
      return digits.length === 1 ? tok.replace(/\d/, d => FW[+d]) : tok;
    });
  }

  function setCell(xml, ref, value) {
    value = formatDigits(value);
    const c = findCell(xml, ref);
    if (!c) throw new Error('様式にセル ' + ref + ' が見つかりません');
    return xml.slice(0, c.start) + cellXml(ref, c.style, value) + xml.slice(c.end);
  }

  function splitPos(v) {
    const i = Math.floor(v);
    return { i, f: v - i };
  }

  function moveOval(drawXml, name, pos) {
    // name="Oval 130" を含む twoCellAnchor を探す
    const re = /<xdr:twoCellAnchor[^>]*>[\s\S]*?<\/xdr:twoCellAnchor>/g;
    let m;
    while ((m = re.exec(drawXml))) {
      const block = m[0];
      if (block.indexOf('name="' + name + '"') < 0) continue;
      let nb;
      if (!pos) {
        nb = ''; // 未選択の場合は楕円を出さない
      } else {
        const c1 = splitPos(pos.c1), r1 = splitPos(pos.r1);
        const c2 = splitPos(pos.c2), r2 = splitPos(pos.r2);
        const fromXml = '<xdr:from><xdr:col>' + c1.i + '</xdr:col><xdr:colOff>' + Math.round(c1.f * COL_EMU) +
          '</xdr:colOff><xdr:row>' + r1.i + '</xdr:row><xdr:rowOff>' + Math.round(r1.f * ROW_EMU) + '</xdr:rowOff></xdr:from>';
        const toXml = '<xdr:to><xdr:col>' + c2.i + '</xdr:col><xdr:colOff>' + Math.round(c2.f * COL_EMU) +
          '</xdr:colOff><xdr:row>' + r2.i + '</xdr:row><xdr:rowOff>' + Math.round(r2.f * ROW_EMU) + '</xdr:rowOff></xdr:to>';
        const x = Math.round(X0 + (pos.c1 - 1) * COL_EMU);
        const y = Math.round(Y23 + (pos.r1 - 23) * ROW_EMU);
        const cx = Math.round((pos.c2 - pos.c1) * COL_EMU);
        const cy = Math.round((pos.r2 - pos.r1) * ROW_EMU);
        nb = block
          .replace(/<xdr:from>[\s\S]*?<\/xdr:from>/, fromXml)
          .replace(/<xdr:to>[\s\S]*?<\/xdr:to>/, toXml)
          .replace(/<a:off x="\d+" y="\d+"\/>/, '<a:off x="' + x + '" y="' + y + '"/>')
          .replace(/<a:ext cx="\d+" cy="\d+"\/>/, '<a:ext cx="' + cx + '" cy="' + cy + '"/>');
      }
      return drawXml.slice(0, m.index) + nb + drawXml.slice(m.index + block.length);
    }
    throw new Error('様式に楕円 ' + name + ' が見つかりません');
  }

  function addOval(drawXml, srcName, pos) {
    if (!pos) return drawXml;
    const re = /<xdr:twoCellAnchor[^>]*>[\s\S]*?<\/xdr:twoCellAnchor>/g;
    let m;
    while ((m = re.exec(drawXml))) {
      if (m[0].indexOf('name="' + srcName + '"') < 0) continue;
      const tmp = '<xdr:wsDr>' + m[0].replace('name="' + srcName + '"', 'name="__new__"') + '</xdr:wsDr>';
      let nb = moveOval(tmp, '__new__', pos).slice(10, -11);
      nb = nb.replace('name="__new__"', 'name="Oval Kind"')
        .replace(/<xdr:cNvPr id="\d+"/, '<xdr:cNvPr id="51100"')
        .replace(/<a:extLst><a:ext uri="\{FF2B5EF4[^"]*"><a16:creationId[^>]*\/><\/a:ext><\/a:extLst>/, '');
      return drawXml.replace('</xdr:wsDr>', nb + '</xdr:wsDr>');
    }
    throw new Error('様式に楕円 ' + srcName + ' が見つかりません');
  }

  function parseDT(s) {
    // 'YYYY-MM-DDTHH:MM' → 令和年など
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(s || '');
    if (!m) return null;
    return { y: +m[1] - 2018, mo: +m[2], d: +m[3], h: +m[4], mi: +m[5] };
  }

  function unitCount(u) {
    if (u.count !== '' && u.count != null && !isNaN(+u.count)) return +u.count;
    return ['chief', 'engineer', 'm1', 'm2', 'm3'].filter(k => (u[k] || '').trim()).length;
  }

  function unitHasData(u) {
    return ['car', 'chief', 'engineer', 'm1', 'm2', 'm3'].some(k => (u[k] || '').trim());
  }

  async function buildXlsx(report) {
    const zip = await JSZip.loadAsync(base64ToBytes(window.TEMPLATE_XLSX_BASE64));
    let sheet = await zip.file(CFG.sheetPath).async('string');
    let draw = await zip.file(CFG.drawingPath).async('string');

    // 日時
    for (const key of Object.keys(CFG.dateCells)) {
      const cells = CFG.dateCells[key];
      const dt = parseDT(report[key]);
      for (const part of ['y', 'mo', 'd', 'h', 'mi']) {
        sheet = setCell(sheet, cells[part], dt ? dt[part] : '');
      }
    }
    const km = /^(\d{1,2}):(\d{2})/.exec(report.kisho || '');
    sheet = setCell(sheet, CFG.kishoCells.h, km ? +km[1] : '');
    sheet = setCell(sheet, CFG.kishoCells.mi, km ? +km[2] : '');

    // 文字項目
    for (const key of Object.keys(CFG.textCells)) {
      const v = report[key] || '';
      // 状況・備考は先頭の全角スペース（「　救急　と…」など）を残す
      sheet = setCell(sheet, CFG.textCells[key], (key === 'situation' || key === 'remarks') ? (v.trim() ? v.replace(/\s+$/, '') : '') : v.trim());
    }

    // 出動隊
    CFG.unitColumns.forEach((col, i) => {
      const u = (report.units && report.units[i]) || {};
      for (const k of Object.keys(CFG.unitRows)) {
        sheet = setCell(sheet, col + CFG.unitRows[k], (u[k] || '').trim());
      }
      sheet = setCell(sheet, CFG.unitCountCells[i], unitHasData(u) ? unitCount(u) : '');
    });

    for (const ref of CFG.clearCells) sheet = setCell(sheet, ref, '');

    // 「支援消防活動」を選んだときだけ文字を残す（未選択・警戒〜虚報のときは消す）
    if (report.kind !== CFG.supportKind) sheet = setCell(sheet, CFG.supportCell, '');

    // 楕円（管内/応援は移動、その他は常にそのまま、種別は複製して追加）
    draw = moveOval(draw, CFG.ovals.area.name, CFG.ovals.area.positions[report.area]);
    draw = addOval(draw, CFG.ovals.kind.cloneFrom, CFG.ovals.kind.positions[report.kind]);

    zip.file(CFG.sheetPath, sheet);
    zip.file(CFG.drawingPath, draw);

    // 乗車人員の数式を値に置き換えたため、計算チェーンを削除
    if (zip.file('xl/calcChain.xml')) {
      zip.remove('xl/calcChain.xml');
      const relPath = 'xl/_rels/workbook.xml.rels';
      let rels = await zip.file(relPath).async('string');
      rels = rels.replace(/<Relationship [^>]*Target="calcChain\.xml"[^>]*\/>/, '');
      zip.file(relPath, rels);
      let ct = await zip.file('[Content_Types].xml').async('string');
      ct = ct.replace(/<Override PartName="\/xl\/calcChain\.xml"[^>]*\/>/, '');
      zip.file('[Content_Types].xml', ct);
    }

    return zip.generateAsync({
      type: 'blob',
      compression: 'DEFLATE',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
  }

  window.XlsxWriter = { buildXlsx, unitCount, unitHasData, formatDigits };
})();
