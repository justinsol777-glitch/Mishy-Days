// Mishy Days - client-side natural language event parser (no API needed)
(function (root) {
  'use strict';
  const DAYS = ['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];
  const DAY_SHORT = { sun:0, mon:1, tue:2, tues:2, wed:3, thu:4, thur:4, thurs:4, fri:5, sat:6 };
  const MONTHS = ['january','february','march','april','may','june','july','august','september','october','november','december'];
  const MON_RE = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
  const ORD = { first:1, second:2, third:3, fourth:4, fifth:5, sixth:6, seventh:7, eighth:8, ninth:9, tenth:10,
    eleventh:11, twelfth:12, thirteenth:13, fourteenth:14, fifteenth:15, sixteenth:16, seventeenth:17, eighteenth:18,
    nineteenth:19, twentieth:20, 'twenty first':21, 'twenty second':22, 'twenty third':23, 'twenty fourth':24,
    'twenty fifth':25, 'twenty sixth':26, 'twenty seventh':27, 'twenty eighth':28, 'twenty ninth':29, thirtieth:30, 'thirty first':31 };
  const NUMW = { one:1, two:2, three:3, four:4, five:5, six:6, seven:7, eight:8, nine:9, ten:10, eleven:11, twelve:12,
    thirteen:13, fourteen:14, fifteen:15, sixteen:16, seventeen:17, eighteen:18, nineteen:19, twenty:20,
    'twenty one':21,'twenty two':22,'twenty three':23,'twenty four':24,'twenty five':25,'twenty six':26,
    'twenty seven':27,'twenty eight':28,'twenty nine':29,'thirty':30,'thirty one':31 };
  const NUMW_RE = Object.keys(NUMW).sort((a,b)=>b.length-a.length).join('|').replace(/ /g,'[- ]');
  const ORD_RE = Object.keys(ORD).sort((a,b)=>b.length-a.length).join('|').replace(/ /g,'[- ]');
  const DAY_RE = '(sunday|monday|tuesday|wednesday|thursday|friday|saturday|tues|thurs|thur|sun|mon|tue|wed|thu|fri|sat)';

  const AF_HOUR = { een:1, twee:2, drie:3, vier:4, vyf:5, ses:6, sewe:7, agt:8, nege:9, tien:10, elf:11, twaalf:12 };
  const AF_HOUR_RE = Object.keys(AF_HOUR).sort((a,b)=>b.length-a.length).join('|');
  const AF_ONES_ORD = { een:1, twee:2, drie:3, vier:4, vyf:5, ses:6, sewe:7, agt:8, nege:9 };
  const AF_TEENS_ORD = { tien:10, elf:11, twaalf:12, dertien:13, veertien:14, vyftien:15, sestien:16, sewentien:17, agtien:18, negentien:19, twintig:20, dertig:30 };
  const AF_SIMPLE_ORD = {
    eerste:1, tweede:2, derde:3, vierde:4, vyfde:5, sesde:6, sewende:7, agste:8, agtste:8, negende:9, tiende:10,
    elfde:11, twaalfde:12, dertiende:13, veertiende:14, vyftiende:15, sestiende:16, sewentiende:17, agtiende:18, negentiende:19,
    twintigste:20, dertigste:30
  };
  const AF_MARKERS = /\b(vandag|vanaand|vanoggend|vanmiddag|oormore|oormôre|môre|maandag|dinsdag|woensdag|donderdag|vrydag|saterdag|sondag|januarie|februarie|maart|junie|julie|augustus|oktober|desember|volgende|aanstaande|komende|hierdie|naweek|oggend|middag|aand|uur|kwart|asseblief|afspraak|vergadering|dokter|gholf|ete|kerk|vm|nm|half\s+(?:een|twee|drie|vier|vyf|ses|sewe|agt|nege|tien|elf|twaalf)|om\s+\d)/i;

  function pad(n){ return String(n).padStart(2,'0'); }
  function ymd(d){ return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate()); }
  function addDays(d, n){ const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()+n); return x; }
  function monthIdx(s){ s = s.toLowerCase().slice(0,3); return MONTHS.findIndex(m => m.slice(0,3) === s); }
  function dayIdx(s){ s = s.toLowerCase(); const i = DAYS.indexOf(s); return i >= 0 ? i : DAY_SHORT[s]; }
  function wordNum(s){ s = s.toLowerCase().replace(/-/g,' '); if (/^\d+$/.test(s)) return +s; if (ORD[s] != null) return ORD[s]; return NUMW[s]; }
  function validDate(y,m,d){ const x = new Date(y,m,d); return x.getFullYear()===y && x.getMonth()===m && x.getDate()===d; }
  function hourNum(s){
    if (s == null) return null;
    s = String(s).toLowerCase();
    if (/^\d{1,2}$/.test(s)) return +s;
    if (AF_HOUR[s] != null) return AF_HOUR[s];
    const n = wordNum(s);
    return n && n <= 12 ? n : null;
  }
  function prevHour(h){ return h === 1 ? 12 : h - 1; }
  function looksAfrikaans(t){ return /[ôêëé]/i.test(t) || /\d(?:ste|de)\b/i.test(t) || AF_MARKERS.test(t); }
  function englishOrd(n){
    const s = ['th','st','nd','rd'], v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  }

  function rewriteAfrikaans(t){
    const af = looksAfrikaans(t);
    t = t.replace(/\b([A-Za-z]+)-en-([A-Za-z]+ste)\b/gi, '$1 en $2');

    t = t.replace(/\b(een|twee|drie|vier|vyf|ses|sewe|agt|nege) en (twintigste|dertigste)\b/gi, (m, a, b) => {
      const tens = b.toLowerCase() === 'dertigste' ? 30 : 20;
      const n = (AF_ONES_ORD[a.toLowerCase()] || 0) + tens;
      return n ? englishOrd(n) : m;
    });
    t = t.replace(/\b(een|twee|drie|vier|vyf|ses|sewe|agt|nege) en (twintig|dertig)\b/gi, (m, a, b) => {
      const n = (AF_ONES_ORD[a.toLowerCase()] || 0) + (AF_TEENS_ORD[b.toLowerCase()] || 0);
      return n ? String(n) : m;
    });
    const afOrdKeys = Object.keys(AF_SIMPLE_ORD).sort((a,b)=>b.length-a.length).join('|');
    t = t.replace(new RegExp('\\b((?:op(?: die)?|die|on(?: the)?|the)\\s+)(' + afOrdKeys + ')\\b', 'gi'), (m, lead, w) => lead + englishOrd(AF_SIMPLE_ORD[w.toLowerCase()]));
    t = t.replace(new RegExp('\\b(' + afOrdKeys + ')\\b(?=\\s+(?:van\\s+)?(?:januarie|februarie|maart|april|mei|junie|julie|augustus|september|oktober|november|desember|january|february|march|may|june|july|august|october|december)\\b)', 'gi'), (m, w) => englishOrd(AF_SIMPLE_ORD[w.toLowerCase()]));
    t = t.replace(/\b(\d{1,2})(ste|de)\b/gi, (m, n) => englishOrd(+n));

    const monthMap = {
      januarie:'january', februarie:'february', maart:'march', mei:'may', junie:'june', julie:'july',
      augustus:'august', oktober:'october', desember:'december',
      jan:'january', feb:'february', mrt:'march', apr:'april', jun:'june', jul:'july', aug:'august',
      sep:'september', okt:'october', nov:'november', des:'december'
    };
    t = t.replace(/\b(januarie|februarie|maart|mei|junie|julie|augustus|oktober|desember|mrt|okt|des)\b/gi, (m) => monthMap[m.toLowerCase()] || m);

    const dayMap = { sondag:'sunday', maandag:'monday', dinsdag:'tuesday', woensdag:'wednesday', donderdag:'thursday', vrydag:'friday', saturdag:'saturday', saterdag:'saturday' };
    t = t.replace(/\b(sondag|maandag|dinsdag|woensdag|donderdag|vrydag|saturdag|saterdag)\b/gi, (m) => dayMap[m.toLowerCase()]);

    t = t.replace(/\boormôre\b/gi, 'day after tomorrow').replace(/\boormore\b/gi, 'day after tomorrow');
    t = t.replace(/\bmôre\b/gi, 'tomorrow');
    t = t.replace(/\bvanaand\b/gi, 'tonight');
    t = t.replace(/\bvanoggend\b/gi, 'this morning');
    t = t.replace(/\bvanmiddag\b/gi, 'this afternoon');
    t = t.replace(/\bvandag\b/gi, 'today');
    t = t.replace(/\bvolgende week\b/gi, 'next week');
    t = t.replace(/\bhierdie naweek\b/gi, 'this weekend');
    t = t.replace(/\bvolgende naweek\b/gi, 'next weekend');
    t = t.replace(/\bnaweek\b/gi, 'weekend');
    t = t.replace(/\baanstaande\b/gi, 'coming');
    t = t.replace(/\bkomende\b/gi, 'coming');
    t = t.replace(/\bvolgende\b/gi, 'next');
    t = t.replace(/\bhierdie\b/gi, 'this');
    t = t.replace(/\b(sunday|monday|tuesday|wednesday|thursday|friday|saturday) next week\b/gi, '$1 next week');
    t = t.replace(/\bnext week (sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/gi, '$1 next week');

    t = t.replace(/\bin die oggend\b/gi, 'in the morning');
    t = t.replace(/\bin die middag\b/gi, 'in the afternoon');
    t = t.replace(/\bin die aand\b/gi, 'in the evening');
    t = t.replace(/\boggend\b/gi, 'morning');
    t = t.replace(/\bmiddag\b/gi, 'afternoon');
    t = t.replace(/\baand\b/gi, 'evening');

    t = t.replace(/\bop die\b/gi, 'on the');
    t = t.replace(/\bdie (\d{1,2}(?:st|nd|rd|th))\b/gi, 'the $1');
    t = t.replace(/\bop\b/gi, 'on');

    t = t.replace(/\belke dag\b/gi, 'every day');
    t = t.replace(/\bdaagliks\b/gi, 'daily');
    t = t.replace(/\belke week\b/gi, 'every week');
    t = t.replace(/\bweekliks\b/gi, 'weekly');
    t = t.replace(/\belke maand\b/gi, 'every month');
    t = t.replace(/\bmaandeliks\b/gi, 'monthly');
    t = t.replace(/\belke jaar\b/gi, 'every year');
    t = t.replace(/\bjaarliks\b/gi, 'yearly');
    t = t.replace(/\belke\b/gi, 'every');

    // Afrikaans clock: half tien = 9:30, kwart oor tien = 10:15, kwart voor tien = 9:45
    t = t.replace(new RegExp('\\bhalf\\s+(' + AF_HOUR_RE + ')\\b', 'gi'), (m, h) => {
      const n = hourNum(h); if (!n || n > 12) return m; return prevHour(n) + ':30';
    });
    t = t.replace(new RegExp('\\bkwart oor\\s+(' + AF_HOUR_RE + '|\\d{1,2})\\b', 'gi'), (m, h) => {
      const n = hourNum(h); if (!n || n > 12) return m; return n + ':15';
    });
    t = t.replace(new RegExp('\\bkwart voor\\s+(' + AF_HOUR_RE + '|\\d{1,2})\\b', 'gi'), (m, h) => {
      const n = hourNum(h); if (!n || n > 12) return m; return prevHour(n) + ':45';
    });
    t = t.replace(new RegExp('\\bom\\s+(' + AF_HOUR_RE + ')\\s*uur\\b', 'gi'), (m, h) => 'at ' + AF_HOUR[h.toLowerCase()]);
    t = t.replace(/\bom\s+(\d{1,2}(?:[:.]\d{2})?)\s*uur\b/gi, 'at $1');
    t = t.replace(new RegExp('\\b(' + AF_HOUR_RE + ')\\s*uur\\b', 'gi'), (m, h) => 'at ' + AF_HOUR[h.toLowerCase()]);
    t = t.replace(/\b(\d{1,2})\s*uur\b/gi, 'at $1');
    t = t.replace(new RegExp('\\bom\\s+(' + AF_HOUR_RE + ')\\b', 'gi'), (m, h) => 'at ' + AF_HOUR[h.toLowerCase()]);
    t = t.replace(/\bom\s+(\d{1,2}(?:[:.]\d{2})?)\b/gi, 'at $1');
    t = t.replace(/\bvm\b/gi, 'am');
    t = t.replace(/\bnm\b/gi, 'pm');

    if (af) {
      t = t.replace(/\bhalf\s+(\d{1,2})\b/gi, (m, h) => {
        const n = hourNum(h); if (!n || n > 12) return m; return prevHour(n) + ':30';
      });
      t = t.replace(/\bgoeie more\b/gi, 'good morning');
      t = t.replace(/\bmore\b/gi, 'tomorrow');
      t = t.replace(new RegExp('\\b(' + AF_HOUR_RE + ')\\b', 'gi'), (m, h) => String(AF_HOUR[h.toLowerCase()]));
    }
    return t;
  }

  function normalise(text){
    let t = ' ' + String(text || '') + ' ';
    t = t.replace(/[\u2018\u2019]/g, "'").replace(/[\u2013\u2014]/g, '-');
    t = t.replace(/\ba\.\s?m\b\.?/gi, 'am').replace(/\bp\.\s?m\b\.?/gi, 'pm');
    t = t.replace(/\b(\d{1,2})\s*o'? ?clock\b/gi, '$1');
    t = t.replace(/\bmidday\b/gi, 'noon');
    t = t.replace(/\bthis coming\b/gi, 'coming');
    t = t.replace(/\bthis next\b/gi, 'next');
    t = rewriteAfrikaans(t);
    t = t.replace(/\bhalf past (\w+)\b/gi, (m, h) => { const n = wordNum(h) || hourNum(h); return n ? (n + ':30') : m; });
    t = t.replace(/\bquarter past (\w+)\b/gi, (m, h) => { const n = wordNum(h) || hourNum(h); return n ? (n + ':15') : m; });
    t = t.replace(/\bquarter to (\w+)\b/gi, (m, h) => { let n = wordNum(h) || hourNum(h); if (!n) return m; n = n - 1; if (n === 0) n = 12; return n + ':45'; });
    // UK / South African English: "half ten" / "half 10" = 10:30
    t = t.replace(/\bhalf\s+(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/gi, (m, h) => {
      const n = hourNum(h); if (!n || n > 12) return m; return n + ':30';
    });
    // spoken hour words: "at ten", "ten am", "ten thirty"
    t = t.replace(new RegExp('\\b(at|around|about|by) (' + NUMW_RE + ')( (thirty|fifteen|forty five|forty-five))?\\b(?! ?(st|nd|rd|th)\\b)(?! of)', 'gi'),
      (m, p, w, _x, mins) => { const n = wordNum(w); if (n > 12) return m; const mm = mins ? ({'thirty':'30','fifteen':'15','forty five':'45','forty-five':'45'}[mins.toLowerCase()]) : null; return p + ' ' + n + (mm ? ':' + mm : ''); });
    t = t.replace(new RegExp('\\b(' + NUMW_RE + ') (am|pm)\\b', 'gi'), (m, w, ap) => { const n = wordNum(w); return n <= 12 ? n + ' ' + ap : m; });
    t = t.replace(/[,;!?]+/g, ' ').replace(/\.(?!\d)|(?<!\d)\./g, ' ').replace(/\s+/g, ' ').trim();
    return t;
  }

  function parse(text, now) {
    now = now || new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    let t = normalise(text);
    const original = t;
    let repeat = null;
    t = t.replace(/\b(?:every day|daily)\b/gi, () => { repeat = 'daily'; return ' '; });
    t = t.replace(/\b(?:every week|weekly)\b/gi, () => { repeat = repeat || 'weekly'; return ' '; });
    t = t.replace(/\b(?:every month|monthly)\b/gi, () => { repeat = repeat || 'monthly'; return ' '; });
    t = t.replace(/\b(?:every year|yearly|annually)\b/gi, () => { repeat = repeat || 'yearly'; return ' '; });
    t = t.replace(/\bevery\s+(?=(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday|tues|thurs|thur|sun|mon|tue|wed|thu|fri|sat)\b)/gi, () => {
      repeat = repeat || 'weekly';
      return ' ';
    });
    t = t.replace(/\s+/g, ' ').trim();
    const spans = []; // removed pieces
    function cut(re, fn) {
      re = new RegExp(re.source, re.flags.includes('i') ? re.flags : re.flags + 'i');
      fn = fn || function(){ return true; };
      const m = re.exec(t);
      if (!m) return null;
      const r = fn(m);
      if (r === false) return null;
      t = (t.slice(0, m.index) + ' ' + t.slice(m.index + m[0].length)).replace(/\s+/g, ' ').trim();
      return r || true;
    }

    // ---------- DATE ----------
    let date = null, dateKind = null, weekdayMention = null;
    let pendingPart = null;

    // relative
    if (!date) { const r = cut(/\bday after tomorrow\b/); if (r) { date = addDays(today, 2); dateKind = 'rel'; } }
    if (!date) { const r = cut(/\btomorrow\b/); if (r) { date = addDays(today, 1); dateKind = 'rel'; } }
    let tonight = false;
    if (/\btonight\b/i.test(t)) { tonight = true; }
    if (!date) {
      const r = cut(/\b(today|tonight|this (morning|afternoon|evening))\b/, (m) => {
        if (m[2]) pendingPart = m[2];
        return true;
      });
      if (r) { date = today; dateKind = 'rel'; }
    }

    // in N days / weeks
    if (!date) {
      cut(new RegExp('\\bin (' + NUMW_RE + '|\\d+) (days?|weeks?)\\b'), (m) => {
        const n = wordNum(m[1]); if (!n) return false;
        date = addDays(today, m[2].startsWith('week') ? n * 7 : n); dateKind = 'rel'; return true;
      });
    }

    // explicit month dates: "26 december", "26th of december", "december 26", "dec 26th"
    const ordNum = '(\\d{1,2})(?:st|nd|rd|th)?';
    const dayTok = '(?:' + ordNum + '|(?:the )?(' + ORD_RE + ')|(' + NUMW_RE + '))';
    function pickDay(m, idxs){ for (const i of idxs) if (m[i] != null) return wordNum(m[i]); return null; }
    if (!date) {
      const re1 = new RegExp('\\b(?:on )?(?:the )?' + dayTok + ' (?:of )?' + MON_RE + '\\b(?:,? (\\d{4}))?');
      cut(re1, (m) => {
        const d = pickDay(m, [1,2,3]); const mo = monthIdx(m[4]); const yr = m[5] ? +m[5] : null;
        if (!d || d < 1 || d > 31) return false;
        let y = yr || today.getFullYear();
        if (!yr && (mo < today.getMonth() || (mo === today.getMonth() && d < today.getDate()))) y++;
        if (!validDate(y, mo, d)) return false;
        date = new Date(y, mo, d); dateKind = 'explicit'; return true;
      });
    }
    if (!date) {
      const re2 = new RegExp('\\b(?:on )?' + MON_RE + ' (?:the )?' + dayTok + '\\b(?:,? (\\d{4}))?');
      cut(re2, (m) => {
        const mo = monthIdx(m[1]); const d = pickDay(m, [2,3,4]); const yr = m[5] ? +m[5] : null;
        if (!d || d < 1 || d > 31) return false;
        let y = yr || today.getFullYear();
        if (!yr && (mo < today.getMonth() || (mo === today.getMonth() && d < today.getDate()))) y++;
        if (!validDate(y, mo, d)) return false;
        date = new Date(y, mo, d); dateKind = 'explicit'; return true;
      });
    }
    // numeric dates dd/mm (South African day-first)
    if (!date) {
      cut(/\b(?:on )?(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/, (m) => {
        const d = +m[1], mo = +m[2] - 1; let y = m[3] ? (+m[3] < 100 ? 2000 + +m[3] : +m[3]) : today.getFullYear();
        if (!validDate(y, mo, d)) return false;
        if (!m[3] && new Date(y, mo, d) < today) y++;
        date = new Date(y, mo, d); dateKind = 'explicit'; return true;
      });
    }

    // weekdays: "next friday", "this monday", "coming wednesday", "on friday", "friday"
    if (!date) {
      cut(new RegExp('\\b(?:on )?(next|this|coming)? ?' + DAY_RE + '( next week)?\\b'), (m) => {
        const wd = dayIdx(m[2]); if (wd == null) return false;
        weekdayMention = wd;
        const diff = (wd - today.getDay() + 7) % 7;
        let add;
        if (m[1] === 'next' || m[3]) {
          // weekday in the following calendar week (weeks start Monday)
          const dowMon = (today.getDay() + 6) % 7; // 0 = Monday
          const mondayThisWeek = addDays(today, -dowMon);
          const wdMon = (wd + 6) % 7;
          add = Math.round((addDays(mondayThisWeek, 7 + wdMon) - today) / 86400000);
        } else {
          add = diff === 0 ? 0 : diff; // today or upcoming
        }
        date = addDays(today, add); dateKind = 'weekday'; return true;
      });
    }

    // ordinal day of month only: "on the 26th", "the 3rd", "26th"
    if (!date) {
      cut(new RegExp('\\b(?:on )?(?:the )?(\\d{1,2})(?:st|nd|rd|th)\\b(?! ?(?:am|pm)\\b)(?![:.]\\d)'), (m) => {
        const d = +m[1]; if (d < 1 || d > 31) return false;
        let y = today.getFullYear(), mo = today.getMonth();
        if (d < today.getDate()) { mo++; if (mo > 11) { mo = 0; y++; } }
        while (!validDate(y, mo, d)) { mo++; if (mo > 11) { mo = 0; y++; } }
        date = new Date(y, mo, d); dateKind = 'ordinal'; return true;
      });
      if (!date) cut(new RegExp('\\b(?:on )?the (' + ORD_RE + ')\\b'), (m) => {
        const d = wordNum(m[1]); if (!d) return false;
        let y = today.getFullYear(), mo = today.getMonth();
        if (d < today.getDate()) { mo++; if (mo > 11) { mo = 0; y++; } }
        while (!validDate(y, mo, d)) { mo++; if (mo > 11) { mo = 0; y++; } }
        date = new Date(y, mo, d); dateKind = 'ordinal'; return true;
      });
    }
    // "next week" / "this weekend"
    if (!date) { const r = cut(/\bnext week\b/); if (r) { date = addDays(today, 7); dateKind = 'rel'; } }
    if (!date) { const r = cut(/\b(?:this |next )?weekend\b/); if (r) { const diff = (6 - today.getDay() + 7) % 7; date = addDays(today, diff); dateKind = 'weekday'; } }

    // ---------- TIME ----------
    let partOfDay = pendingPart; // morning/afternoon/evening/night
    cut(/\b(?:in the |this |at )?(morning|afternoon|evening|night)\b/, (m) => { partOfDay = m[1]; return true; });
    if (tonight && !partOfDay) partOfDay = 'evening';

    let start = null, end = null; // minutes from midnight
    function to24(h, mi, ap) {
      if (ap === 'am') { if (h === 12) h = 0; }
      else if (ap === 'pm') { if (h !== 12) h += 12; }
      else if (partOfDay) {
        if (partOfDay === 'morning') { if (h === 12) h = 0; }
        else if (partOfDay === 'afternoon') { if (h < 12 && h !== 12) h = h < 12 ? h + (h === 12 ? 0 : 12) : h; if (h >= 24) h -= 12; }
        else { if (h < 12) h += 12; }
      } else {
        // no am/pm: 1-6 -> pm, 7-11 -> am, 12 -> noon
        if (h >= 1 && h <= 6) h += 12;
      }
      return h * 60 + mi;
    }
    const T = '(\\d{1,2})(?:[:.h](\\d{2}))?\\s*(am|pm)?';
    // ranges: "from 2 to 4pm", "2pm-3pm", "between 10 and 11"
    cut(new RegExp('\\b(?:from |between )?' + T + ' ?(?:-|to|till|until|and) ?' + T + '\\b'), (m) => {
      let h1 = +m[1], mi1 = m[2] ? +m[2] : 0, ap1 = m[3] || null;
      let h2 = +m[4], mi2 = m[5] ? +m[5] : 0, ap2 = m[6] || null;
      const colon = m[2] != null || m[5] != null;
      if (!ap1 && !ap2 && !colon && !/\b(from|between)\b/.test(m[0])) return false;
      if (h1 > 23 || h2 > 23 || mi1 > 59 || mi2 > 59) return false;
      if (!ap1 && ap2) { // infer first from second
        const s2 = to24(h2, mi2, ap2);
        let s1 = to24(h1, mi1, ap2); if (s1 >= s2) s1 = to24(h1, mi1, ap2 === 'pm' ? 'am' : 'pm');
        start = s1; end = s2;
      } else {
        start = to24(h1, mi1, ap1); end = to24(h2, mi2, ap2);
        if (!ap2 && end <= start && h2 <= 12) end = to24(h2, mi2, 'pm');
      }
      if (end <= start) end = start + 60;
      return true;
    });
    if (start == null) {
      cut(/\b(noon|midnight)\b/, (m) => { start = m[1] === 'noon' ? 12 * 60 : 0; return true; });
    }
    if (start == null) {
      // explicit am/pm
      cut(/\b(?:at |around |about |by |from )?(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)\b/, (m) => {
        const h = +m[1], mi = m[2] ? +m[2] : 0; if (h > 12 || mi > 59) return false;
        start = to24(h, mi, m[3]); return true;
      });
    }
    if (start == null) {
      // 24h "14:00", "14h30"
      cut(/\b(?:at |around |about |by |from )?([01]?\d|2[0-3])[:h]([0-5]\d)\b/i, (m) => { const h = +m[1]; start = (h >= 1 && h <= 12) ? to24(h, +m[2], null) : h * 60 + +m[2]; return true; });
    }
    if (start == null) {
      // "at 9", "at 10.30"
      cut(/\b(?:at|around|about|by)\s+(\d{1,2})(?:[:.](\d{2}))?\b(?!\s*(?:st|nd|rd|th))/i, (m) => {
        const h = +m[1], mi = m[2] ? +m[2] : 0; if (h > 23 || mi > 59) return false;
        start = h > 12 ? h * 60 + mi : to24(h, mi, null); return true;
      });
    }
    if (start == null) {
      // bare converted clock times such as 10:30 / 9:45 left by "half ten" or "half tien"
      cut(/\b(\d{1,2})[:.](\d{2})\b/, (m) => {
        const h = +m[1], mi = +m[2]; if (h > 23 || mi > 59) return false;
        start = h > 12 ? h * 60 + mi : to24(h, mi, null); return true;
      });
    }
    if (start == null) {
      // trailing bare hour like "church 9" – only with part of day
      if (partOfDay) cut(/\b(\d{1,2})(?:[:.](\d{2}))?\b(?!\s*(?:st|nd|rd|th))/, (m) => {
        const h = +m[1], mi = m[2] ? +m[2] : 0; if (h < 1 || h > 23 || mi > 59) return false;
        start = h > 12 ? h * 60 + mi : to24(h, mi, null); return true;
      });
    }

    let allDay = false;
    if (start == null) {
      if (partOfDay === 'morning') start = 9 * 60;
      else if (partOfDay === 'afternoon') start = 14 * 60;
      else if (partOfDay === 'evening' || partOfDay === 'night') start = 18 * 60;
      else allDay = true;
    }
    if (!date) date = today;
    if (end == null && start != null) end = Math.min(start + 60, 24 * 60 - 1);

    // ---------- TITLE ----------
    let title = t;
    // strip leading filler / command phrases
    const lead = /^(?:(?:please|hey|hi|okay|ok|so|um|uh|mishy|mishy days|can you|could you|i want to|i'd like to|i would like to|add|create|schedule|put|make|remind me|reminder|remember|note|new event|event|asseblief|voeg by|skeduleer|herinner my|onthou)\b\s*(?:to|that|me)?\s*)+/i;
    title = title.replace(lead, '');
    title = title.replace(/\bto (?:my|the) calendar\b/g, ' ');
    title = title.replace(/^(?:that|there is|there's|is|it is|it's)\s+/, '');
    title = title.replace(/^(?:on|at|for|in|the|is|op|om|die|vir|this|next|coming)\s+/, '');
    title = title.replace(/\s+(?:is|will be|at|on|for|from|to|the|in|and|om|op|die)$/, '');
    title = title.replace(/^(?:is|will be)\s+/, '');
    title = title.replace(/\s+/g, ' ').trim();
    // "X is Y" leftovers
    title = title.replace(/\s+is\s+/g, ' ');
    if (!title) title = repeat ? 'Repeating plan' : 'New event';
    title = title.charAt(0).toUpperCase() + title.slice(1);

    return {
      title,
      date: ymd(date),
      allDay,
      start: allDay ? null : pad(Math.floor(start / 60)) + ':' + pad(start % 60),
      end: allDay ? null : pad(Math.floor(end / 60)) + ':' + pad(end % 60),
      dateFound: dateKind != null,
      transcript: original,
      repeat: repeat
    };
  }

  const api = { parse, normalise };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.MishyParser = api;
})(typeof window !== 'undefined' ? window : globalThis);
