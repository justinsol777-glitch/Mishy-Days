// Mishy Days - app logic
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const KEY = 'mishyDays.events.v1';
  const LANG_KEY = 'mishyDays.lang';
  const SPOKEN_KEY = 'mishyDays.spokenReplies';
  const CREATED_KEY = 'mishyDays.createdAt';
  const MONTHS = ['Jan.','Feb.','Mar.','Apr.','May','June','July','Aug.','Sept.','Oct.','Nov.','Dec.'];
  const MONTHS_FULL = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  const DAYS = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  const Repeat = window.MishyRepeat;
  const Commands = window.MishyCommands;
  const Backup = window.MishyBackup;

  let events = load();
  let draft = null;
  let editingId = null;
  let editingDate = null;
  let weekOffset = 0;
  let pendingPlan = null;
  let pendingRestore = null;
  let answerMode = null; // save | plan
  let speaking = false;
  let speakWait = null;
  const voiceControllers = [];

  function load(){
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) || '[]');
      return (Array.isArray(raw) ? raw : []).map((ev) => Repeat.normalizeEvent(ev));
    } catch (e) { return []; }
  }
  function save(){ try { localStorage.setItem(KEY, JSON.stringify(events)); } catch (e) {} }
  function uid(){ return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function pad(n){ return String(n).padStart(2, '0'); }
  function ymd(d){ return d.getFullYear() + '-' + pad(d.getMonth()+1) + '-' + pad(d.getDate()); }
  function parseYmd(s){ const [y,m,d] = s.split('-').map(Number); return new Date(y, m-1, d); }
  function addDays(d, n){ return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
  function todayDate(){ const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); }
  function esc(s){ return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
  function spokenOn(){
    try { return localStorage.getItem(SPOKEN_KEY) !== '0'; } catch (e) { return true; }
  }
  function setSpoken(on){
    try { localStorage.setItem(SPOKEN_KEY, on ? '1' : '0'); } catch (e) {}
    setSwitch($('spokenToggle'), on);
  }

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
    const when = ev.allDay ? ds + ' · All day' : ds + ' · ' + fmtTime(ev.start) + (ev.end ? ' – ' + fmtTime(ev.end) : '');
    return ev.repeat ? when + ' · ' + Repeat.repeatLabel(ev.repeat) : when;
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

  function seriesOf(id){ return events.find(x => x.id === id); }
  function occList(from, to){ return Repeat.expandEvents(events, from, to); }
  function sortEvents(a, b){
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
    return (a.start || '').localeCompare(b.start || '');
  }

  // ---------- Header ----------
  function renderHeader(){
    const n = new Date();
    $('todayDate').innerHTML = DAYS[n.getDay()] + ',<br>' + MONTHS[n.getMonth()] + ' ' + n.getDate();
    const h = n.getHours();
    $('greeting').textContent = (h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening') + ', Mishy';
  }

  // ---------- Event cards ----------
  function eventCard(ev, showDate){
    const meta = [];
    if (showDate) { const d = parseYmd(ev.date); meta.push(DAYS[d.getDay()] + ' ' + d.getDate() + ' ' + MONTHS_FULL[d.getMonth()]); }
    meta.push(ev.allDay ? 'All day' : fmtTime(ev.start) + (ev.end ? ' – ' + fmtTime(ev.end) : ''));
    if (ev.reminder != null && +ev.reminder >= 0) meta.push(reminderLabel(ev.reminder).replace('Reminder ', '🔔 '));
    const series = seriesOf(ev.seriesId || ev.id) || ev;
    const repeatBit = series.repeat ? '<div class="repeat-pill">' + esc(Repeat.repeatLabel(series.repeat)) + '</div>' : '';
    return '<article class="event' + (ev.done ? ' done' : '') + '" data-id="' + esc(series.id) + '" data-date="' + esc(ev.date) + '">' +
      '<div class="ev-top"><button class="check" data-act="done" aria-label="Mark done"></button>' +
      '<div style="flex:1"><p class="ev-title">' + esc(ev.title) + '</p><div class="ev-meta">' + esc(meta.join(' · ')) + '</div>' + repeatBit + '</div></div>' +
      '<div class="sync-row">' +
        '<a class="sync g" data-act="google" target="_blank" rel="noopener" href="' + esc(MishyCalendar.googleUrl(series)) + '">📅 Google</a>' +
        '<button class="sync a" data-act="apple"> Apple</button>' +
        '<button class="sync edit" data-act="edit" aria-label="Edit event">Edit</button>' +
      '</div></article>';
  }
  const EXAMPLES = ['On the 26th is Boxing Day golf', 'Tomorrow at 10am hair appointment', 'Every Tuesday at 9'];
  function emptyState(msg){
    return '<div class="card empty"><p>' + msg + '</p>' +
      EXAMPLES.map(e => '<button class="example" data-example="' + esc(e) + '">Try saying: “' + esc(e) + '”</button>').join('') + '</div>';
  }

  function renderToday(){
    const t = ymd(todayDate());
    const list = occList(t, t).sort(sortEvents);
    let html = '<div class="section-title">Today <small>' + list.length + (list.length === 1 ? ' event' : ' events') + '</small></div>';
    html += list.length ? list.map(e => eventCard(e, false)).join('') : emptyState('Nothing planned for today yet. Tap the microphone and tell me your plans!');
    const next = Repeat.nextOccurrences(events, ymd(addDays(todayDate(), 1)), 3, 60);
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
      const list = occList(ds, ds).sort(sortEvents);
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
    const list = Repeat.listUpcoming(events, t);
    let html = '<div class="section-title">All Upcoming <small>' + list.length + (list.length === 1 ? ' event' : ' events') + '</small></div>';
    if (!list.length) { $('view-upcoming').innerHTML = html + emptyState('No upcoming plans yet.'); return; }
    let cur = null;
    for (const e of list) {
      if (e.date !== cur) { cur = e.date; const d = parseYmd(cur); html += '<div class="day-head' + (cur === t ? ' today' : '') + '"><span>' + (cur === t ? 'Today' : DAYS[d.getDay()]) + '</span><small>' + d.getDate() + ' ' + MONTHS_FULL[d.getMonth()] + ' ' + d.getFullYear() + '</small></div>'; }
      html += eventCard(e, false);
    }
    $('view-upcoming').innerHTML = html;
  }
  function renderAll(){ renderHeader(); renderToday(); renderWeek(); renderUpcoming(); maybeBackupNudge(); }

  // ---------- Main sections ----------
  function showSection(name){
    $('calendarSection').classList.toggle('hidden', name !== 'calendar');
    $('sheetsSection').classList.toggle('hidden', name !== 'sheets');
    $('notesSection').classList.toggle('hidden', name !== 'notes');
    document.querySelectorAll('.section-tab').forEach(tab => {
      const on = tab.dataset.section === name;
      tab.classList.toggle('active', on);
      tab.setAttribute('aria-selected', on);
    });
    stopListening();
    if (name === 'sheets' && window.MishySheetUI) window.MishySheetUI.renderAll();
    if (name === 'notes' && window.MishyNotesUI) window.MishyNotesUI.renderAll();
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
    if (ex) { $('typeInput').value = ex.dataset.example; handleCalendarSpeech(ex.dataset.example); return; }
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const card = btn.closest('.event');
    const ev = seriesOf(card.dataset.id);
    if (!ev) return;
    const act = btn.dataset.act;
    const occDate = card.dataset.date || ev.date;
    if (act === 'done') {
      const nextDone = !Repeat.occurrenceDone(ev, occDate);
      const updated = Repeat.setOccurrenceDone(ev, occDate, nextDone);
      events = events.map(x => x.id === ev.id ? Repeat.normalizeEvent(updated) : x);
      save(); renderAll();
    }
    else if (act === 'apple') { MishyCalendar.openICS(ev); toast('Opening Apple Calendar…'); }
    else if (act === 'edit') openEdit(ev.id, occDate);
  });

  // ---------- Confirm card ----------
  function setSwitch(el, on){ el.setAttribute('aria-checked', on ? 'true' : 'false'); }
  function isOn(el){ return el.getAttribute('aria-checked') === 'true'; }

  function hidePlanCard(){
    $('planCard').classList.add('hidden');
    pendingPlan = null;
    if (answerMode === 'plan') answerMode = null;
  }

  function showConfirm(text){
    const p = MishyParser.parse(text, new Date());
    draft = { title: p.title, date: p.date, allDay: p.allDay, start: p.start || '09:00', end: p.end || '10:00', reminder: 30, heard: text, repeat: p.repeat || '' };
    $('heardText').textContent = 'I heard: “' + text + '”';
    $('cTitle').value = draft.title;
    $('cDate').value = draft.date;
    $('cStart').value = draft.start;
    $('cEnd').value = draft.end;
    $('cReminder').value = '30';
    $('cRepeat').value = draft.repeat || '';
    setSwitch($('cAllDay'), draft.allDay);
    $('timeRow').classList.toggle('hidden', draft.allDay);
    $('savedCard').classList.add('hidden');
    hidePlanCard();
    $('confirmCard').classList.remove('hidden');
    $('confirmCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
    $('typeInput').value = '';
    answerMode = 'save';
    askAloud(spokenDraft() + ' Save it? Say yes or no.', 'save');
  }

  function draftFromForm(){
    const title = $('cTitle').value.trim() || 'New event';
    const date = $('cDate').value || ymd(todayDate());
    const allDay = isOn($('cAllDay'));
    return {
      title, date, allDay,
      start: allDay ? null : ($('cStart').value || '09:00'),
      end: allDay ? null : ($('cEnd').value || null),
      reminder: +$('cReminder').value,
      repeat: $('cRepeat').value || null
    };
  }
  function spokenDraft(){
    const d = draftFromForm();
    return d.title + ', ' + spokenWhen(d) + (d.repeat ? ', ' + Repeat.spokenRepeat(d.repeat) : '');
  }

  $('cAllDay').addEventListener('click', () => { const on = !isOn($('cAllDay')); setSwitch($('cAllDay'), on); $('timeRow').classList.toggle('hidden', on); });
  $('cStart').addEventListener('change', () => {
    const [h, m] = $('cStart').value.split(':').map(Number);
    if (!isNaN(h)) $('cEnd').value = pad(Math.min(h + 1, 23)) + ':' + pad(h + 1 > 23 ? 59 : m);
  });
  function dismissConfirm(){
    $('confirmCard').classList.add('hidden');
    draft = null;
    if (answerMode === 'save') answerMode = null;
    stopListening();
  }
  $('cancelBtn').addEventListener('click', dismissConfirm);
  function commitSave(){
    const form = draftFromForm();
    const ev = Repeat.normalizeEvent({
      id: uid(), title: form.title, date: form.date, allDay: form.allDay,
      start: form.start, end: form.end, reminder: form.reminder, done: false, created: Date.now(),
      repeat: form.repeat, skipDates: [], doneDates: []
    });
    if (!ev.allDay && ev.end && ev.end <= ev.start) { const [h, m] = ev.start.split(':').map(Number); ev.end = pad(Math.min(h + 1, 23)) + ':' + pad(m); }
    events.push(ev); save(); renderAll();
    $('confirmCard').classList.add('hidden');
    draft = null; answerMode = null;
    stopListening();
    $('typeInput').value = '';
    $('transcript').textContent = 'For example: “On the 26th is Boxing Day golf”';
    $('savedText').textContent = ev.title + ' — ' + fmtWhen(ev);
    $('savedSync').innerHTML = '<a class="sync g" target="_blank" rel="noopener" href="' + esc(MishyCalendar.googleUrl(ev)) + '">📅 Add to Google</a><button class="sync a" id="savedApple"> Add to Apple</button>';
    $('savedApple').onclick = () => { MishyCalendar.openICS(ev); toast('Opening Apple Calendar…'); };
    $('savedCard').classList.remove('hidden');
    $('savedCard').scrollIntoView({ behavior: 'smooth', block: 'center' });
    speak('Saved. ' + ev.title + ', ' + spokenWhen(ev) + '.');
  }
  $('saveBtn').addEventListener('click', commitSave);
  $('savedDone').addEventListener('click', () => $('savedCard').classList.add('hidden'));
  $('answerMicBtn').addEventListener('click', () => startAnswerListen('save'));

  $('typeForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = $('typeInput').value.trim();
    if (!v) { toast('Type something first, or tap the microphone.'); return; }
    handleCalendarSpeech(v);
  });

  // ---------- Plan changes ----------
  function upcomingSeries(){
    const t = ymd(todayDate());
    return events.filter(ev => {
      if (!ev.repeat) return ev.date >= t || ev.date >= ymd(addDays(todayDate(), -1));
      return true;
    });
  }
  function showPlanCard(){
    $('confirmCard').classList.add('hidden');
    $('savedCard').classList.add('hidden');
    $('planCard').classList.remove('hidden');
    $('planCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function renderChoices(matches){
    $('planChoices').classList.remove('hidden');
    $('planConfirmActions').classList.add('hidden');
    $('planSeriesActions').classList.add('hidden');
    $('planSummary').textContent = 'Which one?';
    $('planChoices').innerHTML = matches.map((ev, i) =>
      '<button type="button" class="choice-btn" data-choice="' + i + '">' + esc(ev.title) + '<br><small>' + esc(fmtWhen(ev)) + '</small></button>'
    ).join('');
  }
  function beginPlan(cmd){
    const matches = Commands.matchEvents(upcomingSeries(), cmd.query);
    pendingPlan = { cmd: cmd, matches: matches, chosen: matches.length === 1 ? matches[0] : null, stage: matches.length === 1 ? 'confirm' : 'choose' };
    $('planHeard').textContent = 'I heard: “' + cmd.transcript + '”';
    $('typeInput').value = '';
    showPlanCard();
    if (!matches.length) {
      $('planChoices').classList.add('hidden');
      $('planConfirmActions').classList.add('hidden');
      $('planSeriesActions').classList.add('hidden');
      $('planSummary').textContent = 'I could not find that plan.';
      speak('I could not find that plan.');
      return;
    }
    if (matches.length > 1) {
      renderChoices(matches);
      speak('I found more than one. Please pick one.');
      answerMode = 'plan';
      return;
    }
    preparePlanConfirm();
  }
  function chosenEvent(){
    return pendingPlan && pendingPlan.chosen ? seriesOf(pendingPlan.chosen.id) : null;
  }
  function planSummaryText(ev, cmd){
    if (cmd.type === 'cancel') return 'Cancel ' + ev.title + ', ' + fmtWhen(ev) + '?';
    if (cmd.type === 'skip') return 'Skip ' + ev.title + ' this time?';
    if (cmd.type === 'rename') return 'Rename ' + ev.title + ' to ' + cmd.title + '?';
    if (cmd.type === 'move') {
      const next = Object.assign({}, ev, { date: cmd.date || ev.date, allDay: cmd.dateFound && cmd.allDay != null ? (cmd.start ? false : ev.allDay) : ev.allDay, start: cmd.start || ev.start, end: cmd.end || ev.end });
      if (cmd.start) { next.allDay = false; next.start = cmd.start; next.end = cmd.end || ev.end; }
      return 'Move ' + ev.title + ' to ' + fmtWhen(next) + '?';
    }
    return ev.title;
  }
  function preparePlanConfirm(){
    const ev = chosenEvent();
    const cmd = pendingPlan.cmd;
    if (!ev) return;
    pendingPlan.stage = 'confirm';
    $('planChoices').classList.add('hidden');
    if ((cmd.type === 'cancel' || cmd.type === 'skip') && ev.repeat) {
      $('planSummary').textContent = ev.title + ' repeats. Skip this one, or remove the series?';
      $('planConfirmActions').classList.add('hidden');
      $('planSeriesActions').classList.remove('hidden');
      answerMode = 'plan';
      askAloud(ev.title + ' repeats. Skip this one, or remove the series?', 'plan');
      return;
    }
    $('planSeriesActions').classList.add('hidden');
    $('planConfirmActions').classList.remove('hidden');
    $('planSummary').textContent = planSummaryText(ev, cmd);
    answerMode = 'plan';
    askAloud(planSummaryText(ev, cmd).replace('?', '') + '. Say yes or no.', 'plan');
  }
  $('planChoices').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-choice]');
    if (!btn || !pendingPlan) return;
    pendingPlan.chosen = pendingPlan.matches[Number(btn.dataset.choice)];
    preparePlanConfirm();
  });
  function applyPlan(){
    const ev = chosenEvent();
    const cmd = pendingPlan && pendingPlan.cmd;
    if (!ev || !cmd) return;
    if (cmd.type === 'cancel') {
      events = events.filter(x => x.id !== ev.id);
      toast('Cancelled');
      speak('Cancelled ' + ev.title + '.');
    } else if (cmd.type === 'skip') {
      const dateStr = nextDateFor(ev);
      const updated = Repeat.skipOccurrence(ev, dateStr);
      if (!ev.repeat) events = events.filter(x => x.id !== ev.id);
      else events = events.map(x => x.id === ev.id ? Repeat.normalizeEvent(updated) : x);
      toast('Skipped');
      speak('Skipped ' + ev.title + '.');
    } else if (cmd.type === 'rename') {
      ev.title = cmd.title || ev.title;
      toast('Renamed');
      speak('Renamed to ' + ev.title + '.');
    } else if (cmd.type === 'move') {
      if (cmd.date) ev.date = cmd.date;
      if (cmd.start) {
        ev.allDay = false;
        ev.start = cmd.start;
        ev.end = cmd.end || ev.end;
      }
      toast('Moved');
      speak('Moved. ' + ev.title + ', ' + spokenWhen(ev) + '.');
    }
    $('typeInput').value = '';
    $('transcript').textContent = 'For example: “On the 26th is Boxing Day golf”';
    save(); renderAll(); hidePlanCard();
  }
  function nextDateFor(ev){
    const t = ymd(todayDate());
    if (!ev.repeat) return ev.date;
    const next = Repeat.expandEvent(ev, t, ymd(addDays(todayDate(), 60)))[0];
    return next ? next.date : ev.date;
  }
  $('planYesBtn').addEventListener('click', applyPlan);
  $('planNoBtn').addEventListener('click', () => { hidePlanCard(); stopListening(); });
  $('planAnswerMicBtn').addEventListener('click', () => startAnswerListen('plan'));
  $('planSkipBtn').addEventListener('click', () => { if (pendingPlan) pendingPlan.cmd.type = 'skip'; applyPlan(); });
  $('planSeriesBtn').addEventListener('click', () => { if (pendingPlan) pendingPlan.cmd.type = 'cancel'; applyPlan(); });
  $('planSeriesNoBtn').addEventListener('click', () => { hidePlanCard(); stopListening(); });

  function handleCalendarSpeech(text){
    if (answerMode) {
      const yn = Commands.parseYesNo(text);
      if (yn) { handleAnswer(yn); return; }
      if (pendingPlan && pendingPlan.stage === 'choose') {
        const idx = Commands.parseChoice(text, pendingPlan.matches.length);
        if (idx != null) { pendingPlan.chosen = pendingPlan.matches[idx]; preparePlanConfirm(); return; }
        const named = Commands.matchEvents(pendingPlan.matches, text);
        if (named.length === 1) { pendingPlan.chosen = named[0]; preparePlanConfirm(); return; }
      }
    }
    const routed = Commands.routeCalendarSpeech(text, new Date());
    if (routed.type === 'answer' && answerMode) { handleAnswer(routed.value); return; }
    if (routed.type === 'cancel' || routed.type === 'move' || routed.type === 'rename' || routed.type === 'skip') {
      beginPlan(routed); return;
    }
    showConfirm(text);
  }
  function handleAnswer(yn){
    if (answerMode === 'save') {
      if (yn === 'yes') commitSave();
      else dismissConfirm();
      return;
    }
    if (answerMode === 'plan') {
      if (pendingPlan && pendingPlan.stage === 'choose') return;
      if (yn === 'yes') {
        if (pendingPlan && pendingPlan.chosen && pendingPlan.chosen.repeat && pendingPlan.cmd.type === 'cancel') {
          pendingPlan.cmd.type = 'skip';
        }
        applyPlan();
      } else { hidePlanCard(); stopListening(); }
    }
  }

  // ---------- Edit ----------
  function openEdit(id, occDate){
    const ev = seriesOf(id); if (!ev) return;
    editingId = id;
    editingDate = occDate || ev.date;
    $('eTitle').value = ev.title; $('eDate').value = ev.repeat ? ev.date : (occDate || ev.date);
    $('eStart').value = ev.start || '09:00'; $('eEnd').value = ev.end || '10:00';
    $('eReminder').value = String(ev.reminder == null ? 30 : ev.reminder);
    $('eRepeat').value = ev.repeat || '';
    setSwitch($('eAllDay'), ev.allDay); $('eTimeRow').classList.toggle('hidden', ev.allDay);
    $('eSkip').classList.toggle('hidden', !ev.repeat);
    $('eDelete').textContent = ev.repeat ? 'Delete series' : 'Delete event';
    $('editModal').classList.remove('hidden');
  }
  $('eAllDay').addEventListener('click', () => { const on = !isOn($('eAllDay')); setSwitch($('eAllDay'), on); $('eTimeRow').classList.toggle('hidden', on); });
  $('eCancel').addEventListener('click', () => $('editModal').classList.add('hidden'));
  $('eSave').addEventListener('click', () => {
    const ev = seriesOf(editingId); if (!ev) return;
    ev.title = $('eTitle').value.trim() || ev.title;
    ev.date = $('eDate').value || ev.date;
    ev.allDay = isOn($('eAllDay'));
    ev.start = ev.allDay ? null : ($('eStart').value || '09:00');
    ev.end = ev.allDay ? null : ($('eEnd').value || null);
    ev.reminder = +$('eReminder').value;
    ev.repeat = $('eRepeat').value || null;
    save(); renderAll(); $('editModal').classList.add('hidden'); toast('Saved');
  });
  $('eSkip').addEventListener('click', () => {
    const ev = seriesOf(editingId); if (!ev) return;
    if (!confirm('Skip this one?')) return;
    const updated = Repeat.skipOccurrence(ev, editingDate || ev.date);
    events = events.map(x => x.id === ev.id ? Repeat.normalizeEvent(updated) : x);
    save(); renderAll(); $('editModal').classList.add('hidden'); toast('Skipped');
  });
  $('eDelete').addEventListener('click', () => {
    const ev = seriesOf(editingId); if (!ev) return;
    const msg = ev.repeat ? 'Delete the whole series?' : 'Delete this event?';
    if (!confirm(msg)) return;
    events = events.filter(x => x.id !== editingId); save(); renderAll(); $('editModal').classList.add('hidden'); toast('Deleted');
  });

  // ---------- Export all ----------
  $('exportAllBtn').addEventListener('click', () => {
    const t = ymd(todayDate());
    const list = events.filter(e => e.repeat || e.date >= t).sort(sortEvents);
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
  function stopSpeaking(){
    speaking = false;
    if (speakWait) { clearTimeout(speakWait); speakWait = null; }
    if ('speechSynthesis' in window) { try { speechSynthesis.cancel(); } catch (e) {} }
  }
  function speak(text, done){
    if (!('speechSynthesis' in window)) { if (done) done(); return; }
    try {
      stopListening();
      stopSpeaking();
      speaking = true;
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'en-ZA'; u.rate = 0.92; u.pitch = 1.05;
      const vs = speechSynthesis.getVoices();
      const v = vs.find(v => /en[-_]ZA/i.test(v.lang)) || vs.find(v => /^en[-_]GB/i.test(v.lang)) || vs.find(v => /^en/i.test(v.lang));
      if (v) u.voice = v;
      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        speaking = false;
        if (speakWait) { clearTimeout(speakWait); speakWait = null; }
        if (done) setTimeout(done, 280);
      };
      u.onend = finish;
      u.onerror = finish;
      speechSynthesis.speak(u);
      speakWait = setTimeout(finish, Math.min(12000, 900 + String(text).length * 70));
    } catch (e) { speaking = false; if (done) done(); }
  }
  function askAloud(text, mode){
    answerMode = mode;
    const hint = mode === 'save' ? $('answerHint') : null;
    if (hint) hint.classList.toggle('hidden', !spokenOn());
    $('answerMicBtn').classList.toggle('hidden', !(spokenOn() && mode === 'save'));
    $('planAnswerMicBtn').classList.toggle('hidden', !(spokenOn() && mode === 'plan'));
    if (!spokenOn()) return;
    speak(text, () => {
      if (!spokenOn() || answerMode !== mode) return;
      startAnswerListen(mode, true);
    });
  }
  $('readBtn').addEventListener('click', () => {
    if (!('speechSynthesis' in window)) { toast('Sorry, reading aloud is not supported in this browser.'); return; }
    const t = ymd(todayDate());
    const list = occList(t, t).sort(sortEvents);
    let text;
    if (!list.length) text = 'Hi Mishy. You have nothing planned for today.';
    else {
      text = 'Hi Mishy. Today you have ' + list.length + (list.length === 1 ? ' thing' : ' things') + ' planned. ';
      text += list.map(e => e.title + (e.allDay ? '' : ', at ' + fmtTime(e.start).replace('am', ' a m').replace('pm', ' p m'))).join('. ') + '.';
    }
    const next = occList(ymd(addDays(todayDate(), 1)), ymd(addDays(todayDate(), 1))).sort(sortEvents);
    if (next.length) text += ' Tomorrow: ' + next.map(e => e.title + (e.allDay ? '' : ' at ' + fmtTime(e.start).replace('am', ' a m').replace('pm', ' p m'))).join(', ') + '.';
    text += ' Have a lovely day!';
    speak(text);
  });

  // ---------- Voice input ----------
  const langSel = $('langSel');
  try { langSel.value = localStorage.getItem(LANG_KEY) || 'en-ZA'; } catch (e) {}
  const voiceEnv = window.MishyVoice ? MishyVoice.readEnvironment(window) : { hasSpeechRecognition: false };
  const voiceLimited = window.MishyVoice ? MishyVoice.shouldOfferImmediateFallback(voiceEnv) : true;

  function voiceNote(msg){ const n = $('voiceNote'); n.textContent = msg; n.classList.toggle('hidden', !msg); }
  function setListening(on, transcribing){
    $('micBtn').classList.toggle('listening', on);
    $('micBtn').classList.toggle('busy', Boolean(transcribing));
    if (transcribing) $('micLabel').textContent = 'Writing it down…';
    else $('micLabel').textContent = on ? 'Listening… speak now' : (voiceLimited ? 'Tap to type' : 'Tap to talk');
    $('stopBtn').classList.toggle('hidden', !on);
    $('micBtn').setAttribute('aria-label', transcribing ? 'Writing it down' : (on ? 'Stop listening' : (voiceLimited ? 'Tap to type' : 'Tap to talk')));
  }
  function focusTypeBox(){
    const input = $('typeInput');
    try { input.focus({ preventScroll: false }); } catch (e) { try { input.focus(); } catch (e2) {} }
  }
  function stopListening(){
    voiceControllers.forEach((c) => { try { if (c.getState().listening) c.stop(); } catch (e) {} });
  }
  function registerVoice(controller){
    if (controller) voiceControllers.push(controller);
  }
  function micOptions(){
    return {
      SpeechRecognition: voiceEnv.SpeechRecognition || window.SpeechRecognition || window.webkitSpeechRecognition || null,
      getUserMedia: voiceEnv.getUserMedia || null,
      MediaRecorder: voiceEnv.MediaRecorder || window.MediaRecorder || null,
      transcribeBlob: window.MishyTranscribe ? function (blob, lang, onProgress) {
        return MishyTranscribe.transcribeBlob(blob, lang, onProgress);
      } : null,
      env: voiceEnv
    };
  }

  const voice = window.MishyVoice ? MishyVoice.createController({
    SpeechRecognition: voiceEnv.SpeechRecognition || window.SpeechRecognition || window.webkitSpeechRecognition || null,
    getUserMedia: voiceEnv.getUserMedia || null,
    MediaRecorder: voiceEnv.MediaRecorder || window.MediaRecorder || null,
    transcribeBlob: window.MishyTranscribe ? function (blob, lang, onProgress) {
      return MishyTranscribe.transcribeBlob(blob, lang, onProgress);
    } : null,
    env: voiceEnv,
    getLang: () => langSel.value || 'en-ZA',
    onState: (state) => setListening(state.listening, state.transcribing),
    onTranscript: (info) => {
      $('transcript').textContent = info.text;
      $('transcript').classList.toggle('interim', Boolean(info.interim));
    },
    onFinal: (text) => { if (text) handleCalendarSpeech(text); },
    onNote: (msg) => voiceNote(msg || ''),
    onNeedKeyboard: () => focusTypeBox(),
    onLangFallback: (info) => {
      if (info && info.to) {
        const option = Array.prototype.find.call(langSel.options, (o) => o.value === info.to);
        if (option) langSel.value = info.to;
      }
    }
  }) : null;
  registerVoice(voice);

  let answerVoice = null;
  let autoAnswer = false;
  function startAnswerListen(mode, auto){
    autoAnswer = Boolean(auto);
    if (speaking) return;
    if (voiceLimited || !window.MishyVoice) {
      if (!auto) toast('Tap Yes or No.');
      return;
    }
    stopListening();
    answerMode = mode;
    if (!answerVoice) {
      answerVoice = MishyVoice.createController(Object.assign(micOptions(), {
        placeholder: 'Say yes or no',
        getLang: () => langSel.value || 'en-ZA',
        onFinal: (text) => {
          if (!answerMode) return;
          const yn = Commands.parseYesNo(text);
          if (yn) handleAnswer(yn);
          else if (pendingPlan && pendingPlan.stage === 'choose') handleCalendarSpeech(text);
          else if (!autoAnswer) toast('Please say yes or no.');
        },
        onNeedKeyboard: () => { if (!auto) toast('Tap Yes or No.'); },
        onNote: (msg) => { if (msg && !auto) toast(msg); }
      }));
      registerVoice(answerVoice);
    }
    const started = answerVoice.start();
    if (auto && started === false) {
      $('answerMicBtn').classList.remove('hidden');
      $('planAnswerMicBtn').classList.remove('hidden');
    }
  }

  langSel.addEventListener('change', () => {
    try { localStorage.setItem(LANG_KEY, langSel.value); } catch (e) {}
    if (voice) voice.setPreferredLang(langSel.value);
    if (answerVoice) answerVoice.setPreferredLang(langSel.value);
  });

  function onMicTap(){
    if (speaking) stopSpeaking();
    if (voice && voice.getState().listening) { voice.stop(); return; }
    stopListening();
    if ('speechSynthesis' in window) { try { speechSynthesis.cancel(); } catch (err) {} }
    if (!voice) {
      voiceNote(window.MishyVoice ? MishyVoice.keyboardHint(voiceEnv) : 'This browser can’t use the microphone. Please type below.');
      focusTypeBox();
      return;
    }
    voice.handleTap();
  }
  $('micBtn').addEventListener('click', onMicTap);
  $('micLabel').addEventListener('click', onMicTap);
  $('stopBtn').addEventListener('click', () => { if (voice) voice.stop(); });

  if (voiceLimited) {
    setListening(false);
    voiceNote(MishyVoice.keyboardHint(voiceEnv));
  }

  // ---------- Settings, backup, help ----------
  function currentBackupData(){
    let sheets = { version: 1, workbooks: [] };
    try { sheets = JSON.parse(localStorage.getItem('mishyDays.sheets.v1') || '{"version":1,"workbooks":[]}'); } catch (e) {}
    const notes = window.MishyNotes ? MishyNotes.loadFromLocalStorage() : { notes: [], lists: [] };
    let lang = 'en-ZA';
    try { lang = localStorage.getItem(LANG_KEY) || 'en-ZA'; } catch (e) {}
    return Backup.packBackup({
      events: events,
      sheets: sheets,
      notes: notes,
      settings: { lang: lang, spokenReplies: spokenOn() }
    });
  }
  function downloadBackup(blob, name){
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  function markBackedUp(){
    try { localStorage.setItem(Backup.LAST_KEY, String(Date.now())); } catch (e) {}
    $('backupNudge').classList.add('hidden');
    $('backupStatus').textContent = 'Last backup: just now';
  }
  function makeBackupFile(){
    const packed = currentBackupData();
    const name = Backup.fileName();
    const blob = new Blob([JSON.stringify(packed, null, 2)], { type: 'application/json' });
    return { packed, name, blob, file: new File([blob], name, { type: 'application/json' }) };
  }
  function saveBackup(){
    const made = makeBackupFile();
    downloadBackup(made.blob, made.name);
    markBackedUp();
    toast('Backup saved');
  }
  async function shareBackup(){
    const made = makeBackupFile();
    if (Backup.canShareFiles(navigator, made.file)) {
      try {
        await navigator.share({ files: [made.file], title: 'Mishy Days backup', text: 'Mishy Days backup' });
        markBackedUp();
        toast('Backup ready to send');
        return;
      } catch (e) {
        if (e && e.name === 'AbortError') return;
      }
    }
    downloadBackup(made.blob, made.name);
    markBackedUp();
    toast('Backup saved. You can send the file from your phone.');
  }
  function applyBackup(backup){
    events = (backup.events || []).map((ev) => Repeat.normalizeEvent(ev));
    save();
    try { localStorage.setItem('mishyDays.sheets.v1', JSON.stringify(backup.sheets || { version: 1, workbooks: [] })); } catch (e) {}
    if (window.MishyNotes) MishyNotes.saveToLocalStorage(backup.notes || { notes: [], lists: [] });
    if (backup.settings) {
      if (backup.settings.lang) {
        try { localStorage.setItem(LANG_KEY, backup.settings.lang); } catch (e) {}
        langSel.value = backup.settings.lang;
      }
      if (backup.settings.spokenReplies != null) setSpoken(Boolean(backup.settings.spokenReplies));
    }
    if (window.MishySheetUI && MishySheetUI.reload) MishySheetUI.reload();
    if (window.MishyNotesUI && MishyNotesUI.reload) MishyNotesUI.reload();
    renderAll();
    toast('Backup restored');
  }
  function maybeBackupNudge(){
    if (!Backup) return;
    const data = currentBackupData();
    let lastBackup = 0, dismissedAt = 0, createdAt = 0;
    try { lastBackup = Number(localStorage.getItem(Backup.LAST_KEY) || 0); } catch (e) {}
    try { dismissedAt = Number(localStorage.getItem(Backup.REMIND_KEY) || 0); } catch (e) {}
    try { createdAt = Number(localStorage.getItem(CREATED_KEY) || 0); } catch (e) {}
    if (!createdAt) {
      createdAt = Date.now();
      try { localStorage.setItem(CREATED_KEY, String(createdAt)); } catch (e) {}
    }
    const show = Backup.shouldRemind({ hasData: Backup.hasUserData(data), lastBackup, dismissedAt, createdAt, now: Date.now() });
    $('backupNudge').classList.toggle('hidden', !show);
  }

  $('settingsBtn').addEventListener('click', () => {
    setSwitch($('spokenToggle'), spokenOn());
    let last = '';
    try { last = localStorage.getItem(Backup.LAST_KEY); } catch (e) {}
    $('backupStatus').textContent = last ? 'Last backup: ' + new Date(Number(last)).toLocaleDateString() : 'No backup saved yet.';
    $('settingsModal').classList.remove('hidden');
  });
  $('settingsClose').addEventListener('click', () => $('settingsModal').classList.add('hidden'));
  $('settingsModal').addEventListener('click', (e) => { if (e.target === $('settingsModal')) $('settingsModal').classList.add('hidden'); });
  $('spokenToggle').addEventListener('click', () => setSpoken(!spokenOn()));
  $('backupSaveBtn').addEventListener('click', saveBackup);
  $('backupShareBtn').addEventListener('click', () => { shareBackup(); });
  $('nudgeBackupBtn').addEventListener('click', saveBackup);
  $('nudgeLaterBtn').addEventListener('click', () => {
    try { localStorage.setItem(Backup.REMIND_KEY, String(Date.now())); } catch (e) {}
    $('backupNudge').classList.add('hidden');
  });
  $('backupRestoreBtn').addEventListener('click', () => $('backupFile').click());
  $('backupFile').addEventListener('change', async () => {
    const file = $('backupFile').files && $('backupFile').files[0];
    $('backupFile').value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const checked = Backup.validateBackup(text);
      if (!checked.ok) { toast(checked.error); return; }
      pendingRestore = checked.backup;
      $('restoreText').textContent = 'This backup will replace the plans, sheets, notes, and settings saved here.';
      $('restoreModal').classList.remove('hidden');
    } catch (e) {
      toast('That file could not be read.');
    }
  });
  $('restoreYes').addEventListener('click', () => {
    if (pendingRestore) applyBackup(pendingRestore);
    pendingRestore = null;
    $('restoreModal').classList.add('hidden');
    $('settingsModal').classList.add('hidden');
  });
  $('restoreNo').addEventListener('click', () => { pendingRestore = null; $('restoreModal').classList.add('hidden'); });

  $('helpBtn').addEventListener('click', () => $('helpModal').classList.remove('hidden'));
  $('helpClose').addEventListener('click', () => $('helpModal').classList.add('hidden'));
  $('helpModal').addEventListener('click', (e) => { if (e.target === $('helpModal')) $('helpModal').classList.add('hidden'); });
  $('editModal').addEventListener('click', (e) => { if (e.target === $('editModal')) $('editModal').classList.add('hidden'); });
  $('listModal').addEventListener('click', (e) => { if (e.target === $('listModal')) $('listModal').classList.add('hidden'); });

  setSwitch($('spokenToggle'), spokenOn());
  renderAll();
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
  window.MishyApp = {
    get events(){ return events; },
    showConfirm, toast, showSection, speak, stopListening, registerVoice, handleCalendarSpeech, micOptions,
    reloadEvents(){ events = load(); renderAll(); },
    spokenOn
  };
})();
