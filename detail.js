/* One order: its details and history, the edit form, and what happens when two people change it at once. */
(function () {
  const S = Store, U = UI, esc = U.esc, dlg = document.getElementById('dlg');
  let open = null; // { id, mode: 'view' | 'edit' | 'new' | 'conflict', seen, base, form0, data }
  let last = null, downOut = false, writing = false, movedAt = 0; // last: what gets the focus back when the dialog closes
  const snap = (o) => JSON.parse(JSON.stringify(o));
  const KEYS = Object.keys(S.FIELDS);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const changed = (a, b) => KEYS.filter((k) => !same(a[k], b[k]));
  const canEdit = () => ['office', 'owner'].includes(U.me().role);
  const pad = (n) => String(n).padStart(2, '0');
  const when = (t) => { const d = new Date(t); return isNaN(d) ? '' : U.fmtDate(d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())) + ', ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); };
  const WRAP = ' style="white-space:pre-wrap;overflow-wrap:anywhere"';
  const sel = (id) => '[data-open="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"]';
  /* The state of an order as somebody saw it. If it differs later, the order was changed in between. */
  const stamp = (o) => o.v + '|' + o.history.length + '|' + o.history[o.history.length - 1].t;
  /* The history lines added after `base` was read; null if the history was replaced (sample data reset in another window). */
  const since = (base, cur) => { const n = base.history.length; return cur.history.length >= n && cur.history[n - 1].t === base.history[n - 1].t ? cur.history.slice(n) : null; };
  const nm = (id) => S.person(id).name + (id === U.me().id ? ' (in another window)' : '');
  const uniq = (a) => [...new Set(a)];
  const list = (a) => a.length > 1 ? a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1] : a[0] || '';
  const told = (news) => !news || !news.length ? 'this order was changed in another window' :
    '<b>' + esc(list(uniq(news.map((h) => nm(h.who))))) + '</b> ' + (news.length === 1 ? esc(news[0].what) : 'made ' + news.length + ' changes to this order');

  function paint(html) { dlg.innerHTML = html; if (!dlg.open) dlg.showModal(); }
  function close() { open = null; if (dlg.open) dlg.close(); }
  function gone() { close(); U.toast('That order is no longer in the list. It was removed in another window.'); }
  function say(msg, el) {
    const err = U.$('ferr'); if (!err) return;
    err.hidden = !msg; err.textContent = msg || '';
    dlg.querySelectorAll('[aria-invalid]').forEach((x) => x.removeAttribute('aria-invalid'));
    if (el) { el.setAttribute('aria-invalid', 'true'); el.focus(); } else if (msg) err.scrollIntoView({ block: 'nearest' });
  }
  const UNSAVED = 'You have changes that are not saved. Press Save to keep them, or Cancel to drop them.';
  const outside = (e) => { const r = dlg.getBoundingClientRect(); return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom; };
  const dirty = () => !!open && (open.mode === 'conflict' || ((open.mode === 'edit' || open.mode === 'new') && changed(open.form0, collect()).length > 0));
  dlg.addEventListener('close', () => {
    if (dlg.open) return; // closed and opened again straight away
    open = null;
    const el = last && document.activeElement === document.body ? document.querySelector(last) : null; // the list behind was redrawn
    if (el) el.focus({ preventScroll: true });
  });
  dlg.addEventListener('cancel', (e) => { // the Escape key
    if (!open) return;
    if (U.$('cno')) { e.preventDefault(); U.$('cno').click(); } // on the question "Cancel order?" Escape answers no and stays on the order
    else if (open.mode === 'conflict') { e.preventDefault(); back(); }
    else if (!open.warned && dirty()) { e.preventDefault(); open.warned = true; say(UNSAVED); }
  });
  /* A click beside the dialog closes it. A click on the dialog's own padding does not, and neither does one that would drop typed text. */
  dlg.addEventListener('mousedown', (e) => { downOut = e.target === dlg && outside(e); });
  dlg.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) return close();
    if (e.target !== dlg || !downOut || !outside(e)) return;
    if (!dirty()) close(); else if (open.mode !== 'conflict') say(UNSAVED);
  });

  function view(id) {
    const o = S.get(id); if (!o) return gone();
    const me = U.me(), role = me.role, seen = stamp(o) + '|' + me.id, again = !!open && open.mode === 'view' && open.id === id && dlg.open;
    if (again && open.seen === seen) return; // another order changed, not this one
    const f = document.activeElement, had = again && dlg.contains(f), keep = had ? f.id : '', top = again ? dlg.scrollTop : 0;
    const ask = again && U.$('creason') ? U.$('creason').value : null; // the question "Cancel order?" is open: a redraw must not take it away, nor the reason typed so far
    open = { id, mode: 'view', seen }; last = sel(id);
    const d = U.dueText(o), i = S.stepIndex(o.step), st = S.STEPS[i], money = U.showsMoney();
    const waiting = st.owner ? S.ownerOf(st.owner) : null;
    paint('<div class="dhead"><div><span class="no">Order #' + esc(o.no) + '</span><h2 id="dtitle"' + WRAP + '>' + esc(o.customer) + '</h2></div><button type="button" class="x" id="dclose" data-close aria-label="Close">×</button></div>' +
      '<ol class="track">' + S.STEPS.map((s, k) => '<li class="' + (o.cancelled ? '' : k < i ? 'past' : k === i ? 'now' : '') + '">' + esc(s.label) + '</li>').join('') + '</ol>' +
      '<p class="status">' + (o.cancelled ? '<span class="chip s-cancelled">Cancelled</span> on ' + U.fmtDate(o.cancelled) : '<span class="due ' + d.c + '">' + d.t + '</span>') + (o.cancelled ? ' · it was at the step “' + esc(st.label) + '”' : !waiting ? (o.doneAt ? ' · delivered ' + U.fmtDate(o.doneAt) : ' · delivered, date not recorded') : waiting.id === me.id ? ' · waiting on <b>you</b>' : ' · waiting on <b>' + esc(waiting.name) + '</b> (' + esc(waiting.title) + ')') + '</p>' +
      (o.check && canEdit() ? '<div class="banner warn"><b>From the Excel file, to check:</b> ' + esc(o.check) + '. <button type="button" class="link" id="chk">Mark as checked</button></div>' : '') +
      '<dl class="facts">' + (role !== 'workshop' ? '<dt>Contact</dt><dd' + WRAP + '>' + esc(o.contact || '-') + '</dd><dt>Deliver to</dt><dd' + WRAP + '>' + esc(o.address || '-') + '</dd>' : '') +
      '<dt>Due</dt><dd>' + U.fmtDate(o.due) + '</dd>' + (o.note ? '<dt>Note</dt><dd' + WRAP + '>' + esc(o.note) + '</dd>' : '') + '</dl>' +
      '<table class="items"><thead><tr><th>Item</th><th class="num">Qty</th>' + (money ? '<th class="num">Unit price</th><th class="num">Total</th>' : '') + '</tr></thead><tbody>' +
      (o.items.length ? o.items.map((x) => '<tr><td' + WRAP + '>' + esc(x.name) + '</td><td class="num">' + esc(x.qty) + '</td>' + (money ? '<td class="num">' + U.money(x.price) + '</td><td class="num">' + U.money(x.qty * x.price) + '</td>' : '') + '</tr>').join('') :
        '<tr><td class="muted" colspan="' + (money ? 4 : 2) + '">No items listed.</td></tr>') +
      (money ? '<tr class="sum"><td colspan="3">Order value</td><td class="num">' + U.money(S.total(o)) + '</td></tr>' : '') + '</tbody></table>' +
      '<div class="actions">' + (S.canAdvance(role, o) ? '<button type="button" class="primary" id="adv">' + esc(st.action) + '</button>' : '') +
      (!canEdit() ? '' : o.cancelled ? '<button type="button" id="restore">Put the order back</button>' : '<button type="button" id="edit">Edit</button>' + (i > 0 ? '<button type="button" id="back">Move back to “' + esc(S.STEPS[i - 1].label) + '”</button>' : '') +
        (o.step !== 'done' ? '<button type="button" id="cancel">Cancel order</button>' : '')) + '</div>' +
      '<h3>History <span class="muted">(newest first)</span></h3><ul class="history">' + o.history.slice().reverse().map((h) => '<li><span class="when">' + when(h.t) + '</span> <b>' + esc(S.person(h.who).name) + '</b> ' + esc(h.what) + '</li>').join('') + '</ul>');
    dlg.scrollTop = top;
    if (had || (again && document.activeElement === document.body)) (U.$(keep) || U.$('dclose')).focus({ preventScroll: true }); // redrawing must not drop the keyboard focus
    /* A double click, or Enter held down, must not run through two steps: the button under the pointer is already the next one. */
    const soon = () => Date.now() - movedAt < 600;
    const act = (dir) => {
      if (soon()) return;
      movedAt = Date.now();
      after(S.move(id, o.v, U.me().id, dir));
    };
    const after = (r, msg) => {
      if (r.missing) return gone();
      if (!r.ok) { U.toast('Someone else changed this order a moment ago, so nothing was done. It is shown up to date now.'); open.seen = ''; view(id); }
      else if (msg) U.toast(msg);
    };
    if (U.$('chk')) U.$('chk').onclick = () => { movedAt = Date.now(); after(S.checked(id, o.v, U.me().id)); };
    if (U.$('restore')) U.$('restore').onclick = () => { if (soon()) return; movedAt = Date.now(); after(S.restore(id, o.v, U.me().id), 'Order #' + esc(o.no) + ' is back in the list, at the step it was at.'); };
    /* Cancelling asks first, in the same place, and takes a reason that goes into the history. */
    const askCancel = () => {
      dlg.querySelector('.actions').outerHTML = '<div class="banner warn" id="cask"><b>Cancel order #' + esc(o.no) + '?</b> It stays in the list with its history, and it can be put back later.' +
        '<label>Reason, if you want to note one<input id="creason" maxlength="120" autocomplete="off"></label>' +
        '<div class="actions"><button type="button" class="primary" id="cyes">Yes, cancel the order</button><button type="button" id="cno">No, keep it</button></div></div>';
      U.$('creason').focus();
      U.$('cno').onclick = () => { U.$('cask').remove(); open.seen = ''; view(id); if (U.$('cancel')) U.$('cancel').focus({ preventScroll: true }); };
      U.$('cyes').onclick = () => { if (soon()) return; movedAt = Date.now(); after(S.cancel(id, o.v, U.me().id, U.$('creason').value), 'Order #' + esc(o.no) + ' is cancelled. It is under “Cancelled orders” in All orders.'); };
    };
    if (U.$('cancel')) U.$('cancel').onclick = () => { if (!soon()) askCancel(); };
    if (ask != null && U.$('cancel')) { askCancel(); U.$('creason').value = ask; if (keep && U.$(keep)) U.$(keep).focus({ preventScroll: true }); }
    if (U.$('adv')) U.$('adv').onclick = () => act(1);
    if (U.$('back')) U.$('back').onclick = () => act(-1);
    if (U.$('edit')) U.$('edit').onclick = () => { if (!soon()) edit(id); };
  }

  const BLANK = { name: '', qty: 1, price: '' };
  const row = (x) => '<div class="irow"><input class="iname" placeholder="Item" aria-label="Item" maxlength="120" value="' + esc(x.name) + '"><input class="iqty" type="number" min="0" step="1" inputmode="decimal" placeholder="Qty" aria-label="Quantity" value="' + esc(x.qty) + '">' +
    '<input class="iprice" type="number" min="0" step="0.01" inputmode="decimal" placeholder="Price" aria-label="Unit price" value="' + esc(x.price) + '"><button type="button" class="x" data-rm aria-label="Remove item">×</button></div>';
  /* What the other person "types" when the demo button is pressed: a different sentence each time, never the same one twice in the note. */
  const SIM = ['Customer called: deliver before noon.', 'Customer called again: deliver after 14:00.', 'Customer called: ring the bell at the side door.'];
  function edit(id) {
    if (!canEdit()) return;
    const cur = id ? S.get(id) : null; if (id && !cur) return gone();
    const o = id ? snap(cur) : { customer: '', contact: '', address: '', due: S.addDays(S.today(), 7), note: '', items: [] };
    open = { id, mode: id ? 'edit' : 'new', base: o }; last = id ? sel(id) : '[data-new]';
    const other = S.PEOPLE.find((p) => p.id !== U.me().id && (p.role === 'owner' || p.role === 'office')) || S.PEOPLE[0]; // someone who can edit orders: Viktor for Maria, Maria for Viktor
    const names = [...new Set(S.orders().map((x) => x.customer))].sort();
    paint('<form id="oform" novalidate><div class="dhead"><h2 id="dtitle">' + (id ? 'Edit order #' + esc(o.no) : 'New order') + '</h2><button type="button" class="x" data-close aria-label="Close">×</button></div>' +
      '<div id="stale" class="banner warn" role="status" hidden></div>' +
      '<label>Customer<input id="f-customer" list="custs" maxlength="80" value="' + esc(o.customer) + '" autocomplete="off"></label><datalist id="custs">' + names.map((n) => '<option value="' + esc(n) + '">').join('') + '</datalist>' +
      '<div class="two"><label>Contact<input id="f-contact" maxlength="120" value="' + esc(o.contact) + '"></label><label>Due date<input id="f-due" type="date" min="2000-01-01" max="2099-12-31" value="' + esc(o.due) + '"></label></div>' +
      '<label>Deliver to<input id="f-address" maxlength="160" value="' + esc(o.address) + '"></label><p class="muted" id="fillnote" role="status" hidden></p>' +
      '<fieldset><legend>Items <span class="muted">(name, quantity, unit price)</span></legend><div id="irows">' + (o.items.length ? o.items : [BLANK]).map(row).join('') + '</div><button type="button" class="link" id="additem">+ Add an item</button></fieldset>' +
      '<label>Note<textarea id="f-note" rows="2" maxlength="600">' + esc(o.note) + '</textarea></label><p class="err" id="ferr" role="alert" hidden></p>' +
      '<div class="actions"><button type="submit" class="primary">Save</button><button type="button" data-close>Cancel</button></div>' +
      (id ? '<div class="demo"><b>Try it: two people in one order.</b> In a shared Excel file the second save wins and the first is lost. Press the button, then change the note yourself and press Save.<br>' +
        '<button type="button" id="sim">Have ' + esc(other.name) + ' change this order now</button><p id="simdone" role="status" style="margin-top:8px" hidden></p></div>' : '') + '</form>');
    dlg.scrollTop = 0;
    open.form0 = collect(); // what the form showed at the start: "my changes" are counted from here
    U.$('additem').onclick = () => { U.$('irows').insertAdjacentHTML('beforeend', row(BLANK)); U.$('irows').lastElementChild.querySelector('.iname').focus(); };
    U.$('irows').onclick = (e) => { if (e.target.closest('[data-rm]')) { e.target.closest('.irow').remove(); U.$('additem').focus(); } };
    U.$('oform').onsubmit = (e) => { e.preventDefault(); save(); };
    /* A customer the list already knows: the contact and the address of their latest order are filled in, if both are still empty.
       Capitals, accents and extra spaces in the name do not matter. What was filled in is taken out again when the name becomes
       another customer's, unless somebody has typed over it. */
    const key = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().replace(/\s+/g, ' ');
    let got = null;
    const fill = () => {
      const name = key(U.$('f-customer').value), c = U.$('f-contact'), a = U.$('f-address'), n = U.$('fillnote');
      if (got && got.name === name) return;
      if (got && c.value === got.contact && a.value === got.address) c.value = a.value = '';
      got = null; n.hidden = true;
      if (!name || c.value.trim() || a.value.trim()) return;
      const prev = S.orders().filter((x) => x.id !== id && key(x.customer) === name && (x.contact || x.address)).pop();
      if (!prev) return;
      c.value = prev.contact; a.value = prev.address; got = { name, contact: prev.contact, address: prev.address };
      const both = prev.contact && prev.address;
      n.hidden = false; n.textContent = (both ? 'Contact and address' : prev.contact ? 'Contact' : 'Address') + ' filled in from order #' + prev.no + '. Change ' + (both ? 'them' : 'it') + ' if this order is different.';
    };
    U.$('f-customer').addEventListener('input', fill); U.$('f-customer').addEventListener('change', fill);
    if (id) U.$('sim').onclick = () => {
      const c = S.get(id); if (!c) return stale();
      const at = SIM.findIndex((s) => c.note.includes(s)), next = SIM[(at + 1) % SIM.length];
      const note = (SIM.reduce((t, s) => t.replace(s, ''), c.note).trim() + ' ' + next).trim();
      if (!S.update(id, c.v, { note }, other.id).ok) return stale(); // cancelled or changed in another window a moment ago
      const p = U.$('simdone'); p.hidden = false; p.textContent = other.name + ' just changed the note to: “' + note + '”. Now change the note yourself and press Save.';
    };
    U.$('f-customer').focus();
  }
  const collect = () => S.clean({ customer: U.$('f-customer').value, contact: U.$('f-contact').value, address: U.$('f-address').value, due: U.$('f-due').value, note: U.$('f-note').value,
    items: [...dlg.querySelectorAll('.irow')].map((r) => ({ name: r.querySelector('.iname').value, qty: r.querySelector('.iqty').value, price: r.querySelector('.iprice').value })) });
  const pick = (data, keys) => keys.reduce((a, k) => { a[k] = data[k]; return a; }, {});
  const write = (cur, changes, who) => { writing = true; try { return !!S.update(cur.id, cur.v, changes, who).ok; } finally { writing = false; } };
  const lines = (items) => items.length ? items.map((x) => esc(x.qty + ' × ' + x.name) + ' <span class="muted">at ' + U.money(x.price) + '</span>').join('<br>') : 'No items';
  const value = (k, v) => k === 'items' ? lines(v) : esc(k === 'due' ? U.fmtDate(v) : v || '(empty)');

  /* The first thing wrong with the form, as [message, field], or null. Nothing is corrected or dropped without saying so. */
  function check() {
    const cust = U.$('f-customer'), due = U.$('f-due'), big = 1e6;
    if (!cust.value.trim()) return ['Add the customer name.', cust];
    if (due.validity.badInput) return ['The due date is not complete. Fill in the day, month and year, or clear it.', due];
    if (due.value && (due.value < '2000-01-01' || due.value > '2099-12-31')) return ['Check the year in the due date.', due];
    let n = 0;
    for (const r of dlg.querySelectorAll('.irow')) {
      const name = r.querySelector('.iname'), q = r.querySelector('.iqty'), p = r.querySelector('.iprice'), t = '“' + name.value.trim() + '”';
      if (!name.value.trim()) { if (p.validity.badInput || Number(p.value) > 0) return ['One item has a price but no name. Name it, or remove the row with the × button.', name]; continue; }
      if (q.validity.badInput || !(Number(q.value) > 0)) return ['Check the quantity of ' + t + ': it has to be a number above 0.', q];
      if (p.validity.badInput || Number(p.value) < 0) return ['Check the unit price of ' + t + ': digits only, for example 12.50.', p];
      if (Number(q.value) > big || Number(p.value) > big) return ['The ' + (Number(q.value) > big ? 'quantity' : 'unit price') + ' of ' + t + ' looks too large. Check it.', Number(q.value) > big ? q : p];
      n++;
    }
    if (!n && (open.mode === 'new' || open.form0.items.length)) return ['Add at least one item.', dlg.querySelector('.iname') || U.$('additem')];
    return null;
  }
  /* The banner at the top of the edit form: someone changed this order while it was open here. */
  function stale() {
    const el = U.$('stale'); if (!el || !open || !open.id) return;
    const cur = S.get(open.id), btn = U.$('oform').querySelector('[type=submit]');
    btn.disabled = !cur || !!cur.cancelled; el.hidden = !!cur && stamp(cur) === stamp(open.base);
    if (!cur) el.textContent = 'This order is no longer in the list: it was removed in another window, so it cannot be saved. Copy what you still need, then press Cancel.';
    else if (cur.cancelled) {
      const h = (since(open.base, cur) || []).filter((x) => x.what.indexOf('cancelled the order') === 0).pop();
      el.innerHTML = 'While you were editing, ' + (h ? told([h]) : 'this order was cancelled in another window') + '. A cancelled order cannot be changed, so this cannot be saved. Copy what you still need, then press Cancel.';
    }
    else if (!el.hidden) el.innerHTML = 'While you were editing, ' + told(since(open.base, cur)) + '. Keep going: nothing is overwritten when you save.';
  }
  /* From the choice screen back to the form, with everything that was typed still in it. */
  function back() {
    const box = U.$('conf'), form = U.$('oform'); if (!form || !open) return;
    if (box) box.remove();
    form.hidden = false; form.querySelector('h2').id = 'dtitle'; open.mode = open.id ? 'edit' : 'new'; stale();
    const f = open.clash === 'items' ? dlg.querySelector('.iname') : U.$('f-' + open.clash);
    if (f) f.focus();
  }

  function save() {
    if (!open || (open.mode !== 'edit' && open.mode !== 'new')) return; // a second Enter after the first one already saved
    const bad = check();
    say(bad ? bad[0] : '', bad ? bad[1] : null);
    if (bad) return;
    const data = collect(), who = U.me().id;
    if (data.due && data.due < S.today() && data.due !== open.form0.due && open.pastOk !== data.due) {
      open.pastOk = data.due;
      return say('The due date, ' + U.fmtDate(data.due) + ', is in the past. Press Save again if that is right.', U.$('f-due'));
    }
    if (open.mode === 'new') {
      const o = S.create(data, who), first = S.ownerOf(S.STEPS[0].owner);
      close();
      U.toast('Order #' + esc(o.no) + ' created. ' + (first.id === who ? 'It is in your list, to confirm with the customer.' : 'It is now waiting on ' + esc(first.name) + ' to confirm it.'));
      return;
    }
    open.data = data; settle(false);
  }

  /* Save what I changed onto the order as it is NOW. Fields only I changed are written, fields only the other person changed are left alone,
     and a field we both changed is never written until I have seen both versions and chosen. `again`: the order changed while I was choosing. */
  function settle(again) {
    const base = open.base, data = open.data, who = U.me().id, cur = S.get(open.id);
    if (!cur || cur.cancelled) { back(); stale(); dlg.scrollTop = 0; return; }
    const news = since(base, cur), touched = stamp(cur) !== stamp(base);
    const mine = changed(open.form0, data), todo = mine.filter((k) => !same(data[k], cur[k])); // todo: my changes the order does not already have
    const both = todo.filter((k) => !same(base[k], cur[k])), rest = todo.filter((k) => !both.includes(k));
    if (!both.length) {
      if (again) { back(); return say('This order changed again while you were choosing. Check your changes, then press Save.'); }
      if (todo.length && !write(cur, pick(data, todo), who)) return settle(false);
      close();
      U.toast(!mine.length ? 'Nothing was changed, so nothing was saved.' : !touched ? 'Saved.' :
        todo.length ? 'Saved. While you were editing, ' + told(news) + '. ' + (news && news.length === 1 ? 'Both changes are kept.' : 'All changes are kept.') :
        'Nothing to save: while you were editing, ' + told(news) + ', and it already says what you typed.', touched ? 9000 : 0);
      return;
    }
    const by = (k) => { const hit = (news || []).filter((h) => h.what.indexOf('changed the ') === 0 && h.what.slice(12).split(', ').includes(S.FIELDS[k])).pop(); return hit ? nm(hit.who) : 'someone else'; };
    const people = uniq(both.map(by)), names = list(people), theirs = people.length > 1 || names === 'someone else' ? 'the other version' : names === nm(who) ? 'the version from the other window' : names + '’s version';
    const form = U.$('oform'); let box = U.$('conf');
    if (!box) { box = document.createElement('div'); box.id = 'conf'; dlg.appendChild(box); }
    open.mode = 'conflict'; open.seen = stamp(cur); open.clash = both[0];
    form.hidden = true; form.querySelector('h2').id = 'ftitle';
    box.innerHTML = '<div class="dhead"><h2 id="dtitle" tabindex="-1" style="outline:0">' + esc(names.charAt(0).toUpperCase() + names.slice(1)) + ' also changed the ' + esc(list(both.map((k) => S.FIELDS[k]))) + '</h2></div>' +
      (again ? '<div class="banner warn" role="status">This order was changed again while you were choosing. What you see below is up to date.</div>' : '') +
      '<p>You and ' + esc(names) + ' changed the same ' + (both.length > 1 ? 'things' : 'thing') + ' in order #' + esc(cur.no) + ' at the same time. <b>Nothing has been overwritten.</b> Choose which version to keep.</p>' +
      both.map((k) => '<div class="versus"><h4>' + esc(S.FIELDS[k]) + '</h4><div><span>' + esc(by(k)) + '</span><p' + WRAP + '>' + value(k, cur[k]) + '</p></div><div><span>You</span><p' + WRAP + '>' + value(k, data[k]) + '</p></div></div>').join('') +
      '<div class="actions"><button type="button" class="primary" id="mine">Keep my version</button><button type="button" id="theirs">Keep ' + esc(theirs) + '</button><button type="button" id="goback">Back to my changes</button></div>' +
      (rest.length ? '<p class="muted">Your other changes (' + esc(list(rest.map((k) => S.FIELDS[k]))) + ') do not clash with anything and are saved either way.</p>' : '');
    /* The choice is only valid for the versions shown. If the order changed since they were shown, show the new ones and ask again. */
    const finish = (keys, msg) => {
      const c = S.get(open.id);
      if (!c || stamp(c) !== open.seen) return settle(true);
      if (keys.length && !write(c, pick(data, keys), who)) return settle(true);
      close(); U.toast(msg);
    };
    U.$('mine').onclick = () => finish(todo, 'Saved with your version.');
    U.$('theirs').onclick = () => finish(rest, 'Kept ' + esc(theirs) + '.' + (rest.length ? ' Your other changes are saved.' : ''));
    U.$('goback').onclick = back;
    dlg.scrollTop = 0; U.$('dtitle').focus();
  }

  U.hooks.push(() => {
    if (!open || writing) return;
    if (!dlg.open) { open = null; return; } // closed with Escape a moment ago
    if (!open.id) return;
    if (open.mode === 'view') view(open.id);
    else if (open.mode === 'edit') stale();
    else if (open.mode === 'conflict') { const cur = S.get(open.id); if (!cur || stamp(cur) !== open.seen) settle(true); }
  });
  /* The person switch cannot be reached while the dialog is open, but if it is changed anyway nobody may keep seeing what the previous person saw. */
  document.getElementById('who').addEventListener('change', () => setTimeout(() => {
    if (!open || !dlg.open) return;
    if (open.mode === 'view') view(open.id); else if (!canEdit()) close();
  }));
  U.openOrder = view; U.editOrder = edit;
})();
