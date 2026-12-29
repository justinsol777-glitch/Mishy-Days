'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const Commands = require('../commands.js');
const Sheets = require('../spreadsheet.js');

const NOW = new Date(2026, 11, 20, 9, 0, 0);

describe('spoken yes and no', () => {
  it('accepts English and Afrikaans answers', () => {
    assert.equal(Commands.parseYesNo('yes'), 'yes');
    assert.equal(Commands.parseYesNo('Yes please'), 'yes');
    assert.equal(Commands.parseYesNo('ja'), 'yes');
    assert.equal(Commands.parseYesNo('no'), 'no');
    assert.equal(Commands.parseYesNo('nee'), 'no');
    assert.equal(Commands.parseYesNo('tomorrow golf'), null);
  });
});

describe('plan change commands', () => {
  it('parses move, rename, cancel, and skip in English', () => {
    const move = Commands.parsePlanCommand('move the dentist to Friday', NOW);
    assert.equal(move.type, 'move');
    assert.equal(move.query, 'dentist');
    assert.equal(move.date, '2026-12-25');
    const cancel = Commands.parsePlanCommand('cancel golf', NOW);
    assert.equal(cancel.type, 'cancel');
    assert.equal(cancel.query, 'golf');
    const rename = Commands.parsePlanCommand('rename golf to golf with Justin', NOW);
    assert.equal(rename.type, 'rename');
    assert.equal(rename.title, 'golf with Justin');
    assert.equal(Commands.parsePlanCommand('skip golf', NOW).type, 'skip');
  });

  it('parses Afrikaans plan changes', () => {
    const move = Commands.parsePlanCommand('skuif die tandarts na Vrydag', NOW);
    assert.equal(move.type, 'move');
    assert.equal(move.query, 'tandarts');
    assert.equal(move.date, '2026-12-25');
    assert.equal(Commands.parsePlanCommand('kanselleer gholf', NOW).query, 'gholf');
  });

  it('matches one or more events by spoken title', () => {
    const events = [
      { id: '1', title: 'Dentist', date: '2026-12-22' },
      { id: '2', title: 'Boxing Day golf', date: '2026-12-26' },
      { id: '3', title: 'Golf with Justin', date: '2026-12-27' }
    ];
    assert.equal(Commands.matchEvents(events, 'dentist')[0].id, '1');
    assert.equal(Commands.matchEvents(events, 'golf').length, 2);
    assert.equal(Commands.parseChoice('the second one', 2), 1);
  });
});

describe('spreadsheet voice commands', () => {
  it('turns “milk, 25 rand” into an item and amount row', () => {
    const cmd = Commands.parseSheetCommand('milk, 25 rand');
    assert.equal(cmd.type, 'addRow');
    assert.equal(cmd.item, 'Milk');
    assert.equal(cmd.amount, '25');
    assert.equal(cmd.kind, 'money');
    const sheet = Sheets.createFromTemplate('blank').sheets[0];
    sheet.rows[0] = ['Item', 'Amount', '', ''];
    const placed = Commands.applySheetRow(Sheets, sheet, cmd.item, cmd.amount, cmd.kind);
    assert.equal(sheet.rows[placed.row][0], 'Milk');
    assert.equal(sheet.rows[placed.row][1], '25');
  });

  it('puts money in Notes as R25 on a shopping list, and quantities in Qty', () => {
    const shop = Sheets.createFromTemplate('shopping').sheets[0];
    const money = Commands.parseSheetCommand('milk, 25 rand');
    const placed = Commands.applySheetRow(Sheets, shop, money.item, money.amount, money.kind);
    assert.equal(shop.rows[placed.row][0], 'Milk');
    assert.equal(shop.rows[placed.row][1], '');
    assert.equal(shop.rows[placed.row][2], 'R25');
    const qty = Commands.parseSheetCommand('2 eggs');
    assert.equal(qty.kind, 'qty');
    assert.equal(qty.item, 'Eggs');
    const qtyPlaced = Commands.applySheetRow(Sheets, shop, qty.item, qty.amount, qty.kind);
    assert.equal(shop.rows[qtyPlaced.row][0], 'Eggs');
    assert.equal(shop.rows[qtyPlaced.row][1], '2');
    assert.equal(Commands.parseSheetCommand('R25 bread').kind, 'money');
    assert.equal(Commands.parseSheetCommand('hello mishy').value, 'Hello mishy');
  });

  it('recognises create, rename, read row, read totals, and cell fill', () => {
    assert.equal(Commands.parseSheetCommand('create a sheet called Groceries').name, 'Groceries');
    assert.equal(Commands.parseSheetCommand('rename this sheet to Budget').name, 'Budget');
    assert.equal(Commands.parseSheetCommand('read this row').type, 'readRow');
    assert.equal(Commands.parseSheetCommand('read the totals').type, 'readTotals');
    assert.equal(Commands.parseSheetCommand('hello Mishy').type, 'fillCell');
    assert.equal(Commands.parseSheetCommand('nuwe blad Winkel').type, 'create');
    assert.equal(Commands.parseSheetCommand('lees die totale').type, 'readTotals');
  });
});

describe('notes voice commands', () => {
  it('parses notes, list items, ticks, and read-aloud', () => {
    assert.equal(Commands.parseNoteCommand('Note: water the plants').type, 'note');
    const item = Commands.parseNoteCommand('Add milk to the shopping list');
    assert.equal(item.type, 'listItem');
    assert.equal(item.text, 'milk');
    assert.match(item.list, /shopping/i);
    assert.equal(Commands.parseNoteCommand('tick milk').query, 'milk');
    assert.equal(Commands.parseNoteCommand('read my notes').type, 'read');
    assert.equal(Commands.parseNoteCommand('voeg melk by die inkopielys').type, 'listItem');
  });
});
