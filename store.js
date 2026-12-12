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
  const addDays = (s, n) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return iso(d); };
  const daysBetween = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5);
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
    [4, [['Window vinyl, frosted', 3, 95]], 6, 2, 3, 1, 'Fit on site Thursday morning.'],
    [6, [['Exhibition backdrop 3 x 2 m', 1, 480]], 6, 3, 1, 4, ''],
    [7, [['Bookmarks, printed', 500, 0.3], ['Opening hours sign', 1, 60]], 5, 4, 2, 1, ''],
    [0, [['Paper bags, printed', 1000, 0.28]], 4, 6, 1, 2, ''],
    [3, [['Service price board', 1, 210]], 3, 7, 0, 3, 'Asked for a second quote with lighting.'],
    [5, [['Wall graphics, studio', 2, 340]], 2, 9, 0, 2, ''],
    [1, [['Reception sign, acrylic', 1, 390]], 2, 10, 1, 1, ''],
    [6, [['Site hoarding panels', 8, 110]], 1, 14, 0, 1, ''],
    [2, [['Loyalty cards', 1000, 0.09]], 1, 12, 0, 1, ''],
    [4, [['Prescription bags, printed', 2000, 0.07]], 10, 1, 4, 1, 'Courier collects before 10:00.'],
    [7, [['Shelf labels', 200, 0.6]], 9, 2, 4, 2, ''],
    [0, [['Counter display stands', 4, 55]], 14, -6, 5, 1, ''], [2, [['Outdoor A-board', 2, 130]], 13, -5, 5, 2, ''],
    [5, [['Membership cards', 500, 0.35]], 15, -3, 5, 3, ''], [3, [['Number plates surrounds', 40, 6]], 12, -4, 5, 5, ''],
    [6, [['Office door signs', 9, 28]], 20, -9, 5, 9, ''], [1, [['Appointment cards', 2000, 0.05]], 24, -12, 5, 12, ''],
  ];
  function seed() {
    const t = today();
    const orders = SEED.map((r, i) => {
      const c = CUSTOMERS[r[0]], created = addDays(t, -r[2]), history = [{ t: created + 'T09:1' + (i % 6) + ':00', who: 'maria', what: 'created the order' }];
      for (let k = 1; k <= r[4]; k++) {
        const ago = Math.round(r[2] - (r[2] - r[5]) * k / r[4]);
        history.push({ t: addDays(t, -ago) + 'T1' + (k % 6) + ':2' + (i % 6) + ':00', who: ownerOf(STEPS[k - 1].owner).id, what: STEPS[k - 1].past });
      }
      return { id: 'o' + (1041 + i), no: String(1041 + i), customer: c[0], contact: c[1], address: c[2], items: r[1].map((x) => ({ name: x[0], qty: x[1], price: x[2] })),
        due: addDays(t, r[3]), step: STEPS[r[4]].key, note: r[6], created, doneAt: r[4] === 5 ? addDays(t, -r[5]) : null, v: 1, history };
    });
    return { seq: 1041 + SEED.length, orders };
  }

  let cache = null, memory = null;
  const listeners = [];
  function read() {
    if (cache) return cache;
    let raw = null;
    try { raw = localStorage.getItem(KEY); } catch (e) { raw = memory; }
    try { cache = raw ? JSON.parse(raw) : null; } catch (e) { cache = null; }
    if (!cache || !Array.isArray(cache.orders)) { cache = seed(); persist(); }
    return cache;
  }
  function persist() { const raw = JSON.stringify(cache); try { localStorage.setItem(KEY, raw); } catch (e) { memory = raw; } }
  function emit(source, news) { listeners.forEach((fn) => fn(source, news || [])); }
  function commit(news) { persist(); emit('local', news); }
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY) return;
    const before = new Map((cache ? cache.orders : []).map((o) => [o.id, o.history.length]));
    cache = null; read();
    const news = [];
    cache.orders.forEach((o) => o.history.slice(before.has(o.id) ? before.get(o.id) : 0).forEach((h) => news.push({ order: o, h })));
    emit('remote', news.slice(-4));
  });

  const now = () => new Date().toISOString();
  const get = (id) => read().orders.find((o) => o.id === id) || null;
  function clean(d) {
    return { customer: String(d.customer || '').trim(), contact: String(d.contact || '').trim(), address: String(d.address || '').trim(), due: d.due || '', note: String(d.note || '').trim(),
      items: (d.items || []).filter((i) => String(i.name || '').trim()).map((i) => ({ name: String(i.name).trim(), qty: Math.max(0, Number(i.qty) || 0), price: Math.max(0, Number(i.price) || 0) })) };
  }
  function create(data, who, what) {
    const s = read(), d = clean(data), no = data.no ? String(data.no) : String(++s.seq);
    const step = STEPS[Math.max(0, stepIndex(data.step))].key;
    const o = Object.assign({ id: 'o' + no + '-' + Math.random().toString(36).slice(2, 6), no, step, created: today(), doneAt: step === 'done' ? (data.doneAt || today()) : null, v: 1,
      history: [{ t: now(), who, what: what || 'created the order' }] }, d);
    s.orders.push(o);
    return o;
  }
  /* Every change goes through here. baseV is the version the person was looking at. */
  function change(id, baseV, who, fn) {
    const o = get(id);
    if (!o) return { missing: true };
    if (o.v !== baseV) return { conflict: true, order: o };
    const what = fn(o);
    o.v++; o.history.push({ t: now(), who, what });
    commit([{ order: o, h: o.history[o.history.length - 1] }]);
    return { ok: true, order: o };
  }
  const api = {
    PEOPLE, STEPS, FIELDS, today, addDays, daysBetween, stepIndex, person, ownerOf, clean,
    step: (k) => STEPS[stepIndex(k)], orders: () => read().orders, get,
    onChange: (fn) => listeners.push(fn),
    isLate: (o) => o.step !== 'done' && !!o.due && o.due < today(),
    total: (o) => o.items.reduce((a, i) => a + i.qty * i.price, 0),
    canAdvance: (role, o) => { const st = STEPS[stepIndex(o.step)]; return !!st.owner && (role === 'owner' || role === st.owner); },
    create(data, who) { const o = create(data, who); commit([{ order: o, h: o.history[0] }]); return o; },
    update: (id, baseV, changes, who) => change(id, baseV, who, (o) => { Object.assign(o, changes); return 'changed the ' + Object.keys(changes).map((k) => FIELDS[k] || k).join(', '); }),
    move: (id, baseV, who, dir) => change(id, baseV, who, (o) => {
      const i = stepIndex(o.step), j = Math.min(STEPS.length - 1, Math.max(0, i + dir));
      o.step = STEPS[j].key; o.doneAt = o.step === 'done' ? today() : null;
      return dir > 0 ? STEPS[i].past : 'moved the order back to "' + STEPS[j].label + '"';
    }),
    importRows(rows, who, file) { rows.forEach((r) => create(r, who, 'imported the order from ' + file)); commit([]); return rows.length; },
    reset() { cache = seed(); commit([]); },
  };
  window.Store = api;
})();
