// Mishy Days - app logic
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const KEY = 'mishyDays.events.v1';
  const LANG_KEY = 'mishyDays.lang';
  const MONTHS = ['Jan.','Feb.','Mar.','Apr.','May','June','July','Aug.','Sept.','Oct.','Nov.','Dec.'];
  const MONTHS_FULL = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  const DAYS = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];

  let events = load();
  let draft = null;
  let editingId = null;
  let weekOffset = 0;

  function load(){ try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) { return []; } }
  function save(){ try { localStorage.setItem(KEY, JSON.stringify(events)); } catch (e) {} }
  function uid(){ return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function pad(n){ return String(n).padStart(2, '0'); }
  function ymd(d){ return d.getFullYear() + '-' + pad(d.getMonth()+1) + '-' + pad(d.getDate()); }
  function parseYmd(s){ const [y,m,d] = s.split('-').map(Number); return new Date(y, m-1, d); }
  function addDays(d, n){ return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
  function todayDate(){ const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); }
  function esc(s){ return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

  function fmtTime(t){
    if (!t) return '';
    let [h, m] = t.split(':').map(Number);
    const ap = h >= 12 ? 'pm' : 'am';
    let hh = h % 12; if (hh === 0) hh = 12;
    return hh + (m ? ':' + pad(m) : '') + ap;
  }
  function fmtWhen(ev){
    const d = parseYmd(ev.date);
    const ds = DAYS[d.getDay()] + ', ' + d.getDate() + ' ' + MONTHS_FULL[d.getMonth()];
    return ev.allDay ? ds + ' · All day' : ds + ' · ' + fmtTime(ev.start) + (ev.end ? ' – ' + fmtTime(ev.end) : '');
  }
  function reminderLabel(r){
    r = +r;
    if (r < 0) return 'No reminder';
    if (r === 0) return 'Reminder at the time';
    if (r < 60) return 'Reminder ' + r + ' min before';
    if (r === 60) return 'Reminder 1 hour before';
    if (r === 1440) return 'Reminder 1 day before';
    return 'Reminder ' + r + ' min before';
  }
  let toastTimer;
  function toast(msg){ const t = $('toast'); t.textContent = msg; t.classList.remove('hidden'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.add('hidden'), 3200); }

  // ---------- Header ----------
  function renderHeader(){
    const n = new Date();
    $('todayDate').innerHTML = DAYS[n.getDay()] + ',<br>' + MONTHS[n.getMonth()] + ' ' + n.getDate();
    const h = n.getHours();
    $('greeting').textContent = (h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening') + ', Mishy';
  }

  // ---------- Event cards ----------
  function sortEvents(a, b){
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
    return (a.start || '').localeCompare(b.start || '');
  }
  function eventCard(ev, showDate){
    const meta = [];
    if (showDate) { const d = parseYmd(ev.date); meta.push(DAYS[d.getDay()] + ' ' + d.getDate() + ' ' + MONTHS_FULL[d.getMonth()]); }
    meta.push(ev.allDay ? 'All day' : fmtTime(ev.start) + (ev.end ? ' – ' + fmtTime(ev.end) : ''));
    if (ev.reminder != null && +ev.reminder >= 0) meta.push(reminderLabel(ev.reminder).replace('Reminder ', '🔔 '));
    return '<article class="event' + (ev.done ? ' done' : '') + '" data-id="' + ev.id + '">' +
      '<div class="ev-top"><button class="check" data-act="done" aria-label="Mark done"></button>' +
      '<div style="flex:1"><p class="ev-title">' + esc(ev.title) + '</p><div class="ev-meta">' + esc(meta.join(' · ')) + '</div></div></div>' +
      '<div class="sync-row">' +
        '<a class="sync g" data-act="google" target="_blank" rel="noopener" href="' + esc(MishyCalendar.googleUrl(ev)) + '">📅 Google</a>' +
        '<button class="sync a" data-act="apple"> Apple</button>' +
        '<button class="sync edit" data-act="edit" aria-label="Edit event">Edit</button>' +
      '</div></article>';
  }
  const EXAMPLES = ['On the 26th is Boxing Day golf', 'Tomorrow at 10am hair appointment', 'Next Friday at 3:30pm doctor with Justin'];
  function emptyState(msg){
    return '<div class="card empty"><p>' + msg + '</p>' +
      EXAMPLES.map(e => '<button class="example" data-example="' + esc(e) + '">Try saying: “' + esc(e) + '”</button>').join('') + '</div>';
  }

  function renderToday(){
    const t = ymd(todayDate());
    const list = events.filter(e => e.date === t).sort(sortEvents);
    let html = '<div class="section-title">Today <small>' + list.length + (list.length === 1 ? ' event' : ' events') + '</small></div>';
    html += list.length ? list.map(e => eventCard(e, false)).join('') : emptyState('Nothing planned for today yet. Tap the microphone and tell me your plans!');
    const next = events.filter(e => e.date > t).sort(sortEvents).slice(0, 3);
    if (next.length) html += '<div class="section-title" style="margin-top:22px">Coming up</div>' + next.map(e => eventCard(e, true)).join('');
    $('view-today').innerHTML = html;
  }

  function renderWeek(){
    const t = todayDate();
    const dow = (t.getDay() + 6) % 7; // Monday start
    const start = addDays(t, -dow + weekOffset * 7);
    const end = addDays(start, 6);
    let html = '<div class="week-nav"><button class="btn" id="wkPrev" aria-label="Previous week">‹</button>' +
      '<div class="section-title" style="margin:0">' + start.getDate() + ' ' + MONTHS[start.getMonth()] + ' – ' + end.getDate() + ' ' + MONTHS[end.getMonth()] + '</div>' +
      '<button class="btn" id="wkNext" aria-label="Next week">›</button></div>';
    for (let i = 0; i < 7; i++) {
      const d = addDays(start, i); const ds = ymd(d);
      const list = events.filter(e => e.date === ds).sort(sortEvents);
      const isToday = ds === ymd(t);
      html += '<div class="day-head' + (isToday ? ' today' : '') + '"><span>' + DAYS[d.getDay()] + (isToday ? ' · Today' : '') + '</span><small>' + d.getDate() + ' ' + MONTHS_FULL[d.getMonth()] + '</small></div>';
      html += list.length ? list.map(e => eventCard(e, false)).join('') : '<p class="day-empty">Nothing planned</p>';
    }
    $('view-week').innerHTML = html;
    $('wkPrev').onclick = () => { weekOffset--; renderWeek(); };
    $('wkNext').onclick = () => { weekOffset++; renderWeek(); };
  }

  function renderUpcoming(){
    const t = ymd(todayDate());
    const list = events.filter(e => e.date >= t).sort(sortEvents);
    let html = '<div class="section-title">All Upcoming <small>' + list.length + (list.length === 1 ? ' event' : ' events') + '</small></div>';
    if (!list.length) { $('view-upcoming').innerHTML = html + emptyState('No upcoming plans yet.'); return; }
    let cur = null;
    for (const e of list) {
      if (e.date !== cur) { cur = e.date; const d = parseYmd(cur); html += '<div class="day-head' + (cur === t ? ' today' : '') + '"><span>' + (cur === t ? 'Today' : DAYS[d.getDay()]) + '</span><small>' + d.getDate() + ' ' + MONTHS_FULL[d.getMonth()] + ' ' + d.getFullYear() + '</small></div>'; }
      html += eventCard(e, false);
    }
    $('view-upcoming').innerHTML = html;
  }
  function renderAll(){ renderHeader(); renderToday(); renderWeek(); renderUpcoming(); }

  // ---------- Main sections ----------
  function showSection(name){
    const sheets = name === 'sheets';
    $('calendarSection').classList.toggle('hidden', sheets);
    $('sheetsSection').classList.toggle('hidden', !sheets);
    document.querySelectorAll('.section-tab').forEach(tab => {
      const on = tab.dataset.section === name;
      tab.classList.toggle('active', on);
      tab.setAttribute('aria-selected', on);
    });
    if (sheets && window.MishySheetUI) window.MishySheetUI.renderAll();
  }
  document.querySelectorAll('.section-tab').forEach(tab => tab.addEventListener('click', () => showSection(tab.dataset.section)));

  // ---------- Tabs ----------
  document.querySelectorAll('.tab').forEach(tab => tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(t => { t.classList.toggle('active', t === tab); t.setAttribute('aria-selected', t === tab); });
    ['today','week','upcoming'].forEach(v => $('view-' + v).classList.toggle('hidden', v !== tab.dataset.view));
  }));

  // ---------- Card actions (delegated) ----------
  document.querySelector('main').addEventListener('click', (e) => {
    const ex = e.target.closest('[data-example]');
    if (ex) { $('typeInput').value = ex.dataset.example; showConfirm(ex.dataset.example); return; }
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const card = btn.closest('.event'); const ev = events.find(x => x.id === card.dataset.id);
    if (!ev) return;
    const act = btn.dataset.act;
    if (act === 'done') { ev.done = !ev.done; save(); renderAll(); }
    else if (act === 'apple') { MishyCalendar.openICS(ev); toast('Opening Apple Calendar…'); }
    else if (act === 'edit') openEdit(ev.id);
    // google is a normal link
  });

  // ---------- Confirm card ----------
  function setSwitch(el, on){ el.setAttribute('aria-checked', on ? 'true' : 'false'); }
  function isOn(el){ return el.getAttribute('aria-checked') === 'true'; }

  function showConfirm(text){
    const p = MishyParser.parse(text, new Date());
    draft = { title: p.title, date: p.date, allDay: p.allDay, start: p.start || '09:00', end: p.end || '10:00', reminder: 30, heard: text };
    $('heardText').textContent = 'I heard: “' + text + '”';
    $('cTitle').value = draft.title;
    $('cDate').value = draft.date;
    $('cStart').value = draft.start;
    $('cEnd').value = draft.end;
    $('cReminder').value = '30';
    setSwitch($('cAllDay'), draft.allDay);
    $('timeRow').classList.toggle('hidden', draft.allDay);
    $('savedCard').classList.add('hidden');
    $('confirmCard').classList.remove('hidden');
    $('confirmCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  $('cAllDay').addEventListener('click', () => { const on = !isOn($('cAllDay')); setSwitch($('cAllDay'), on); $('timeRow').classList.toggle('hidden', on); });
  $('cStart').addEventListener('change', () => {
    const [h, m] = $('cStart').value.split(':').map(Number);
    if (!isNaN(h)) $('cEnd').value = pad(Math.min(h + 1, 23)) + ':' + pad(h + 1 > 23 ? 59 : m);
  });
  $('cancelBtn').addEventListener('click', () => { $('confirmCard').classList.add('hidden'); draft = null; });
  $('saveBtn').addEventListener('click', () => {
    const title = $('cTitle').value.trim() || 'New event';
    const date = $('cDate').value || ymd(todayDate());
    const allDay = isOn($('cAllDay'));
    const ev = { id: uid(), title, date, allDay, start: allDay ? null : ($('cStart').value || '09:00'), end: allDay ? null : ($('cEnd').value || null), reminder: +$('cReminder').value, done: false, created: Date.now() };
    if (!allDay && ev.end && ev.end <= ev.start) { const [h, m] = ev.start.split(':').map(Number); ev.end = pad(Math.min(h + 1, 23)) + ':' + pad(m); }
    events.push(ev); save(); renderAll();
    $('confirmCard').classList.add('hidden');
    $('typeInput').value = '';
    $('transcript').textContent = 'For example: “On the 26th is Boxing Day golf”';
    $('savedText').textContent = ev.title + ' — ' + fmtWhen(ev);
    $('savedSync').innerHTML = '<a class="sync g" target="_blank" rel="noopener" href="' + esc(MishyCalendar.googleUrl(ev)) + '">📅 Add to Google</a><button class="sync a" id="savedApple"> Add to Apple</button>';
    $('savedApple').onclick = () => { MishyCalendar.openICS(ev); toast('Opening Apple Calendar…'); };
    $('savedCard').classList.remove('hidden');
    $('savedCard').scrollIntoView({ behavior: 'smooth', block: 'center' });
    speak('Saved. ' + ev.title + ', ' + spokenWhen(ev) + '.');
  });
  $('savedDone').addEventListener('click', () => $('savedCard').classList.add('hidden'));

  $('typeForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = $('typeInput').value.trim();
    if (!v) { toast('Type something first, or tap the microphone.'); return; }
    showConfirm(v);
  });

  // ---------- Edit ----------
  function openEdit(id){
    const ev = events.find(x => x.id === id); if (!ev) return;
    editingId = id;
    $('eTitle').value = ev.title; $('eDate').value = ev.date;
    $('eStart').value = ev.start || '09:00'; $('eEnd').value = ev.end || '10:00';
    $('eReminder').value = String(ev.reminder == null ? 30 : ev.reminder);
    setSwitch($('eAllDay'), ev.allDay); $('eTimeRow').classList.toggle('hidden', ev.allDay);
    $('editModal').classList.remove('hidden');
  }
  $('eAllDay').addEventListener('click', () => { const on = !isOn($('eAllDay')); setSwitch($('eAllDay'), on); $('eTimeRow').classList.toggle('hidden', on); });
  $('eCancel').addEventListener('click', () => $('editModal').classList.add('hidden'));
  $('eSave').addEventListener('click', () => {
    const ev = events.find(x => x.id === editingId); if (!ev) return;
    ev.title = $('eTitle').value.trim() || ev.title;
    ev.date = $('eDate').value || ev.date;
    ev.allDay = isOn($('eAllDay'));
    ev.start = ev.allDay ? null : ($('eStart').value || '09:00');
    ev.end = ev.allDay ? null : ($('eEnd').value || null);
    ev.reminder = +$('eReminder').value;
    save(); renderAll(); $('editModal').classList.add('hidden'); toast('Saved');
  });
  $('eDelete').addEventListener('click', () => {
    if (!confirm('Delete this event?')) return;
    events = events.filter(x => x.id !== editingId); save(); renderAll(); $('editModal').classList.add('hidden'); toast('Deleted');
  });

  // ---------- Export all ----------
  $('exportAllBtn').addEventListener('click', () => {
    const t = ymd(todayDate());
    const list = events.filter(e => e.date >= t).sort(sortEvents);
    if (!list.length) { toast('There are no upcoming events to export yet.'); return; }
    MishyCalendar.openICS(list, 'Mishy-Days.ics');
    toast('Exporting ' + list.length + (list.length === 1 ? ' event' : ' events') + '…');
  });

  // ---------- Speech output ----------
  function spokenWhen(ev){
    const d = parseYmd(ev.date);
    const t = ymd(todayDate());
    let day = DAYS[d.getDay()] + ' the ' + ordinal(d.getDate()) + ' of ' + MONTHS_FULL[d.getMonth()];
    if (ev.date === t) day = 'today';
    else if (ev.date === ymd(addDays(todayDate(), 1))) day = 'tomorrow';
    return day + (ev.allDay ? '' : ' at ' + fmtTime(ev.start).replace('am', ' a m').replace('pm', ' p m'));
  }
  function ordinal(n){ const s = ['th','st','nd','rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }
  function speak(text){
    if (!('speechSynthesis' in window)) return;
    try {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'en-ZA'; u.rate = 0.92; u.pitch = 1.05;
      const vs = speechSynthesis.getVoices();
      const v = vs.find(v => /en[-_]ZA/i.test(v.lang)) || vs.find(v => /^en[-_]GB/i.test(v.lang)) || vs.find(v => /^en/i.test(v.lang));
      if (v) u.voice = v;
      speechSynthesis.cancel(); speechSynthesis.speak(u);
    } catch (e) {}
  }
  $('readBtn').addEventListener('click', () => {
    if (!('speechSynthesis' in window)) { toast('Sorry, reading aloud is not supported in this browser.'); return; }
    const t = ymd(todayDate());
    const list = events.filter(e => e.date === t).sort(sortEvents);
    let text;
    if (!list.length) text = 'Hi Mishy. You have nothing planned for today.';
    else {
      text = 'Hi Mishy. Today you have ' + list.length + (list.length === 1 ? ' thing' : ' things') + ' planned. ';
      text += list.map(e => e.title + (e.allDay ? '' : ', at ' + fmtTime(e.start).replace('am', ' a m').replace('pm', ' p m'))).join('. ') + '.';
    }
    const next = events.filter(e => e.date === ymd(addDays(todayDate(), 1))).sort(sortEvents);
    if (next.length) text += ' Tomorrow: ' + next.map(e => e.title + (e.allDay ? '' : ' at ' + fmtTime(e.start).replace('am', ' a m').replace('pm', ' p m'))).join(', ') + '.';
    text += ' Have a lovely day!';
    speak(text);
  });

  // ---------- Voice input ----------
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec = null, listening = false, finalText = '', wantStop = false;
  const langSel = $('langSel');
  try { langSel.value = localStorage.getItem(LANG_KEY) || 'en-ZA'; } catch (e) {}
  langSel.addEventListener('change', () => { try { localStorage.setItem(LANG_KEY, langSel.value); } catch (e) {} });

  function setListening(on){
    listening = on;
    $('micBtn').classList.toggle('listening', on);
    $('micLabel').textContent = on ? 'Listening… speak now' : 'Tap to talk';
    $('stopBtn').classList.toggle('hidden', !on);
    $('micBtn').setAttribute('aria-label', on ? 'Stop listening' : 'Tap to talk');
  }
  function voiceNote(msg){ const n = $('voiceNote'); n.textContent = msg; n.classList.toggle('hidden', !msg); }

  function startListening(){
    voiceNote('');
    finalText = ''; wantStop = false;
    rec = new SR();
    rec.lang = langSel.value || 'en-ZA';
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    rec.onstart = () => { setListening(true); $('transcript').textContent = 'Listening…'; $('transcript').classList.add('interim'); };
    rec.onresult = (e) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) finalText += r[0].transcript + ' '; else interim += r[0].transcript;
      }
      $('transcript').textContent = (finalText + interim).trim() || 'Listening…';
    };
    rec.onerror = (e) => {
      const err = e.error;
      if (err === 'not-allowed' || err === 'service-not-allowed') voiceNote('Microphone access was blocked. Please allow the microphone for this site, or type your event below.');
      else if (err === 'no-speech') voiceNote("I didn't hear anything. Tap the microphone and try again.");
      else if (err === 'language-not-supported' && rec.lang !== 'en-GB') { langSel.value = 'en-GB'; voiceNote('Switching voice language to English (UK). Tap the microphone again.'); }
      else if (err !== 'aborted') voiceNote('Voice had a problem (' + err + '). You can type your event below.');
    };
    rec.onend = () => {
      setListening(false);
      $('transcript').classList.remove('interim');
      const text = (finalText || ($('transcript').textContent !== 'Listening…' ? $('transcript').textContent : '')).trim();
      if (text) { $('transcript').textContent = text; showConfirm(text); }
      else if ($('transcript').textContent === 'Listening…') $('transcript').textContent = 'For example: “On the 26th is Boxing Day golf”';
    };
    try { rec.start(); } catch (e) { voiceNote('Could not start the microphone. Please type your event below.'); }
  }
  function stopListening(){ wantStop = true; if (rec) { try { rec.stop(); } catch (e) {} } }

  if (!SR) {
    $('micLabel').textContent = 'Voice not available here';
    $('micBtn').addEventListener('click', () => {
      const isiOS = /iPhone|iPad|iPod/.test(navigator.userAgent);
      voiceNote(isiOS ? 'Voice typing needs Safari on an updated iPhone, or you can use the keyboard microphone. You can also type below.' : 'This browser does not support voice. Please use Chrome, or type below. On your keyboard you can also tap the microphone key.');
      $('typeInput').focus();
    });
  } else {
    $('micBtn').addEventListener('click', () => { if (listening) stopListening(); else startListening(); });
    $('stopBtn').addEventListener('click', stopListening);
  }

  // ---------- Help ----------
  $('helpBtn').addEventListener('click', () => $('helpModal').classList.remove('hidden'));
  $('helpClose').addEventListener('click', () => $('helpModal').classList.add('hidden'));
  $('helpModal').addEventListener('click', (e) => { if (e.target === $('helpModal')) $('helpModal').classList.add('hidden'); });
  $('editModal').addEventListener('click', (e) => { if (e.target === $('editModal')) $('editModal').classList.add('hidden'); });

  renderAll();
  // refresh header at midnight / when returning to the app
  document.addEventListener('visibilitychange', () => { if (!document.hidden) renderAll(); });

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js', { scope: './' }).then((reg) => {
        const watch = (worker) => {
          if (!worker) return;
          worker.addEventListener('statechange', () => {
            if (worker.state === 'installed' && navigator.serviceWorker.controller) {
              worker.postMessage({ type: 'SKIP_WAITING' });
            }
          });
        };
        watch(reg.installing);
        reg.addEventListener('updatefound', () => watch(reg.installing));
      }).catch(() => {});
      let refreshing = false;
      const hadController = Boolean(navigator.serviceWorker.controller);
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!hadController || refreshing) return;
        refreshing = true;
        window.location.reload();
      });
    });
  }
  window.MishyApp = { get events(){ return events; }, showConfirm, toast, showSection };
})();
