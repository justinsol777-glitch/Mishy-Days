'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  templates, createFromTemplate, createWorkbook, addRow, addCol, removeRow, removeCol,
  setCell, displayValue, columnTotals, parseCSV, toCSV, workbookFromCSV,
  workbookFromArrayBuffer, xlsxArrayFromWorkbook, serializeStore, parseStore,
  loadFromLocalStorage, saveToLocalStorage, fileName, colLetter, addressOf
} = require('../spreadsheet.js');
const XLSX = require('../vendor/xlsx.full.min.js');

describe('spreadsheet templates and grid edits', () => {
  it('ships Monthly Budget, Shopping List, Weekly Meal Plan, and Blank Sheet', () => {
    const t = templates();
    assert.equal(t.budget.name, 'Monthly Budget');
    assert.equal(t.shopping.name, 'Shopping List');
    assert.equal(t.meals.name, 'Weekly Meal Plan');
    assert.equal(t.blank.name, 'Blank Sheet');
    const budget = createFromTemplate('budget');
    assert.equal(budget.sheets[0].rows[0][0], 'Category');
    assert.equal(displayValue(budget.sheets[0], 1, 3), '0');
    assert.equal(displayValue(budget.sheets[0], 6, 1), '14400');
  });

  it('adds and removes rows and columns without dropping below one cell', () => {
    const sheet = createFromTemplate('blank').sheets[0];
    const startRows = sheet.rows.length;
    const startCols = sheet.rows[0].length;
    addRow(sheet);
    addCol(sheet);
    assert.equal(sheet.rows.length, startRows + 1);
    assert.equal(sheet.rows[0].length, startCols + 1);
    setCell(sheet, 0, 0, 'Hello');
    removeRow(sheet, 0);
    removeCol(sheet, 0);
    assert.equal(sheet.rows.length, startRows);
    assert.equal(sheet.rows[0].length, startCols);
    const tiny = createWorkbook('Tiny', [{ name: 'A', rows: [['only']] }]).sheets[0];
    removeRow(tiny);
    removeCol(tiny);
    assert.equal(tiny.rows.length, 1);
    assert.equal(tiny.rows[0].length, 1);
  });

  it('evaluates SUM formulas and optional column totals', () => {
    const sheet = createFromTemplate('budget').sheets[0];
    assert.equal(displayValue(sheet, 6, 2), '8500');
    sheet.showTotals = true;
    const totals = columnTotals(sheet);
    assert.equal(totals[1], '14400');
    assert.equal(colLetter(0), 'A');
    assert.equal(addressOf(1, 2), 'C2');
  });
});

describe('CSV and Excel import/export', () => {
  it('round-trips CSV with quotes and commas', () => {
    const csv = 'Item,Notes\r\n"Milk, full cream","Buy 2"\r\nBread,\r\n';
    const rows = parseCSV(csv);
    assert.equal(rows[1][0], 'Milk, full cream');
    assert.equal(rows[1][1], 'Buy 2');
    const wb = workbookFromCSV(csv, 'Groceries');
    const out = toCSV(wb.sheets[0], false);
    assert.match(out, /"Milk, full cream"/);
    const again = parseCSV(out);
    assert.equal(again[1][0], 'Milk, full cream');
  });

  it('writes a real xlsx workbook and reads it back, including formulas', () => {
    const wb = createFromTemplate('budget');
    wb.sheets.push({ name: 'Notes', rows: [['Hello', 'Mishy']], showTotals: false });
    const bytes = xlsxArrayFromWorkbook(XLSX, wb);
    assert.ok(bytes.byteLength > 100);
    const back = workbookFromArrayBuffer(XLSX, bytes, 'Budget copy');
    assert.equal(back.sheets.length, 2);
    assert.equal(back.sheets[0].name, 'Budget');
    assert.equal(back.sheets[1].rows[0][1], 'Mishy');
    assert.equal(back.sheets[0].rows[1][3], '=B2-C2');
    assert.equal(displayValue(back.sheets[0], 6, 1), '14400');
  });

  it('imports a legacy .xls workbook', () => {
    const src = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(src, XLSX.utils.aoa_to_sheet([['Name', 'Qty'], ['Apples', 3]]), 'Fruit');
    const xls = XLSX.write(src, { type: 'array', bookType: 'xls' });
    const back = workbookFromArrayBuffer(XLSX, xls, 'Fruit');
    assert.equal(back.sheets[0].name, 'Fruit');
    assert.equal(back.sheets[0].rows[1][0], 'Apples');
    assert.equal(back.sheets[0].rows[1][1], '3');
  });
});

describe('spreadsheet local store', () => {
  it('saves and loads workbooks from localStorage-compatible storage', () => {
    const memory = {
      data: {},
      getItem(k) { return this.data[k] || null; },
      setItem(k, v) { this.data[k] = String(v); }
    };
    const wb = createFromTemplate('shopping');
    wb.name = 'Weekend shop';
    assert.equal(saveToLocalStorage([wb], memory), true);
    const loaded = loadFromLocalStorage(memory);
    assert.equal(loaded.length, 1);
    assert.equal(loaded[0].name, 'Weekend shop');
    assert.equal(loaded[0].sheets[0].rows[1][0], 'Milk');
    const parsed = parseStore(serializeStore(loaded));
    assert.equal(parsed[0].id, loaded[0].id);
    assert.equal(fileName('Monthly Budget', 'xlsx'), 'Monthly-Budget.xlsx');
  });
});
