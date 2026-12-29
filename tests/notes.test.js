'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const Notes = require('../notes.js');

describe('notes and lists store', () => {
  it('adds notes, list items, and ticks one item by voice', () => {
    let store = Notes.emptyStore();
    store = Notes.addNote(store, 'Water the plants');
    store = Notes.addListItem(store, 'Shopping', 'Milk');
    store = Notes.addListItem(store, 'Shopping', 'Bread');
    assert.equal(store.notes[0].text, 'Water the plants');
    assert.equal(store.lists[0].items.length, 2);
    const ticked = Notes.tickByVoice(store, 'milk');
    assert.equal(ticked.item.text, 'Milk');
    assert.equal(ticked.store.lists[0].items.find((it) => it.text === 'Milk').done, true);
    assert.match(Notes.spokenNotes(ticked.store), /Water the plants/);
    assert.match(Notes.spokenNotes(ticked.store), /Bread/);
  });

  it('round-trips through localStorage-compatible storage', () => {
    const memory = {
      data: {},
      getItem(k) { return this.data[k] || null; },
      setItem(k, v) { this.data[k] = String(v); }
    };
    const store = Notes.addListItem(Notes.addNote(Notes.emptyStore(), 'Hello'), 'To-do', 'Call Justin');
    assert.equal(Notes.saveToLocalStorage(store, memory), true);
    const loaded = Notes.loadFromLocalStorage(memory);
    assert.equal(loaded.notes[0].text, 'Hello');
    assert.equal(loaded.lists[0].items[0].text, 'Call Justin');
  });
});
