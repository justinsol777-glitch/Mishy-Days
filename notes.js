// Mishy Days - voice notes and simple to-do lists
(function (root) {
  'use strict';

  const STORE_KEY = 'mishyDays.notes.v1';

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  function titleCase(name) {
    const s = String(name || '').trim();
    if (!s) return 'List';
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  function emptyStore() {
    return { notes: [], lists: [] };
  }

  function normalizeItem(item) {
    const src = item && typeof item === 'object' ? item : { text: item };
    return {
      id: src.id || uid(),
      text: String(src.text || '').trim() || 'Item',
      done: Boolean(src.done)
    };
  }

  function normalizeNote(note) {
    const src = note && typeof note === 'object' ? note : { text: note };
    return {
      id: src.id || uid(),
      text: String(src.text || '').trim(),
      created: src.created || Date.now()
    };
  }

  function normalizeList(list) {
    const src = list && typeof list === 'object' ? list : {};
    const items = Array.isArray(src.items) ? src.items.map(normalizeItem).filter((it) => it.text) : [];
    return {
      id: src.id || uid(),
      name: titleCase(String(src.name || 'List').trim() || 'List'),
      items: items,
      created: src.created || Date.now()
    };
  }

  function parseStore(raw) {
    try {
      const data = typeof raw === 'string' ? JSON.parse(raw || '{}') : (raw || {});
      if (Array.isArray(data)) {
        return { notes: data.map(normalizeNote).filter((n) => n.text), lists: [] };
      }
      return {
        notes: (Array.isArray(data.notes) ? data.notes : []).map(normalizeNote).filter((n) => n.text),
        lists: (Array.isArray(data.lists) ? data.lists : []).map(normalizeList)
      };
    } catch (e) {
      return emptyStore();
    }
  }

  function serializeStore(store) {
    const clean = parseStore(store);
    return JSON.stringify({ version: 1, notes: clean.notes, lists: clean.lists });
  }

  function loadFromLocalStorage(storage) {
    try {
      const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
      if (!store) return emptyStore();
      return parseStore(store.getItem(STORE_KEY) || '');
    } catch (e) {
      return emptyStore();
    }
  }

  function saveToLocalStorage(data, storage) {
    try {
      const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
      if (!store) return false;
      store.setItem(STORE_KEY, serializeStore(data));
      return true;
    } catch (e) {
      return false;
    }
  }

  function addNote(store, text) {
    const next = parseStore(store);
    const note = normalizeNote({ text: text, created: Date.now() });
    if (!note.text) return next;
    next.notes.unshift(note);
    return next;
  }

  function removeNote(store, id) {
    const next = parseStore(store);
    next.notes = next.notes.filter((n) => n.id !== id);
    return next;
  }

  function findList(store, name) {
    const q = String(name || '').trim().toLowerCase();
    const lists = parseStore(store).lists;
    if (!q) return lists[0] || null;
    return lists.find((l) => l.name.toLowerCase() === q)
      || lists.find((l) => l.name.toLowerCase().indexOf(q) >= 0 || q.indexOf(l.name.toLowerCase()) >= 0)
      || null;
  }

  function ensureList(store, name) {
    const next = parseStore(store);
    const wanted = String(name || 'To-do').trim() || 'To-do';
    let list = findList(next, wanted);
    if (!list) {
      list = normalizeList({ name: wanted, items: [] });
      next.lists.unshift(list);
    }
    return { store: next, list: next.lists.find((l) => l.id === list.id) };
  }

  function addListItem(store, listName, text) {
    const ensured = ensureList(store, listName || 'To-do');
    const item = normalizeItem({ text: text });
    if (String(text || '').trim()) ensured.list.items.push(item);
    return ensured.store;
  }

  function toggleItem(store, listId, itemId, done) {
    const next = parseStore(store);
    const list = next.lists.find((l) => l.id === listId);
    if (!list) return next;
    const item = list.items.find((it) => it.id === itemId);
    if (!item) return next;
    item.done = done == null ? !item.done : Boolean(done);
    return next;
  }

  function matchItems(store, query) {
    const q = String(query || '').trim().toLowerCase();
    const hits = [];
    parseStore(store).lists.forEach((list) => {
      list.items.forEach((item) => {
        const t = item.text.toLowerCase();
        if (!q || t === q || t.indexOf(q) >= 0 || q.indexOf(t) >= 0) {
          hits.push({ list: list, item: item });
        }
      });
    });
    return hits;
  }

  function tickByVoice(store, query) {
    const hits = matchItems(store, query).filter((h) => !h.item.done);
    if (hits.length === 1) {
      return { store: toggleItem(store, hits[0].list.id, hits[0].item.id, true), matches: hits, item: hits[0].item };
    }
    return { store: parseStore(store), matches: hits, item: null };
  }

  function spokenNotes(store) {
    const data = parseStore(store);
    if (!data.notes.length && !data.lists.length) return 'You have no notes yet.';
    const parts = [];
    if (data.notes.length) {
      parts.push('Your notes. ' + data.notes.map((n) => n.text).join('. ') + '.');
    }
    data.lists.forEach((list) => {
      const open = list.items.filter((it) => !it.done).map((it) => it.text);
      const done = list.items.filter((it) => it.done).map((it) => it.text);
      let line = list.name + '. ';
      line += open.length ? ('Still to do: ' + open.join(', ') + '. ') : 'Nothing left to do. ';
      if (done.length) line += 'Already done: ' + done.join(', ') + '.';
      parts.push(line);
    });
    return parts.join(' ');
  }

  const api = {
    STORE_KEY, uid, emptyStore, parseStore, serializeStore, loadFromLocalStorage, saveToLocalStorage,
    addNote, removeNote, findList, ensureList, addListItem, toggleItem, matchItems, tickByVoice, spokenNotes,
    normalizeNote, normalizeList, normalizeItem
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.MishyNotes = api;
})(typeof window !== 'undefined' ? window : globalThis);
