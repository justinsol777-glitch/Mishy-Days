// Mishy Days - notes and lists UI
(() => {
  'use strict';
  const N = window.MishyNotes;
  const $ = (id) => document.getElementById(id);
  if (!N || !$('notesSection')) return;

  let store = N.loadFromLocalStorage();

  function toast(msg) {
    if (window.MishyApp && typeof window.MishyApp.toast === 'function') window.MishyApp.toast(msg);
  }
  function speak(text) {
    if (window.MishyApp && typeof window.MishyApp.speak === 'function') window.MishyApp.speak(text);
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function persist() {
    if (!N.saveToLocalStorage(store)) toast('Could not save notes on this device.');
  }

  function renderAll() {
    const notesEl = $('notesList');
    if (!store.notes.length) notesEl.innerHTML = '<p class="sheet-empty">No notes yet. Tap the microphone and say one.</p>';
    else {
      notesEl.innerHTML = store.notes.map((note) => (
        '<article class="note-card" data-note="' + esc(note.id) + '"><p>' + esc(note.text) + '</p>' +
        '<button type="button" class="btn compact" data-read-note="' + esc(note.id) + '">Read aloud</button> ' +
        '<button type="button" class="btn compact danger-text" data-del-note="' + esc(note.id) + '">Remove</button></article>'
      )).join('');
    }
    const listsEl = $('todoLists');
    if (!store.lists.length) listsEl.innerHTML = '<p class="sheet-empty">No lists yet. Say “Add milk to the shopping list”.</p>';
    else {
      listsEl.innerHTML = store.lists.map((list) => {
        const items = list.items.map((item) => (
          '<button type="button" class="todo-item' + (item.done ? ' done' : '') + '" data-list="' + esc(list.id) + '" data-item="' + esc(item.id) + '">' +
            '<span class="tick" aria-hidden="true"></span><span>' + esc(item.text) + '</span></button>'
        )).join('') || '<p class="sheet-empty">This list is empty.</p>';
        return '<article class="list-card"><h3>' + esc(list.name) + '</h3>' + items + '</article>';
      }).join('');
    }
  }

  function handleNotesSpeech(text) {
    const C = window.MishyCommands;
    if (!C) return;
    const cmd = C.parseNoteCommand(text);
    if (cmd.type === 'read') { speak(N.spokenNotes(store)); return; }
    if (cmd.type === 'tick') {
      const result = N.tickByVoice(store, cmd.query);
      if (result.item) {
        store = result.store; persist(); renderAll();
        speak('Ticked ' + result.item.text + '.');
      } else if (result.matches.length > 1) {
        toast('More than one item matches. Tap the one you want.');
        speak('More than one item matches. Please tap the one you want.');
      } else {
        toast('I could not find that item.');
      }
      return;
    }
    if (cmd.type === 'newList') {
      store = N.ensureList(store, cmd.name).store;
      persist(); renderAll();
      speak(cmd.name + ' list is ready.');
      return;
    }
    if (cmd.type === 'listItem') {
      store = N.addListItem(store, cmd.list || 'To-do', cmd.text);
      persist(); renderAll();
      speak('Added ' + cmd.text + '.');
      return;
    }
    store = N.addNote(store, cmd.text || text);
    persist(); renderAll();
    speak('Note saved.');
  }

  $('notesList').addEventListener('click', (e) => {
    const read = e.target.closest('[data-read-note]');
    if (read) {
      const note = store.notes.find((n) => n.id === read.dataset.readNote);
      if (note) speak(note.text);
      return;
    }
    const del = e.target.closest('[data-del-note]');
    if (del) {
      store = N.removeNote(store, del.dataset.delNote);
      persist(); renderAll();
    }
  });
  $('todoLists').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-item]');
    if (!btn) return;
    store = N.toggleItem(store, btn.dataset.list, btn.dataset.item);
    persist(); renderAll();
  });
  $('readNotesBtn').addEventListener('click', () => speak(N.spokenNotes(store)));
  $('newListBtn').addEventListener('click', () => {
    $('listNameInput').value = '';
    $('listModal').classList.remove('hidden');
    $('listNameInput').focus();
  });
  $('listSave').addEventListener('click', () => {
    const name = $('listNameInput').value.trim() || 'To-do';
    store = N.ensureList(store, name).store;
    persist(); renderAll();
    $('listModal').classList.add('hidden');
  });
  $('listCancel').addEventListener('click', () => $('listModal').classList.add('hidden'));

  const notesVoiceNote = (msg) => {
    const n = $('notesVoiceNote');
    n.textContent = msg || '';
    n.classList.toggle('hidden', !msg);
  };
  const voiceEnv = window.MishyVoice ? MishyVoice.readEnvironment(window) : { hasSpeechRecognition: false };
  const voiceLimited = window.MishyVoice ? MishyVoice.shouldOfferImmediateFallback(voiceEnv) : true;
  function setNotesListening(on, transcribing) {
    $('notesMicBtn').classList.toggle('listening', on);
    $('notesMicBtn').classList.toggle('busy', Boolean(transcribing));
    if (transcribing) $('notesMicLabel').textContent = 'Writing it down…';
    else $('notesMicLabel').textContent = on ? 'Listening… speak now' : (voiceLimited ? 'Tap to type' : 'Tap to talk');
    $('notesStopBtn').classList.toggle('hidden', !on);
  }
  const notesCapture = (window.MishyApp && MishyApp.micOptions) ? MishyApp.micOptions() : {
    SpeechRecognition: voiceEnv.SpeechRecognition || window.SpeechRecognition || window.webkitSpeechRecognition || null,
    getUserMedia: voiceEnv.getUserMedia || null,
    MediaRecorder: voiceEnv.MediaRecorder || window.MediaRecorder || null,
    transcribeBlob: window.MishyTranscribe ? function (blob, lang, onProgress) { return MishyTranscribe.transcribeBlob(blob, lang, onProgress); } : null,
    env: voiceEnv
  };
  const notesVoice = window.MishyVoice ? MishyVoice.createController(Object.assign(notesCapture, {
    placeholder: 'For example: “Add milk to the shopping list”',
    getLang: () => (document.getElementById('langSel') && document.getElementById('langSel').value) || 'en-ZA',
    onState: (state) => setNotesListening(state.listening, state.transcribing),
    onTranscript: (info) => {
      $('notesTranscript').textContent = info.text;
      $('notesTranscript').classList.toggle('interim', Boolean(info.interim));
    },
    onFinal: (text) => { if (text) handleNotesSpeech(text); },
    onNote: (msg) => notesVoiceNote(msg || ''),
    onNeedKeyboard: () => { try { $('notesTypeInput').focus(); } catch (e) {} }
  })) : null;
  if (window.MishyApp && MishyApp.registerVoice) MishyApp.registerVoice(notesVoice);

  function onNotesMic() {
    if (notesVoice && notesVoice.getState().listening) { notesVoice.stop(); return; }
    if (window.MishyApp && MishyApp.stopListening) MishyApp.stopListening();
    if ('speechSynthesis' in window) { try { speechSynthesis.cancel(); } catch (e) {} }
    if (!notesVoice) {
      notesVoiceNote(window.MishyVoice ? MishyVoice.keyboardHint(voiceEnv) : 'Please type below, or use the keyboard microphone.');
      try { $('notesTypeInput').focus(); } catch (e) {}
      return;
    }
    notesVoice.handleTap();
  }
  $('notesMicBtn').addEventListener('click', onNotesMic);
  $('notesMicLabel').addEventListener('click', onNotesMic);
  $('notesStopBtn').addEventListener('click', () => { if (notesVoice) notesVoice.stop(); });
  $('notesTypeForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = $('notesTypeInput').value.trim();
    if (!v) { toast('Type something first, or tap the microphone.'); return; }
    handleNotesSpeech(v);
    $('notesTypeInput').value = '';
  });
  if (voiceLimited) {
    setNotesListening(false);
    notesVoiceNote(MishyVoice.keyboardHint(voiceEnv));
  }

  function reload() {
    store = N.loadFromLocalStorage();
    renderAll();
  }

  renderAll();
  window.MishyNotesUI = { renderAll, reload, handleNotesSpeech, get store() { return store; } };
})();
