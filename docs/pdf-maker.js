/*
 * 撮影した写真（JPEG）から PDF を作る処理。
 * すべてこの端末の中で行い、どこにも送信しない。
 */
'use strict';

(function (root) {
  const MAX_SIDE = 2000;   // 長い辺の最大ピクセル数（文字が読める大きさに縮小）
  const QUALITY = 0.82;    // JPEG の画質

  // 写真ファイル → 縮小した JPEG { data(Uint8Array), width, height }
  async function processPhoto(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => {
        const im = new Image();
        im.onload = () => resolve(im);
        im.onerror = () => reject(new Error('写真を読み込めませんでした'));
        im.src = url;
      });
      const w0 = img.naturalWidth, h0 = img.naturalHeight;
      const scale = Math.min(1, MAX_SIDE / Math.max(w0, h0));
      const w = Math.round(w0 * scale), h = Math.round(h0 * scale);
      const canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      const blob = await new Promise(res => canvas.toBlob(res, 'image/jpeg', QUALITY));
      if (!blob) throw new Error('写真を変換できませんでした');
      const data = new Uint8Array(await blob.arrayBuffer());
      canvas.width = canvas.height = 0;
      return { data, width: w, height: h };
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  // JPEG の配列 → PDF（A4縦、1枚1ページ、余白付きで縦横比を保って配置）
  function makePdf(pages) {
    const enc = new TextEncoder();
    const parts = [];
    let length = 0;
    const offsets = [];
    const push = x => {
      const b = typeof x === 'string' ? enc.encode(x) : x;
      parts.push(b); length += b.length;
    };
    const PW = 595.28, PH = 841.89, M = 18;
    const n = pages.length;
    // オブジェクト番号: 1=Catalog, 2=Pages, 以降 1ページにつき Page/Contents/Image の3つ
    const pageObj = i => 3 + i * 3, contObj = i => 4 + i * 3, imgObj = i => 5 + i * 3;
    const total = 2 + n * 3;

    push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    const obj = (num, body) => { offsets[num] = length; push(num + ' 0 obj\n'); body(); push('\nendobj\n'); };

    obj(1, () => push('<< /Type /Catalog /Pages 2 0 R >>'));
    obj(2, () => push('<< /Type /Pages /Count ' + n + ' /Kids [' + pages.map((_, i) => pageObj(i) + ' 0 R').join(' ') + '] >>'));
    pages.forEach((p, i) => {
      const s = Math.min((PW - 2 * M) / p.width, (PH - 2 * M) / p.height);
      const w = p.width * s, h = p.height * s;
      const x = (PW - w) / 2, y = (PH - h) / 2;
      const content = 'q ' + w.toFixed(2) + ' 0 0 ' + h.toFixed(2) + ' ' + x.toFixed(2) + ' ' + y.toFixed(2) + ' cm /Im0 Do Q';
      obj(pageObj(i), () => push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + PW + ' ' + PH + '] /Resources << /XObject << /Im0 ' + imgObj(i) + ' 0 R >> >> /Contents ' + contObj(i) + ' 0 R >>'));
      obj(contObj(i), () => { push('<< /Length ' + content.length + ' >>\nstream\n'); push(content); push('\nendstream'); });
      obj(imgObj(i), () => {
        push('<< /Type /XObject /Subtype /Image /Width ' + p.width + ' /Height ' + p.height +
          ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + p.data.length + ' >>\nstream\n');
        push(p.data);
        push('\nendstream');
      });
    });
    const xref = length;
    let x = 'xref\n0 ' + (total + 1) + '\n0000000000 65535 f \n';
    for (let i = 1; i <= total; i++) x += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
    push(x + 'trailer\n<< /Size ' + (total + 1) + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');

    const out = new Uint8Array(length);
    let o = 0;
    parts.forEach(b => { out.set(b, o); o += b.length; });
    return out;
  }

  root.PdfMaker = { processPhoto, makePdf };
})(typeof window !== 'undefined' ? window : globalThis);
