/* Data layer. One shared list of orders, kept in this browser (localStorage).
   Every order has a version number: a save made from an old version is refused, never silently overwritten. */
(function () {
  const KEY = 'orderboard.v1';
  const PEOPLE = [
    { id: 'viktor', name: 'Viktor', role: 'owner', title: 'Owner' },
    { id: 'maria', name: 'Maria', role: 'office', title: 'Office' },
    { id: 'tomas', name: 'Tomas', role: 'workshop', title: 'Workshop' },
    { id: 'elena', name: 'Elena', role: 'dispatch', title: 'Dispatch' },
  ];
  const STEPS = [
    { key: 'new', label: 'New', owner: 'office', action: 'Confirm with customer', past: 'confirmed the order with the customer' },
    { key: 'confirmed', label: 'Confirmed', owner: 'workshop', action: 'Start work', past: 'started work' },
    { key: 'making', label: 'In work', owner: 'workshop', action: 'Mark as ready', past: 'marked the order as ready' },
    { key: 'ready', label: 'Ready to ship', owner: 'dispatch', action: 'Mark as shipped', past: 'shipped the order' },
    { key: 'sent', label: 'Shipped', owner: 'dispatch', action: 'Mark as delivered', past: 'marked the order as delivered' },
    { key: 'done', label: 'Delivered', owner: null, action: null },
  ];
  const FIELDS = { customer: 'customer', contact: 'contact', address: 'address', due: 'due date', note: 'note', items: 'items' };

  const pad = (n) => String(n).padStart(2, '0');
  const iso = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const today = () => iso(new Date());
  /* Dates are plain 'YYYY-MM-DD' strings in local time; noon is used for arithmetic so a clock change never shifts the day. */
  const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && iso(new Date(s + 'T12:00:00')) === s;
  const addDays = (s, n) => { if (!isDate(s)) return ''; const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + (Math.round(Number(n)) || 0)); return iso(d); };
  const daysBetween = (a, b) => isDate(a) && isDate(b) ? Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5) : 0;
  /* Time stamps are local too ('YYYY-MM-DDTHH:MM:SS'), so the date part is the day the person saw on their clock. */
  const stamp = (d) => iso(d) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
  const cents = (n) => Math.round(Number((n * 100).toPrecision(15))) / 100;
  const stepIndex = (k) => STEPS.findIndex((s) => s.key === k);
  const person = (id) => PEOPLE.find((p) => p.id === id) || { id, name: id, role: '', title: '' };
  const ownerOf = (role) => PEOPLE.find((p) => p.role === role);

  const CUSTOMERS = [
    ['Halden Bakery', 'Ana Ruiz, 555 0141', '12 Mill Lane'], ['Brightside Dental', 'Dr. Owen Hale, 555 0167', '4 Harbour Road, floor 2'],
    ['Cedar & Stone Cafe', 'Lena Park, 555 0112', '88 Market Street'], ['Northgate Motors', 'Pavel Dimitrov, 555 0190', 'Unit 7, Northgate Estate'],
    ['Olive Tree Pharmacy', 'Sara Costa, 555 0133', '31 Church Square'], ['Marlow Fitness', 'Jon Reyes, 555 0178', '2 Station Approach'],
    ['Kestrel Architects', 'Mina Shah, 555 0125', '19 Quay Street, office 5'], ['Quay Street Books', 'Tom Arden, 555 0159', '23 Quay Street'],
  ];
  // customer, items [name, qty, unit price], created (days ago), due (days from today), step, last move (days ago), note
  const SEED = [
    [0, [['Shop front sign 240 x 60 cm', 1, 640]], 16, -4, 2, 6, 'Waiting for the customer to approve the colour proof.'],
    [3, [['Vehicle door magnets', 6, 38], ['Vinyl lettering, van', 2, 120]], 12, -2, 3, 3, ''],
    [5, [['Roll-up banner 85 x 200 cm', 4, 75]], 9, -1, 1, 7, 'Artwork arrived late.'],
    [1, [['Engraved door plates', 12, 22]], 8, 0, 2, 2, ''],
    [2, [['Menu boards A2', 6, 45], ['Table numbers', 30, 4.5]], 7, 1, 2, 1, ''],
    [4, [['Window vinyl, frosted', 3, 95]], 6, 2, 3, 1, 'Fit on site in the morning, before they open.'],
    [6, [['Exhibition backdrop 3 x 2 m', 1, 480]], 6, 3, 1, 4, ''],
    [7, [['Bookmarks, printed', 500, 0.3], ['Opening hours sign', 1, 60]], 5, 4, 2, 1, ''],
    [0, [['Paper bags, printed', 1000, 0.28]], 4, 6, 1, 2, ''],
    [3, [['Service price board', 1, 210]], 3, 7, 0, 3, 'Asked for a second quote with lighting.'],
    [5, [['Wall graphics, studio', 2, 340]], 2, 9, 0, 2, ''],
    [1, [['Reception sign, acrylic', 1, 390]], 2, 10, 1, 1, ''],
    [6, [['Site hoarding panels', 8, 110]], 1, 14, 0, 1, ''],
    [2, [['Loyalty cards', 1000, 0.09]], 1, 12, 0, 1, ''],
    [4, [['Prescription bags, printed', 2000, 0.07]], 10, 1, 4, 1, 'Leave with the pharmacist on duty.'],
    [7, [['Shelf labels', 200, 0.6]], 9, 2, 4, 2, ''],
    [0, [['Counter display stands', 4, 55]], 14, -1, 5, 1, ''], [2, [['Outdoor A-board', 2, 130]], 13, -1, 5, 2, ''],
    [5, [['Membership cards', 500, 0.35]], 15, -3, 5, 3, ''], [3, [['Number plate surrounds', 40, 6]], 12, -4, 5, 5, ''],
    [6, [['Office door signs', 9, 28]], 20, -9, 5, 9, ''], [1, [['Appointment cards', 2000, 0.05]], 24, -12, 5, 12, ''],
  ];
  /* The sample board is built around today's date. Nothing is dated on a weekend: past days fall back to the Friday, coming days move on to the Monday. */
  function seed() {
    const t = today();
    const day = (n) => { const s = addDays(t, n), w = new Date(s + 'T12:00:00').getDay(); return w === 6 ? addDays(s, n < 0 ? -1 : 2) : w === 0 ? addDays(s, n < 0 ? -2 : 1) : s; };
    const orders = SEED.map((r, i) => {
      const c = CUSTOMERS[r[0]], created = day(-r[2]), history = [{ t: created + 'T09:1' + (i % 6) + ':00', who: 'maria', what: 'created the order' }];
      for (let k = 1; k <= r[4]; k++) {
        const ago = Math.round(r[2] - (r[2] - r[5]) * k / r[4]);
        history.push({ t: day(-ago) + 'T1' + k + ':2' + (i % 6) + ':00', who: ownerOf(STEPS[k - 1].owner).id, what: STEPS[k - 1].past });
      }
      return { id: 'o' + (1041 + i), no: String(1041 + i), customer: c[0], contact: c[1], address: c[2], items: r[1].map((x) => ({ name: x[0], qty: x[1], price: x[2] })),
        due: day(r[3]), step: STEPS[r[4]].key, note: r[6], created, doneAt: r[4] === 5 ? day(-r[5]) : null, v: 1, history };
    });
    return { seq: 1040 + SEED.length, day: t, orders };
  }
  /* Sample data nobody has touched yet. It is rebuilt when the day changes, so a visitor who comes back next week does not find every order late. */
  const untouched = (s) => s.orders.length === SEED.length && s.orders.every((o, i) => o.id === 'o' + (1041 + i) && o.v === 1);

  const now = () => stamp(new Date());
  function clean(d) {
    d = d || {};
    const text = (v) => (v == null ? '' : String(v)).trim(), num = (v, max) => { const n = Number(v); return isFinite(n) && n > 0 ? Math.min(max, n) : 0; };
    return { customer: text(d.customer), contact: text(d.contact), address: text(d.address), due: isDate(d.due) ? d.due : '', note: text(d.note),
      items: (Array.isArray(d.items) ? d.items : []).filter((i) => i && text(i.name)).map((i) => ({ name: text(i.name), qty: Math.round(num(i.qty, 1e6) * 1000) / 1000, price: cents(num(i.price, 1e7)) })) };
  }
  /* Whatever is found in the browser is checked before it is used: an old or damaged copy must not break the page. */
  function repair(s) {
    if (!s || !Array.isArray(s.orders)) return null;
    const ids = new Set();
    s.orders = s.orders.filter((o) => o && typeof o === 'object' && o.id != null && !ids.has(String(o.id)) && ids.add(o.id = String(o.id)));
    s.orders.forEach((o) => {
      Object.assign(o, clean(o));
      o.no = o.no == null ? '' : String(o.no);
      if (stepIndex(o.step) < 0) o.step = STEPS[0].key;
      o.v = Number.isSafeInteger(o.v) && o.v > 0 ? o.v : 1;
      if (!isDate(o.created)) o.created = today();
      o.doneAt = o.step === 'done' && isDate(o.doneAt) ? o.doneAt : null;
      o.cancelled = isDate(o.cancelled) ? o.cancelled : null;
      o.check = typeof o.check === 'string' ? o.check : '';
      o.history = (Array.isArray(o.history) ? o.history : []).filter((h) => h && typeof h.t === 'string' && !isNaN(new Date(h.t)))
        .map((h) => ({ t: /Z$/.test(h.t) ? stamp(new Date(h.t)) : h.t, who: String(h.who || ''), what: String(h.what || '') }));
      if (!o.history.length) o.history = [{ t: o.created + 'T00:00:00', who: '', what: 'Earlier history is not available' }];
    });
    if (!Number.isSafeInteger(s.seq) || s.seq < 0) s.seq = 1040;
    return s.orders.length ? s : null;
  }

  /* cache: the list in this window. memory: used only when the browser refuses to store (private mode, storage full).
     lastRaw: the stored text the cache was read from. known: how much history the page has been told about, per order. */
  let cache = null, memory = null, lastRaw = null, known = null;
  const listeners = [];
  const mark = () => { known = new Map(cache.orders.map((o) => [o.id, o.history.length])); };
  function stored() { if (memory !== null) return memory; try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function read() {
    if (cache) return cache;
    const raw = stored();
    try { cache = repair(raw ? JSON.parse(raw) : null); } catch (e) { cache = null; }
    lastRaw = raw;
    if (!cache || (untouched(cache) && cache.day !== today())) { cache = seed(); persist(); }
    if (!known) mark();
    return cache;
  }
  /* Called before every write: if another window has saved since this one last read, start from what is stored now. */
  function sync() { if (stored() !== lastRaw) cache = null; return read(); }
  function persist() { const raw = JSON.stringify(cache); try { localStorage.setItem(KEY, raw); memory = null; } catch (e) { memory = raw; } lastRaw = raw; }
  function emit(source, news) {
    news = news || [];
    /* A save here only vouches for the order it changed; anything else another window did is still announced when its event arrives. */
    if (source === 'local' && news.length && known) news.forEach((n) => known.set(n.order.id, n.order.history.length)); else mark();
    listeners.forEach((fn) => fn(source, news));
  }
  function commit(news) { persist(); emit('local', news); }
  /* Another window saved (or this page came back from the browser's back/forward cache): reload and say what is new. */
  function remote() {
    sync();
    const news = [];
    cache.orders.forEach((o) => o.history.slice(known.has(o.id) ? known.get(o.id) : 0).forEach((h) => news.push({ order: o, h })));
    emit('remote', news.slice(-4));
  }
  window.addEventListener('storage', (e) => { if (e.key === KEY || e.key === null) remote(); });
  window.addEventListener('pageshow', (e) => { if (e.persisted && stored() !== lastRaw) remote(); });

  const get = (id) => read().orders.find((o) => o.id === id) || null;
  const nextNo = (s, taken) => { do { s.seq++; } while (taken.has(String(s.seq))); return String(s.seq); };
  function create(data, who, what, taken) {
    const s = read(), d = clean(data);
    taken = taken || new Set(s.orders.map((o) => o.no));
    const given = data && data.no != null ? String(data.no).trim() : '', no = given || nextNo(s, taken);
    taken.add(no);
    const step = STEPS[Math.max(0, stepIndex(data && data.step))].key, t = today();
    let id; do { id = 'o' + no + '-' + Math.random().toString(36).slice(2, 6); } while (s.orders.some((o) => o.id === id));
    const o = Object.assign({ id, no, step, created: t, doneAt: step !== 'done' ? null : isDate(data.doneAt) && data.doneAt <= t ? data.doneAt : data.doneAt === '' ? null : t, cancelled: null, check: data && typeof data.check === 'string' ? data.check.slice(0, 600) : '', v: 1,
      history: [{ t: now(), who, what: what || 'created the order' }] }, d);
    s.orders.push(o);
    return o;
  }
  /* Every change goes through here. baseV is the version the person was looking at.
     fn makes the change and returns the history line, or nothing when there was nothing to change. */
  function change(id, baseV, who, fn) {
    sync();
    const o = get(id);
    if (!o) return { missing: true };
    if (o.v !== baseV) return { conflict: true, order: o };
    const what = fn(o);
    if (!what) return { unchanged: true, order: o };
    o.v++; o.history.push({ t: now(), who, what });
    commit([{ order: o, h: o.history[o.history.length - 1] }]);
    return { ok: true, order: o };
  }
  const api = {
    PEOPLE, STEPS, FIELDS, today, addDays, daysBetween, stepIndex, person, ownerOf, clean,
    step: (k) => STEPS[stepIndex(k)], orders: () => read().orders, get,
    onChange: (fn) => listeners.push(fn),
    isOpen: (o) => o.step !== 'done' && !o.cancelled,
    isLate: (o) => o.step !== 'done' && !o.cancelled && !!o.due && o.due < today(),
    /* Money is added up in whole cents, line by line, so 3 x 0.10 is 0.30 and the order value equals the sum of its lines. */
    lineTotal: (i) => cents(i.qty * i.price),
    total: (o) => cents(o.items.reduce((a, i) => a + cents(i.qty * i.price), 0)),
    canAdvance: (role, o) => { const st = STEPS[stepIndex(o.step)]; return !o.cancelled && !!st && !!st.owner && (role === 'owner' || role === st.owner); },
    create(data, who) { sync(); const o = create(data, who); commit([{ order: o, h: o.history[0] }]); return o; },
    update: (id, baseV, changes, who) => change(id, baseV, who, (o) => {
      const keys = Object.keys(changes || {}).filter((k) => FIELDS[k]), next = clean(Object.assign({}, o, changes));
      if (o.cancelled) return ''; // a cancelled order is put back first, then changed
      keys.forEach((k) => { o[k] = next[k]; });
      return keys.length ? 'changed the ' + keys.map((k) => FIELDS[k]).join(', ') : '';
    }),
    move: (id, baseV, who, dir) => change(id, baseV, who, (o) => {
      const i = stepIndex(o.step), j = Math.min(STEPS.length - 1, Math.max(0, i + (dir > 0 ? 1 : -1)));
      if (j === i || o.cancelled) return '';
      o.step = STEPS[j].key; o.doneAt = o.step === 'done' ? today() : null;
      return dir > 0 ? STEPS[i].past : 'moved the order back to "' + STEPS[j].label + '"';
    }),
    /* An order that falls through is cancelled, not deleted: it stays in the list with its history and can be put back. */
    cancel: (id, baseV, who, why) => change(id, baseV, who, (o) => {
      if (o.cancelled || o.step === 'done') return '';
      o.cancelled = today(); why = String(why == null ? '' : why).trim().slice(0, 120);
      return 'cancelled the order' + (why ? ': ' + why : '');
    }),
    restore: (id, baseV, who) => change(id, baseV, who, (o) => { if (!o.cancelled) return ''; o.cancelled = null; return 'put the cancelled order back'; }),
    /* What the import asked somebody to look at stays on the order until a person says it has been looked at. */
    checked: (id, baseV, who) => change(id, baseV, who, (o) => { if (!o.check) return ''; o.check = ''; return 'checked the details that came from the Excel file'; }),
    importRows(rows, who, file) {
      const s = sync(), taken = new Set(s.orders.map((o) => o.no));
      rows = (rows || []).filter(Boolean);
      rows.forEach((r) => { if (r.no != null && String(r.no).trim()) taken.add(String(r.no).trim()); });
      rows.forEach((r) => create(r, who, 'imported the order from ' + file, taken));
      commit([]); return rows.length;
    },
    reset() { cache = seed(); commit([]); },
  };
  window.Store = api;
})();
