// Mishy Days - repeating events, occurrence expansion, and series edits
(function (root) {
  'use strict';

  const FREQS = ['daily', 'weekly', 'monthly', 'yearly'];
  const BYDAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
  const FREQ_LABEL = { daily: 'Every day', weekly: 'Every week', monthly: 'Every month', yearly: 'Every year' };

  function pad(n) { return String(n).padStart(2, '0'); }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseYmd(s) {
    const p = String(s || '').split('-').map(Number);
    return new Date(p[0], (p[1] || 1) - 1, p[2] || 1);
  }
  function addDays(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
  function daysInMonth(y, m) { return new Date(y, m + 1, 0).getDate(); }

  function isRepeat(value) {
    return FREQS.indexOf(value) >= 0;
  }

  function normalizeEvent(ev) {
    const src = ev && typeof ev === 'object' ? ev : {};
    const skip = Array.isArray(src.skipDates) ? src.skipDates.filter(Boolean).map(String) : [];
    const doneDates = Array.isArray(src.doneDates) ? src.doneDates.filter(Boolean).map(String) : [];
    return {
      id: src.id,
      title: src.title || 'New event',
      date: src.date,
      allDay: Boolean(src.allDay),
      start: src.allDay ? null : (src.start || null),
      end: src.allDay ? null : (src.end || null),
      reminder: src.reminder == null ? 30 : src.reminder,
      done: Boolean(src.done),
      created: src.created || Date.now(),
      notes: src.notes || '',
      endDate: src.endDate || null,
      repeat: isRepeat(src.repeat) ? src.repeat : null,
      skipDates: skip,
      doneDates: doneDates
    };
  }

  function cloneEvent(ev) {
    return normalizeEvent(JSON.parse(JSON.stringify(ev || {})));
  }

  function isSkipped(ev, dateStr) {
    return Array.isArray(ev.skipDates) && ev.skipDates.indexOf(dateStr) >= 0;
  }

  function occurrenceDone(ev, dateStr) {
    if (!ev.repeat) return Boolean(ev.done);
    return Array.isArray(ev.doneDates) && ev.doneDates.indexOf(dateStr) >= 0;
  }

  function matchesDate(ev, dateStr) {
    if (!ev || !ev.date || !dateStr) return false;
    if (dateStr < ev.date) return false;
    if (isSkipped(ev, dateStr)) return false;
    if (!ev.repeat) return ev.date === dateStr;
    const start = parseYmd(ev.date);
    const day = parseYmd(dateStr);
    if (ev.repeat === 'daily') return true;
    if (ev.repeat === 'weekly') return start.getDay() === day.getDay();
    if (ev.repeat === 'monthly') {
      const want = Math.min(start.getDate(), daysInMonth(day.getFullYear(), day.getMonth()));
      return day.getDate() === want;
    }
    if (ev.repeat === 'yearly') {
      if (start.getMonth() !== day.getMonth()) return false;
      const want = Math.min(start.getDate(), daysInMonth(day.getFullYear(), start.getMonth()));
      return day.getDate() === want;
    }
    return false;
  }

  function occurrenceFrom(ev, dateStr) {
    const occ = cloneEvent(ev);
    occ.date = dateStr;
    occ.seriesId = ev.id;
    occ.occurrenceDate = dateStr;
    occ.done = occurrenceDone(ev, dateStr);
    occ.isOccurrence = Boolean(ev.repeat);
    return occ;
  }

  function expandEvent(ev, fromYmd, toYmd) {
    const event = normalizeEvent(ev);
    if (!event.date || !fromYmd || !toYmd || fromYmd > toYmd) return [];
    const out = [];
    if (!event.repeat) {
      if (event.date >= fromYmd && event.date <= toYmd && !isSkipped(event, event.date)) {
        out.push(occurrenceFrom(event, event.date));
      }
      return out;
    }
    let cursor = parseYmd(fromYmd < event.date ? event.date : fromYmd);
    const end = parseYmd(toYmd);
    let guard = 0;
    while (cursor <= end && guard < 800) {
      const ds = ymd(cursor);
      if (matchesDate(event, ds)) out.push(occurrenceFrom(event, ds));
      cursor = addDays(cursor, 1);
      guard++;
    }
    return out;
  }

  function expandEvents(events, fromYmd, toYmd) {
    const list = [];
    (events || []).forEach((ev) => {
      expandEvent(ev, fromYmd, toYmd).forEach((occ) => list.push(occ));
    });
    return list;
  }

  function listUpcoming(events, fromYmd) {
    const from = fromYmd;
    const nearEnd = ymd(addDays(parseYmd(from), 13));
    const dailyEnd = ymd(addDays(parseYmd(from), 6));
    const farEnd = ymd(addDays(parseYmd(from), 400));
    const out = [];
    (events || []).forEach((raw) => {
      const ev = normalizeEvent(raw);
      if (!ev.date) return;
      if (!ev.repeat) {
        if (ev.date >= from && !isSkipped(ev, ev.date)) out.push(occurrenceFrom(ev, ev.date));
        return;
      }
      const windowEnd = ev.repeat === 'daily' ? dailyEnd : nearEnd;
      const near = expandEvent(ev, from, windowEnd);
      near.forEach((occ) => out.push(occ));
      if (!near.length) {
        const later = expandEvent(ev, from, farEnd);
        if (later[0]) out.push(later[0]);
      }
    });
    out.sort((a, b) => {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
      return String(a.start || '').localeCompare(String(b.start || ''));
    });
    return out;
  }

  function nextOccurrences(events, fromYmd, limit, horizonDays) {
    const start = parseYmd(fromYmd);
    const end = ymd(addDays(start, horizonDays == null ? 90 : horizonDays));
    const all = expandEvents(events, fromYmd, end);
    all.sort((a, b) => {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
      return String(a.start || '').localeCompare(String(b.start || ''));
    });
    return limit ? all.slice(0, limit) : all;
  }

  function skipOccurrence(ev, dateStr) {
    const event = cloneEvent(ev);
    if (!dateStr) return event;
    if (!event.repeat) {
      event.skipDates = [event.date];
      return event;
    }
    if (event.skipDates.indexOf(dateStr) < 0) event.skipDates.push(dateStr);
    event.skipDates.sort();
    return event;
  }

  function setOccurrenceDone(ev, dateStr, done) {
    const event = cloneEvent(ev);
    if (!event.repeat) {
      event.done = Boolean(done);
      return event;
    }
    const i = event.doneDates.indexOf(dateStr);
    if (done && i < 0) event.doneDates.push(dateStr);
    if (!done && i >= 0) event.doneDates.splice(i, 1);
    event.doneDates.sort();
    return event;
  }

  function rruleFor(ev) {
    const event = normalizeEvent(ev);
    if (!event.repeat || !event.date) return '';
    const d = parseYmd(event.date);
    if (event.repeat === 'daily') return 'FREQ=DAILY';
    if (event.repeat === 'weekly') return 'FREQ=WEEKLY;BYDAY=' + BYDAY[d.getDay()];
    if (event.repeat === 'monthly') return 'FREQ=MONTHLY;BYMONTHDAY=' + d.getDate();
    if (event.repeat === 'yearly') return 'FREQ=YEARLY;BYMONTH=' + (d.getMonth() + 1) + ';BYMONTHDAY=' + d.getDate();
    return '';
  }

  function googleRecur(ev) {
    const rule = rruleFor(ev);
    return rule ? 'RRULE:' + rule : '';
  }

  function compact(dateStr) { return String(dateStr || '').replace(/-/g, ''); }
  function hm(t) { return String(t || '00:00').replace(':', '') + '00'; }

  function exdateLines(ev) {
    const event = normalizeEvent(ev);
    if (!event.repeat || !event.skipDates.length) return [];
    return event.skipDates.map((dateStr) => {
      if (event.allDay) return 'EXDATE;VALUE=DATE:' + compact(dateStr);
      return 'EXDATE;TZID=Africa/Johannesburg:' + compact(dateStr) + 'T' + hm(event.start);
    });
  }

  function repeatLabel(freq) {
    return FREQ_LABEL[freq] || '';
  }

  function spokenRepeat(freq) {
    if (freq === 'daily') return 'every day';
    if (freq === 'weekly') return 'every week';
    if (freq === 'monthly') return 'every month';
    if (freq === 'yearly') return 'every year';
    return '';
  }

  const api = {
    FREQS, isRepeat, normalizeEvent, cloneEvent, matchesDate, expandEvent, expandEvents,
    nextOccurrences, listUpcoming, skipOccurrence, setOccurrenceDone, occurrenceDone, isSkipped,
    rruleFor, googleRecur, exdateLines, repeatLabel, spokenRepeat, parseYmd, ymd, addDays
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.MishyRepeat = api;
})(typeof window !== 'undefined' ? window : globalThis);
