/*
 * 指令書・活動メモの文字（iPhoneの「テキストをスキャン」で読み取ったもの）から
 * 報告書の項目を取り出す。端末内で処理し、どこにも送信しない。
 */
'use strict';

(function (root) {
  function normalize(text) {
    return String(text || '')
      .normalize('NFKC')                 // 全角数字・英字 → 半角
      .replace(/\r\n?/g, '\n')
      .replace(/[\t　]/g, ' ');
  }

  const pad = n => String(n).padStart(2, '0');

  function toDT(y, mo, d, h, mi) {
    y = +y; mo = +mo; d = +d; h = +h; mi = +mi;
    if (y < 100) y += 2018; // 令和
    if (!(mo >= 1 && mo <= 12 && d >= 1 && d <= 31 && h >= 0 && h <= 24 && mi >= 0 && mi <= 59)) return '';
    return y + '-' + pad(mo) + '-' + pad(d) + 'T' + pad(h) + ':' + pad(mi);
  }

  // 「覚知時刻 2026年11月30日 21時26分」「覚知 令和8年11月30日 21:26」など
  function findDateTime(t, labels) {
    for (const label of labels) {
      const re = new RegExp(label + '[^\\d\\n令]{0,6}(?:令和\\s*)?(\\d{1,4})\\s*年\\s*(\\d{1,2})\\s*月\\s*(\\d{1,2})\\s*日\\s*(\\d{1,2})\\s*(?:時|:)\\s*(\\d{1,2})');
      const m = re.exec(t);
      if (m) {
        const v = toDT(m[1], m[2], m[3], m[4], m[5]);
        if (v) return v;
      }
    }
    return '';
  }

  // 手書きメモの「出動 21:33」「帰署 :40」など（時が省略されていれば空で返す）
  function findTime(t, label) {
    const re = new RegExp(label + '\\s*(\\d{1,2})?\\s*[:：時]\\s*(\\d{2})');
    const m = re.exec(t);
    if (!m) return null;
    return { h: m[1] != null ? +m[1] : null, mi: +m[2] };
  }

  function squash(s) { return s.replace(/\s+/g, ''); }

  function parse(raw) {
    const t = normalize(raw);
    const out = {};

    const kakuchi = findDateTime(t, ['覚知時刻', '覚知日時', '覚知']);
    if (kakuchi) out.kakuchi = kakuchi;
    const shirei = findDateTime(t, ['指令時刻', '指令日時', '指令受信']);
    if (shirei) out.shirei = shirei;

    let m = /覚知種別\s*(.+?)\s*(?:チャネル|災害種別|災害分類|\n|$)/.exec(t);
    if (m && squash(m[1])) out.kakuchiType = squash(m[1]);

    const shu = /災害種別\s*(.+?)\s*(?:災害分類|覚知種別|チャネル|\n|$)/.exec(t);
    const bun = /災害分類\s*(.+?)\s*(?:災害種別|覚知種別|チャネル|\n|$)/.exec(t);
    const a = shu ? squash(shu[1]) : '';
    const b = bun ? squash(bun[1]) : '';
    if (a || b) out.shireiType = a && b ? a + '（' + b + '）' : (a || b);

    m = /出動場所\s*(.+)/.exec(t);
    if (m) {
      const place = m[1].split(/目標物/)[0].trim();
      if (place) out.place = place;
    }

    // 出動車両: 「中央署 中央3号」のような行
    const vi = t.indexOf('出動車両');
    if (vi >= 0) {
      const cars = [];
      t.slice(vi + 4).split('\n').forEach(line => {
        const l = line.trim();
        if (!l || /^[-ー－=＝]/.test(l) || /次[-ー－]?$/.test(l)) return;
        // 「〇〇署 車名」の行だけを車両とみなす（「帰署 :40」などは除く）
        const mm = /^(\S*?(?:署|出張所|分署))\s+([^\d:：\s].*)$/.exec(l);
        if (mm && mm[1] !== '帰署') mm[2].split(/\s{2,}|、|,/).forEach(c => { c = c.trim(); if (c) cars.push(c); });
      });
      if (cars.length) out.cars = cars.slice(0, 4);
    }

    // 手書きの活動記録（出動・帰署）
    const base = out.shirei || out.kakuchi || '';
    const sd = findTime(t, '出動(?!場所|車両|時刻|番号)');
    if (sd && sd.h != null && base) {
      out.shutsudo = shiftDate(base, sd.h, sd.mi);
    }
    const ks = findTime(t, '帰署');
    if (ks) {
      let h = ks.h;
      if (h == null) {
        // 時が省略されている場合は直前の時刻（引揚→出動）から補う
        const prev = findTime(t, '引揚') || sd;
        if (prev && prev.h != null) h = prev.mi > ks.mi ? (prev.h + 1) % 24 : prev.h;
      }
      if (h != null) out.kisho = pad(h) + ':' + pad(ks.mi);
    }
    return out;
  }

  // base の日付で h:mi にする。base より前なら翌日とみなす
  function shiftDate(base, h, mi) {
    const d = new Date(base.slice(0, 10) + 'T' + pad(h) + ':' + pad(mi) + ':00');
    if (d < new Date(base + ':00')) d.setDate(d.getDate() + 1);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(h) + ':' + pad(mi);
  }

  root.ImportParser = { parse, normalize };
  if (typeof module !== 'undefined') module.exports = root.ImportParser;
})(typeof window !== 'undefined' ? window : globalThis);
