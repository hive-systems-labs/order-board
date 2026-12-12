/* One-time move of the old Excel data: read the file, match its columns, show every row that needs a look, then import. */
(function () {
  const S = Store, U = UI, esc = U.esc;
  const SHEETJS = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';
  const TARGETS = [['no', 'Order number', /order|number|#|ref|^no\.?$/i], ['customer', 'Customer', /client|customer|company|name/i], ['contact', 'Contact', /contact|phone|tel|mail/i],
    ['address', 'Deliver to', /deliver to|address|ship to/i], ['item', 'Item', /item|what|product|descr|job/i], ['qty', 'Quantity', /qty|quant|pcs/i], ['price', 'Unit price', /price|eur|cost|rate/i],
    ['due', 'Due date', /due|deadline|date/i], ['status', 'Status', /status|state|stage/i], ['note', 'Note', /note|comment|remark/i]];
  const STATUS = [['done', /deliver|done|complet|closed|finish|paid/i], ['sent', /ship|sent|dispatch|courier/i], ['ready', /ready|pack/i], ['making', /progress|wip|making|work|production|print/i], ['confirmed', /confirm|approved|ok/i], ['new', /new|quote|pending|wait/i]];
  const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const pad = (n) => String(n).padStart(2, '0');
  let st = null; // { name, headers, rows, map }

  function mk(y, m, d) { const t = new Date(y, m - 1, d); return t.getFullYear() === y && t.getMonth() === m - 1 && t.getDate() === d ? y + '-' + pad(m) + '-' + pad(d) : null; }
  function parseDate(v) {
    if (v === '' || v == null) return null;
    if (typeof v === 'number') { if (v < 20000 || v > 80000) return null; const d = new Date(Math.round((v - 25569) * 864e5)); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); }
    const s = String(v).trim(); let m;
    if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return mk(+m[1], +m[2], +m[3]);
    if ((m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})$/))) { let d = +m[1], mo = +m[2], y = +m[3]; if (y < 100) y += 2000; if (mo > 12 && d <= 12) { const x = d; d = mo; mo = x; } return mk(y, mo, d); }
    if ((m = s.match(/^(\d{1,2})(?:st|nd|rd|th)?[\s\-]+([A-Za-z]{3,})\.?,?\s*(\d{4})?$/))) { const mo = MON.indexOf(m[2].slice(0, 3).toLowerCase()); return mo < 0 ? null : mk(m[3] ? +m[3] : +S.today().slice(0, 4), mo + 1, +m[1]); }
    return null;
  }
  function num(v) { if (typeof v === 'number') return v; let s = String(v || '').replace(/[^\d.,\-]/g, ''); s = s.includes(',') && !s.includes('.') ? s.replace(',', '.') : s.replace(/,/g, ''); const n = parseFloat(s); return isFinite(n) ? n : 0; }
  const ckey = (s) => String(s).toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9 ]/g, ' ').replace(/\b(ltd|limited|llc|inc|co|company)\b/g, ' ').replace(/\s+/g, ' ').trim();
  function parseCSV(text) {
    const sep = (text.split('\n')[0].match(/;/g) || []).length > (text.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
    const rows = []; let row = [], cur = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
      else if (c === '"') q = true; else if (c === sep) { row.push(cur); cur = ''; } else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; } else if (c !== '\r') cur += c;
    }
    if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
    return rows;
  }
  const script = () => new Promise((ok, no) => { if (window.XLSX) return ok(); const s = document.createElement('script'); s.src = SHEETJS; s.onload = ok; s.onerror = () => no(new Error('The Excel reader could not be loaded. Save the sheet as CSV and try again.')); document.head.appendChild(s); });
  async function load(blob, name) {
    let rows;
    if (/\.csv$/i.test(name)) rows = parseCSV(await blob.text());
    else { await script(); const wb = XLSX.read(await blob.arrayBuffer(), { type: 'array' }); rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: '' }); }
    const filled = (r) => r.filter((c) => String(c).trim() !== '').length, h = rows.findIndex((r) => filled(r) >= 3);
    if (h < 0) throw new Error('No table was found in this file.');
    const headers = rows[h].map((c) => String(c).trim()), used = new Set(), map = {};
    TARGETS.forEach(([k, , re]) => { const i = headers.findIndex((x, j) => x && !used.has(j) && re.test(x)); map[k] = i; if (i >= 0) used.add(i); });
    st = { name, headers, rows: rows.slice(h + 1).map((r, i) => ({ line: h + 2 + i, r })).filter((x) => filled(x.r)), map };
  }

  function build() {
    const known = new Map(S.orders().map((o) => [ckey(o.customer), o.customer])), nos = new Set(S.orders().map((o) => o.no));
    return st.rows.map(({ line, r }) => {
      const cell = (k) => st.map[k] >= 0 && r[st.map[k]] != null ? r[st.map[k]] : '', errs = [], notes = [];
      let customer = String(cell('customer')).trim();
      if (!customer) errs.push('no customer name');
      else { const k = ckey(customer); if (known.has(k)) { if (known.get(k) !== customer) notes.push('customer written "' + customer + '", filed under "' + known.get(k) + '"'); customer = known.get(k); } else known.set(k, customer); }
      const no = String(cell('no')).trim().replace(/^#/, '').replace(/\.0$/, ''), item = String(cell('item')).trim();
      if (no && nos.has(no)) errs.push('order number ' + no + ' is already in the list');
      if (!item) errs.push('no item');
      if (!no && !errs.length) notes.push('no order number: it gets the next free one');
      const rawDue = cell('due'), due = parseDate(rawDue);
      if (!due) notes.push(rawDue === '' ? 'no due date' : 'due date "' + rawDue + '" could not be read');
      const rawSt = String(cell('status')).trim(), hit = STATUS.find((x) => x[1].test(rawSt));
      if (rawSt && !hit) notes.push('status "' + rawSt + '" is not known: set to New');
      if (!errs.length && no) nos.add(no);
      const step = hit ? hit[0] : 'new';
      return { line, state: errs.length ? 'skip' : notes.length ? 'look' : 'ok', msgs: errs.concat(notes),
        order: { no, customer, contact: String(cell('contact')), address: String(cell('address')), due: due || '', step, note: String(cell('note')), items: [{ name: item, qty: num(cell('qty')) || 1, price: num(cell('price')) }], doneAt: step === 'done' ? (due || S.today()) : null } };
    });
  }

  U.views.import = (el) => {
    if (!st) {
      el.innerHTML = '<div class="pagehead"><div><h2>Bring in the Excel file</h2><p class="muted">Done once, at the start. Nothing is imported until you have seen what will happen to every row.</p></div></div>' +
        '<div class="panel"><p>Choose the orders file (.xlsx or .csv). It is read in this browser and is not uploaded anywhere.</p>' +
        '<div class="actions"><button type="button" class="primary" id="usesample">Use the sample file</button><label class="filebtn">Choose a file<input type="file" id="file" accept=".xlsx,.xls,.csv"></label>' +
        '<a href="samples/old-orders.xlsx" download>Download the sample file</a></div><p class="err" id="ierr" role="alert" hidden></p>' +
        '<p class="muted">The sample is a typical shared sheet: a title row above the headers, dates typed three different ways, one customer spelled four ways, a repeated order number, and a few rows with something missing.</p></div>';
      const run = (p) => p.then(() => U.render()).catch((e) => { st = null; const x = U.$('ierr'); x.hidden = false; x.textContent = e.message || String(e); });
      U.$('usesample').onclick = () => run(fetch('samples/old-orders.xlsx').then((r) => { if (!r.ok) throw new Error('The sample file could not be loaded.'); return r.blob(); }).then((b) => load(b, 'old-orders.xlsx')));
      U.$('file').onchange = (e) => { const f = e.target.files[0]; if (f) run(load(f, f.name)); };
      return;
    }
    const rowsOut = build(), n = (s) => rowsOut.filter((x) => x.state === s).length, good = rowsOut.filter((x) => x.state !== 'skip');
    const label = { ok: 'Ready', look: 'Imported, needs a look', skip: 'Left out' };
    el.innerHTML = '<div class="pagehead"><div><h2>' + esc(st.name) + '</h2><p class="muted">' + U.plural(rowsOut.length, 'row') + ' found. Check the columns, then the rows.</p></div><button type="button" id="other">Choose another file</button></div>' +
      '<section class="panel"><h3>1. Which column is which</h3><div class="mapgrid">' + TARGETS.map(([k, name]) => '<label>' + name + '<select data-map="' + k + '"><option value="-1">(not in the file)</option>' +
        st.headers.map((h, i) => h ? '<option value="' + i + '"' + (st.map[k] === i ? ' selected' : '') + '>' + esc(h) + '</option>' : '').join('') + '</select></label>').join('') + '</div></section>' +
      '<section class="panel"><h3>2. What will happen</h3><div class="tiles small"><div class="tile good"><span class="n">' + n('ok') + '</span><span class="l">Ready</span></div><div class="tile warn"><span class="n">' + n('look') + '</span><span class="l">Imported, need a look</span></div>' +
      '<div class="tile bad"><span class="n">' + n('skip') + '</span><span class="l">Left out</span></div></div>' +
      '<div class="tablewrap tall"><table class="orders imp"><thead><tr><th>Row</th><th>Order</th><th>Customer</th><th>Item</th><th>Due</th><th>Step</th><th>Result</th></tr></thead><tbody>' +
      rowsOut.map((x) => '<tr class="' + x.state + '"><td>' + x.line + '</td><td>' + esc(x.order.no || '-') + '</td><td>' + esc(x.order.customer || '-') + '</td><td class="clip">' + esc(x.order.items[0].name || '-') + '</td><td>' + (x.order.due ? U.fmtDate(x.order.due) : '-') + '</td>' +
        '<td>' + esc(S.step(x.order.step).label) + '</td><td><b>' + label[x.state] + '</b>' + (x.msgs.length ? '<br><span class="muted">' + esc(x.msgs.join('; ')) + '</span>' : '') + '</td></tr>').join('') + '</tbody></table></div>' +
      '<div class="actions"><button type="button" class="primary" id="doimport"' + (good.length ? '' : ' disabled') + '>Import ' + U.plural(good.length, 'order') + '</button><span class="muted">Rows left out stay in the Excel file; fix them there or type them in by hand.</span></div></section>';
    el.querySelectorAll('[data-map]').forEach((s) => { s.onchange = () => { st.map[s.dataset.map] = +s.value; U.render(); }; });
    U.$('other').onclick = () => { st = null; U.render(); };
    U.$('doimport').onclick = () => {
      const name = st.name, c = S.importRows(good.map((x) => x.order), U.me().id, name);
      st = null; U.toast('<b>' + U.plural(c, 'order') + '</b> imported from ' + esc(name) + '. Each one says so in its history.', 8000); U.go('all');
    };
  };
})();
