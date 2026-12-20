// Mishy Days - spreadsheet store, templates, formulas, CSV, and Excel conversion
(function (root) {
  'use strict';

  const STORE_KEY = 'mishyDays.sheets.v1';
  const MAX_ROWS = 200;
  const MAX_COLS = 40;

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  function colLetter(index) {
    let n = index + 1;
    let s = '';
    while (n > 0) {
      const rem = (n - 1) % 26;
      s = String.fromCharCode(65 + rem) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  }

  function colIndex(letters) {
    const s = String(letters || '').toUpperCase();
    let n = 0;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      if (c < 65 || c > 90) return -1;
      n = n * 26 + (c - 64);
    }
    return n - 1;
  }

  function parseAddress(addr) {
    const m = String(addr || '').trim().toUpperCase().match(/^([A-Z]+)(\d+)$/);
    if (!m) return null;
    const c = colIndex(m[1]);
    const r = Number(m[2]) - 1;
    if (c < 0 || r < 0) return null;
    return { r, c, a1: m[1] + m[2] };
  }

  function addressOf(r, c) {
    return colLetter(c) + String(r + 1);
  }

  function cloneGrid(rows) {
    return (rows || []).map((row) => row.slice());
  }

  function gridSize(rows) {
    const r = rows.length;
    const c = rows.reduce((m, row) => Math.max(m, row.length), 0);
    return { rows: r, cols: c };
  }

  function normalizeGrid(rows, minRows, minCols) {
    const src = Array.isArray(rows) && rows.length ? rows : [['']];
    const size = gridSize(src);
    const R = Math.min(MAX_ROWS, Math.max(minRows || 1, size.rows, 1));
    const C = Math.min(MAX_COLS, Math.max(minCols || 1, size.cols, 1));
    const out = [];
    for (let r = 0; r < R; r++) {
      const row = [];
      for (let c = 0; c < C; c++) {
        const v = src[r] && src[r][c] != null ? src[r][c] : '';
        row.push(String(v));
      }
      out.push(row);
    }
    return out;
  }

  function emptySheet(name, rows, cols) {
    return {
      name: name || 'Sheet1',
      rows: normalizeGrid([], rows || 8, cols || 4),
      showTotals: false
    };
  }

  function makeSheet(name, data, showTotals) {
    return {
      name: name || 'Sheet1',
      rows: normalizeGrid(data, data.length, (data[0] || []).length),
      showTotals: Boolean(showTotals)
    };
  }

  function templates() {
    return {
      budget: {
        id: 'budget',
        name: 'Monthly Budget',
        sheets: [makeSheet('Budget', [
          ['Category', 'Planned', 'Spent', 'Left'],
          ['Rent', '8500', '8500', '=B2-C2'],
          ['Groceries', '3500', '0', '=B3-C3'],
          ['Transport', '1200', '0', '=B4-C4'],
          ['Airtime & data', '400', '0', '=B5-C5'],
          ['Fun', '800', '0', '=B6-C6'],
          ['Total', '=SUM(B2:B6)', '=SUM(C2:C6)', '=SUM(D2:D6)']
        ], false)]
      },
      shopping: {
        id: 'shopping',
        name: 'Shopping List',
        sheets: [makeSheet('Shopping', [
          ['Item', 'Qty', 'Notes', 'Got it'],
          ['Milk', '2', '', ''],
          ['Bread', '1', '', ''],
          ['Eggs', '1 dozen', '', ''],
          ['Fruit', '', 'Bananas and apples', ''],
          ['Chicken', '1', '', '']
        ])]
      },
      meals: {
        id: 'meals',
        name: 'Weekly Meal Plan',
        sheets: [makeSheet('Meals', [
          ['Day', 'Breakfast', 'Lunch', 'Dinner'],
          ['Monday', 'Oats', 'Leftovers', 'Chicken and veg'],
          ['Tuesday', 'Toast', 'Sandwich', 'Pasta'],
          ['Wednesday', 'Yoghurt', 'Soup', 'Fish and rice'],
          ['Thursday', 'Eggs', 'Salad', 'Stir fry'],
          ['Friday', 'Cereal', 'Wrap', 'Pizza night'],
          ['Saturday', 'Pancakes', 'Braai sides', 'Braai'],
          ['Sunday', 'Brunch', 'Roast', 'Light supper']
        ])]
      },
      blank: {
        id: 'blank',
        name: 'Blank Sheet',
        sheets: [emptySheet('Sheet1', 8, 4)]
      }
    };
  }

  function createFromTemplate(templateId) {
    const all = templates();
    const t = all[templateId] || all.blank;
    return {
      id: uid(),
      name: t.name,
      activeSheet: 0,
      sheets: t.sheets.map((s) => ({
        name: s.name,
        rows: cloneGrid(s.rows),
        showTotals: Boolean(s.showTotals)
      })),
      updated: Date.now()
    };
  }

  function createWorkbook(name, sheets) {
    const list = (sheets && sheets.length ? sheets : [emptySheet('Sheet1', 8, 4)]).map((s, i) => ({
      name: s.name || ('Sheet' + (i + 1)),
      rows: normalizeGrid(s.rows, 1, 1),
      showTotals: Boolean(s.showTotals)
    }));
    return {
      id: uid(),
      name: name || 'Untitled spreadsheet',
      activeSheet: 0,
      sheets: list,
      updated: Date.now()
    };
  }

  function cloneWorkbook(wb) {
    return JSON.parse(JSON.stringify(wb));
  }

  function activeSheet(wb) {
    if (!wb || !wb.sheets || !wb.sheets.length) return emptySheet();
    const i = Math.max(0, Math.min(wb.activeSheet || 0, wb.sheets.length - 1));
    return wb.sheets[i];
  }

  function touch(wb) {
    wb.updated = Date.now();
    return wb;
  }

  function setCell(sheet, r, c, value) {
    ensureSize(sheet, r + 1, c + 1);
    sheet.rows[r][c] = value == null ? '' : String(value);
    return sheet;
  }

  function ensureSize(sheet, rows, cols) {
    const R = Math.min(MAX_ROWS, Math.max(sheet.rows.length, rows));
    const C = Math.min(MAX_COLS, Math.max(gridSize(sheet.rows).cols, cols));
    sheet.rows = normalizeGrid(sheet.rows, R, C);
    return sheet;
  }

  function addRow(sheet, at) {
    const cols = gridSize(sheet.rows).cols;
    const row = Array.from({ length: cols }, () => '');
    const idx = at == null ? sheet.rows.length : Math.max(0, Math.min(at, sheet.rows.length));
    if (sheet.rows.length >= MAX_ROWS) return sheet;
    sheet.rows.splice(idx, 0, row);
    return sheet;
  }

  function addCol(sheet, at) {
    const cols = gridSize(sheet.rows).cols;
    if (cols >= MAX_COLS) return sheet;
    const idx = at == null ? cols : Math.max(0, Math.min(at, cols));
    sheet.rows.forEach((row) => row.splice(idx, 0, ''));
    return sheet;
  }

  function removeRow(sheet, at) {
    if (sheet.rows.length <= 1) {
      sheet.rows = [sheet.rows[0].map(() => '')];
      return sheet;
    }
    const idx = at == null ? sheet.rows.length - 1 : at;
    if (idx >= 0 && idx < sheet.rows.length) sheet.rows.splice(idx, 1);
    return sheet;
  }

  function removeCol(sheet, at) {
    const cols = gridSize(sheet.rows).cols;
    if (cols <= 1) {
      sheet.rows.forEach((row) => { row[0] = ''; });
      return sheet;
    }
    const idx = at == null ? cols - 1 : at;
    sheet.rows.forEach((row) => {
      if (idx >= 0 && idx < row.length) row.splice(idx, 1);
    });
    return sheet;
  }

  function parseNumber(value) {
    if (typeof value === 'number' && isFinite(value)) return value;
    const s = String(value == null ? '' : value).trim();
    if (!s) return null;
    const cleaned = s.replace(/^[R$€£]\s?/, '').replace(/,/g, '').replace(/\s/g, '');
    if (!/^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(cleaned)) return null;
    const n = Number(cleaned);
    return isFinite(n) ? n : null;
  }

  function isFormula(value) {
    return String(value || '').trim().charAt(0) === '=';
  }

  function tokenize(expr) {
    const s = String(expr || '');
    const tokens = [];
    let i = 0;
    while (i < s.length) {
      const ch = s[i];
      if (/\s/.test(ch)) { i++; continue; }
      if ('+-*/(),:'.includes(ch)) { tokens.push({ type: ch }); i++; continue; }
      if (/[0-9.]/.test(ch)) {
        let j = i + 1;
        while (j < s.length && /[0-9.]/.test(s[j])) j++;
        tokens.push({ type: 'num', value: Number(s.slice(i, j)) });
        i = j;
        continue;
      }
      if (/[A-Za-z]/.test(ch)) {
        let j = i + 1;
        while (j < s.length && /[A-Za-z0-9]/.test(s[j])) j++;
        const word = s.slice(i, j);
        if (/^[A-Za-z]+[0-9]+$/.test(word)) tokens.push({ type: 'cell', value: word.toUpperCase() });
        else tokens.push({ type: 'name', value: word.toUpperCase() });
        i = j;
        continue;
      }
      throw new Error('bad token');
    }
    return tokens;
  }

  function evaluateFormula(formula, sheet, seen) {
    const src = String(formula || '').trim().replace(/^=/, '');
    const tokens = tokenize(src);
    let p = 0;

    function peek() { return tokens[p]; }
    function eat(type) {
      const t = tokens[p];
      if (!t || (type && t.type !== type)) throw new Error('parse');
      p++;
      return t;
    }

    function parseExpr() {
      let v = parseTerm();
      while (peek() && (peek().type === '+' || peek().type === '-')) {
        const op = eat().type;
        const r = parseTerm();
        v = op === '+' ? v + r : v - r;
      }
      return v;
    }

    function parseTerm() {
      let v = parseFactor();
      while (peek() && (peek().type === '*' || peek().type === '/')) {
        const op = eat().type;
        const r = parseFactor();
        if (op === '/') {
          if (r === 0) throw new Error('div0');
          v = v / r;
        } else v = v * r;
      }
      return v;
    }

    function cellNumber(addr) {
      const pos = parseAddress(addr);
      if (!pos) throw new Error('ref');
      const raw = (sheet.rows[pos.r] && sheet.rows[pos.r][pos.c]) || '';
      const key = pos.r + ':' + pos.c;
      if (seen.has(key)) throw new Error('cycle');
      if (isFormula(raw)) {
        seen.add(key);
        const n = evaluateFormula(raw, sheet, seen);
        seen.delete(key);
        return n;
      }
      const n = parseNumber(raw);
      return n == null ? 0 : n;
    }

    function rangeValues(a, b) {
      const A = parseAddress(a);
      const B = parseAddress(b);
      if (!A || !B) throw new Error('range');
      const r1 = Math.min(A.r, B.r), r2 = Math.max(A.r, B.r);
      const c1 = Math.min(A.c, B.c), c2 = Math.max(A.c, B.c);
      const vals = [];
      for (let r = r1; r <= r2; r++) {
        for (let c = c1; c <= c2; c++) {
          const raw = (sheet.rows[r] && sheet.rows[r][c]) || '';
          if (isFormula(raw) || parseNumber(raw) != null) vals.push(cellNumber(addressOf(r, c)));
        }
      }
      return vals;
    }

    function parseFactor() {
      const t = peek();
      if (!t) throw new Error('eof');
      if (t.type === '+') { eat(); return parseFactor(); }
      if (t.type === '-') { eat(); return -parseFactor(); }
      if (t.type === 'num') { eat(); return t.value; }
      if (t.type === 'cell') { eat(); return cellNumber(t.value); }
      if (t.type === '(') {
        eat('(');
        const v = parseExpr();
        eat(')');
        return v;
      }
      if (t.type === 'name') {
        const name = eat().value;
        eat('(');
        const args = [];
        if (peek() && peek().type === 'cell' && tokens[p + 1] && tokens[p + 1].type === ':') {
          const a = eat('cell').value;
          eat(':');
          const b = eat('cell').value;
          args.push.apply(args, rangeValues(a, b));
        } else {
          while (peek() && peek().type !== ')') {
            args.push(parseExpr());
            if (peek() && peek().type === ',') eat(',');
          }
        }
        eat(')');
        if (name === 'SUM') return args.reduce((s, n) => s + n, 0);
        if (name === 'AVERAGE' || name === 'AVG') return args.length ? args.reduce((s, n) => s + n, 0) / args.length : 0;
        if (name === 'MIN') return args.length ? Math.min.apply(null, args) : 0;
        if (name === 'MAX') return args.length ? Math.max.apply(null, args) : 0;
        if (name === 'COUNT') return args.length;
        throw new Error('fn');
      }
      throw new Error('factor');
    }

    const value = parseExpr();
    if (p !== tokens.length) throw new Error('extra');
    if (!isFinite(value)) throw new Error('nan');
    return value;
  }

  function formatNumber(n) {
    if (!isFinite(n)) return '';
    const rounded = Math.round(n * 1000) / 1000;
    return String(rounded);
  }

  function displayValue(sheet, r, c) {
    const raw = (sheet.rows[r] && sheet.rows[r][c]) || '';
    if (!isFormula(raw)) return raw;
    try {
      return formatNumber(evaluateFormula(raw, sheet, new Set([r + ':' + c])));
    } catch (e) {
      if (e && e.message === 'cycle') return '#CYCLE';
      if (e && e.message === 'div0') return '#DIV/0';
      return '#ERR';
    }
  }

  function computedGrid(sheet) {
    return sheet.rows.map((row, r) => row.map((_, c) => displayValue(sheet, r, c)));
  }

  function columnTotals(sheet) {
    const size = gridSize(sheet.rows);
    const totals = [];
    const lastLabel = String((sheet.rows[size.rows - 1] && sheet.rows[size.rows - 1][0]) || '').trim().toLowerCase();
    const skipLast = lastLabel === 'total' || lastLabel === 'totals';
    for (let c = 0; c < size.cols; c++) {
      let sum = 0;
      let any = false;
      for (let r = 1; r < size.rows; r++) {
        if (skipLast && r === size.rows - 1) continue;
        const shown = displayValue(sheet, r, c);
        const n = parseNumber(shown);
        if (n != null) { sum += n; any = true; }
      }
      totals.push(any ? formatNumber(sum) : '');
    }
    return totals;
  }

  function parseCSV(text) {
    const src = String(text || '').replace(/^\uFEFF/, '');
    const rows = [];
    let row = [];
    let cur = '';
    let i = 0;
    let quoted = false;
    while (i < src.length) {
      const ch = src[i];
      if (quoted) {
        if (ch === '"') {
          if (src[i + 1] === '"') { cur += '"'; i += 2; continue; }
          quoted = false; i++; continue;
        }
        cur += ch; i++; continue;
      }
      if (ch === '"') { quoted = true; i++; continue; }
      if (ch === ',') { row.push(cur); cur = ''; i++; continue; }
      if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && src[i + 1] === '\n') i++;
        row.push(cur); rows.push(row); row = []; cur = ''; i++; continue;
      }
      cur += ch; i++;
    }
    if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
    if (!rows.length) rows.push(['']);
    return normalizeGrid(rows, rows.length, Math.max.apply(null, rows.map((r) => r.length)));
  }

  function csvEscape(value) {
    const s = String(value == null ? '' : value);
    if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function toCSV(sheet, useComputed) {
    const grid = useComputed ? computedGrid(sheet) : sheet.rows;
    const lines = grid.map((row) => row.map(csvEscape).join(','));
    if (sheet.showTotals) lines.push(columnTotals(sheet).map(csvEscape).join(','));
    return lines.join('\r\n') + '\r\n';
  }

  function workbookFromCSV(text, name) {
    return createWorkbook(name || 'Imported CSV', [{ name: 'Sheet1', rows: parseCSV(text), showTotals: false }]);
  }

  function sheetFromWorksheet(XLSX, ws) {
    if (!ws || !ws['!ref']) return emptySheet('Sheet1', 8, 4);
    const range = XLSX.utils.decode_range(ws['!ref']);
    const rows = [];
    for (let r = range.s.r; r <= range.e.r; r++) {
      const row = [];
      for (let c = range.s.c; c <= range.e.c; c++) {
        const cell = ws[XLSX.utils.encode_cell({ r, c })];
        if (!cell) { row.push(''); continue; }
        if (cell.f) row.push('=' + String(cell.f).replace(/^=/, ''));
        else if (cell.w != null) row.push(String(cell.w));
        else if (cell.v != null) row.push(String(cell.v));
        else row.push('');
      }
      rows.push(row);
    }
    return { name: 'Sheet1', rows: normalizeGrid(rows, 1, 1), showTotals: false };
  }

  function workbookFromArrayBuffer(XLSX, buffer, name) {
    const wb = XLSX.read(buffer, { type: 'array', cellFormula: true, cellDates: true });
    const sheets = (wb.SheetNames || []).map((sheetName) => {
      const sheet = sheetFromWorksheet(XLSX, wb.Sheets[sheetName]);
      sheet.name = sheetName;
      return sheet;
    });
    return createWorkbook(name || 'Imported spreadsheet', sheets.length ? sheets : [emptySheet()]);
  }

  function worksheetFromSheet(XLSX, sheet) {
    const ws = {};
    const size = gridSize(sheet.rows);
    for (let r = 0; r < size.rows; r++) {
      for (let c = 0; c < size.cols; c++) {
        const raw = sheet.rows[r][c];
        if (raw == null || raw === '') continue;
        const addr = XLSX.utils.encode_cell({ r, c });
        if (isFormula(raw)) {
          let computed = displayValue(sheet, r, c);
          const n = parseNumber(computed);
          ws[addr] = n != null && computed.charAt(0) !== '#'
            ? { t: 'n', v: n, f: String(raw).replace(/^=/, '') }
            : { t: 's', v: computed, f: String(raw).replace(/^=/, '') };
        } else {
          const n = parseNumber(raw);
          if (n != null && String(raw).trim() === String(n)) ws[addr] = { t: 'n', v: n };
          else ws[addr] = { t: 's', v: String(raw) };
        }
      }
    }
    let endR = Math.max(0, size.rows - 1);
    if (sheet.showTotals) {
      const totals = columnTotals(sheet);
      endR = size.rows;
      totals.forEach((val, c) => {
        if (!val) return;
        ws[XLSX.utils.encode_cell({ r: size.rows, c })] = { t: 'n', v: Number(val) };
      });
    }
    ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: endR, c: Math.max(0, size.cols - 1) } });
    return ws;
  }

  function xlsxArrayFromWorkbook(XLSX, workbook) {
    const wb = XLSX.utils.book_new();
    (workbook.sheets || []).forEach((sheet, i) => {
      XLSX.utils.book_append_sheet(wb, worksheetFromSheet(XLSX, sheet), (sheet.name || ('Sheet' + (i + 1))).slice(0, 31));
    });
    return XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
  }

  function fileName(name, ext) {
    const base = String(name || 'Mishy-Days').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').slice(0, 40) || 'Mishy-Days';
    return base + '.' + ext;
  }

  function serializeStore(workbooks) {
    return JSON.stringify({ version: 1, workbooks: workbooks || [] });
  }

  function parseStore(raw) {
    try {
      const data = typeof raw === 'string' ? JSON.parse(raw || '{}') : (raw || {});
      const list = Array.isArray(data) ? data : (data.workbooks || []);
      return list.filter((wb) => wb && Array.isArray(wb.sheets)).map((wb) => ({
        id: wb.id || uid(),
        name: wb.name || 'Untitled spreadsheet',
        activeSheet: wb.activeSheet || 0,
        sheets: wb.sheets.map((s, i) => ({
          name: s.name || ('Sheet' + (i + 1)),
          rows: normalizeGrid(s.rows, 1, 1),
          showTotals: Boolean(s.showTotals)
        })),
        updated: wb.updated || Date.now()
      }));
    } catch (e) {
      return [];
    }
  }

  function loadFromLocalStorage(storage) {
    try {
      const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
      if (!store) return [];
      return parseStore(store.getItem(STORE_KEY) || '');
    } catch (e) {
      return [];
    }
  }

  function saveToLocalStorage(workbooks, storage) {
    try {
      const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
      if (!store) return false;
      store.setItem(STORE_KEY, serializeStore(workbooks));
      return true;
    } catch (e) {
      return false;
    }
  }

  const api = {
    STORE_KEY, MAX_ROWS, MAX_COLS,
    uid, colLetter, colIndex, parseAddress, addressOf,
    normalizeGrid, emptySheet, templates, createFromTemplate, createWorkbook, cloneWorkbook,
    activeSheet, touch, setCell, ensureSize, addRow, addCol, removeRow, removeCol,
    parseNumber, isFormula, evaluateFormula, displayValue, computedGrid, columnTotals,
    parseCSV, toCSV, workbookFromCSV,
    sheetFromWorksheet, workbookFromArrayBuffer, worksheetFromSheet, xlsxArrayFromWorkbook,
    fileName, serializeStore, parseStore, loadFromLocalStorage, saveToLocalStorage
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.MishySheets = api;
})(typeof window !== 'undefined' ? window : globalThis);
