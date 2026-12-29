'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const Repeat = require('../recurrence.js');
const { parse } = require('../parser.js');
const { googleUrl, buildICS } = require('../calendar.js');

const NOW = new Date(2026, 11, 20, 9, 0, 0);

describe('repeating event parser', () => {
  it('parses every Tuesday at 9 and yearly birthdays', () => {
    const tue = parse('every Tuesday at 9', NOW);
    assert.equal(tue.repeat, 'weekly');
    assert.equal(tue.date, '2026-12-22');
    assert.equal(tue.start, '09:00');
    assert.equal(tue.title, 'Repeating plan');
    const bday = parse("Mom's birthday every year on 5 March", NOW);
    assert.equal(bday.repeat, 'yearly');
    assert.equal(bday.date, '2027-03-05');
    assert.match(bday.title, /Mom/i);
  });

  it('parses Afrikaans repeats', () => {
    const r = parse('elke Dinsdag om 9', NOW);
    assert.equal(r.repeat, 'weekly');
    assert.equal(r.date, '2026-12-22');
    assert.equal(parse('elke jaar op 5 Maart Ma se verjaarsdag', NOW).repeat, 'yearly');
  });

  it('leaves ordinary events without a repeat', () => {
    assert.equal(parse('Tomorrow at 10am hair appointment', NOW).repeat, null);
  });
});

describe('occurrence expansion and skips', () => {
  const weekly = Repeat.normalizeEvent({
    id: 'golf',
    title: 'Golf',
    date: '2026-12-22',
    allDay: false,
    start: '09:00',
    end: '10:00',
    repeat: 'weekly'
  });

  it('shows weekly occurrences in a date range and keeps old events loadable', () => {
    const old = Repeat.normalizeEvent({ id: 'old', title: 'Hair', date: '2026-12-21', allDay: true });
    assert.equal(old.repeat, null);
    assert.deepEqual(old.skipDates, []);
    const week = Repeat.expandEvent(weekly, '2026-12-21', '2026-12-29');
    assert.deepEqual(week.map((e) => e.date), ['2026-12-22', '2026-12-29']);
    const skipped = Repeat.skipOccurrence(weekly, '2026-12-22');
    assert.equal(Repeat.expandEvent(skipped, '2026-12-21', '2026-12-29').map((e) => e.date).join(','), '2026-12-29');
  });

  it('keeps the next yearly birthday in All Upcoming without flooding daily copies', () => {
    const birthday = Repeat.normalizeEvent({
      id: 'mom', title: "Mom's birthday", date: '2026-03-05', allDay: true, repeat: 'yearly'
    });
    const daily = Repeat.normalizeEvent({
      id: 'pills', title: 'Tablets', date: '2026-12-20', allDay: true, repeat: 'daily'
    });
    const once = Repeat.normalizeEvent({
      id: 'trip', title: 'Trip', date: '2027-06-01', allDay: true
    });
    const list = Repeat.listUpcoming([birthday, daily, once], '2026-12-20');
    assert.equal(list.some((e) => e.title === "Mom's birthday" && e.date === '2027-03-05'), true);
    assert.equal(list.filter((e) => e.title === 'Tablets').length, 7);
    assert.equal(list.some((e) => e.title === 'Trip' && e.date === '2027-06-01'), true);
    assert.equal(list.filter((e) => e.title === 'Tablets').length < 90, true);
  });

  it('marks one occurrence done without finishing the series', () => {
    const done = Repeat.setOccurrenceDone(weekly, '2026-12-22', true);
    assert.equal(Repeat.occurrenceDone(done, '2026-12-22'), true);
    assert.equal(Repeat.occurrenceDone(done, '2026-12-29'), false);
  });
});

describe('repeat calendar export', () => {
  const ev = {
    id: 'rep',
    title: 'Golf',
    date: '2026-12-22',
    allDay: false,
    start: '09:00',
    end: '10:00',
    reminder: 30,
    repeat: 'weekly',
    skipDates: ['2026-12-29']
  };

  it('adds RRULE and EXDATE to .ics and recurrence to Google links', () => {
    const ics = buildICS([ev], new Date('2026-12-20T07:00:00Z'));
    assert.match(ics, /RRULE:FREQ=WEEKLY;BYDAY=TU/);
    assert.match(ics, /EXDATE;TZID=Africa\/Johannesburg:20261229T090000/);
    const url = new URL(googleUrl(ev));
    assert.equal(url.searchParams.get('recur'), 'RRULE:FREQ=WEEKLY;BYDAY=TU');
  });
});
