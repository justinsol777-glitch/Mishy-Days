// Mishy Days - local backup pack, validation, and reminder timing
(function (root) {
  'use strict';

  const APP = 'Mishy Days';
  const VERSION = 1;
  const REMIND_KEY = 'mishyDays.backupRemind.v1';
  const LAST_KEY = 'mishyDays.lastBackup.v1';
  const REMIND_AFTER_MS = 14 * 24 * 60 * 60 * 1000;

  function isObject(v) {
    return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
  }

  function packBackup(data) {
    data = data || {};
    return {
      app: APP,
      version: VERSION,
      exported: new Date().toISOString(),
      events: Array.isArray(data.events) ? data.events : [],
      sheets: data.sheets && typeof data.sheets === 'object' ? data.sheets : { version: 1, workbooks: [] },
      notes: data.notes && typeof data.notes === 'object' ? data.notes : { notes: [], lists: [] },
      settings: isObject(data.settings) ? data.settings : {}
    };
  }

  function validateBackup(raw) {
    let data = raw;
    if (typeof raw === 'string') {
      try { data = JSON.parse(raw); } catch (e) {
        return { ok: false, error: 'That file is not a Mishy Days backup.' };
      }
    }
    if (!isObject(data)) return { ok: false, error: 'That file is not a Mishy Days backup.' };
    if (data.app && data.app !== APP) return { ok: false, error: 'That file is not a Mishy Days backup.' };
    if (data.version != null && Number(data.version) > VERSION) {
      return { ok: false, error: 'This backup is from a newer Mishy Days. Please update the app first.' };
    }
    if (data.events != null && !Array.isArray(data.events)) {
      return { ok: false, error: 'The events in that backup could not be read.' };
    }
    const events = Array.isArray(data.events) ? data.events.filter((ev) => ev && typeof ev === 'object' && ev.date) : [];
    let sheets = data.sheets;
    if (sheets == null) sheets = { version: 1, workbooks: [] };
    if (Array.isArray(sheets)) sheets = { version: 1, workbooks: sheets };
    if (!isObject(sheets) || (sheets.workbooks != null && !Array.isArray(sheets.workbooks))) {
      return { ok: false, error: 'The spreadsheets in that backup could not be read.' };
    }
    let notes = data.notes;
    if (notes == null) notes = { notes: [], lists: [] };
    if (Array.isArray(notes)) notes = { notes: notes, lists: [] };
    if (!isObject(notes)) return { ok: false, error: 'The notes in that backup could not be read.' };
    const settings = isObject(data.settings) ? data.settings : {};
    return {
      ok: true,
      backup: packBackup({
        events: events,
        sheets: { version: 1, workbooks: sheets.workbooks || [] },
        notes: { notes: Array.isArray(notes.notes) ? notes.notes : [], lists: Array.isArray(notes.lists) ? notes.lists : [] },
        settings: settings
      })
    };
  }

  function fileName(date) {
    const d = date || new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return 'Mishy-Days-backup-' + d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + '.json';
  }

  function hasUserData(data) {
    data = data || {};
    const events = Array.isArray(data.events) ? data.events.length : 0;
    const books = data.sheets && Array.isArray(data.sheets.workbooks) ? data.sheets.workbooks.length
      : (Array.isArray(data.sheets) ? data.sheets.length : 0);
    const notes = data.notes && Array.isArray(data.notes.notes) ? data.notes.notes.length : 0;
    const lists = data.notes && Array.isArray(data.notes.lists) ? data.notes.lists.length : 0;
    return events + books + notes + lists > 0;
  }

  function shouldRemind(opts) {
    opts = opts || {};
    if (!opts.hasData) return false;
    const now = opts.now || Date.now();
    const lastBackup = opts.lastBackup || 0;
    const dismissed = opts.dismissedAt || 0;
    if (lastBackup && now - lastBackup < REMIND_AFTER_MS) return false;
    if (dismissed && now - dismissed < REMIND_AFTER_MS) return false;
    if (!lastBackup && opts.createdAt && now - opts.createdAt < 2 * 24 * 60 * 60 * 1000) return false;
    return true;
  }

  function canShareFiles(nav, file) {
    try {
      if (!nav || typeof nav.share !== 'function' || typeof nav.canShare !== 'function') return false;
      if (file) return nav.canShare({ files: [file] });
      return true;
    } catch (e) {
      return false;
    }
  }

  const api = {
    APP, VERSION, REMIND_KEY, LAST_KEY, REMIND_AFTER_MS,
    packBackup, validateBackup, fileName, hasUserData, shouldRemind, canShareFiles
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.MishyBackup = api;
})(typeof window !== 'undefined' ? window : globalThis);
