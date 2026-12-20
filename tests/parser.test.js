'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { parse } = require('../parser.js');

const NOW = new Date(2026, 11, 20, 9, 0, 0); // Sunday 20 December 2026

function parsed(text) {
  return parse(text, NOW);
}

describe('English date and time parsing', () => {
  it('parses the South African example "Tomorrow at 10am hair appointment"', () => {
    const r = parsed('Tomorrow at 10am hair appointment');
    assert.equal(r.title, 'Hair appointment');
    assert.equal(r.date, '2026-12-21');
    assert.equal(r.allDay, false);
    assert.equal(r.start, '10:00');
    assert.equal(r.end, '11:00');
    assert.equal(r.dateFound, true);
  });

  it('parses "On the 26th is Boxing Day golf"', () => {
    const r = parsed('On the 26th is Boxing Day golf');
    assert.equal(r.title, 'Boxing Day golf');
    assert.equal(r.date, '2026-12-26');
    assert.equal(r.allDay, true);
    assert.equal(r.dateFound, true);
  });

  it('parses "coming Wednesday at 11" and falls back to a clean title', () => {
    const r = parsed('coming Wednesday at 11');
    assert.equal(r.title, 'New event');
    assert.equal(r.date, '2026-12-23');
    assert.equal(r.allDay, false);
    assert.equal(r.start, '11:00');
    assert.equal(r.end, '12:00');
  });

  it('parses "this coming Wednesday at 11" without leaving a leftover title', () => {
    const r = parsed('this coming Wednesday at 11');
    assert.equal(r.title, 'New event');
    assert.equal(r.date, '2026-12-23');
    assert.equal(r.start, '11:00');
  });

  it('keeps UK and US clock forms working', () => {
    assert.equal(parsed('half ten dentist').start, '10:30');
    assert.equal(parsed('half 10 dentist').title, 'Dentist');
    assert.equal(parsed('half past 10 dentist').start, '10:30');
    assert.equal(parsed('10 AM hair').start, '10:00');
    assert.equal(parsed('10:00 AM hair').start, '10:00');
    assert.equal(parsed("at 10 o'clock hair").start, '10:00');
    assert.equal(parsed('at ten thirty meeting').start, '10:30');
    assert.equal(parsed('quarter to 3 tea').start, '14:45');
    assert.equal(parsed('Next Friday at 3:30pm doctor with Justin').start, '15:30');
    assert.equal(parsed('Next Friday at 3:30pm doctor with Justin').date, '2026-12-25');
  });

  it('uses day-first numeric dates and month names', () => {
    assert.equal(parsed('26/12 lunch').date, '2026-12-26');
    assert.equal(parsed('26 December Christmas lunch').title, 'Christmas lunch');
    assert.equal(parsed('December 26th lunch').date, '2026-12-26');
    assert.equal(parsed('the twenty-sixth golf').date, '2026-12-26');
  });

  it('rolls an ordinal day into next month when that day has already passed', () => {
    const r = parse('on the 3rd', new Date(2026, 11, 20));
    assert.equal(r.date, '2027-01-03');
    assert.equal(r.title, 'New event');
  });
});

describe('Afrikaans date and time parsing', () => {
  it('parses relative days, times, and titles', () => {
    const r = parsed('môre om 10 haar afspraak');
    assert.equal(r.title, 'Haar afspraak');
    assert.equal(r.date, '2026-12-21');
    assert.equal(r.start, '10:00');
    assert.equal(r.allDay, false);
  });

  it('treats speech-recognised "more" as tomorrow in Afrikaans', () => {
    const r = parsed('more om tien haar afspraak');
    assert.equal(r.date, '2026-12-21');
    assert.equal(r.start, '10:00');
    assert.equal(r.title, 'Haar afspraak');
  });

  it('does not treat English "more" as tomorrow', () => {
    const r = parsed('I need more coffee tomorrow');
    assert.equal(r.title, 'I need more coffee');
    assert.equal(r.date, '2026-12-21');
  });

  it('parses vandag, oormôre, vanaand, and vanoggend', () => {
    assert.equal(parsed('vandag om 3 dokter').date, '2026-12-20');
    assert.equal(parsed('vandag om 3 dokter').start, '15:00');
    assert.equal(parsed('oormôre om half tien').date, '2026-12-22');
    assert.equal(parsed('oormôre om half tien').start, '09:30');
    assert.equal(parsed('vanaand om 7 ete').start, '19:00');
    assert.equal(parsed('vanoggend dokter').start, '09:00');
    assert.equal(parsed('vanoggend dokter').title, 'Dokter');
  });

  it('parses Afrikaans weekdays and coming/next phrasing', () => {
    const coming = parsed('komende Woensdag om 11');
    assert.equal(coming.date, '2026-12-23');
    assert.equal(coming.start, '11:00');
    assert.equal(coming.title, 'New event');
    assert.equal(parsed('aanstaande Maandag').date, '2026-12-21');
    assert.equal(parsed('Vrydag om 15:00').date, '2026-12-25');
    assert.equal(parsed('Vrydag om 15:00').start, '15:00');
    assert.equal(parsed('volgende week Dinsdag').date, '2026-12-22');
    assert.equal(parsed('Saterdag oggend kerk').start, '09:00');
  });

  it('parses Afrikaans ordinal dates and months without rewriting holiday names', () => {
    const boxing = parsed('op die 26ste is Tweede Kersdag gholf');
    assert.equal(boxing.date, '2026-12-26');
    assert.equal(boxing.title, 'Tweede Kersdag gholf');
    assert.equal(parsed('26 Desember').date, '2026-12-26');
    assert.equal(parsed('die ses en twintigste gholf').date, '2026-12-26');
    assert.equal(parsed('ses-en-twintigste Desember golf').title, 'Golf');
    assert.equal(parsed('Tweede Kersdag').title, 'Tweede Kersdag');
  });

  it('parses Afrikaans clock language', () => {
    assert.equal(parsed('half tien').start, '09:30');
    assert.equal(parsed('kwart oor tien').start, '10:15');
    assert.equal(parsed('kwart voor elf').start, '10:45');
    assert.equal(parsed('om 10 vm vergadering').start, '10:00');
    assert.equal(parsed('tienuur haarafspraak').start, '10:00');
    assert.equal(parsed('tienuur haarafspraak').title, 'Haarafspraak');
  });
});
