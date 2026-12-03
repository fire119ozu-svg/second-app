/*
 * 出動報告書 入力アプリ
 * - データはこの端末のブラウザ（IndexedDB）にのみ保存します。
 * - 外部への通信処理は一切ありません（CSPで connect-src 'none'）。
 */
'use strict';

(function () {
  const CFG = window.REPORT_CONFIG;
  const $ = (sel, root) => (root || document).querySelector(sel);

  /* ---------------- IndexedDB ---------------- */
  const DB_NAME = 'shutsudo-report';
  let dbp = null;
  function db() {
    if (!dbp) {
      dbp = new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, 2);
        req.onupgradeneeded = () => {
          const d = req.result;
          if (!d.objectStoreNames.contains('reports')) d.createObjectStore('reports', { keyPath: 'id' });
          if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv');
          // 添付した指令書PDF（報告書IDごと）。端末内にだけ保存する
          if (!d.objectStoreNames.contains('files')) d.createObjectStore('files');
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    }
    return dbp;
  }
  function tx(store, mode, fn) {
    return db().then(d => new Promise((resolve, reject) => {
      const t = d.transaction(store, mode);
      const s = t.objectStore(store);
      const r = fn(s);
      t.oncomplete = () => resolve(r && 'result' in r ? r.result : undefined);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    }));
  }
  const kvGet = k => tx('kv', 'readonly', s => s.get(k));
  const kvSet = (k, v) => tx('kv', 'readwrite', s => s.put(v, k));
  const repPut = r => tx('reports', 'readwrite', s => s.put(r));
  const repGet = id => tx('reports', 'readonly', s => s.get(id));
  const repDel = id => tx('reports', 'readwrite', s => s.delete(id));
  const repAll = () => tx('reports', 'readonly', s => s.getAll());
  const fileGet = id => tx('files', 'readonly', s => s.get(id));
  const filePut = (id, v) => tx('files', 'readwrite', s => s.put(v, id));
  const fileDel = id => tx('files', 'readwrite', s => s.delete(id));

  /* ---------------- 状態 ---------------- */
  let settings = null;
  let report = null;

  const clone = o => JSON.parse(JSON.stringify(o));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const UNIT_KEYS = ['car', 'chief', 'engineer', 'm1', 'm2', 'm3'];

  function emptyUnit() { return { car: '', chief: '', engineer: '', m1: '', m2: '', m3: '', count: '' }; }

  function newReport() {
    const now = new Date().toISOString();
    return {
      id: uid(), createdAt: now, updatedAt: now, exportedAt: '',
      area: '', kind: '', place: '',
      kakuchi: '', kakuchiType: '', shirei: '', shireiType: '', shutsudo: '', kisho: '',
      units: [emptyUnit(), emptyUnit(), emptyUnit(), emptyUnit()],
      situation: '', remarks: '', attachName: '',
      repDept: settings.repDept || '', repTitle: settings.repTitle || '', repName: settings.repName || '',
    };
  }

  function isBlank(r) {
    if (!r) return true;
    const simple = ['area', 'kind', 'place', 'kakuchi', 'kakuchiType', 'shirei', 'shireiType', 'shutsudo', 'kisho', 'situation', 'remarks'];
    if (simple.some(k => (r[k] || '').trim())) return false;
    if (r.attachName) return false;
    return !r.units.some(u => UNIT_KEYS.some(k => (u[k] || '').trim()) || (u.count || '').trim());
  }

  function getPath(obj, path) {
    return path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);
  }
  function setPath(obj, path, val) {
    const ks = path.split('.');
    let o = obj;
    for (let i = 0; i < ks.length - 1; i++) o = o[ks[i]];
    o[ks[ks.length - 1]] = val;
  }

  /* ---------------- 項目定義 ---------------- */
  const GROUPS = [
    { id: 'gA', title: '区分・場所', short: '区分' },
    { id: 'gB', title: '日時', short: '日時' },
    { id: 'gC', title: '出動隊', short: '出動隊' },
    { id: 'gD', title: '状況・備考', short: '状況' },
    { id: 'gE', title: '報告担当者', short: '報告者' },
  ];
  const REQUIRED = {
    gA: ['area', 'kind', 'place'],
    gB: ['kakuchi', 'kakuchiType', 'shirei', 'shireiType', 'shutsudo', 'kisho'],
    gC: ['units.0.car', 'units.0.chief'],
    gD: ['situation'],
    gE: ['repDept', 'repTitle', 'repName'],
  };
  const ALL_REQUIRED = Object.values(REQUIRED).flat();

  /* ---------------- DOMヘルパー ---------------- */
  function el(tag, attrs, children) {
    const e = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v == null || v === false) continue;
        if (k === 'class') e.className = v;
        else if (k === 'text') e.textContent = v;
        else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
        else e.setAttribute(k, v === true ? '' : v);
      }
    }
    (children || []).forEach(c => { if (c != null) e.append(c); });
    return e;
  }

  function fieldBox(label, path, inner, opts) {
    opts = opts || {};
    const req = ALL_REQUIRED.includes(path);
    const lab = el('div', { class: 'label' }, [
      el('span', { text: label }),
      req ? el('span', { class: 'req', 'data-req': path, text: '必須' }) : null,
      opts.hint ? el('span', { class: 'hint', text: opts.hint }) : null,
    ]);
    return el('div', { class: 'field', 'data-field': path }, [lab].concat(inner));
  }

  function textInput(path, opts) {
    opts = opts || {};
    const inp = el('input', {
      type: 'text', class: 'input', 'data-bind': path, list: opts.list, placeholder: opts.placeholder || '',
      autocomplete: 'off', enterkeyhint: 'next', inputmode: opts.inputmode,
    });
    return inp;
  }

  function chips(path, options, opts) {
    opts = opts || {};
    const wrap = el('div', { class: 'chips' + (opts.big ? ' chips-big' : ''), 'data-chips': path });
    options.forEach(o => {
      wrap.append(el('button', {
        type: 'button', class: 'chip', 'data-value': o, text: o, 'aria-pressed': 'false',
        onclick: () => {
          const cur = getPath(report, path);
          const v = opts.toggle && cur === o ? '' : o;
          setPath(report, path, v);
          syncField(path);
          changed();
        },
      }));
    });
    return wrap;
  }

  function nowLocal() {
    const d = new Date();
    const p = n => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  function reiwaText(v) {
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(v || '');
    if (!m) return '未入力';
    return '令和' + (+m[1] - 2018) + '年' + (+m[2]) + '月' + (+m[3]) + '日 ' + (+m[4]) + '時' + (+m[5]) + '分';
  }

  function dateTimeField(label, path, copyFrom) {
    const inp = el('input', { type: 'datetime-local', class: 'input', 'data-bind': path });
    const btns = el('div', { class: 'mini-btns' }, [
      el('button', { type: 'button', class: 'btn-mini', text: '今', onclick: () => { setPath(report, path, nowLocal()); syncField(path); changed(); } }),
      copyFrom ? el('button', {
        type: 'button', class: 'btn-mini', text: copyFrom.label,
        onclick: () => {
          const v = getPath(report, copyFrom.path);
          if (!v) { toast(copyFrom.label.replace('と同じ', '') + 'が未入力です'); return; }
          setPath(report, path, v); syncField(path); changed();
        },
      }) : null,
      el('button', { type: 'button', class: 'btn-mini btn-mini-ghost', text: 'クリア', onclick: () => { setPath(report, path, ''); syncField(path); changed(); } }),
    ]);
    const preview = el('div', { class: 'preview', 'data-preview': path });
    return fieldBox(label, path, [inp, btns, preview]);
  }

  function typeField(label, path, listKey) {
    const inp = textInput(path, { placeholder: '選択または入力' });
    const box = fieldBox(label, path, [inp, chips(path, settings[listKey] || [])]);
    box.dataset.chipsList = listKey;
    return box;
  }

  /* ---------------- フォーム描画 ---------------- */
  function section(g, body) {
    return el('section', { class: 'card', id: g.id }, [
      el('h2', {}, [el('span', { text: g.title }), el('span', { class: 'badge', 'data-badge': g.id })]),
    ].concat(body));
  }

  function buildForm() {
    const form = $('#form');
    form.textContent = '';

    // datalist（車名・職員名）
    form.append(buildAttachCard());
    form.append(el('datalist', { id: 'dlCars' }));
    form.append(el('datalist', { id: 'dlStaff' }));

    // A 区分・場所
    form.append(section(GROUPS[0], [
      fieldBox('管内／応援', 'area', [chips('area', Object.keys(CFG.ovals.area.positions), { big: true, toggle: true })], { hint: '様式で○囲み' }),
      fieldBox('出動種別', 'kind', [chips('kind', CFG.kindOptions, { big: true, toggle: true })], { hint: '「その他」は常に○' }),
      fieldBox('出動場所', 'place', [textInput('place', { placeholder: '例：〇〇町1丁目2-3 付近' })]),
    ]));

    // B 日時
    form.append(section(GROUPS[1], [
      dateTimeField('覚知日時', 'kakuchi'),
      typeField('覚知種別', 'kakuchiType', 'kakuchiTypes'),
      dateTimeField('指令受信日時', 'shirei', { path: 'kakuchi', label: '覚知と同じ' }),
      typeField('指令種別', 'shireiType', 'shireiTypes'),
      dateTimeField('出動時刻', 'shutsudo', { path: 'shirei', label: '指令と同じ' }),
      fieldBox('帰署時刻', 'kisho', [
        el('input', { type: 'time', class: 'input', 'data-bind': 'kisho' }),
        el('div', { class: 'mini-btns' }, [
          el('button', { type: 'button', class: 'btn-mini', text: '今', onclick: () => { report.kisho = nowLocal().slice(11); syncField('kisho'); changed(); } }),
          el('button', { type: 'button', class: 'btn-mini btn-mini-ghost', text: 'クリア', onclick: () => { report.kisho = ''; syncField('kisho'); changed(); } }),
        ]),
      ]),
    ]));

    // C 出動隊
    const units = [];
    for (let i = 0; i < 4; i++) {
      const p = 'units.' + i + '.';
      const body = el('div', { class: 'unit-body' }, [
        fieldBox('車名', p + 'car', [textInput(p + 'car', { list: 'dlCars', placeholder: '車名' })]),
        fieldBox('車長', p + 'chief', [textInput(p + 'chief', { list: 'dlStaff', placeholder: '氏名' })]),
        fieldBox('機関員', p + 'engineer', [textInput(p + 'engineer', { list: 'dlStaff', placeholder: '氏名' })]),
        fieldBox('隊員', p + 'm1', [textInput(p + 'm1', { list: 'dlStaff', placeholder: '氏名' })]),
        fieldBox('隊員', p + 'm2', [textInput(p + 'm2', { list: 'dlStaff', placeholder: '氏名' })]),
        fieldBox('隊員', p + 'm3', [textInput(p + 'm3', { list: 'dlStaff', placeholder: '氏名' })]),
        fieldBox('乗車人員', p + 'count', [
          el('div', { class: 'count-row' }, [
            el('input', { type: 'text', class: 'input input-num', inputmode: 'numeric', pattern: '[0-9]*', 'data-bind': p + 'count', placeholder: '自動' }),
            el('span', { class: 'count-auto', 'data-count': String(i) }),
          ]),
        ], { hint: '空欄なら人数を自動計算' }),
      ]);
      const det = el('details', { class: 'unit', 'data-unit': String(i) }, [
        el('summary', {}, [el('span', { text: (i + 1) + '隊目' + (i === 0 ? '' : '（任意）') }), el('span', { class: 'unit-sum', 'data-unitsum': String(i) })]),
        body,
      ]);
      if (i === 0) det.open = true;
      units.push(det);
    }
    form.append(section(GROUPS[2], units));

    // D 状況・備考
    const ta = el('textarea', { class: 'input textarea', rows: '8', 'data-bind': 'situation', placeholder: '活動状況を入力' });
    const phraseWrap = el('div', { class: 'chips phrase-chips', id: 'phraseChips' });
    form.append(section(GROUPS[3], [
      fieldBox('状況', 'situation', [
        ta,
        el('div', { class: 'sublabel', text: 'タップで定型文を挿入（カーソル位置）' }),
        phraseWrap,
      ]),
      fieldBox('備考', 'remarks', [el('textarea', { class: 'input textarea', rows: '4', 'data-bind': 'remarks', placeholder: '特記事項など' })]),
    ]));

    // E 報告者
    form.append(section(GROUPS[4], [
      fieldBox('所属', 'repDept', [textInput('repDept', { placeholder: '例：中央消防署〇〇係' })]),
      fieldBox('職', 'repTitle', [textInput('repTitle', { placeholder: '例：主査' })]),
      fieldBox('氏名', 'repName', [textInput('repName', { placeholder: '氏名' })]),
      el('button', {
        type: 'button', class: 'btn btn-secondary btn-block', text: 'この報告者を次回の初期値にする',
        onclick: async () => {
          settings.repDept = report.repDept; settings.repTitle = report.repTitle; settings.repName = report.repName;
          await kvSet('settings', settings); toast('初期値に設定しました');
        },
      }),
    ]));

    form.append(el('div', { class: 'spacer' }));

    // 入力イベント
    const onInput = e => {
      const path = e.target.dataset && e.target.dataset.bind;
      if (!path) return;
      if (getPath(report, path) === e.target.value) return;
      setPath(report, path, e.target.value);
      if (path.startsWith('units.') || path === 'kakuchi' || path === 'shirei' || path === 'shutsudo') syncDerived();
      syncChipsFor(path);
      updateValidation();
      changed();
    };
    form.addEventListener('input', onInput);
    form.addEventListener('change', onInput);

    // 定型文挿入用にカーソル位置を記録
    ['keyup', 'click', 'select', 'blur', 'input'].forEach(ev => ta.addEventListener(ev, () => {
      ta.dataset.caret = String(ta.selectionStart || 0);
      ta.dataset.caretEnd = String(ta.selectionEnd || 0);
    }));

    buildPhrases();
    buildNav();
    fillDatalists();
  }

  function buildPhrases() {
    const wrap = $('#phraseChips');
    wrap.textContent = '';
    const ta = $('textarea[data-bind="situation"]');
    const list = ['［時刻］'].concat(settings.phrases || []);
    list.forEach(p => {
      const b = el('button', { type: 'button', class: 'chip chip-phrase', text: p === '［時刻］' ? '現在時刻' : p });
      // フォーカスを奪わないようにする（iPhoneでキーボードが閉じないように）
      b.addEventListener('pointerdown', e => e.preventDefault());
      b.addEventListener('click', () => {
        const text = p === '［時刻］' ? (() => { const n = nowLocal().slice(11).split(':'); return (+n[0]) + '時' + n[1] + '分 '; })() : p;
        const v = report.situation || '';
        let s = ta.dataset.caret != null ? +ta.dataset.caret : v.length;
        let e2 = ta.dataset.caretEnd != null ? +ta.dataset.caretEnd : s;
        if (s > v.length) s = v.length;
        if (e2 > v.length || e2 < s) e2 = s;
        report.situation = v.slice(0, s) + text + v.slice(e2);
        ta.value = report.situation;
        const pos = s + text.length;
        ta.dataset.caret = String(pos); ta.dataset.caretEnd = String(pos);
        if (document.activeElement === ta) ta.setSelectionRange(pos, pos);
        updateValidation();
        changed();
      });
      wrap.append(b);
    });
  }

  function rebuildTypeChips() {
    document.querySelectorAll('[data-chips-list]').forEach(box => {
      const path = box.dataset.field;
      const old = box.querySelector('[data-chips]');
      old.replaceWith(chips(path, settings[box.dataset.chipsList] || []));
    });
  }

  function fillDatalists() {
    const fill = (id, arr) => {
      const dl = document.getElementById(id);
      dl.textContent = '';
      (arr || []).forEach(v => dl.append(el('option', { value: v })));
    };
    fill('dlCars', settings.cars);
    fill('dlStaff', settings.staff);
  }

  function buildNav() {
    const nav = $('#groupNav');
    nav.textContent = '';
    GROUPS.forEach(g => {
      nav.append(el('button', {
        type: 'button', class: 'navchip', 'data-nav': g.id,
        onclick: () => {
          const top = document.getElementById(g.id).getBoundingClientRect().top + window.scrollY - $('.topbar').offsetHeight - 8;
          window.scrollTo({ top, behavior: 'smooth' });
        },
      }, [el('span', { text: g.short }), el('span', { class: 'navbadge', 'data-navbadge': g.id })]));
    });
  }

  /* ---------------- 表示の同期 ---------------- */
  function syncChipsFor(path) {
    const wrap = document.querySelector('[data-chips="' + path + '"]');
    if (!wrap) return;
    const v = getPath(report, path);
    wrap.querySelectorAll('.chip').forEach(c => c.setAttribute('aria-pressed', String(c.dataset.value === v)));
  }

  function syncField(path) {
    document.querySelectorAll('[data-bind="' + path + '"]').forEach(inp => {
      const v = getPath(report, path) || '';
      if (inp.value !== v) inp.value = v;
    });
    syncChipsFor(path);
    syncDerived();
  }

  function syncAll() {
    document.querySelectorAll('[data-bind]').forEach(inp => { inp.value = getPath(report, inp.dataset.bind) || ''; });
    document.querySelectorAll('[data-chips]').forEach(w => syncChipsFor(w.dataset.chips));
    const ta = $('textarea[data-bind="situation"]');
    delete ta.dataset.caret; delete ta.dataset.caretEnd;
    syncDerived();
  }

  function syncDerived() {
    ['kakuchi', 'shirei', 'shutsudo'].forEach(k => {
      const p = document.querySelector('[data-preview="' + k + '"]');
      if (p) p.textContent = '様式：' + reiwaText(report[k]);
    });
    report.units.forEach((u, i) => {
      const auto = ['chief', 'engineer', 'm1', 'm2', 'm3'].filter(k => (u[k] || '').trim()).length;
      const c = document.querySelector('[data-count="' + i + '"]');
      if (c) c.textContent = '自動計算：' + auto + '人';
      const s = document.querySelector('[data-unitsum="' + i + '"]');
      if (s) {
        const has = XlsxWriter.unitHasData(u);
        s.textContent = has ? ((u.car || '車名未入力') + '・' + XlsxWriter.unitCount(u) + '人') : '';
      }
    });
    updateValidation();
  }

  function missingList() {
    return ALL_REQUIRED.filter(p => !String(getPath(report, p) || '').trim());
  }

  function updateValidation() {
    const missing = new Set(missingList());
    document.querySelectorAll('[data-req]').forEach(t => {
      const m = missing.has(t.dataset.req);
      t.classList.toggle('req-missing', m);
      t.textContent = m ? '必須・未入力' : '必須 ✓';
      const f = t.closest('.field');
      if (f) f.classList.toggle('is-missing', m);
    });
    GROUPS.forEach(g => {
      const n = REQUIRED[g.id].filter(p => missing.has(p)).length;
      const b = document.querySelector('[data-badge="' + g.id + '"]');
      const nb = document.querySelector('[data-navbadge="' + g.id + '"]');
      [b, nb].forEach(x => {
        if (!x) return;
        x.textContent = n ? '未入力 ' + n : '✓';
        x.classList.toggle('ok', !n);
      });
    });
  }

  /* ---------------- 保存 ---------------- */
  let saveTimer = null;
  function changed() {
    report.updatedAt = new Date().toISOString();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => kvSet('current', report).catch(showError), 400);
  }

  async function saveDraft(silent) {
    clearTimeout(saveTimer);
    report.updatedAt = new Date().toISOString();
    await repPut(clone(report));
    await kvSet('current', report);
    await learnNames();
    if (!silent) toast('下書きを保存しました');
  }

  async function learnNames() {
    let dirty = false;
    const add = (key, v) => {
      v = (v || '').trim();
      if (v && !settings[key].includes(v)) { settings[key].push(v); dirty = true; }
    };
    report.units.forEach(u => {
      add('cars', u.car);
      ['chief', 'engineer', 'm1', 'm2', 'm3'].forEach(k => add('staff', u[k]));
    });
    if (dirty) { await kvSet('settings', settings); fillDatalists(); }
  }

  async function loadReport(r) {
    report = r;
    // 古いデータでも壊れないよう補完
    const base = newReport();
    for (const k of Object.keys(base)) if (report[k] === undefined) report[k] = base[k];
    while (report.units.length < 4) report.units.push(emptyUnit());
    await loadAttach();
    await kvSet('current', report);
    syncAll();
    window.scrollTo({ top: 0 });
  }

  async function stashCurrent() {
    if (!isBlank(report)) await repPut(clone(report));
  }

  /* ---------------- 出力 ---------------- */
  let lastUrls = [];
  let lastFiles = [];

  function baseName() {
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(report.kakuchi || '');
    const d = m ? m[1] + m[2] + m[3] + '_' + m[4] + m[5] : nowLocal().replace(/[-:]/g, '').replace('T', '_');
    const place = (report.place || '').replace(/[\\/:*?"<>|\s]/g, '').slice(0, 15);
    return '出動報告書_' + d + (place ? '_' + place : '');
  }

  async function doExport() {
    const miss = missingList();
    if (miss.length) {
      const ok = await confirmBox('未入力の必須項目があります', '必須項目が' + miss.length + '件未入力です。このまま出力しますか？', 'このまま出力');
      if (!ok) { scrollToFirstMissing(); return; }
    }
    const btn = $('#btnExport');
    btn.disabled = true; btn.textContent = '作成中…';
    try {
      const blob = await XlsxWriter.buildXlsx(report);
      const base = baseName();
      lastUrls.forEach(u => URL.revokeObjectURL(u));
      lastUrls = []; lastFiles = [];
      const xlsx = new File([blob], base + '.xlsx', { type: blob.type });
      lastFiles.push(xlsx);
      let pdf = null;
      if (attach) {
        pdf = new File([attach.data], base + '_指令書.pdf', { type: 'application/pdf' });
        lastFiles.push(pdf);
      }
      report.exportedAt = new Date().toISOString();
      await saveDraft(true);

      $('#exportTitle').textContent = pdf ? 'ExcelとPDFができました' : 'Excelファイルができました';
      const names = $('#exportName');
      names.textContent = '';
      lastFiles.forEach(f => names.append(el('div', { text: (f === pdf ? '📄 ' : '📊 ') + f.name })));
      const setLink = (a, f) => {
        if (!f) { a.hidden = true; return; }
        const u = URL.createObjectURL(f);
        lastUrls.push(u);
        a.href = u; a.download = f.name; a.hidden = false;
      };
      setLink($('#lnkDownload'), xlsx);
      setLink($('#lnkDownloadPdf'), pdf);
      $('#btnShare').hidden = !(navigator.canShare && navigator.canShare({ files: lastFiles }));
      $('#btnShare').textContent = pdf ? '共有／「ファイル」に保存（2ファイル）' : '共有／「ファイル」に保存';
      $('#dlgExport').showModal();
    } catch (e) {
      showError(e);
    } finally {
      btn.disabled = false; btn.textContent = 'Excel出力';
    }
  }

  async function share() {
    try {
      await navigator.share({ files: lastFiles });
    } catch (e) {
      if (e && e.name === 'AbortError') return;
      toast('共有できませんでした。「ダウンロード」をお試しください');
    }
  }

  function scrollToFirstMissing() {
    const p = missingList()[0];
    if (!p) return;
    if (p.startsWith('units.0')) document.querySelector('[data-unit="0"]').open = true;
    const f = document.querySelector('.field[data-field="' + p + '"]');
    if (f) {
      const top = f.getBoundingClientRect().top + window.scrollY - $('.topbar').offsetHeight - 12;
      window.scrollTo({ top, behavior: 'smooth' });
    }
  }

  /* ---------------- 履歴 ---------------- */
  function fmtDate(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    const p = n => String(n).padStart(2, '0');
    return d.getFullYear() + '/' + p(d.getMonth() + 1) + '/' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  async function openHistory() {
    await stashCurrent();
    const list = $('#historyList');
    list.textContent = '';
    const all = (await repAll()).sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
    if (!all.length) list.append(el('li', { class: 'empty', text: '保存した報告書はありません' }));
    all.forEach(r => {
      const title = [r.kind, r.place].filter(Boolean).join('／') || '（出動場所 未入力）';
      const when = r.kakuchi ? reiwaText(r.kakuchi) : '覚知日時 未入力';
      list.append(el('li', { class: 'hist' + (r.id === report.id ? ' current' : '') }, [
        el('div', { class: 'hist-title', text: title }),
        el('div', { class: 'hist-meta', text: when }),
        el('div', { class: 'hist-meta', text: '更新 ' + fmtDate(r.updatedAt) + (r.exportedAt ? '・出力済' : '・下書き') + (r.attachName ? '・指令書PDFあり' : '') + (r.id === report.id ? '・編集中' : '') }),
        el('div', { class: 'hist-btns' }, [
          el('button', { type: 'button', class: 'btn btn-small', text: '開く', onclick: async () => { await loadReport(await repGet(r.id)); $('#dlgHistory').close(); toast('呼び出しました'); } }),
          el('button', {
            type: 'button', class: 'btn btn-small', text: '複製',
            onclick: async () => {
              const c = clone(await repGet(r.id));
              const now = new Date().toISOString();
              c.id = uid(); c.createdAt = now; c.updatedAt = now; c.exportedAt = '';
              c.attachName = ''; // 指令書PDFは複製しない
              await repPut(c);
              await loadReport(c); $('#dlgHistory').close(); toast('複製しました（複製した方を編集中）');
            },
          }),
          el('button', {
            type: 'button', class: 'btn btn-small btn-danger-outline', text: '削除',
            onclick: async () => {
              if (!(await confirmBox('削除しますか？', title + ' を削除します。元に戻せません。', '削除'))) return;
              await repDel(r.id);
              await fileDel(r.id);
              if (r.id === report.id) await loadReport(newReport());
              openHistory();
            },
          }),
        ]),
      ]));
    });
    const dlg = $('#dlgHistory');
    if (!dlg.open) dlg.showModal();
  }

  /* ---------------- 設定 ---------------- */
  const SETTING_FIELDS = [
    ['kakuchiTypes', '覚知種別の選択肢'],
    ['shireiTypes', '指令種別の選択肢'],
    ['cars', '車名の候補'],
    ['staff', '職員名の候補（入力した名前は自動で追加）'],
    ['phrases', '状況欄の定型文'],
  ];
  function openSettings() {
    const body = $('#settingsBody');
    body.textContent = '';
    SETTING_FIELDS.forEach(([k, label]) => {
      body.append(el('label', { class: 'set-label', text: label }));
      const ta = el('textarea', { class: 'input textarea', rows: '5', 'data-set': k });
      ta.value = (settings[k] || []).join('\n');
      body.append(ta);
    });
    [['repDept', '報告者 所属（初期値）'], ['repTitle', '報告者 職（初期値）'], ['repName', '報告者 氏名（初期値）']].forEach(([k, label]) => {
      body.append(el('label', { class: 'set-label', text: label }));
      const inp = el('input', { type: 'text', class: 'input', 'data-set1': k });
      inp.value = settings[k] || '';
      body.append(inp);
    });
    $('#dlgSettings').showModal();
  }
  async function saveSettings() {
    document.querySelectorAll('[data-set]').forEach(ta => {
      const seen = new Set();
      // 定型文は先頭の空白（「　救急　と…」など）を残す
      const keepLead = ta.dataset.set === 'phrases';
      settings[ta.dataset.set] = ta.value.split('\n')
        .map(s => (keepLead ? s.replace(/\s+$/, '') : s.trim()))
        .filter(s => s.trim() && !seen.has(s) && seen.add(s));
    });
    document.querySelectorAll('[data-set1]').forEach(inp => { settings[inp.dataset.set1] = inp.value.trim(); });
    await kvSet('settings', settings);
    rebuildTypeChips(); buildPhrases(); fillDatalists(); syncAll();
    $('#dlgSettings').close();
    toast('設定を保存しました');
  }

  /* ---------------- 全消去 ---------------- */
  async function wipeAll() {
    const ok = await confirmBox('全データ消去', 'この端末に保存した報告書・下書き・設定をすべて消去します。元に戻せません。', 'すべて消去');
    if (!ok) return;
    try {
      const d = await db(); d.close();
    } catch (e) { /* noop */ }
    await new Promise(resolve => {
      const req = indexedDB.deleteDatabase(DB_NAME);
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
    try { localStorage.clear(); sessionStorage.clear(); } catch (e) { /* noop */ }
    location.reload();
  }

  /* ---------------- 共通UI ---------------- */
  let toastTimer = null;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
  }
  function showError(e) {
    console.error(e);
    toast('エラー：' + (e && e.message ? e.message : e));
  }

  function confirmBox(title, msg, yesLabel) {
    return new Promise(resolve => {
      const dlg = $('#dlgConfirm');
      $('#confirmTitle').textContent = title;
      $('#confirmMsg').textContent = msg;
      const yes = $('#confirmYes'), no = $('#confirmNo');
      yes.textContent = yesLabel || 'OK';
      const done = v => { yes.onclick = no.onclick = null; dlg.close(); resolve(v); };
      yes.onclick = () => done(true);
      no.onclick = () => done(false);
      dlg.oncancel = e => { e.preventDefault(); done(false); };
      dlg.showModal();
    });
  }

  /* ---------------- 指令書PDFの添付 ---------------- */
  // 添付したPDFは IndexedDB（この端末内）にだけ保存し、外部へは送信しない
  let attach = null; // { name, type, size, addedAt, data(ArrayBuffer) }
  let attachUrl = null;
  const MAX_PDF = 30 * 1024 * 1024;

  function buildAttachCard() {
    const input = el('input', { type: 'file', id: 'pdfInput', accept: 'application/pdf,.pdf', class: 'visually-hidden' });
    input.addEventListener('change', () => onPdfChosen(input).catch(showError));
    // capture 付き：カメラが直接起動し、写真はカメラロールに保存されない
    const cam = el('input', { type: 'file', id: 'camInput', accept: 'image/*', capture: 'environment', class: 'visually-hidden' });
    cam.addEventListener('change', () => onPhotoTaken(cam).catch(showError));
    return el('section', { class: 'card attach-card', id: 'gPdf' }, [
      el('h2', {}, [el('span', { text: '指令書（PDF）' }), el('span', { class: 'badge-sub', text: '任意' })]),
      input, cam,
      el('div', { id: 'attachEmpty' }, [
        el('p', { class: 'note', text: '撮影した指令書はPDFになり、Excel出力のときに一緒に出力されます。写真はカメラロールに残りません。' }),
        el('button', { type: 'button', class: 'btn btn-primary btn-block', text: '📷 指令書を撮影', onclick: () => cam.click() }),
        el('button', { type: 'button', class: 'btn btn-secondary btn-block', text: '📄 保存済みのPDFを選ぶ', onclick: () => input.click() }),
      ]),
      el('div', { id: 'attachFilled', hidden: true }, [
        el('div', { class: 'attach-info' }, [
          el('span', { class: 'attach-icon', text: '📄' }),
          el('span', { class: 'attach-text' }, [
            el('span', { class: 'attach-name', id: 'attachName' }),
            el('span', { class: 'attach-meta', id: 'attachMeta' }),
          ]),
        ]),
        el('div', { class: 'mini-btns' }, [
          el('a', { class: 'btn-mini', id: 'attachView', target: '_blank', rel: 'noopener', text: '表示' }),
          el('button', { type: 'button', class: 'btn-mini', id: 'attachAddPage', text: '📷 ページを追加', onclick: () => cam.click() }),
          el('button', { type: 'button', class: 'btn-mini', id: 'attachReplace', text: '差し替え', onclick: () => input.click() }),
          el('button', { type: 'button', class: 'btn-mini btn-mini-ghost', text: '削除', onclick: () => removeAttach().catch(showError) }),
        ]),
      ]),
    ]);
  }

  async function onPhotoTaken(cam) {
    const f = cam.files && cam.files[0];
    cam.value = '';
    if (!f) return;
    toast('PDFを作成中…');
    const page = await PdfMaker.processPhoto(f);
    const pages = (attach && attach.pages ? attach.pages : []).concat([{ data: page.data.buffer.slice(0), width: page.width, height: page.height }]);
    const pdf = PdfMaker.makePdf(pages.map(p => ({ data: new Uint8Array(p.data), width: p.width, height: p.height })));
    attach = { name: '指令書（撮影）.pdf', type: 'application/pdf', size: pdf.length, addedAt: new Date().toISOString(), data: pdf.buffer, pages };
    await filePut(report.id, attach);
    report.attachName = attach.name;
    await repPut(clone(report));
    changed();
    await kvSet('current', report); // 添付はすぐ保存する
    renderAttach();
    toast(pages.length + 'ページ目を追加しました');
  }

  function fmtSize(n) {
    return n >= 1024 * 1024 ? (n / 1024 / 1024).toFixed(1) + 'MB' : Math.max(1, Math.round(n / 1024)) + 'KB';
  }

  function renderAttach() {
    if (attachUrl) { URL.revokeObjectURL(attachUrl); attachUrl = null; }
    $('#attachEmpty').hidden = !!attach;
    $('#attachFilled').hidden = !attach;
    if (!attach) return;
    $('#attachName').textContent = attach.name;
    const pagesText = attach.pages ? attach.pages.length + 'ページ・' : '';
    $('#attachMeta').textContent = pagesText + fmtSize(attach.size) + '・Excel出力時に一緒に出力';
    $('#attachAddPage').hidden = !attach.pages;
    $('#attachReplace').hidden = !!attach.pages;
    attachUrl = URL.createObjectURL(new Blob([attach.data], { type: 'application/pdf' }));
    $('#attachView').href = attachUrl;
  }

  async function loadAttach() {
    attach = report.attachName ? (await fileGet(report.id)) || null : null;
    if (!attach && report.attachName) report.attachName = '';
    renderAttach();
  }

  async function onPdfChosen(input) {
    const f = input.files && input.files[0];
    input.value = '';
    if (!f) return;
    const isPdf = f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
    if (!isPdf) { toast('PDFファイルを選んでください'); return; }
    if (f.size > MAX_PDF) { toast('ファイルが大きすぎます（30MBまで）'); return; }
    const data = await f.arrayBuffer();
    attach = { name: f.name, type: 'application/pdf', size: f.size, addedAt: new Date().toISOString(), data };
    await filePut(report.id, attach);
    report.attachName = f.name;
    await repPut(clone(report));
    changed();
    await kvSet('current', report); // 添付はすぐ保存する
    renderAttach();
    toast('指令書PDFを添付しました');
  }

  async function removeAttach() {
    if (!(await confirmBox('添付を削除', '添付した指令書PDF（撮影したページを含む）をこの報告書から削除します。', '削除'))) return;
    await fileDel(report.id);
    attach = null;
    report.attachName = '';
    changed();
    await kvSet('current', report);
    await repPut(clone(report));
    renderAttach();
    toast('添付を削除しました');
  }

  function bindUi() {
    $('#btnMenu').addEventListener('click', () => $('#dlgMenu').showModal());
    $('#btnSave').addEventListener('click', () => saveDraft().catch(showError));
    $('#btnExport').addEventListener('click', () => doExport().catch(showError));
    $('#btnShare').addEventListener('click', share);
    $('#btnSettingsSave').addEventListener('click', () => saveSettings().catch(showError));
    document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => b.closest('dialog').close()));
    $('#dlgMenu').addEventListener('click', async e => {
      const act = e.target.dataset && e.target.dataset.act;
      if (!act) return;
      $('#dlgMenu').close();
      try {
        if (act === 'new') {
          if (!isBlank(report)) {
            const ok = await confirmBox('新規作成', '入力中の内容は「保存した報告書」に残したうえで、新しい報告書を開きます。', '新規作成');
            if (!ok) return;
            await stashCurrent();
          }
          await loadReport(newReport());
          toast('新しい報告書を作成しました');
        } else if (act === 'history') await openHistory();
        else if (act === 'settings') openSettings();
        else if (act === 'wipe') await wipeAll();
      } catch (err) { showError(err); }
    });
    // ダイアログ外タップで閉じる（確認ダイアログ以外）
    document.querySelectorAll('dialog.sheet').forEach(d => {
      if (d.id === 'dlgConfirm') return;
      d.addEventListener('click', e => { if (e.target === d) d.close(); });
    });
    // アプリを閉じる・切り替える前に保存
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden' && report) { clearTimeout(saveTimer); kvSet('current', report); }
    });
  }

  /* ---------------- 起動 ---------------- */
  async function init() {
    const saved = await kvGet('settings');
    settings = Object.assign(clone(CFG.defaults), saved || {});
    if (!saved) await kvSet('settings', settings);
    // 既に使っている端末には、追加された定型文を先頭に足す（自分で消した後は再追加しない）
    const pv = (saved && saved.phrasesVersion) || 1;
    if (saved && pv < CFG.defaults.phrasesVersion) {
      const add = [];
      Object.keys(CFG.phraseUpdates || {}).map(Number).sort((a, b) => a - b).forEach(v => {
        if (v > pv) CFG.phraseUpdates[v].forEach(p => { if (!settings.phrases.includes(p) && !add.includes(p)) add.push(p); });
      });
      settings.phrases = add.concat(settings.phrases);
      Object.keys(CFG.phraseReplacements || {}).map(Number).sort((a, b) => a - b).forEach(v => {
        if (v <= pv) return;
        const rep = CFG.phraseReplacements[v];
        settings.phrases = settings.phrases.map(p => (p in rep ? rep[p] : p))
          .filter((p, i, arr) => arr.indexOf(p) === i);
      });
      if (CFG.phraseCircleToSpace && pv < CFG.phraseCircleToSpace) {
        settings.phrases = settings.phrases.map(p => p.replace(/[○〇◯]/g, '\u3000'))
          .filter((p, i, arr) => arr.indexOf(p) === i);
      }
      settings.phrasesVersion = CFG.defaults.phrasesVersion;
      await kvSet('settings', settings);
    }
    buildForm();
    bindUi();
    $('#appVersion').textContent = 'アプリの版：' + CFG.appVersion;
    const cur = await kvGet('current');
    await loadReport(cur || newReport());
    // ストレージの永続化を要求（自動削除されにくくする）
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
      // 新しい版が届いたら自動で読み込み直す（初回インストール時は除く）
      const hadController = !!navigator.serviceWorker.controller;
      let reloading = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!hadController || reloading) return;
        reloading = true;
        kvSet('current', report).finally(() => location.reload());
      });
      navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
        // アプリに戻ってきたときにも更新を確認
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') reg.update().catch(() => {});
        });
      }).catch(() => {});
    }
  }

  init().catch(showError);
})();
