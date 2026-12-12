/* The two lists people work from: "My work" (one large button per order) and "All orders". */
(function () {
  const S = Store, U = UI, esc = U.esc;
  const showsMoney = () => ['office', 'owner'].includes(U.me().role);
  const itemsText = (o) => o.items.map((i) => i.qty + ' × ' + i.name).join(', ') || 'No items';
  U.itemsText = itemsText; U.showsMoney = showsMoney;

  function card(o) {
    const st = S.step(o.step), d = U.dueText(o);
    return '<div class="ocard ' + d.c + '"><button type="button" class="omain" data-open="' + o.id + '"><span class="no">#' + esc(o.no) + '</span><b>' + esc(o.customer) + '</b>' +
      '<span class="items">' + esc(itemsText(o)) + '</span>' + (o.note ? '<span class="onote">' + esc(o.note) + '</span>' : '') + '<span class="due ' + d.c + '">' + d.t + '</span></button>' +
      '<button type="button" class="primary big" data-adv="' + o.id + '" data-v="' + o.v + '">' + esc(st.action) + '</button></div>';
  }
  const byDue = (a, b) => (a.due || '9999').localeCompare(b.due || '9999');

  U.views.work = (el) => {
    const role = U.me().role, steps = S.STEPS.filter((s) => s.owner === role);
    const mine = S.orders().filter((o) => steps.some((s) => s.key === o.step));
    const late = mine.filter(S.isLate).length;
    el.innerHTML = '<div class="pagehead"><div><h2>' + esc(U.me().name) + ', this is what is waiting for you</h2>' +
      '<p class="muted">' + (mine.length ? U.plural(mine.length, 'order') + (late ? ', ' + late + ' of them late' : ', none late') + '. Press the button when a step is done; everyone else sees it at once.' : 'Nothing is waiting for you right now.') + '</p></div>' +
      (role === 'office' ? '<button type="button" class="primary" data-new="1">New order</button>' : '') + '</div>' +
      steps.map((s) => {
        const list = mine.filter((o) => o.step === s.key).sort(byDue);
        return '<section class="lane"><h3>' + esc(s.label) + ' <span class="count">' + list.length + '</span></h3>' +
          (list.length ? '<div class="cards">' + list.map(card).join('') + '</div>' : '<p class="empty">No orders at this step.</p>') + '</section>';
      }).join('');
  };

  let q = '', filter = 'open';
  U.views.all = (el) => {
    const steps = S.STEPS;
    let list = S.orders().slice();
    if (filter === 'open') list = list.filter((o) => o.step !== 'done');
    else if (filter === 'late') list = list.filter(S.isLate);
    else if (filter !== 'all') list = list.filter((o) => o.step === filter);
    const needle = q.trim().toLowerCase();
    if (needle) list = list.filter((o) => (o.no + ' ' + o.customer + ' ' + itemsText(o) + ' ' + o.contact).toLowerCase().includes(needle));
    list.sort((a, b) => (a.step === 'done') - (b.step === 'done') || byDue(a, b));
    const opt = (v, t) => '<option value="' + v + '"' + (filter === v ? ' selected' : '') + '>' + t + '</option>';
    el.innerHTML = '<div class="pagehead"><div><h2>All orders</h2><p class="muted">One list for everyone. Click an order to see its details and its history.</p></div>' +
      '<button type="button" class="primary" data-new="1">New order</button></div>' +
      '<div class="filters"><input type="search" id="q" placeholder="Search by customer, order number or item" aria-label="Search orders" value="' + esc(q) + '">' +
      '<select id="filter" aria-label="Show">' + opt('open', 'Open orders') + opt('late', 'Late') + steps.map((s) => opt(s.key, s.label)).join('') + opt('all', 'Everything') + '</select></div>' +
      (list.length ? '<div class="tablewrap"><table class="orders"><thead><tr><th>Order</th><th>Customer</th><th>Items</th><th>Due</th><th>Step</th>' + (showsMoney() ? '<th class="num">Value</th>' : '') + '</tr></thead><tbody>' +
        list.map((o) => { const d = U.dueText(o); return '<tr tabindex="0" data-open="' + o.id + '"><td>#' + esc(o.no) + '</td><td><b>' + esc(o.customer) + '</b></td><td class="clip">' + esc(itemsText(o)) + '</td>' +
          '<td><span class="due ' + d.c + '">' + d.t + '</span></td><td><span class="chip s-' + o.step + '">' + esc(S.step(o.step).label) + '</span></td>' + (showsMoney() ? '<td class="num">' + U.money(S.total(o)) + '</td>' : '') + '</tr>'; }).join('') +
        '</tbody></table></div>' : '<p class="empty">No orders match.</p>');
    const input = U.$('q');
    input.oninput = () => { q = input.value; const pos = input.selectionStart; U.views.all(el); const n = U.$('q'); n.focus(); n.setSelectionRange(pos, pos); };
    U.$('filter').onchange = (e) => { filter = e.target.value; U.views.all(el); };
  };

  document.addEventListener('click', (e) => {
    const adv = e.target.closest('[data-adv]');
    if (adv) {
      const r = S.move(adv.dataset.adv, +adv.dataset.v, U.me().id, 1);
      if (r.ok) U.toast('Order #' + esc(r.order.no) + ' is now <b>' + esc(S.step(r.order.step).label) + '</b>. <button type="button" class="link" data-undo="' + r.order.id + '" data-v="' + r.order.v + '">Undo</button>', 7000);
      else { U.toast('Someone else changed this order a moment ago, so nothing was done. The list is up to date now.'); U.render(); }
      return;
    }
    const undo = e.target.closest('[data-undo]');
    if (undo) {
      const r = S.move(undo.dataset.undo, +undo.dataset.v, U.me().id, -1);
      U.toast(r.ok ? 'Moved back to <b>' + esc(S.step(r.order.step).label) + '</b>.' : 'The order has changed since, so it was not moved back.');
      undo.closest('.toast').remove();
      return;
    }
    const open = e.target.closest('[data-open]');
    if (open) { U.openOrder(open.dataset.open); return; }
    if (e.target.closest('[data-new]')) U.editOrder(null);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.matches && e.target.matches('tr[data-open]')) U.openOrder(e.target.dataset.open);
  });
})();
