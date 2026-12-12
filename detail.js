/* One order: its details and history, the edit form, and what happens when two people change it at once. */
(function () {
  const S = Store, U = UI, esc = U.esc, dlg = document.getElementById('dlg');
  let open = null; // { id, mode: 'view' | 'edit' | 'new' | 'conflict', base }
  const snap = (o) => JSON.parse(JSON.stringify(o));
  const KEYS = Object.keys(S.FIELDS);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const changed = (a, b) => KEYS.filter((k) => !same(a[k], b[k]));
  const show = (k, v) => k === 'items' ? U.itemsText({ items: v }) : k === 'due' ? U.fmtDate(v) : (v || '(empty)');
  const canEdit = () => ['office', 'owner'].includes(U.me().role);
  function paint(html) { dlg.innerHTML = html; if (!dlg.open) dlg.showModal(); }
  function close() { open = null; if (dlg.open) dlg.close(); }
  dlg.addEventListener('close', () => { if (!dlg.open) open = null; });
  dlg.addEventListener('click', (e) => { if (e.target === dlg) close(); });

  function view(id) {
    const o = S.get(id); if (!o) return close();
    open = { id, mode: 'view' };
    const role = U.me().role, d = U.dueText(o), i = S.stepIndex(o.step), st = S.STEPS[i], money = U.showsMoney();
    const waiting = st.owner ? S.ownerOf(st.owner) : null;
    paint('<div class="dhead"><div><span class="no">Order #' + esc(o.no) + '</span><h2 id="dtitle">' + esc(o.customer) + '</h2></div><button type="button" class="x" data-close aria-label="Close">×</button></div>' +
      '<ol class="track">' + S.STEPS.map((s, k) => '<li class="' + (k < i ? 'past' : k === i ? 'now' : '') + '">' + esc(s.label) + '</li>').join('') + '</ol>' +
      '<p class="status"><span class="due ' + d.c + '">' + d.t + '</span>' + (waiting ? ' · waiting on <b>' + esc(waiting.name) + '</b> (' + esc(waiting.title) + ')' : ' · delivered ' + U.fmtDate(o.doneAt)) + '</p>' +
      '<dl class="facts">' + (role !== 'workshop' ? '<dt>Contact</dt><dd>' + esc(o.contact || '-') + '</dd><dt>Deliver to</dt><dd>' + esc(o.address || '-') + '</dd>' : '') +
      '<dt>Due</dt><dd>' + U.fmtDate(o.due) + '</dd>' + (o.note ? '<dt>Note</dt><dd>' + esc(o.note) + '</dd>' : '') + '</dl>' +
      '<table class="items"><thead><tr><th>Item</th><th class="num">Qty</th>' + (money ? '<th class="num">Unit</th><th class="num">Total</th>' : '') + '</tr></thead><tbody>' +
      o.items.map((x) => '<tr><td>' + esc(x.name) + '</td><td class="num">' + x.qty + '</td>' + (money ? '<td class="num">' + U.money(x.price) + '</td><td class="num">' + U.money(x.qty * x.price) + '</td>' : '') + '</tr>').join('') +
      (money ? '<tr class="sum"><td colspan="3">Order value</td><td class="num">' + U.money(S.total(o)) + '</td></tr>' : '') + '</tbody></table>' +
      '<div class="actions">' + (S.canAdvance(role, o) ? '<button type="button" class="primary" id="adv">' + esc(st.action) + '</button>' : '') +
      (canEdit() ? '<button type="button" id="edit">Edit</button>' + (i > 0 ? '<button type="button" id="back">Move back a step</button>' : '') : '') + '</div>' +
      '<h3>History</h3><ul class="history">' + o.history.slice().reverse().map((h) => '<li><span class="when">' + U.fmtTime(h.t) + '</span> <b>' + esc(S.person(h.who).name) + '</b> ' + esc(h.what) + '</li>').join('') + '</ul>');
    const act = (dir) => { const r = S.move(id, o.v, U.me().id, dir); if (!r.ok) U.toast('This order changed a moment ago. It is shown up to date now.'); };
    if (U.$('adv')) U.$('adv').onclick = () => act(1);
    if (U.$('back')) U.$('back').onclick = () => act(-1);
    if (U.$('edit')) U.$('edit').onclick = () => edit(id);
  }

  const row = (x) => '<div class="irow"><input class="iname" placeholder="Item" aria-label="Item" value="' + esc(x.name) + '"><input class="iqty" type="number" min="0" step="1" aria-label="Quantity" value="' + esc(x.qty) + '">' +
    '<input class="iprice" type="number" min="0" step="0.01" aria-label="Unit price" value="' + esc(x.price) + '"><button type="button" class="x" data-rm aria-label="Remove item">×</button></div>';
  function edit(id) {
    const o = id ? snap(S.get(id)) : { customer: '', contact: '', address: '', due: S.addDays(S.today(), 7), note: '', items: [{ name: '', qty: 1, price: 0 }] };
    open = { id, mode: id ? 'edit' : 'new', base: o };
    const other = S.PEOPLE.find((p) => p.id !== U.me().id && p.role !== 'owner') || S.PEOPLE[0];
    const names = [...new Set(S.orders().map((x) => x.customer))].sort();
    paint('<form id="oform" novalidate><div class="dhead"><h2 id="dtitle">' + (id ? 'Edit order #' + esc(o.no) : 'New order') + '</h2><button type="button" class="x" data-close aria-label="Close">×</button></div>' +
      '<div id="stale" class="banner warn" hidden></div>' +
      '<label>Customer<input id="f-customer" list="custs" value="' + esc(o.customer) + '" autocomplete="off"></label><datalist id="custs">' + names.map((n) => '<option value="' + esc(n) + '">').join('') + '</datalist>' +
      '<div class="two"><label>Contact<input id="f-contact" value="' + esc(o.contact) + '"></label><label>Due date<input id="f-due" type="date" value="' + esc(o.due) + '"></label></div>' +
      '<label>Deliver to<input id="f-address" value="' + esc(o.address) + '"></label>' +
      '<fieldset><legend>Items <span class="muted">(name, quantity, unit price)</span></legend><div id="irows">' + o.items.map(row).join('') + '</div><button type="button" class="link" id="additem">+ Add an item</button></fieldset>' +
      '<label>Note<textarea id="f-note" rows="2">' + esc(o.note) + '</textarea></label><p class="err" id="ferr" role="alert" hidden></p>' +
      '<div class="actions"><button type="submit" class="primary">Save</button><button type="button" data-close>Cancel</button></div>' +
      (id ? '<div class="demo"><b>Demo of two people in one order.</b> In Excel the second save wins and the first is lost. Press the button, then change the note yourself and save.<br><button type="button" id="sim">Have ' + esc(other.name) + ' change this order now</button></div>' : '') + '</form>');
    U.$('additem').onclick = () => { U.$('irows').insertAdjacentHTML('beforeend', row({ name: '', qty: 1, price: 0 })); };
    U.$('irows').onclick = (e) => { if (e.target.closest('[data-rm]')) e.target.closest('.irow').remove(); };
    U.$('oform').onsubmit = (e) => { e.preventDefault(); save(); };
    if (id) U.$('sim').onclick = () => { const c = S.get(id); S.update(id, c.v, { note: (c.note ? c.note + ' ' : '') + 'Customer called: deliver before noon.' }, other.id); };
    U.$('f-customer').focus();
  }
  const collect = () => S.clean({ customer: U.$('f-customer').value, contact: U.$('f-contact').value, address: U.$('f-address').value, due: U.$('f-due').value, note: U.$('f-note').value,
    items: [...dlg.querySelectorAll('.irow')].map((r) => ({ name: r.querySelector('.iname').value, qty: r.querySelector('.iqty').value, price: r.querySelector('.iprice').value })) });
  const pick = (data, keys) => keys.reduce((a, k) => { a[k] = data[k]; return a; }, {});
  const lastBy = (o) => S.person(o.history[o.history.length - 1].who).name;

  function save() {
    const data = collect(), err = U.$('ferr'), who = U.me().id;
    const problem = !data.customer ? 'Add the customer name.' : !data.items.length ? 'Add at least one item.' : '';
    err.hidden = !problem; err.textContent = problem;
    if (problem) return;
    if (open.mode === 'new') { const o = S.create(data, who); close(); U.toast('Order #' + esc(o.no) + ' created. It is now waiting on Maria to confirm it.'); return; }
    const cur = S.get(open.id), mine = changed(open.base, data);
    if (!mine.length) return close();
    if (cur.v === open.base.v) { S.update(cur.id, cur.v, pick(data, mine), who); close(); U.toast('Saved.'); return; }
    const theirs = changed(open.base, cur), both = mine.filter((k) => theirs.includes(k)), name = lastBy(cur);
    if (!both.length) {
      S.update(cur.id, cur.v, pick(data, mine), who); close();
      U.toast('Saved. <b>' + esc(name) + '</b> changed the ' + theirs.map((k) => S.FIELDS[k]).join(', ') + ' while you were editing; both changes are kept.', 9000);
      return;
    }
    open.mode = 'conflict';
    paint('<div class="dhead"><h2 id="dtitle">' + esc(name) + ' changed the same thing</h2></div>' +
      '<p>While you were editing order #' + esc(cur.no) + ', ' + esc(name) + ' saved a change to the same ' + (both.length > 1 ? 'fields' : 'field') + '. <b>Nothing has been overwritten.</b> Choose which version to keep.</p>' +
      both.map((k) => '<div class="versus"><h4>' + esc(S.FIELDS[k]) + '</h4><div><span>' + esc(name) + '</span><p>' + esc(show(k, cur[k])) + '</p></div><div><span>You</span><p>' + esc(show(k, data[k])) + '</p></div></div>').join('') +
      '<div class="actions"><button type="button" class="primary" id="mine">Keep my version</button><button type="button" id="theirs">Keep ' + esc(name) + '’s version</button></div>' +
      (mine.length > both.length ? '<p class="muted">Your other changes (' + mine.filter((k) => !both.includes(k)).map((k) => S.FIELDS[k]).join(', ') + ') are saved either way.</p>' : ''));
    const finish = (keys, msg) => { const c = S.get(open.id); if (keys.length) S.update(c.id, c.v, pick(data, keys), who); close(); U.toast(msg); };
    U.$('mine').onclick = () => finish(mine, 'Saved with your version. The history shows both changes.');
    U.$('theirs').onclick = () => finish(mine.filter((k) => !both.includes(k)), 'Kept ' + esc(name) + '’s version.');
  }

  dlg.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) close(); });
  U.hooks.push(() => {
    if (!open || !open.id) return;
    const cur = S.get(open.id);
    if (open.mode === 'view') view(open.id);
    else if (open.mode === 'edit' && cur && cur.v !== open.base.v) {
      const el = U.$('stale'), fields = changed(open.base, cur).map((k) => S.FIELDS[k]).join(', ');
      el.hidden = false;
      el.innerHTML = '<b>' + esc(lastBy(cur)) + '</b> just changed this order' + (fields ? ' (' + esc(fields) + ')' : ' (moved it to another step)') + '. Keep typing: nothing is overwritten when you save.';
    }
  });
  U.openOrder = view; U.editOrder = edit;
})();
