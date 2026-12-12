/* One-time move of the old Excel data: read the file, match its columns, show what will happen to every row, then import.
   The rule: a wrong value is worse than an empty one. Whatever is not certain is said on the row before anything is imported. */
(function () {
  const S = Store, U = UI, esc = U.esc;
  const SHEETJS = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';
  // Field, label, headings that certainly mean it, headings that may mean it, headings that never do. A heading that fits nothing is left for the person to match.
  const TARGETS = [
    ['no', 'Order number', /^(order|job|ref|invoice|inv|our)?\s*(no|nr|num|number|#|id|ref|reference)$|^order$|^αρ.*παραγγ/, /order|παραγγελ|#/, /date|status|phone|tel|qty|quant|total|price|value|\bby\b|note|detail|ημερ/],
    ['customer', 'Customer', /^(client|customer|company|account|buyer|πελάτης|επωνυμία|εταιρεία)s?( name)?$/, /client|customer|company|πελάτ|^name$/, /phone|tel|mail|contact|address|note|comment|\bref\b|\bno\b|number|#|\bid\b|\bpo\b|type|since|τηλ/],
    ['contact', 'Contact', /contact|phone|\btel\b|telephone|mobile|e-?mail|τηλ|επικοινων|κινητό/, null, /date/],
    ['address', 'Deliver to', /deliver(y)? (to|address)|ship(ping)? (to|address)|^address$|διεύθυνση/, /address|location|^where$/, /mail|date/],
    ['item', 'Item', /^(item|what|product|description|descr|job|goods|article|order details?|details|work|είδος|περιγραφή|προϊόν)s?$/, /item|product|descr|what|περιγραφ|προϊόν/, /price|cost|qty|quant|code|sku|date|\bno\b|number|#|total|status/],
    ['qty', 'Quantity', /^(qty|quantity|pcs|pieces|units|how many|ποσότητα|τεμάχια|τεμ)$/, /qty|quant|pcs|pieces|ποσότ|τεμ/, /price|total|cost/],
    ['price', 'Unit price', /unit price|price each|price per|^price|each$|^rate$|unit cost|^τιμή/, /price|τιμή|\beur\b|€|\bcost\b/, /total|sum|vat|tax|amount|list|σύνολο|φπα/],
    ['due', 'Due date', /\bdue\b|deadline|deliver(y)? (date|by|on)|needed|required|wanted by|promised|παράδοση|προθεσμία/, null, /order(ed)? date|created|entered|invoice|paid|payment|address/],
    ['status', 'Status', /status|^state$|stage|progress|κατάσταση/, null, /date|payment/],
    ['note', 'Note', /note|comment|remark|σχόλια|σημειώσ|παρατηρ/, /info|memo/, null]];
  // A status has to be one of these words. Anything else ("waiting for Hugo", "not delivered", "on hold") is not guessed: the order comes in as New and the row says so.
  const STATUS = [['done', /^(delivered|done|completed?|closed|finished|paid|collected|picked up|delivered ?(and|&|\+|,|\/|-) ?paid|παραδόθηκε|ολοκληρώθηκε)$/],
    ['sent', /^(shipped|sent|dispatched|posted|with (the )?courier|out for delivery|on (its|the) way|in transit|στάλθηκε)$/],
    ['ready', /^(ready|ready (to|for) (ship|go|send|dispatch|despatch|collect|collection|pick ?up|delivery|shipping)|packed|έτοιμο|έτοιμη)$/],
    ['making', /^(in progress|wip|making|in work|working|working on it|in production|production|printing|started|being made|ongoing|in the workshop|σε εξέλιξη)$/],
    ['confirmed', /^(confirmed|approved|ok|okay|accepted|go ahead|booked|επιβεβαιώθηκε|επιβεβαιωμένη)$/],
    ['new', /^(new|new order|quote|quoted|pending|open|enquiry|inquiry|draft|received|to confirm|not confirmed|unconfirmed|νέα|νέο)$/]];
  const CANCELLED = /^(cancel|void|rejected|declined|withdrawn|lost|ακυρ)/;
  const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  const pad = (n) => String(n).padStart(2, '0');
  const full = (c) => c != null && String(c).trim() !== '';
  const hn = (s) => String(s).toLowerCase().replace(/[._:]+/g, ' ').replace(/\s+/g, ' ').trim();
  const longDate = (iso) => +iso.slice(8) + ' ' + MONTHS[+iso.slice(5, 7) - 1].slice(0, 3).replace(/^./, (c) => c.toUpperCase()) + ' ' + iso.slice(0, 4);
  let st = null; // { name, sheets: [{ name, rows, h, score, n }], si, headers, cols, rows: [{ line, r }], map, order, d1904, notes, filter, all }

  function mk(y, m, d) { const t = new Date(y, m - 1, d); return t.getFullYear() === y && t.getMonth() === m - 1 && t.getDate() === d ? y + '-' + pad(m) + '-' + pad(d) : null; }
  const monthOf = (w) => { w = w.toLowerCase(); return w === 'sept' ? 9 : MONTHS.findIndex((x) => x.startsWith(w)) + 1; };
  const thisYear = () => +S.today().slice(0, 4);
  const year4 = (y) => y >= 100 ? y : 2000 + y > thisYear() + 10 ? 1900 + y : 2000 + y;
  // A date typed without a year ("18 Dec") is taken as the one closest to today, so "5 Jan" typed in December is next January.
  function nearYear(mo, d) {
    const t = S.today(); let best = null;
    [thisYear() - 1, thisYear(), thisYear() + 1].forEach((y) => { const x = mk(y, mo, d); if (x && (!best || Math.abs(S.daysBetween(t, x)) < Math.abs(S.daysBetween(t, best)))) best = x; });
    return best;
  }
  /* Returns { iso, how } or null when the text is not a date. how: 'noyear' (year was guessed), 'swap' (only possible the other way round, e.g. 12/25/2026 in a day-first file),
     'amb' (03/04/2026: day and month could be either way round; read in the given order). */
  function parseDate(v, order) {
    if (typeof v === 'number') { if (v < 20000 || v > 80000) return null; const d = new Date(Math.round((v + (st.d1904 ? 1462 : 0) - 25569) * 864e5)); return { iso: d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()) }; }
    const s = String(v).trim().replace(/^(mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?,?\s+/i, '').replace(/[ T]+\d{1,2}:\d{2}(:\d{2})?(\.\d+)?\s*([ap]\.?m\.?)?Z?$/i, '');
    const out = (iso, how) => iso ? { iso, how } : null; let m;
    if ((m = s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})$/))) return out(mk(+m[1], +m[2], +m[3]));
    if ((m = s.match(/^(\d{1,2})([\/.\-])(\d{1,2})(?:\2(\d{4}|\d{2}))?\.?$/))) {
      const a = +m[1], b = +m[3]; let d = order === 'mdy' ? b : a, mo = order === 'mdy' ? a : b, how = a <= 12 && b <= 12 && a !== b ? 'amb' : undefined;
      if (mo > 12 && d <= 12) { const x = d; d = mo; mo = x; how = 'swap'; }
      return m[4] == null ? out(nearYear(mo, d), 'noyear') : out(mk(year4(+m[4]), mo, d), how);
    }
    let d, mo, y;
    if ((m = s.match(/^(\d{1,2})(?:st|nd|rd|th)?[\s\-.\/]*([a-z]{3,9})\.?,?[\s\-.\/]*(\d{4}|\d{2})?$/i))) { d = +m[1]; mo = monthOf(m[2]); y = m[3]; }
    else if ((m = s.match(/^([a-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4})|,\s*(\d{2}))?$/i))) { d = +m[2]; mo = monthOf(m[1]); y = m[3] || m[4]; }
    if (!mo) return null;
    return y == null ? out(nearYear(mo, d), 'noyear') : out(mk(year4(+y), mo, d));
  }
  /* A number typed as text. Returns { n } (null when it cannot be read) and, for "1,250" or "1.250", amb: [1250, 1.25].
     dec is the decimal mark the rest of the column uses (',' or '.'), or '' when nothing in the column settles it: then n stays null. */
  function readNum(v, dec) {
    if (typeof v === 'number') return { n: v };
    let s = String(v).replace(/[\s  ']/g, '').replace(/€|£|\$|euros?|eur/gi, '').replace(/^[x×]|([x×]|pcs?\.?|pieces?|units?|τεμ\.?)$/gi, '');
    if (!/^-?\d[\d.,]*$/.test(s)) return { n: null };
    const sign = s[0] === '-' ? -1 : 1; s = s.replace('-', '');
    const lc = s.lastIndexOf(','), lp = s.lastIndexOf('.'); let mark = '';
    if (lc >= 0 && lp >= 0) mark = lc > lp ? ',' : '.';
    else if (lc >= 0 || lp >= 0) {
      const c = lc >= 0 ? ',' : '.', p = s.split(c);
      if (p.length === 2 && p[1].length === 3 && p[0].length <= 3 && p[0] !== '0') { const amb = [+(p[0] + p[1]), +(p[0] + '.' + p[1])]; return { n: dec ? sign * amb[dec === c ? 1 : 0] : null, amb }; }
      mark = p.length > 2 ? (c === ',' ? '.' : ',') : c;
    }
    const th = mark === ',' ? '.' : ',', cut = mark ? s.lastIndexOf(mark) : -1, ip = cut < 0 ? s : s.slice(0, cut), fp = cut < 0 ? '' : s.slice(cut + 1);
    if (/[.,]/.test(fp) || (ip.includes(th) && !new RegExp('^\\d{1,3}(\\' + th + '\\d{3})+$').test(ip))) return { n: null };
    const n = parseFloat(ip.split(th).join('') + (fp ? '.' + fp : ''));
    return { n: isFinite(n) ? sign * n : null };
  }
  // One customer, however it was typed: case, accents, punctuation, "&" or "and", "Ltd" and a leading "The" do not count. Works for Greek and other alphabets too.
  const DROP = ['ltd', 'limited', 'llc', 'inc', 'co', 'company', 'plc', 'gmbh', 'and', 'επε', 'αε', 'οε', 'ιικε', 'και'];
  function ckey(s) {
    const w = String(s).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/ς/g, 'σ').replace(/['’`.]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter((x, i) => x && !DROP.includes(x) && !(i === 0 && x === 'the'));
    return w.join(' ');
  }
  function decode(buf, notes) {
    if (buf[0] === 0xff && buf[1] === 0xfe) return new TextDecoder('utf-16le').decode(buf);
    if (buf[0] === 0xfe && buf[1] === 0xff) return new TextDecoder('utf-16be').decode(buf);
    try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch (e) { /* saved by an older program: Greek or Western European Windows text */ }
    let pair = 0, lone = 0;
    for (let i = 0; i < buf.length; i++) if (buf[i] >= 0xc0) { if (buf[i - 1] >= 0xc0 || buf[i + 1] >= 0xc0) pair++; else lone++; }
    const greek = pair > lone;
    notes.push('This file stores its letters in an older way. It was read as ' + (greek ? 'Greek' : 'Western European') + ' text: check below that names with ' + (greek ? 'Greek letters' : 'accents') + ' look right.');
    return new TextDecoder(greek ? 'windows-1253' : 'windows-1252').decode(buf);
  }
  function parseCSV(text) {
    const bare = text.slice(0, 20000).replace(/"(?:[^"]|"")*"/g, ''), count = (c) => bare.split(c).length - 1;
    const sep = [',', ';', '\t', '|'].reduce((a, c) => count(c) > count(a) ? c : a);
    const rows = []; let row = [], cur = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
      else if (c === '"') q = true; else if (c === sep) { row.push(cur); cur = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; } else cur += c;
    }
    if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
    return rows;
  }
  const script = () => new Promise((ok, no) => {
    if (window.XLSX) return ok();
    const s = document.createElement('script'); s.src = SHEETJS; s.onload = ok;
    s.onerror = () => { s.remove(); no(new Error('The part of this page that reads Excel files could not be loaded (it needs the internet the first time). Check the connection and try again, or save the sheet as CSV in Excel and choose that file.')); };
    document.head.appendChild(s);
  });
  // Sure matches first, then possible ones; every column is used for one field at most.
  function automap(headers) {
    const pairs = [], map = {}, used = new Set();
    TARGETS.forEach(([k, , sure, maybe, never], t) => { map[k] = -1; headers.forEach((raw, j) => { const x = hn(raw); if (!x || x.length > 40 || (never && never.test(x))) return; const s = sure.test(x) ? 2 : maybe && maybe.test(x) ? 1 : 0; if (s) pairs.push([s, t, j, k]); }); });
    pairs.sort((a, b) => b[0] - a[0] || a[1] - b[1] || a[2] - b[2]).forEach(([, , j, k]) => { if (map[k] < 0 && !used.has(j)) { map[k] = j; used.add(j); } });
    return map;
  }
  // The row of headings is the one, among the first 50, whose cells are all words and that names the most fields. It does not have to be the first row.
  function findHeader(rows) {
    const wordy = (c) => typeof c === 'string' && !/^[\d\s.,:\-\/€%]+$/.test(c); let h = -1, score = 0, plain = -1;
    rows.slice(0, 50).forEach((r, i) => {
      const cells = r.filter(full); if (cells.length < 2 || cells.filter(wordy).length < cells.length * 0.65) return;
      const c = Object.values(automap(r)).filter((x) => x >= 0).length; if (c > score) { score = c; h = i; }
      if (plain < 0 && cells.length >= 3) plain = i;
    });
    if (score < 2) { h = plain; score = 0; }
    return { h, score, n: h < 0 ? 0 : rows.slice(h + 1).filter((r) => r.some(full)).length };
  }
  function pick(si) {
    const sh = st.sheets[si], rows = sh.h < 0 ? [] : sh.rows.slice(sh.h + 1).map((r, i) => ({ line: sh.h + 2 + i, r })).filter((x) => x.r.some(full));
    const headers = (sh.rows[sh.h] || []).map((c) => String(c).trim()), width = rows.reduce((a, x) => Math.max(a, x.r.length), headers.length), cols = [];
    for (let i = 0; i < width; i++) { if (headers[i]) cols.push([i, headers[i]]); else if (rows.some((x) => full(x.r[i]))) cols.push([i, 'Column ' + (i + 1) + ' (no heading)']); }
    Object.assign(st, { si, headers, cols, rows, map: automap(headers), order: null, filter: 'all', all: false });
  }
  async function load(blob, name) {
    const buf = new Uint8Array(await blob.arrayBuffer()), notes = [], is = (...b) => b.every((x, i) => buf[i] === x);
    if (!buf.length) throw new Error('This file is empty.');
    const book = is(0x50, 0x4b) || is(0xd0, 0xcf, 0x11, 0xe0), utf16 = is(0xff, 0xfe) || is(0xfe, 0xff), textName = /\.(csv|tsv|txt)$/i.test(name);
    const start = buf.subarray(0, 4000), markup = String.fromCharCode(...start.subarray(0, 200)).trim()[0] === '<';
    let sheets, d1904 = false;
    if (book || (markup && !textName)) {
      await script();
      let wb;
      try { wb = XLSX.read(buf, { type: 'array' }); } catch (e) {
        throw new Error(/password/i.test(e && e.message) ? 'This file is protected with a password. Open it in Excel, save a copy without the password and choose that copy.'
          : 'This file could not be read as a spreadsheet. Open it in Excel, save it again as .xlsx or .csv and choose that copy.');
      }
      d1904 = !!(wb.Workbook && wb.Workbook.WBProps && wb.Workbook.WBProps.date1904);
      sheets = wb.SheetNames.map((n) => ({ name: n, rows: wb.Sheets[n] && wb.Sheets[n]['!ref'] ? XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '', range: 0 }) : [] }));
    } else if (!utf16 && start.some((b) => b < 9 || (b > 13 && b < 32))) throw new Error('This is not an Excel or CSV file. Choose the orders sheet itself (.xlsx, .xls or .csv).');
    else sheets = [{ name: '', rows: parseCSV(decode(buf, notes)) }];
    sheets.forEach((sh) => Object.assign(sh, findHeader(sh.rows)));
    if (!sheets.some((sh) => sh.rows.some((r) => r.some(full)))) throw new Error('There is nothing in this file: every sheet is empty.');
    const rank = (sh) => sh.h < 0 ? -1 : sh.score * 10000 + Math.min(sh.n, 9999), best = sheets.reduce((a, sh) => rank(sh) > rank(a) ? sh : a);
    if (best.h < 0) throw new Error('No row of column headings was found in this file. The import needs one row with headings such as Customer, Item and Due date, with one order on each row under it.');
    if (!best.n) throw new Error('This file has column headings (on row ' + (best.h + 1) + ') but no rows under them.');
    st = { name, sheets, notes, d1904 };
    pick(sheets.indexOf(best));
  }

  const EMPTY = /^[\s\-–—?.\/\\]*$|^(n\/?a|none|tbc|tba|unknown)$/i; // what people type when they have nothing to put
  const ABSENT = { no: 'Order number (each order gets the next free one)', contact: 'Contact', address: 'Deliver to', qty: 'Quantity (set to 1)', price: 'Unit price', due: 'Due date', status: 'Status (every order comes in as New)', note: 'Note' };
  /* What will happen to every row, and what is true of the whole file (warns, says). Nothing is changed here. */
  function build() {
    const M = st.map, has = (k) => M[k] >= 0, apps = S.orders(), warns = [], says = st.notes.slice(), sheet = st.sheets[st.si];
    const raw = (r, k) => has(k) && r[M[k]] != null ? r[M[k]] : '', text = (r, k) => String(raw(r, k)).replace(/\s+/g, ' ').trim();
    if (st.sheets.length > 1) says.push('This file has ' + st.sheets.length + ' sheets. The orders are read from "' + sheet.name + '"; the other sheets are not imported.');
    if (sheet.h < 0) warns.push('No row of column headings was found on this sheet.');
    else {
      ['customer', 'item'].forEach((k) => { if (!has(k)) warns.push('No column is matched to ' + TARGETS.find((t) => t[0] === k)[1] + '. Every order needs one: pick the column above. Until then every row is left out.'); });
      st.cols.forEach(([i, h]) => { const f = TARGETS.filter((t) => M[t[0]] === i).map((t) => t[1]); if (f.length > 1) warns.push('The column "' + h + '" is used for ' + f.join(' and ') + '. A column should be used once.'); });
      const absent = Object.keys(ABSENT).filter((k) => !has(k)).map((k) => ABSENT[k]), unused = st.cols.filter(([i]) => !TARGETS.some((t) => M[t[0]] === i)).map((c) => '"' + c[1] + '"');
      if (absent.length) says.push('Not in the file: ' + absent.join(', ') + '.');
      if (unused.length) says.push((unused.length === 1 ? 'One column of the file is not used: ' : 'Columns of the file that are not used: ') + unused.join(', ') + '.');
    }
    // One spelling per customer: the one already in the app, otherwise the one the file uses most.
    const name = new Map(apps.map((o) => [ckey(o.customer), o.customer])), count = new Map();
    st.rows.forEach(({ r }) => { const c = text(r, 'customer'), k = ckey(c); if (k && !name.has(k)) { const m = count.get(k) || count.set(k, new Map()).get(k); m.set(c, (m.get(c) || 0) + 1); } });
    count.forEach((m, k) => name.set(k, [...m].reduce((a, b) => b[1] > a[1] ? b : a)[0]));
    // 03/04/2026: 3 April or 4 March? Dates that only work one way round (25/12 or 12/25) say how the file is written.
    let dayFirst = 0, monthFirst = 0, either = 0, sample = '';
    st.rows.forEach(({ r }) => {
      const v = raw(r, 'due'), p = typeof v === 'string' && /^\D*\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d/.test(v) && parseDate(v, 'dmy'); if (!p) return;
      if (p.how === 'amb') { either++; sample = sample || v.trim(); } else if (p.how === 'swap') monthFirst++; else if (+p.iso.slice(8) > 12) dayFirst++;
    });
    const order = st.order || (monthFirst && !dayFirst ? 'mdy' : 'dmy'), mixed = dayFirst > 0 && monthFirst > 0;
    if (either) {
      const ex = '"' + sample + '" is read as ' + longDate(parseDate(sample, order).iso), way = order === 'dmy' ? 'day first' : 'month first';
      says.push(mixed ? 'Some dates in this file are written day first and some month first. The ' + either + ' that could be read either way are marked "To check" below (' + ex + ').'
        : st.order ? 'Dates are read ' + way + ', as chosen above: ' + ex + '.'
        : order === 'mdy' ? 'The dates in this file are written month first, so ' + ex + '. If that is wrong, change "Dates are written" above.'
        : dayFirst ? 'Dates are read day first, like the rest of the file: ' + ex + '.'
        : 'Dates are read day first: ' + ex + '. Nothing in this file settles it. If yours are written month first, change "Dates are written" above.');
    }
    // "1,250": 1250 or 1.25? The other prices in the column say which mark is the decimal one.
    let comma = 0, point = 0;
    st.rows.forEach(({ r }) => { const v = raw(r, 'price'); if (typeof v !== 'string') return; const s = v.replace(/[^\d.,]/g, ''); if (/,\d{1,2}$|\.\d{3},/.test(s)) comma++; else if (/\.\d{1,2}$|,\d{3}\./.test(s)) point++; });
    const dec = comma && !point ? ',' : point && !comma ? '.' : '';
    const fold = (s) => String(s).toUpperCase().replace(/\s+/g, ''), sig = (c, item, due) => ckey(c) + '|' + item.toLowerCase() + '|' + due;
    const nos = new Map(apps.map((o) => [fold(o.no), null])), inApp = new Map(), loose = new Map();
    apps.forEach((o) => o.items.forEach((i) => inApp.set(sig(o.customer, i.name, o.due), o.no)));

    const rows = st.rows.map(({ line, r }) => {
      const errs = [], notes = [], keep = [], cust = text(r, 'customer'), key = ckey(cust), item = text(r, 'item'); // keep: what the file said and could not be used; it goes into the order's note
      let customer = cust, due = '', step = 'new', qty = 1, price = null;
      if (/^(grand |sub ?)?totals?:?$/i.test(cust) || ((!key || EMPTY.test(cust)) && r.some((c) => typeof c === 'string' && /^\s*(grand |sub ?)?(totals?|sum|σύνολο)\b/i.test(c)))) { errs.push('this is a totals line, not an order'); step = ''; }
      else {
        if (!cust || EMPTY.test(cust)) errs.push('no customer name');
        else if (key) { customer = name.get(key); if (customer !== cust) notes.push('customer written "' + cust + '": filed under "' + customer + '"'); }
        if (!item || EMPTY.test(item)) errs.push('no item');
      }
      if (has('due')) {
        const v = raw(r, 'due'), shown = text(r, 'due'), p = full(v) ? parseDate(v, order) : null;
        if (!full(v)) notes.push('no due date');
        else if (!p) { notes.push('due date "' + shown + '" could not be read: left empty'); keep.push('due date "' + shown + '"'); }
        else {
          due = p.iso; const y = +due.slice(0, 4), as = longDate(due);
          if (p.how === 'noyear') notes.push('due date "' + shown + '" has no year: read as ' + as);
          else if (p.how === 'swap') notes.push('due date "' + shown + '" read as ' + as + (order === 'mdy' ? ' (day first)' : ' (month first)'));
          else if (p.how === 'amb' && mixed) notes.push('due date "' + shown + '" could be ' + longDate(parseDate(v, order === 'dmy' ? 'mdy' : 'dmy').iso) + ': read as ' + as);
          else if (y < 2000 || y > thisYear() + 2) notes.push('due date ' + (typeof v === 'number' ? 'is ' : '"' + shown + '" read as ') + as + ': check the year');
        }
      }
      if (has('status')) {
        const shown = text(r, 'status'), s = shown.toLowerCase().replace(/[\s!.?]+$/, ''), hit = STATUS.find((x) => x[1].test(s));
        if (CANCELLED.test(s)) { step = ''; if (!errs.length) errs.push('status "' + shown + '": cancelled orders are not imported'); }
        else if (hit) step = hit[0];
        else if (!shown) notes.push('no status: set to New');
        else { notes.push('status "' + shown + '" is not one of the steps: set to New'); keep.push('status "' + shown + '"'); }
      }
      if (has('qty')) {
        const v = raw(r, 'qty'), shown = text(r, 'qty'), q = full(v) ? readNum(v, '') : null;
        if (!q) notes.push('no quantity: set to 1');
        else if (q.amb) { qty = q.amb[0]; notes.push('quantity "' + shown + '" read as ' + qty); }
        else if (q.n == null || q.n < 0) { notes.push('quantity "' + shown + '" ' + (q.n == null ? 'could not be read' : 'is below zero') + ': set to 1'); keep.push('quantity "' + shown + '"'); }
        else { qty = q.n; if (!qty) notes.push('quantity is 0'); }
      }
      if (has('price')) {
        const v = raw(r, 'price'), shown = text(r, 'price'), p = full(v) ? readNum(v, dec) : null;
        if (!p) notes.push('no price');
        else if (p.amb && p.n == null) { notes.push('price "' + shown + '" could be ' + p.amb[0] + ' or ' + p.amb[1] + ': left empty'); keep.push('a price to check'); }
        else if (p.n == null || p.n < 0) { notes.push('price "' + shown + '" ' + (p.n == null ? 'could not be read' : 'is below zero') + ': left empty'); keep.push('a price to check'); }
        else { price = p.n; if (p.amb) notes.push('price "' + shown + '" read as ' + price + ', like the other prices in the file'); }
      }
      const rn = raw(r, 'no'); let no = typeof rn === 'number' ? String(rn) : String(rn).trim().replace(/^#\s*|^(no|nr)\.?\s*(?=\d)/i, '').replace(/\s+/g, ' ').replace(/^(\d+)\.0+$/, '$1');
      if (EMPTY.test(no)) no = '';
      const k = fold(no), same = sig(customer, item, due), all = same + '|' + qty + '|' + price;
      if (!errs.length && no && nos.has(k)) {
        const first = nos.get(k);
        errs.push(!first ? 'order number ' + no + ' is already in the app' : 'order number ' + no + ' is also on row ' + first.line + (first.all === all ? ', with the same details: it is imported once' : ', with different details: only row ' + first.line + ' is imported'));
      } else if (!errs.length && !no) {
        if (inApp.has(same)) errs.push('already in the app as order #' + inApp.get(same) + ' (same customer, item and due date)');
        else { if (has('no')) notes.push('no order number: it gets the next free one'); if (loose.has(same)) notes.push('same customer, item and due date as row ' + loose.get(same) + ': check it is not entered twice'); }
      }
      if (!errs.length) { if (no) nos.set(k, { line, all }); else loose.set(same, line); }
      return { line, state: errs.length ? 'skip' : notes.length ? 'look' : 'ok', msgs: errs.length ? errs : notes, keep, price,
        order: { no, customer, contact: text(r, 'contact'), address: text(r, 'address'), due, step, note: text(r, 'note'), items: [{ name: item, qty, price: price || 0 }], doneAt: step === 'done' ? (due && due <= S.today() ? due : '') : null } };
    });
    return { rows, warns, says, order, askOrder: either > 0 || monthFirst > 0 };
  }

  U.loadXlsx = script; // the same Excel code writes the file that "Download as Excel" saves
  U.views.import = (el) => {
    if (!st) {
      el.innerHTML = '<div class="pagehead"><div><h2>Bring in the Excel file</h2><p class="muted">Done once, at the start. Nothing is imported until you have seen what will happen to every row.</p></div></div>' +
        '<div class="panel"><p>Choose the orders file (.xlsx, .xls or .csv). It is read in this browser and is not uploaded anywhere.</p>' +
        '<div class="actions"><button type="button" class="primary" id="usesample">Use the sample file</button><label class="filebtn">Choose a file<input type="file" id="file" accept=".xlsx,.xlsm,.xls,.ods,.csv,.tsv,.txt"></label>' +
        '<a href="samples/old-orders.xlsx" download>Download the sample file</a></div><p class="err" id="ierr" role="alert" hidden></p>' +
        '<p class="muted">The sample is a typical shared sheet: a title row above the headings, dates typed several different ways, one customer spelled four ways, a repeated order number, a cancelled order, a totals line at the bottom, and a few rows with something missing.</p></div>';
      const say = (cls, t) => { const x = U.$('ierr'); if (x) { x.hidden = false; x.className = cls; x.textContent = t; } };
      const run = (p) => { say('muted', 'Reading the file…'); p.then(() => U.render()).catch((e) => { st = null; say('err', (e && e.message) || String(e)); }); };
      U.$('usesample').onclick = () => run(fetch('samples/old-orders.xlsx').then((r) => { if (!r.ok) throw new Error('The sample file could not be loaded.'); return r.blob(); }, () => { throw new Error('The sample file could not be loaded. Check the connection and try again.'); }).then((b) => load(b, 'old-orders.xlsx')));
      U.$('file').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) run(load(f, f.name)); };
      return;
    }
    const B = build(), rowsOut = B.rows, sheet = st.sheets[st.si], CAP = 300, good = rowsOut.filter((x) => x.state !== 'skip');
    const cnt = { all: rowsOut.length, ok: 0, look: 0, skip: 0 }; rowsOut.forEach((x) => cnt[x.state]++);
    if (!cnt[st.filter]) st.filter = 'all';
    const shown = st.filter === 'all' ? rowsOut : rowsOut.filter((x) => x.state === st.filter), part = st.all ? shown : shown.slice(0, CAP);
    const label = { ok: 'Ready', look: 'To check', skip: 'Left out' };
    const list = (attr, name, opts, cur) => '<label>' + name + '<select ' + attr + '>' + opts.map(([v, t]) => '<option value="' + v + '"' + (v === cur ? ' selected' : '') + '>' + esc(t) + '</option>').join('') + '</select></label>';
    const cols = [[-1, '(not in the file)']].concat(st.cols), tile = (c, k, l, s) => '<div class="tile ' + c + '"><span class="n">' + cnt[k] + '</span><span class="l">' + l + '</span><span class="s">' + s + '</span></div>';
    el.innerHTML = '<div class="pagehead"><div><h2>' + esc(st.name) + '</h2><p class="muted">' + U.plural(rowsOut.length, 'row') + ' found' + (sheet.name ? ' on the sheet "' + esc(sheet.name) + '"' : '') +
      (sheet.h < 0 ? '' : ', under the headings on row ' + (sheet.h + 1)) + '. Check the columns, then the rows. Nothing is imported until you press the button at the bottom.</p></div><button type="button" id="other">Choose another file</button></div>' +
      '<section class="panel"><h3>1. Which column is which</h3><div class="mapgrid">' + (st.sheets.length > 1 ? list('id="sheet"', 'Sheet', st.sheets.map((s, i) => [i, s.name + (s.h < 0 ? ' (no headings found)' : ' (' + U.plural(s.n, 'row') + ')')]), st.si) : '') +
      TARGETS.map(([k, name]) => list('data-map="' + k + '"', name, cols, st.map[k])).join('') +
      (B.askOrder ? list('id="order"', 'Dates are written', [['dmy', 'Day first: 03/04 is 3 April'], ['mdy', 'Month first: 03/04 is 4 March']], B.order) : '') + '</div>' +
      B.warns.map((w) => '<p class="banner warn" role="alert">' + esc(w) + '</p>').join('') + B.says.map((s) => '<p class="muted">' + esc(s) + '</p>').join('') + '</section>' +
      '<section class="panel"><h3>2. What will happen</h3><div class="tiles small">' + tile('good', 'ok', 'Ready', 'imported as they are') + tile('warn', 'look', 'To check', 'imported; the row says what to check') + tile('bad', 'skip', 'Left out', 'not imported; the row says why') + '</div>' +
      (rowsOut.length > 10 && cnt.look + cnt.skip ? '<div class="actions" role="group" aria-label="Rows shown">' + [['all', 'All rows'], ['look', 'To check'], ['skip', 'Left out']].filter((f) => cnt[f[0]]).map(([k, t]) =>
        '<button type="button" data-f="' + k + '" aria-pressed="' + (st.filter === k) + '">' + (st.filter === k ? '<b>' + t + ' (' + cnt[k] + ')</b>' : t + ' (' + cnt[k] + ')') + '</button>').join('') + '</div>' : '') +
      '<div class="tablewrap tall"><table class="orders imp stack"><thead><tr><th>Row</th><th>Order</th><th>Customer</th><th>Item</th><th class="num">Qty</th><th class="num">Unit price</th><th>Due</th><th>Step</th><th>Result</th></tr></thead><tbody>' +
      part.map((x) => '<tr class="' + x.state + '"><td data-h="Row">' + x.line + '</td><td data-h="Order">' + esc(x.order.no || '-') + '</td><td class="main">' + esc(x.order.customer || '-') + '</td><td class="clip" data-h="Item">' + esc(x.order.items[0].name || '-') + '</td>' +
        '<td class="num" data-h="Qty">' + x.order.items[0].qty + '</td><td class="num" data-h="Unit price">' + (x.price == null ? '-' : U.money(x.price)) + '</td><td data-h="Due">' + (x.order.due ? longDate(x.order.due) : '-') + '</td>' +
        '<td data-h="Step">' + (x.order.step ? esc(S.step(x.order.step).label) : '-') + '</td><td class="wide"><b>' + label[x.state] + '</b>' + (x.msgs.length ? '<br><span class="muted">' + esc(x.msgs.join('; ')) + '</span>' : '') + '</td></tr>').join('') + '</tbody></table></div>' +
      (part.length < shown.length ? '<p class="muted">The first ' + CAP + ' of ' + shown.length + ' rows are shown. <button type="button" class="link" id="showall">Show all ' + shown.length + '</button></p>' : '') +
      '<div class="actions"><button type="button" class="primary" id="doimport"' + (good.length ? '' : ' disabled') + '>Import ' + U.plural(good.length, 'order') + '</button><span class="muted">' +
      (!good.length ? 'Nothing to import: every row is already in the app or is left out for the reason on its row.' : cnt.skip ? 'Rows left out stay in the Excel file; fix them there or type them in by hand.' : 'Every row will be imported.') + '</span></div></section>';
    const again = (sel) => { U.render(); const x = sel && el.querySelector(sel); if (x) x.focus(); };
    el.querySelectorAll('[data-map]').forEach((s) => { s.onchange = () => { st.map[s.dataset.map] = +s.value; again('[data-map="' + s.dataset.map + '"]'); }; });
    el.querySelectorAll('[data-f]').forEach((b) => { b.onclick = () => { st.filter = b.dataset.f; st.all = false; again('[data-f="' + b.dataset.f + '"]'); }; });
    if (U.$('sheet')) U.$('sheet').onchange = (e) => { pick(+e.target.value); again('#sheet'); };
    if (U.$('order')) U.$('order').onchange = (e) => { st.order = e.target.value; again('#order'); };
    if (U.$('showall')) U.$('showall').onclick = () => { st.all = true; again(); };
    U.$('other').onclick = () => { st = null; U.render(); };
    U.$('doimport').onclick = () => {
      const name = st.name, orders = good.map((x) => Object.assign({}, x.order, { note: [x.order.note, x.keep.length ? '[In the Excel file: ' + x.keep.join(', ') + ']' : ''].filter(Boolean).join(' '), check: x.state === 'look' ? x.msgs.join('; ') : '' }));
      st = null;
      const c = S.importRows(orders, U.me().id, name);
      U.toast('<b>' + U.plural(c, 'order') + '</b> imported from ' + esc(name) + '. Each one says so in its history.' + (cnt.look === 1 ? ' One had something to check: it is listed here, and it says what to check.' : cnt.look ? ' ' + cnt.look + ' had something to check: they are listed here, and each one says what to check.' : '') + (cnt.skip ? ' ' + U.plural(cnt.skip, 'row') + ' left out.' : ''), 9000); U.showFilter(cnt.look ? 'check' : 'open'); U.go('all');
    };
  };
})();
