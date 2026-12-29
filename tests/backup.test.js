'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const Backup = require('../backup.js');

describe('backup pack and restore validation', () => {
  it('packs events, sheets, notes, and settings', () => {
    const packed = Backup.packBackup({
      events: [{ id: '1', title: 'Golf', date: '2026-12-26' }],
      sheets: { version: 1, workbooks: [{ id: 's', name: 'Budget', sheets: [] }] },
      notes: { notes: [{ text: 'Hi' }], lists: [] },
      settings: { lang: 'af-ZA', spokenReplies: true }
    });
    assert.equal(packed.app, 'Mishy Days');
    assert.equal(packed.events[0].title, 'Golf');
    assert.equal(Backup.fileName(new Date(2026, 11, 29)), 'Mishy-Days-backup-2026-12-29.json');
  });

  it('rejects junk files and accepts older backups that only had events', () => {
    assert.equal(Backup.validateBackup('not json').ok, false);
    assert.equal(Backup.validateBackup({ app: 'Other', events: [] }).ok, false);
    const old = Backup.validateBackup({ events: [{ id: 'a', title: 'Hair', date: '2026-12-21' }] });
    assert.equal(old.ok, true);
    assert.equal(old.backup.events.length, 1);
    assert.equal(old.backup.sheets.workbooks.length, 0);
  });

  it('reminds gently only when there is data and enough time has passed', () => {
    const now = Date.now();
    assert.equal(Backup.shouldRemind({ hasData: false, now }), false);
    assert.equal(Backup.shouldRemind({ hasData: true, createdAt: now, now }), false);
    assert.equal(Backup.shouldRemind({
      hasData: true,
      createdAt: now - 3 * 24 * 60 * 60 * 1000,
      now
    }), true);
    assert.equal(Backup.shouldRemind({
      hasData: true,
      lastBackup: now - 2 * 24 * 60 * 60 * 1000,
      createdAt: now - 20 * 24 * 60 * 60 * 1000,
      now
    }), false);
  });
});
