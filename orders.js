/* The two lists people work from: "My work" (one large button per order) and "All orders". */
(function () {
  const S = Store, U = UI, esc = U.esc;
  const showsMoney = () => ['office', 'owner'].includes(U.me().role);
  const itemsText = (o) => o.items.map((i) => i.qty + ' × ' + i.name).join(', ') || 'No items';
  U.itemsText = itemsText; U.showsMoney = showsMoney;

  const attr = (id) => esc(id), sel = (name, id) => '[data-' + name + '="' + CSS.escape(id) + '"]';
  /* Repaint a page without losing the place of someone who is using the keyboard: the same order keeps the focus. */
  function keepFocus(el, paint) {
    const a = document.activeElement, mine = a && a !== el && el.contains(a) && a.dataset;
    /* After the big button is pressed the focus goes to the order itself, not back to the button: a held Enter must not move it twice. */
    const where = !mine ? '' : mine.adv ? sel('open', mine.adv) : mine.open ? sel('open', mine.open) : '';
    paint();
    const n = where && el.querySelector(where);
    if (n) n.focus({ preventScroll: true });
  }

  function card(o) {
    const st = S.step(o.step), d = U.dueText(o);
    return '<div class="ocard ' + d.c + '"><button type="button" class="omain" data-open="' + attr(o.id) + '"><span class="no">#' + esc(o.no) + '</span><b>' + esc(o.customer) + '</b>' +
      '<span class="items">' + esc(itemsText(o)) + '</span>' + (U.me().role === 'dispatch' && o.address ? '<span class="oaddr">To: ' + esc(o.address) + '</span>' : '') + (o.note ? '<span class="onote">' + esc(o.note) + '</span>' : '') + '<span class="due ' + d.c + '">' + d.t + '</span></button>' +
      '<button type="button" class="primary big" data-adv="' + attr(o.id) + '" data-v="' + o.v + '">' + esc(st.action) + '</button></div>';
  }
  const byNo = (a, b) => String(a.no).localeCompare(String(b.no), undefined, { numeric: true });
  const byDue = (a, b) => (a.due || '9999').localeCompare(b.due || '9999') || byNo(a, b);
  /* What each list on "My work" is for, in plain words. A step that is not listed here shows its own name. */
  const LANE = { new: 'New orders to confirm', confirmed: 'Confirmed, ready to start', making: 'In work', ready: 'Ready to ship', sent: 'Shipped, waiting to be delivered' };

  U.views.work = (el) => {
    const role = U.me().role, steps = S.STEPS.filter((s) => s.owner === role);
    const mine = S.orders().filter((o) => !o.cancelled && steps.some((s) => s.key === o.step));
    const late = mine.filter(S.isLate).length;
    const lateText = !late ? ', none late' : mine.length === 1 ? ', and it is late' : late === mine.length ? ', all of them late' : ', ' + late + ' of them late';
    keepFocus(el, () => { el.innerHTML = '<div class="pagehead"><div><h2>' + esc(U.me().name) + ', this is what is waiting for you</h2>' +
      '<p class="muted">' + (mine.length ? U.plural(mine.length, 'order') + lateText + '. Press the blue button under an order when that step is done; everyone else sees it at once.' : 'Nothing is waiting for you right now.') + '</p></div>' +
      (role === 'office' ? '<button type="button" class="primary" data-new="1">New order</button>' : '') + '</div>' +
      steps.map((s) => {
        const list = mine.filter((o) => o.step === s.key).sort(byDue);
        return '<section class="lane"><h3>' + esc(LANE[s.key] || s.label) + ' <span class="count">' + list.length + '</span></h3>' +
          (list.length ? '<div class="cards">' + list.map(card).join('') + '</div>' : '<p class="empty">Nothing here right now.</p>') + '</section>';
      }).join(''); });
  };

  let q = '', filter = 'open';
  const norm = (s) => String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const hay = (o) => norm(['#' + o.no, o.customer, itemsText(o), o.items.map((i) => i.name).join(' '), o.contact].join(' '));
  const inFilter = (o) => filter === 'all' ? true : filter === 'cancelled' ? !!o.cancelled : filter === 'check' ? !!o.check : o.cancelled ? false : filter === 'open' ? o.step !== 'done' : filter === 'late' ? S.isLate(o) : o.step === filter;
  const rank = (o) => o.cancelled ? 2 : o.step === 'done' ? 1 : 0; // open orders first, then delivered, then cancelled
  const closed = (o) => o.cancelled || o.doneAt || ''; // the day an order was delivered or cancelled: the latest comes first
  const SPECIAL = { check: ['No imported order is waiting to be checked.', ' from the Excel file, still to check'], cancelled: ['No order has been cancelled.', ', cancelled'] };
  let shown = [];
  U.showFilter = (f) => { filter = f; q = ''; };

  /* The orders in the list right now, saved as an Excel file. If the Excel code cannot be loaded, the same rows are saved as CSV, which Excel also opens. */
  let saving = false, savedAt = 0;
  function download() {
    if (saving || Date.now() - savedAt < 1500) return; // a double click saves one file, not two
    const list = shown.slice(), name = 'orders-' + S.today();
    if (!list.length) return U.toast('There are no orders in the list to save.');
    const rest = list.length === S.orders().length ? 'every order in the app.' : 'the ones in the list now. Change the filter' + (q.trim() ? ' or the search' : '') + ' to save others.';
    const head = ['Order #', 'Customer', 'Contact', 'Deliver to', 'Items', 'Value EUR', 'Due', 'Status', 'Delivered on', 'Note'];
    const rows = list.map((o) => [/^[1-9]\d{0,14}$/.test(o.no) ? +o.no : o.no, o.customer, o.contact, o.address, itemsText(o), S.total(o), o.due, o.cancelled ? 'Cancelled' : S.step(o.step).label, o.doneAt || '', o.note]);
    const told = (file, why) => U.toast('<b>' + U.plural(list.length, 'order') + '</b> saved as ' + esc(file) + ': ' + rest + (why || ''), 8000);
    const csv = () => {
      /* In a CSV file Excel would run a text that starts with = + - or @ as a formula: a leading ' keeps it a text. */
      const cell = (v) => { v = typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? "'" + v : String(v == null ? '' : v); return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob(['﻿' + [head].concat(rows).map((r) => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
      a.download = name + '.csv'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      told(name + '.csv', ' It is a CSV file, which Excel also opens: the part of this page that writes Excel files could not be loaded.');
    };
    saving = true;
    U.loadXlsx().then(() => {
      const ws = XLSX.utils.aoa_to_sheet([head].concat(rows)), wb = XLSX.utils.book_new();
      /* The value goes in as money and the two dates as real Excel dates, so the columns sort and add up there. */
      rows.forEach((r, i) => [[5, '#,##0.00'], [6, 'd mmm yyyy'], [8, 'd mmm yyyy']].forEach(([c, z]) => {
        const x = ws[XLSX.utils.encode_cell({ r: i + 1, c })]; if (!x || x.v === '') return;
        if (c !== 5) { x.t = 'n'; x.v = S.daysBetween('1899-12-30', x.v); }
        x.z = z;
      }));
      ws['!cols'] = [8, 26, 26, 30, 44, 11, 12, 14, 12, 40].map((wch) => ({ wch }));
      XLSX.utils.book_append_sheet(wb, ws, 'Orders'); XLSX.writeFile(wb, name + '.xlsx');
      told(name + '.xlsx');
    }).catch(csv).then(() => { saving = false; savedAt = Date.now(); }, () => { saving = false; });
  }
  const FILTERS = () => [['open', 'Open orders (not delivered yet)'], ['late', 'Late orders only']].concat(S.STEPS.map((s) => [s.key, 'Step: ' + s.label]), [['check', 'Imported orders still to check'], ['cancelled', 'Cancelled orders'], ['all', 'All orders, including delivered and cancelled']]);
  const filterName = () => { const f = FILTERS().find((x) => x[0] === filter); return f ? f[1].replace(/ \(.*| only$|, including.*/, '') : ''; };

  /* The heading, the search box and the filter are built once. Later changes, including one that arrives from
     another window, only repaint the list below them, so the search box never loses the cursor while someone types. */
  U.views.all = (el) => {
    if (!el.querySelector('#allrows')) {
      if (SPECIAL[filter] && !S.orders().some(inFilter)) filter = 'open'; // coming back to the page: an emptied "to check" or "cancelled" list is not shown again
      el.innerHTML = '<div class="pagehead"><div><h2>All orders</h2><p class="muted">One list for everyone. Click an order to see its details and its history.</p></div>' +
        '<span class="headbtns"><button type="button" id="export">Download as Excel</button><button type="button" class="primary" data-new="1">New order</button></span></div>' +
        '<div class="filters"><input type="search" id="q" placeholder="Search by customer, order number or item" aria-label="Search orders" autocomplete="off" value="' + esc(q) + '">' +
        '<select id="filter" aria-label="Which orders to show">' + FILTERS().map((f) => '<option value="' + f[0] + '">' + esc(f[1]) + '</option>').join('') + '</select></div>' +
        '<p class="muted" id="allcount" aria-live="polite" style="margin:0 0 8px"></p><div id="allrows"></div>';
      U.$('q').oninput = (e) => { q = e.target.value; U.views.all(el); };
      U.$('filter').onchange = (e) => { filter = e.target.value; U.views.all(el); };
      U.$('export').onclick = download;
      U.$('allcount').onclick = (e) => {
        const b = e.target.closest('[data-show]'); if (!b) return;
        if (b.dataset.show === 'all') filter = 'all'; else q = '';
        U.views.all(el); U.$(b.dataset.show === 'all' ? 'filter' : 'q').focus();
      };
    }
    if (!FILTERS().some((f) => f[0] === filter)) filter = 'open';
    if (U.$('q').value !== q) U.$('q').value = q;
    U.$('filter').value = filter;

    const words = norm(q).split(/\s+/).filter(Boolean), all = S.orders(), money = showsMoney();
    const found = words.length ? all.filter((o) => { const h = hay(o); return words.every((w) => h.includes(w)); }) : all.slice();
    const list = found.filter(inFilter), more = found.length - list.length, typed = '“' + esc(q.trim()) + '”';
    shown = list;
    list.sort((a, b) => rank(a) - rank(b) || (rank(a) ? closed(b).localeCompare(closed(a)) || byNo(b, a) : byDue(a, b)));
    const showAll = '<button type="button" class="link" data-show="all">Show ' + (more === 1 ? 'it' : 'all ' + found.length) + '</button>';
    let count, empty = '';
    if (!all.length) { count = ''; empty = 'There are no orders yet. Press “New order” to add the first one.'; }
    else if (words.length && !found.length) { count = 'No order matches ' + typed + '. Check the spelling, or try the order number. <button type="button" class="link" data-show="clear">Clear the search</button>'; empty = 'No orders to show.'; }
    else if (words.length && !list.length) { count = 'Nothing under “' + esc(filterName()) + '” matches ' + typed + ', but ' + U.plural(more, 'other order') + (more === 1 ? ' does. ' : ' do. ') + showAll; empty = 'No orders to show.'; }
    else if (words.length) count = U.plural(list.length, 'order') + (list.length === 1 ? ' matches ' : ' match ') + typed + (more && filter !== 'all' ? '. ' + more + ' more outside “' + esc(filterName()) + '”. ' + showAll : '.');
    else if (!list.length) { count = ''; empty = filter === 'late' ? 'Nothing is late.' : filter === 'open' ? 'There are no open orders. Delivered orders are under “All orders, including delivered and cancelled”.' : SPECIAL[filter] ? SPECIAL[filter][0] : 'No orders at the step “' + esc(S.step(filter).label) + '” right now.'; }
    else count = U.plural(list.length, 'order') + (filter === 'all' ? '' : filter === 'open' ? ', not delivered yet' : filter === 'late' ? ' past the due date' : SPECIAL[filter] ? SPECIAL[filter][1] : ' at the step “' + esc(S.step(filter).label) + '”') +
      (filter === 'all' ? '. Open orders first, delivered and cancelled ones at the end.' : list.length < 2 ? '.' : filter === 'done' || filter === 'cancelled' ? '. Latest first.' : '. Most urgent first.');
    if (U.$('allcount').innerHTML !== count) U.$('allcount').innerHTML = count;
    U.$('allcount').hidden = !count;
    keepFocus(U.$('allrows'), () => { U.$('allrows').innerHTML = list.length ? '<div class="tablewrap"><table class="orders"><thead><tr><th>Order</th><th>Customer</th><th>Items</th><th>Due</th><th>Step</th>' + (money ? '<th class="num">Value</th>' : '') + '</tr></thead><tbody>' +
      list.map((o) => { const d = U.dueText(o); return '<tr tabindex="0" data-open="' + attr(o.id) + '"><td>#' + esc(o.no) + '</td><td><b>' + esc(o.customer) + '</b>' + (o.check ? ' <span class="chip s-check">to check</span>' : '') + '</td><td class="clip">' + esc(itemsText(o)) + '</td>' +
        '<td><span class="due ' + d.c + '">' + d.t + '</span></td><td>' + (o.cancelled ? '<span class="chip s-cancelled">Cancelled</span>' : '<span class="chip s-' + esc(o.step) + '">' + esc(S.step(o.step).label) + '</span>') + '</td>' + (money ? '<td class="num">' + U.money(S.total(o)) + '</td>' : '') + '</tr>'; }).join('') +
      '</tbody></table></div>' : '<p class="empty">' + empty + '</p>'; });
  };

  let lastAdv = 0, lastOpen = null;
  const openOrder = (id) => { lastOpen = id; U.openOrder(id); };
  document.addEventListener('click', (e) => {
    const adv = e.target.closest('[data-adv]');
    if (adv) {
      /* The list moves under the pointer after a press, so the second half of a double click must not move another order. */
      if (e.detail > 1 || Date.now() - lastAdv < 600) return;
      const id = adv.dataset.adv, r = S.move(id, +adv.dataset.v, U.me().id, 1);
      if (r.ok) {
        lastAdv = Date.now();
        document.querySelectorAll('#toasts ' + sel('undo', id)).forEach((b) => b.closest('.toast').remove());
        const st = S.step(r.order.step), next = st.owner ? S.ownerOf(st.owner) : null;
        U.toast('Order #' + esc(r.order.no) + ' is now <b>' + esc(st.label) + '</b>.' + (next && next.id !== U.me().id ? ' It is with ' + esc(next.name) + ' (' + esc(next.title) + ') now.' : '') +
          ' <button type="button" class="link" data-undo="' + attr(r.order.id) + '" data-v="' + r.order.v + '">Undo</button>', 10000);
      } else { U.toast(r.missing ? 'This order is no longer in the list, so nothing was done.' : 'Someone else changed this order a moment ago, so nothing was done. The list is up to date now.'); U.render(); }
      return;
    }
    const undo = e.target.closest('[data-undo]');
    if (undo) {
      const t = undo.closest('.toast'); if (t) t.remove();
      const r = S.move(undo.dataset.undo, +undo.dataset.v, U.me().id, -1);
      U.toast(r.ok ? 'Order #' + esc(r.order.no) + ' is back at <b>' + esc(S.step(r.order.step).label) + '</b>.' : r.missing ? 'This order is no longer in the list, so nothing was moved back.' : 'Someone changed this order in the meantime, so it was not moved back. Open the order to see where it is.');
      return;
    }
    const open = e.target.closest('[data-open]');
    if (open) { openOrder(open.dataset.open); return; }
    if (e.target.closest('[data-new]')) { lastOpen = null; U.editOrder(null); }
  });
  /* Table rows work from the keyboard like buttons: Enter or Space opens the order. Space waits for the key to come up,
     otherwise the same press would also land on the Close button of the dialog that has just opened. */
  const isRow = (e) => e.target.matches && e.target.matches('tr[data-open]');
  document.addEventListener('keydown', (e) => {
    if (!isRow(e)) return;
    if (e.key === ' ') e.preventDefault();
    else if (e.key === 'Enter' && !e.repeat) { e.preventDefault(); openOrder(e.target.dataset.open); }
  });
  document.addEventListener('keyup', (e) => { if (e.key === ' ' && isRow(e)) openOrder(e.target.dataset.open); });
  /* When the order dialog closes and the list was repainted meanwhile, put the focus back on the order that was opened. */
  const dlg = U.$('dlg');
  if (dlg) dlg.addEventListener('close', () => {
    const a = document.activeElement;
    if (!lastOpen || (a && a !== document.body && document.contains(a))) return;
    const n = U.$('view').querySelector(sel('open', lastOpen));
    if (n) n.focus({ preventScroll: true });
  });
})();
