// Mishy Days - voice commands for plans, answers, spreadsheets, and notes
(function (root) {
  'use strict';

  const Parser = (typeof module !== 'undefined' && module.exports)
    ? require('./parser.js')
    : root.MishyParser;

  function tidy(text) {
    return String(text || '').replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, ' ').trim();
  }

  function lower(text) {
    return tidy(text).toLowerCase();
  }

  function stripLead(text) {
    return tidy(text).replace(/^(?:please|hey|hi|okay|ok|so|um|uh|mishy|asseblief)\s+/i, '');
  }

  function parseYesNo(text) {
    const t = lower(text).replace(/[.?!,]/g, '');
    if (!t) return null;
    if (/^(yes|yeah|yep|yup|yea|ok|okay|sure|save|confirm|do it|please do|right|correct|ja|juk|okei|oukei|reg so|doen dit)$/.test(t)) return 'yes';
    if (/^(no|nope|nah|cancel|stop|don't|do not|wrong|nee|moenie|los dit|kanselleer)$/.test(t)) return 'no';
    if (/^(yes|yeah|ja)\b/.test(t) && t.split(' ').length <= 4) return 'yes';
    if (/^(no|nee)\b/.test(t) && t.split(' ').length <= 4) return 'no';
    return null;
  }

  function parseChoice(text, count) {
    const t = lower(text);
    const words = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, one: 1, two: 2, three: 3, four: 4, five: 5,
      eerste: 1, tweede: 2, derde: 3, een: 1, twee: 2, drie: 3 };
    let n = null;
    const digit = t.match(/\b([1-9])\b/);
    if (digit) n = Number(digit[1]);
    if (n == null) {
      Object.keys(words).forEach((w) => {
        if (n == null && new RegExp('\\b' + w + '\\b').test(t)) n = words[w];
      });
    }
    if (n != null && n >= 1 && n <= (count || 9)) return n - 1;
    return null;
  }

  function eventQuery(text) {
    return tidy(text)
      .replace(/^(?:the|my|that|this|die|my)\s+/i, '')
      .replace(/\s+(?:event|appointment|plan|afspraak)$/i, '')
      .trim();
  }

  function parsePlanCommand(text, now) {
    const original = tidy(text);
    const t = stripLead(original);
    const low = t.toLowerCase();
    now = now || new Date();

    let m = t.match(/^(?:please\s+)?(?:cancel|delete|remove|call off|drop)\s+(?:the\s+|my\s+)?(.+)$/i)
      || t.match(/^(?:kanselleer|skrap|verwyder)\s+(?:die\s+|my\s+)?(.+)$/i);
    if (m) return { type: 'cancel', query: eventQuery(m[1]), transcript: original };

    m = t.match(/^(?:please\s+)?(?:skip|skip over)\s+(?:the\s+|my\s+)?(.+)$/i)
      || t.match(/^(?:slaan)\s+(?:die\s+)?(.+?)\s+oor$/i);
    if (m) return { type: 'skip', query: eventQuery(m[1]), transcript: original };

    m = t.match(/^(?:please\s+)?(?:rename|call)\s+(?:the\s+|my\s+)?(.+?)\s+(?:to|as)\s+(.+)$/i)
      || t.match(/^(?:hernoem|noem)\s+(?:die\s+|my\s+)?(.+?)\s+(?:na|as)\s+(.+)$/i);
    if (m) return { type: 'rename', query: eventQuery(m[1]), title: tidy(m[2]), transcript: original };

    m = t.match(/^(?:please\s+)?(?:move|reschedule|shift|change|push)\s+(?:the\s+|my\s+)?(.+?)\s+(?:to|until|till)\s+(.+)$/i)
      || t.match(/^(?:skuif|verskuif|herskeduleer|verander)\s+(?:die\s+|my\s+)?(.+?)\s+(?:na|tot)\s+(.+)$/i);
    if (m) {
      const parsed = Parser && Parser.parse ? Parser.parse(m[2], now) : null;
      return {
        type: 'move',
        query: eventQuery(m[1]),
        whenText: tidy(m[2]),
        date: parsed ? parsed.date : null,
        allDay: parsed ? parsed.allDay : true,
        start: parsed ? parsed.start : null,
        end: parsed ? parsed.end : null,
        dateFound: parsed ? parsed.dateFound : false,
        transcript: original
      };
    }

    if (/^(?:cancel|delete|remove)\b/i.test(low) || /^(?:kanselleer|skrap)\b/i.test(low)) {
      return { type: 'cancel', query: eventQuery(t.replace(/^(?:cancel|delete|remove|kanselleer|skrap)\s+/i, '')), transcript: original };
    }
    return null;
  }

  function scoreTitle(title, query) {
    const a = lower(title);
    const b = lower(query);
    if (!a || !b) return 0;
    if (a === b) return 100;
    if (a.indexOf(b) >= 0 || b.indexOf(a) >= 0) return 80;
    const words = b.split(' ').filter((w) => w.length > 2);
    const hits = words.filter((w) => a.indexOf(w) >= 0).length;
    return hits ? 40 + hits * 12 : 0;
  }

  function matchEvents(events, query) {
    const scored = [];
    (events || []).forEach((ev) => {
      const score = scoreTitle(ev.title, query);
      if (score) scored.push({ event: ev, score: score });
    });
    scored.sort((a, b) => b.score - a.score || String(a.event.date).localeCompare(String(b.event.date)));
    if (!scored.length) return [];
    const best = scored[0].score;
    return scored.filter((s) => s.score >= Math.max(40, best - 15)).map((s) => s.event);
  }

  function looksLikeHeader(value) {
    return /^(item|items|name|product|description|what|category|qty|quantity|amount|price|cost|spent|notes|got it|day|inkopie|artikel)$/i.test(String(value || '').trim());
  }

  function headerIndex(row, re) {
    for (let i = 0; i < (row || []).length; i++) {
      if (re.test(String(row[i] || ''))) return i;
    }
    return -1;
  }

  function tidyCase(text) {
    const s = tidy(text);
    if (!s) return s;
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  function moneyValue(amount) {
    const n = String(amount || '').replace(',', '.').replace(/^R\s*/i, '');
    return n;
  }

  function priceLabel(amount) {
    return 'R' + moneyValue(amount);
  }

  function parseItemAmount(text) {
    const raw = tidy(text);
    const money = /(?:^|[,\s])R\s*\d/i.test(raw) || /\brands?\b/i.test(raw);
    let item = '';
    let amount = '';
    let m = raw.match(/^(.+?)[,\s]+R\s*(\d+(?:[.,]\d{1,2})?)$/i)
      || raw.match(/^(.+?)[,\s]+(\d+(?:[.,]\d{1,2})?)\s*rands?$/i)
      || raw.match(/^R\s*(\d+(?:[.,]\d{1,2})?)\s+(.+)$/i)
      || raw.match(/^(\d+(?:[.,]\d{1,2})?)\s*rands?\s+(.+)$/i);
    if (m) {
      if (/^\d/.test(m[1]) && /[A-Za-z]/.test(m[2])) {
        amount = m[1];
        item = m[2];
      } else {
        item = m[1];
        amount = m[2];
      }
      item = tidy(item).replace(/,+$/, '');
      if (!item || /^(read|rename|create|new|add row)/i.test(item)) return null;
      return { item: tidyCase(item), amount: String(amount).replace(',', '.'), kind: 'money' };
    }
    m = raw.match(/^(\d+(?:[.,]\d+)?)\s+(.+)$/);
    if (m && !money) return { item: tidyCase(m[2]), amount: String(m[1]).replace(',', '.'), kind: 'qty' };
    m = raw.match(/^(.+?)[,\s]+(\d+(?:[.,]\d+)?)$/);
    if (m) {
      item = tidy(m[1]).replace(/,+$/, '');
      if (!item || /^(read|rename|create|new|add row)/i.test(item)) return null;
      return { item: tidyCase(item), amount: String(m[2]).replace(',', '.'), kind: money ? 'money' : 'qty' };
    }
    return null;
  }

  function parseSheetCommand(text) {
    const original = tidy(text);
    const t = stripLead(original);
    const low = t.toLowerCase();

    if (/\b(read|say|tell me|lees)\b.*\b(totals?|totale)\b/.test(low) || /^(totals|the totals|totale|lees totale)$/.test(low)) {
      return { type: 'readTotals', transcript: original };
    }
    if (/\b(read|say|tell me|lees)\b.*\b(row|ry|line)\b/.test(low) || /^(read (?:this |the )?row|lees (?:die |hierdie )?ry)$/.test(low)) {
      return { type: 'readRow', transcript: original };
    }

    let m = t.match(/^(?:please\s+)?(?:create|make|start|new)\s+(?:a\s+|an\s+)?(?:new\s+)?(?:sheet|spreadsheet|workbook)(?:\s+(?:called|named|for))?\s*(.*)$/i)
      || t.match(/^(?:nuwe|maak(?:\s+'n)?)\s+(?:blad|spreadsheet|sigblad)(?:\s+(?:genoem|met die naam))?\s*(.*)$/i)
      || t.match(/^(?:sheet|spreadsheet)\s+(?:called|named)\s+(.+)$/i);
    if (m) return { type: 'create', name: tidy(m[1]) || 'New spreadsheet', transcript: original };

    m = t.match(/^(?:please\s+)?rename(?:\s+(?:this|the))?(?:\s+(?:sheet|spreadsheet))?\s+(?:to|as)\s+(.+)$/i)
      || t.match(/^(?:hernoem)(?:\s+(?:hierdie|die))?(?:\s+(?:blad|spreadsheet))?\s+(?:na|as)\s+(.+)$/i);
    if (m) return { type: 'rename', name: tidy(m[1]), transcript: original };

    const pair = parseItemAmount(original);
    if (pair) return { type: 'addRow', item: pair.item, amount: pair.amount, kind: pair.kind, transcript: original };

    if (/^(?:put|write|enter|type)\s+/i.test(t)) {
      return { type: 'fillCell', value: tidyCase(t.replace(/^(?:put|write|enter|type)\s+/i, '')), transcript: original };
    }
    return { type: 'fillCell', value: tidyCase(original), transcript: original };
  }

  function firstEmptyRow(sheet) {
    const rows = (sheet && sheet.rows) || [];
    const start = rows[0] && rows[0].some(looksLikeHeader) ? 1 : 0;
    for (let r = start; r < rows.length; r++) {
      if (rows[r].every((cell) => !String(cell || '').trim())) return r;
    }
    return rows.length;
  }

  function columnsForPair(sheet, kind) {
    const header = (sheet && sheet.rows && sheet.rows[0]) || [];
    const hasHeader = header.some(looksLikeHeader);
    let itemCol = hasHeader ? headerIndex(header, /item|name|product|description|what|category|artikel|inkopie/i) : 0;
    if (itemCol < 0) itemCol = 0;
    let valueCol = -1;
    let place = 'column';
    if (kind === 'qty') {
      valueCol = hasHeader ? headerIndex(header, /qty|quantity|aantal/i) : 1;
    } else {
      valueCol = hasHeader ? headerIndex(header, /amount|price|cost|spent|rand|planned|prys/i) : 1;
    }
    if (valueCol < 0 && kind === 'money') {
      const notesCol = hasHeader ? headerIndex(header, /notes?|notas?/i) : -1;
      if (notesCol >= 0) {
        valueCol = notesCol;
        place = 'notes';
      } else {
        place = 'newPrice';
        valueCol = header.length;
      }
    }
    if (valueCol < 0) valueCol = Math.min(1, Math.max(0, (header.length || 1) - 1));
    if (valueCol === itemCol && place === 'column') valueCol = itemCol + 1;
    return { itemCol: itemCol, amountCol: valueCol, hasHeader: hasHeader, place: place };
  }

  function applySheetRow(sheetApi, sheet, item, amount, kind) {
    kind = kind || 'qty';
    const cols = columnsForPair(sheet, kind);
    if (cols.place === 'newPrice') {
      sheetApi.addCol(sheet);
      const headerRow = sheet.rows[0] || [];
      if (cols.hasHeader || headerRow.some(looksLikeHeader)) {
        sheetApi.setCell(sheet, 0, sheet.rows[0].length - 1, 'Price');
        cols.amountCol = sheet.rows[0].length - 1;
      } else {
        cols.amountCol = sheet.rows[0].length - 1;
      }
    }
    let row = firstEmptyRow(sheet);
    if (row >= sheet.rows.length) sheetApi.addRow(sheet);
    sheetApi.ensureSize(sheet, row + 1, Math.max(cols.itemCol, cols.amountCol) + 1);
    sheetApi.setCell(sheet, row, cols.itemCol, tidyCase(item));
    const value = kind === 'money'
      ? (cols.place === 'notes' || cols.place === 'newPrice' ? priceLabel(amount) : moneyValue(amount))
      : String(amount);
    sheetApi.setCell(sheet, row, cols.amountCol, value);
    return { row: row, itemCol: cols.itemCol, amountCol: cols.amountCol, kind: kind, place: cols.place };
  }

  function parseNoteCommand(text) {
    const original = tidy(text);
    const t = stripLead(original);
    const low = t.toLowerCase();

    if (/\b(read|say|lees)\b.*\b(notes?|lists?|notas?|lyste?)\b/.test(low) || /^(read (?:my )?notes|lees (?:my )?notas)$/.test(low)) {
      return { type: 'read', transcript: original };
    }

    let m = t.match(/^(?:please\s+)?(?:tick|check off|mark|cross off|done)\s+(?:off\s+)?(.+)$/i)
      || t.match(/^(?:merk|tik)\s+(.+?)(?:\s+af)?$/i)
      || t.match(/^(.+)\s+(?:is\s+)?(?:done|gedoen)$/i);
    if (m) return { type: 'tick', query: tidy(m[1]).replace(/^(?:off\s+)/i, ''), transcript: original };

    m = t.match(/^(?:please\s+)?(?:add\s+)?(.+?)\s+to\s+(?:the\s+|my\s+)?(.+?)(?:\s+list)?$/i)
      || t.match(/^(?:voeg\s+)?(.+?)\s+(?:by|op)\s+(?:die\s+|my\s+)?(.+?)(?:\s+lys)?$/i);
    if (m && !/^(note|nota)\b/i.test(m[1])) {
      return { type: 'listItem', text: tidy(m[1]).replace(/^add\s+/i, ''), list: tidy(m[2]), transcript: original };
    }

    m = t.match(/^(?:please\s+)?(?:new|create|make)\s+(?:a\s+)?(?:list|lys)(?:\s+(?:called|named|for|genoem))?\s*(.*)$/i);
    if (m) return { type: 'newList', name: tidy(m[1]) || 'To-do', transcript: original };

    m = t.match(/^(?:please\s+)?(?:note|nota|remember|onthou)(?:\s*[:\-]\s*|\s+)(.+)$/i);
    if (m) return { type: 'note', text: tidy(m[1]), transcript: original };

    m = t.match(/^(?:shopping|todo|to-do|to do|inkopie)(?:\s+list|\s+lys)?\s*[:\-]\s*(.+)$/i);
    if (m) {
      const list = /inkopie|shopping/i.test(t) ? 'Shopping' : 'To-do';
      return { type: 'listItem', text: tidy(m[1]), list: list, transcript: original };
    }

    return { type: 'note', text: original, transcript: original };
  }

  function routeCalendarSpeech(text, now) {
    const yesno = parseYesNo(text);
    if (yesno) return { type: 'answer', value: yesno, transcript: tidy(text) };
    const plan = parsePlanCommand(text, now);
    if (plan) return plan;
    return { type: 'create', transcript: tidy(text) };
  }

  const api = {
    parseYesNo, parseChoice, parsePlanCommand, matchEvents, scoreTitle,
    parseSheetCommand, parseItemAmount, parseNoteCommand, routeCalendarSpeech,
    firstEmptyRow, columnsForPair, applySheetRow, looksLikeHeader, tidyCase, priceLabel
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.MishyCommands = api;
})(typeof window !== 'undefined' ? window : globalThis);
