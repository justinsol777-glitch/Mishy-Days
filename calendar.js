// Mishy Days - Google Calendar links + Apple Calendar (.ics) generation
(function (root) {
  'use strict';
  const TZ = 'Africa/Johannesburg';
  function pad(n){ return String(n).padStart(2, '0'); }
  function dParts(dateStr){ const [y,m,d] = dateStr.split('-').map(Number); return { y, m, d }; }
  function nextDay(dateStr){ const p = dParts(dateStr); const x = new Date(p.y, p.m - 1, p.d + 1); return x.getFullYear() + '-' + pad(x.getMonth()+1) + '-' + pad(x.getDate()); }
  function compact(dateStr){ return dateStr.replace(/-/g, ''); }
  function hm(t){ return t.replace(':', '') + '00'; }

  function repeatApi() {
    if (typeof MishyRepeat !== 'undefined') return MishyRepeat;
    if (typeof require === 'function') {
      try { return require('./recurrence.js'); } catch (e) { return null; }
    }
    return null;
  }

  function googleUrl(ev) {
    let dates;
    if (ev.allDay) dates = compact(ev.date) + '/' + compact(nextDay(ev.endDate || ev.date));
    else dates = compact(ev.date) + 'T' + hm(ev.start) + '/' + compact(ev.endDate || ev.date) + 'T' + hm(ev.end || ev.start);
    const p = new URLSearchParams();
    p.set('action', 'TEMPLATE');
    p.set('text', ev.title);
    p.set('dates', dates);
    p.set('details', 'Added from Mishy Days' + (ev.notes ? '\n' + ev.notes : ''));
    p.set('ctz', TZ);
    const Repeat = repeatApi();
    const recur = Repeat && Repeat.googleRecur ? Repeat.googleRecur(ev) : '';
    if (recur) p.set('recur', recur);
    return 'https://calendar.google.com/calendar/render?' + p.toString();
  }

  function esc(s){ return String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n'); }
  function fold(line){
    // RFC 5545: fold lines longer than 75 octets
    const bytes = new TextEncoder().encode(line);
    if (bytes.length <= 75) return line;
    const out = []; let cur = ''; let len = 0; let limit = 75;
    for (const ch of line) {
      const b = new TextEncoder().encode(ch).length;
      if (len + b > limit) { out.push(cur); cur = ''; len = 0; limit = 74; }
      cur += ch; len += b;
    }
    out.push(cur);
    return out.join('\r\n ');
  }
  function stampUTC(d){ d = d || new Date(); return d.getUTCFullYear() + pad(d.getUTCMonth()+1) + pad(d.getUTCDate()) + 'T' + pad(d.getUTCHours()) + pad(d.getUTCMinutes()) + pad(d.getUTCSeconds()) + 'Z'; }

  const VTIMEZONE = [
    'BEGIN:VTIMEZONE', 'TZID:' + TZ,
    'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:+0200', 'TZOFFSETTO:+0200', 'TZNAME:SAST', 'END:STANDARD',
    'END:VTIMEZONE'
  ];

  function triggerFor(mins){
    if (!mins) return 'PT0S';
    if (mins % 1440 === 0) return '-P' + (mins / 1440) + 'D';
    if (mins % 60 === 0) return '-PT' + (mins / 60) + 'H';
    return '-PT' + mins + 'M';
  }

  function vevent(ev, now) {
    const uid = (ev.id || (Date.now() + '-' + Math.random().toString(36).slice(2))) + '@mishydays';
    const L = ['BEGIN:VEVENT', 'UID:' + uid, 'DTSTAMP:' + stampUTC(now)];
    if (ev.allDay) {
      L.push('DTSTART;VALUE=DATE:' + compact(ev.date));
      L.push('DTEND;VALUE=DATE:' + compact(nextDay(ev.endDate || ev.date)));
    } else {
      L.push('DTSTART;TZID=' + TZ + ':' + compact(ev.date) + 'T' + hm(ev.start));
      const endT = ev.end || ev.start;
      const endD = (ev.end && ev.start && ev.end <= ev.start) ? nextDay(ev.date) : ev.date;
      L.push('DTEND;TZID=' + TZ + ':' + compact(endD) + 'T' + hm(endT));
    }
    L.push('SUMMARY:' + esc(ev.title));
    L.push('DESCRIPTION:' + esc('Added from Mishy Days' + (ev.notes ? '\n' + ev.notes : '')));
    const Repeat = repeatApi();
    const rule = Repeat && Repeat.rruleFor ? Repeat.rruleFor(ev) : '';
    if (rule) L.push('RRULE:' + rule);
    if (Repeat && Repeat.exdateLines) Repeat.exdateLines(ev).forEach((line) => L.push(line));
    L.push('STATUS:CONFIRMED', 'TRANSP:OPAQUE');
    const r = ev.reminder == null ? 30 : +ev.reminder;
    if (r >= 0) {
      if (ev.allDay) {
        // All-day events start at midnight: 1st alarm at 9am the day before (-15h), 2nd at 9am on the morning of the event (+9h).
        L.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + esc(ev.title + ' is tomorrow'), 'TRIGGER:-PT15H', 'END:VALARM');
        L.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + esc(ev.title + ' is today'), 'TRIGGER:+PT9H', 'END:VALARM');
      } else {
        if (r > 0) L.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + esc('Reminder: ' + ev.title), 'TRIGGER:' + triggerFor(r), 'END:VALARM');
        L.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + esc(ev.title + ' starts now'), 'TRIGGER:PT0S', 'END:VALARM');
        if (r === 0) L.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + esc('Reminder: ' + ev.title), 'TRIGGER:-PT10M', 'END:VALARM');
      }
    }
    L.push('END:VEVENT');
    return L;
  }

  function buildICS(events, now) {
    const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Mishy Days//Calendar//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Mishy Days', 'X-WR-TIMEZONE:' + TZ];
    L.push(...VTIMEZONE);
    for (const ev of events) L.push(...vevent(ev, now));
    L.push('END:VCALENDAR');
    return L.map(fold).join('\r\n') + '\r\n';
  }

  function fileName(ev){ return (ev ? ev.title : 'Mishy Days').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').slice(0, 40) + '.ics'; }

  // Download / open an .ics. On iPhone Safari, opening the .ics shows Apple Calendar's "Add" sheet.
  function openICS(events, name) {
    const ics = buildICS(Array.isArray(events) ? events : [events]);
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const ua = navigator.userAgent || '';
    const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (isIOS) {
      // Navigating to the blob lets iOS hand it to Calendar
      window.location.href = url;
    } else {
      const a = document.createElement('a');
      a.href = url; a.download = name || fileName(Array.isArray(events) ? null : events);
      document.body.appendChild(a); a.click(); a.remove();
    }
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    return ics;
  }

  const api = { googleUrl, buildICS, openICS, fileName, nextDay };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.MishyCalendar = api;
})(typeof window !== 'undefined' ? window : globalThis);
