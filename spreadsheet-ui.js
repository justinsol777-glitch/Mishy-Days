// Mishy Days - Spreadsheets section UI
(() => {
  'use strict';
  const S = window.MishySheets;
  const $ = (id) => document.getElementById(id);
  if (!S || !$('sheetsSection')) return;

  let workbooks = S.loadFromLocalStorage();
  let currentId = workbooks[0] ? workbooks[0].id : null;
  let selected = { r: 0, c: 0 };
  let toastTimer;

  function toast(msg) {
    if (window.MishyApp && typeof window.MishyApp.toast === 'function') {
      window.MishyApp.toast(msg);
      return;
    }
    const t = $('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.add('hidden'), 3200);
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function current() {
    return workbooks.find((wb) => wb.id === currentId) || null;
  }

  function persist() {
    const ok = S.saveToLocalStorage(workbooks);
    if (!ok) toast('Could not save the spreadsheet on this device.');
  }

  function downloadBlob(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  function renderList() {
    const list = $('sheetList');
    if (!workbooks.length) {
      list.innerHTML = '<p class="sheet-empty">No saved spreadsheets yet. Start from a template or import a file.</p>';
      return;
    }
    list.innerHTML = workbooks.map((wb) => (
      '<button type="button" class="sheet-chip' + (wb.id === currentId ? ' active' : '') + '" data-open="' + esc(wb.id) + '">' +
        esc(wb.name) +
      '</button>'
    )).join('');
  }

  function renderTemplates() {
    const t = S.templates();
    $('sheetTemplates').innerHTML = Object.keys(t).map((id) => (
      '<button type="button" class="template-btn" data-template="' + id + '">' +
        '<strong>' + esc(t[id].name) + '</strong>' +
        '<span>' + templateHint(id) + '</span>' +
      '</button>'
    )).join('');
  }

  function templateHint(id) {
    if (id === 'budget') return 'Planned, spent, and left';
    if (id === 'shopping') return 'Items, qty, and notes';
    if (id === 'meals') return 'Breakfast, lunch, dinner';
    return 'Start with empty cells';
  }

  function renderEditor() {
    const wb = current();
    const editor = $('sheetEditor');
    if (!wb) {
      editor.classList.add('hidden');
      return;
    }
    editor.classList.remove('hidden');
    $('sheetNameLabel').textContent = wb.name;
    const sheet = S.activeSheet(wb);
    $('sheetTabs').innerHTML = wb.sheets.map((s, i) => (
      '<button type="button" class="sheet-tab' + (i === wb.activeSheet ? ' active' : '') + '" data-sheet="' + i + '">' + esc(s.name) + '</button>'
    )).join('');
    $('totalsToggle').setAttribute('aria-checked', sheet.showTotals ? 'true' : 'false');

    const sizeRows = sheet.rows.length;
    const sizeCols = sheet.rows[0] ? sheet.rows[0].length : 0;
    let html = '<table class="grid"><thead><tr><th class="corner"></th>';
    for (let c = 0; c < sizeCols; c++) html += '<th>' + S.colLetter(c) + '</th>';
    html += '</tr></thead><tbody>';
    for (let r = 0; r < sizeRows; r++) {
      html += '<tr><th>' + (r + 1) + '</th>';
      for (let c = 0; c < sizeCols; c++) {
        const raw = sheet.rows[r][c];
        const shown = S.displayValue(sheet, r, c);
        const sel = selected.r === r && selected.c === c ? ' selected' : '';
        html += '<td><button type="button" class="cell' + sel + (S.isFormula(raw) ? ' formula' : '') + '" data-r="' + r + '" data-c="' + c + '">' + esc(shown) + '</button></td>';
      }
      html += '</tr>';
    }
    if (sheet.showTotals) {
      const totals = S.columnTotals(sheet);
      html += '<tr class="totals"><th>Σ</th>';
      totals.forEach((val) => { html += '<td class="total-cell">' + esc(val) + '</td>'; });
      html += '</tr>';
    }
    html += '</tbody></table>';
    $('sheetGrid').innerHTML = html;
    $('cellAddress').textContent = S.addressOf(selected.r, selected.c);
    const raw = (sheet.rows[selected.r] && sheet.rows[selected.r][selected.c]) || '';
    if (document.activeElement !== $('cellInput')) $('cellInput').value = raw;
  }

  function renderAll() {
    renderList();
    renderEditor();
  }

  function openWorkbook(id) {
    currentId = id;
    selected = { r: 0, c: 0 };
    renderAll();
    $('sheetEditor').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function addFromTemplate(id) {
    const wb = S.createFromTemplate(id);
    workbooks.unshift(wb);
    persist();
    openWorkbook(wb.id);
    toast(wb.name + ' is ready');
  }

  function commitCell() {
    const wb = current();
    if (!wb) return;
    const sheet = S.activeSheet(wb);
    S.setCell(sheet, selected.r, selected.c, $('cellInput').value);
    S.touch(wb);
    persist();
    renderEditor();
  }

  $('sheetTemplates').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-template]');
    if (btn) addFromTemplate(btn.dataset.template);
  });

  $('sheetList').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-open]');
    if (btn) openWorkbook(btn.dataset.open);
  });

  $('sheetTabs').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-sheet]');
    const wb = current();
    if (!btn || !wb) return;
    wb.activeSheet = Number(btn.dataset.sheet) || 0;
    selected = { r: 0, c: 0 };
    persist();
    renderEditor();
  });

  $('sheetGrid').addEventListener('click', (e) => {
    const btn = e.target.closest('.cell');
    if (!btn) return;
    selected = { r: Number(btn.dataset.r), c: Number(btn.dataset.c) };
    const wb = current();
    const sheet = wb ? S.activeSheet(wb) : null;
    $('cellInput').value = sheet ? (sheet.rows[selected.r][selected.c] || '') : '';
    renderEditor();
    $('cellInput').focus();
  });

  $('cellForm').addEventListener('submit', (e) => {
    e.preventDefault();
    commitCell();
  });
  $('cellInput').addEventListener('change', commitCell);
  $('cellInput').addEventListener('blur', commitCell);

  $('addRowBtn').addEventListener('click', () => {
    const wb = current(); if (!wb) return;
    S.addRow(S.activeSheet(wb)); S.touch(wb); persist(); renderEditor();
  });
  $('addColBtn').addEventListener('click', () => {
    const wb = current(); if (!wb) return;
    S.addCol(S.activeSheet(wb)); S.touch(wb); persist(); renderEditor();
  });
  $('delRowBtn').addEventListener('click', () => {
    const wb = current(); if (!wb) return;
    S.removeRow(S.activeSheet(wb), selected.r);
    selected.r = Math.min(selected.r, S.activeSheet(wb).rows.length - 1);
    S.touch(wb); persist(); renderEditor();
  });
  $('delColBtn').addEventListener('click', () => {
    const wb = current(); if (!wb) return;
    const sheet = S.activeSheet(wb);
    S.removeCol(sheet, selected.c);
    selected.c = Math.min(selected.c, sheet.rows[0].length - 1);
    S.touch(wb); persist(); renderEditor();
  });
  $('totalsToggle').addEventListener('click', () => {
    const wb = current(); if (!wb) return;
    const sheet = S.activeSheet(wb);
    sheet.showTotals = !sheet.showTotals;
    S.touch(wb); persist(); renderEditor();
  });

  $('renameSheetBtn').addEventListener('click', () => {
    const wb = current(); if (!wb) return;
    $('renameInput').value = wb.name;
    $('renameModal').classList.remove('hidden');
    $('renameInput').focus();
  });
  $('renameSave').addEventListener('click', () => {
    const wb = current(); if (!wb) return;
    const name = $('renameInput').value.trim();
    if (name) { wb.name = name; S.touch(wb); persist(); renderAll(); }
    $('renameModal').classList.add('hidden');
  });
  $('renameCancel').addEventListener('click', () => $('renameModal').classList.add('hidden'));
  $('renameModal').addEventListener('click', (e) => { if (e.target === $('renameModal')) $('renameModal').classList.add('hidden'); });

  $('deleteSheetBtn').addEventListener('click', () => {
    const wb = current(); if (!wb) return;
    if (!confirm('Delete “' + wb.name + '”?')) return;
    workbooks = workbooks.filter((x) => x.id !== wb.id);
    currentId = workbooks[0] ? workbooks[0].id : null;
    persist();
    renderAll();
    toast('Spreadsheet deleted');
  });

  $('importSheetBtn').addEventListener('click', () => $('sheetFile').click());
  $('sheetFile').addEventListener('change', async () => {
    const file = $('sheetFile').files && $('sheetFile').files[0];
    $('sheetFile').value = '';
    if (!file) return;
    const name = file.name.replace(/\.(xlsx|xls|csv)$/i, '') || 'Imported spreadsheet';
    try {
      if (/\.csv$/i.test(file.name) || file.type === 'text/csv') {
        const text = await file.text();
        const wb = S.workbookFromCSV(text, name);
        workbooks.unshift(wb); persist(); openWorkbook(wb.id); toast('Imported ' + file.name);
        return;
      }
      if (!window.XLSX) { toast('The Excel reader did not load. Try a CSV file.'); return; }
      const buf = await file.arrayBuffer();
      const wb = S.workbookFromArrayBuffer(window.XLSX, buf, name);
      workbooks.unshift(wb); persist(); openWorkbook(wb.id); toast('Imported ' + file.name);
    } catch (err) {
      toast('Could not read that file. Try .xlsx, .xls, or .csv.');
    }
  });

  $('exportXlsxBtn').addEventListener('click', () => {
    const wb = current(); if (!wb) return;
    if (!window.XLSX) { toast('The Excel writer did not load.'); return; }
    const arr = S.xlsxArrayFromWorkbook(window.XLSX, wb);
    downloadBlob(new Blob([arr], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), S.fileName(wb.name, 'xlsx'));
    toast('Downloading Excel file…');
  });
  $('exportCsvBtn').addEventListener('click', () => {
    const wb = current(); if (!wb) return;
    const csv = S.toCSV(S.activeSheet(wb), true);
    downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), S.fileName(wb.name, 'csv'));
    toast('Downloading CSV…');
  });

  renderTemplates();
  renderAll();

  window.MishySheetUI = {
    get workbooks() { return workbooks; },
    openWorkbook,
    addFromTemplate,
    renderAll
  };
})();
