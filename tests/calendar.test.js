'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { googleUrl, buildICS, fileName, nextDay } = require('../calendar.js');

const NOW = new Date('2026-12-20T07:00:00Z');
const TIMED = {
  id: 'abc',
  title: 'Hair appointment',
  date: '2026-12-21',
  allDay: false,
  start: '10:00',
  end: '11:00',
  reminder: 30
};
const ALL_DAY = {
  id: 'def',
  title: 'Boxing Day golf',
  date: '2026-12-26',
  allDay: true,
  reminder: 30
};

describe('Google Calendar links', () => {
  it('builds a timed TEMPLATE url in Africa/Johannesburg', () => {
    const url = new URL(googleUrl(TIMED));
    assert.equal(url.origin + url.pathname, 'https://calendar.google.com/calendar/render');
    assert.equal(url.searchParams.get('action'), 'TEMPLATE');
    assert.equal(url.searchParams.get('text'), 'Hair appointment');
    assert.equal(url.searchParams.get('dates'), '20261221T100000/20261221T110000');
    assert.equal(url.searchParams.get('ctz'), 'Africa/Johannesburg');
    assert.match(url.searchParams.get('details'), /Added from Mishy Days/);
  });

  it('builds an all-day url with an exclusive end date', () => {
    const url = new URL(googleUrl(ALL_DAY));
    assert.equal(url.searchParams.get('dates'), '20261226/20261227');
    assert.equal(url.searchParams.get('ctz'), 'Africa/Johannesburg');
    assert.equal(nextDay('2026-12-26'), '2026-12-27');
  });
});

describe('Apple Calendar .ics export', () => {
  it('emits a Johannesburg VTIMEZONE, TZID timestamps, and VALARM reminders', () => {
    const ics = buildICS([TIMED], NOW);
    assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
    assert.match(ics, /X-WR-TIMEZONE:Africa\/Johannesburg/);
    assert.match(ics, /BEGIN:VTIMEZONE\r\nTZID:Africa\/Johannesburg/);
    assert.match(ics, /TZOFFSETTO:\+0200/);
    assert.match(ics, /DTSTART;TZID=Africa\/Johannesburg:20261221T100000/);
    assert.match(ics, /DTEND;TZID=Africa\/Johannesburg:20261221T110000/);
    assert.match(ics, /SUMMARY:Hair appointment/);
    assert.match(ics, /BEGIN:VALARM\r\nACTION:DISPLAY\r\nDESCRIPTION:Reminder: Hair appointment\r\nTRIGGER:-PT30M\r\nEND:VALARM/);
    assert.match(ics, /TRIGGER:PT0S/);
    assert.match(ics, /END:VCALENDAR\r\n$/);
    assert.equal(ics.includes('\n') && !ics.includes('\r\n'), false);
  });

  it('adds all-day VALARM reminders and DATE values', () => {
    const ics = buildICS([ALL_DAY], NOW);
    assert.match(ics, /DTSTART;VALUE=DATE:20261226/);
    assert.match(ics, /DTEND;VALUE=DATE:20261227/);
    assert.match(ics, /TRIGGER:-PT15H/);
    assert.match(ics, /TRIGGER:\+PT9H/);
  });

  it('omits VALARM blocks when reminder is none', () => {
    const ics = buildICS([{ ...TIMED, reminder: -1 }], NOW);
    assert.equal(ics.includes('BEGIN:VALARM'), false);
  });

  it('escapes commas and builds a download name', () => {
    const ics = buildICS([{ ...TIMED, title: 'Lunch, with Justin' }], NOW);
    assert.match(ics, /SUMMARY:Lunch\\, with Justin/);
    assert.equal(fileName(TIMED), 'Hair-appointment.ics');
  });
});
