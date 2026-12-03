/*
 * 様式（第3号様式 出動報告書）とフォーム項目の対応表。
 * セル番地を変える場合はこのファイルだけを直せば反映されます。
 */
'use strict';

window.REPORT_CONFIG = {
  appVersion: 'v12',
  sheetPath: 'xl/worksheets/sheet1.xml',
  drawingPath: 'xl/drawings/drawing1.xml',

  // 日時欄（令和 年 月 日 時 分）
  dateCells: {
    kakuchi:  { y: 'Z46', mo: 'AG46', d: 'AN46', h: 'AU46', mi: 'BB46' },
    shirei:   { y: 'Z54', mo: 'AG54', d: 'AN54', h: 'AU54', mi: 'BB54' },
    shutsudo: { y: 'Z62', mo: 'AG62', d: 'AN62', h: 'AU62', mi: 'BB62' },
  },
  kishoCells: { h: 'CC62', mi: 'CL62' },

  textCells: {
    place: 'U38',
    kakuchiType: 'CB46',
    shireiType: 'CB54',
    situation: 'G125',
    remarks: 'G151',
    repDept: 'AD165',
    repTitle: 'BD165',
    repName: 'BX165',
  },

  // 出動隊（最大4隊）: 列ごとの書き込み先
  unitColumns: ['T', 'AO', 'BJ', 'CD'],
  unitRows: { car: 69, chief: 77, engineer: 85, m1: 93, m2: 101, m3: 109 },
  unitCountCells: ['X119', 'AS119', 'BM119', 'CG119'],

  // 様式に残っていた不要な値（空欄にする）
  clearCells: ['BD121'],

  /*
   * 楕円（○囲み）の位置。数値は「列番号・行番号」（0始まり、小数は1マス内の位置）。
   * 位置がずれる場合はここを調整してください（1 = 1マス分）。
   */
  ovals: {
    area: {
      name: 'Oval 130',
      positions: {
        '管内': { c1: 13.625, r1: 23.364, c2: 23.375, r2: 29.727 },
        '応援': { c1: 13.625, r1: 29.364, c2: 23.375, r2: 35.727 },
      },
    },
    // 「その他」の楕円（Oval 153）は常にそのまま。選んだ種別には、これを複製した楕円を追加する。
    kind: {
      cloneFrom: 'Oval 153',
      positions: {
        '警戒': { c1: 27.7, r1: 25.727, c2: 34.7, r2: 30.97 },
        '誤報': { c1: 35.1, r1: 25.727, c2: 42.1, r2: 30.97 },
        '誤認': { c1: 42.1, r1: 25.727, c2: 49.1, r2: 30.97 },
        '虚報': { c1: 49.3, r1: 25.727, c2: 56.3, r2: 30.97 },
      },
    },
  },

  // 出動種別の選択肢。「支援消防活動」以外を選ぶと、様式の「支援消防活動」（BH33）の文字を消す。
  kindOptions: ['警戒', '誤報', '誤認', '虚報', '支援消防活動'],
  supportKind: '支援消防活動',
  supportCell: 'BH33',

  // 選択肢・定型文の初期値（アプリの「設定」で変更できます）
  phraseUpdates: {
    2: ['上記場所で、', '　救急　と同時出動する。', '現場を引き揚げ帰署する。'],
  },
  // 既に使っている端末で書き換える定型文（版ごと）
  phraseReplacements: {
    3: { '○救急○と同時出動する。': '　救急　と同時出動する。' },
  },
  // 既に使っている端末で、定型文の○を全角スペースに置き換える版
  phraseCircleToSpace: 4,

  defaults: {
    phrasesVersion: 4,
    kakuchiTypes: ['119番（固定電話）', '119番（携帯電話）', '119番（IP電話）', '加入電話', '駆け付け', '警察通報', '自動通報', 'その他'],
    shireiTypes: ['救急（高度急病）', '救急（高度交通）', '救急（高度自損）', '救急（高度一般）', '救急（交通）', '救急（急病）'],
    cars: [],
    staff: [],
    phrases: [
      '上記場所で、　歳　性の呼吸が無いと家族が119番通報し、',
      '　救急　と同時出動する。',
      '現場を引き揚げ帰署する。',
      '現場到着時、火災兆候無し。',
      '現場を警察官に引き継ぎ、引き揚げる。',
      '異常が無い事を確認し、引き揚げる。',
    ],
    repDept: '',
    repTitle: '',
    repName: '',
  },
};
