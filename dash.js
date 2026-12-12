/* The owner's page: open orders, what is late, what was done this week. Computed from the same list everyone works in. */
(function () {
  const S = Store, U = UI, esc = U.esc;
  const cents = (o) => Math.round(S.total(o) * 100);
  const sum = (list) => list.reduce((a, o) => a + cents(o), 0) / 100; // whole cents, so a total always equals its rows
  const pad = (n) => String(n).padStart(2, '0');
  // History times are saved in UTC; count days on this computer's calendar, like every other date here.
  const localDay = (ts) => { const d = new Date(ts); return isNaN(d) ? String(ts).slice(0, 10) : d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  const ago = (n) => n <= 0 ? 'today' : n === 1 ? 'yesterday' : n + ' days ago';
  const byNo = (a, b) => String(a.no).localeCompare(String(b.no), undefined, { numeric: true });
  /* "Last movement" is the last change of step. Editing a note does not move an order, and an order that never moved says when it came in. */
  const MOVES = S.STEPS.map((s) => s.past).filter(Boolean);
  const isMove = (h) => MOVES.includes(h.what) || /^moved the order back/.test(h.what);
  function lastMove(o, t) {
    const h = o.history || [];
    for (let i = h.length - 1; i >= 0; i--) if (isMove(h[i])) return ago(S.daysBetween(localDay(h[i].t), t));
    if (!h.length) return '';
    return (/^imported/.test(h[0].what) ? 'imported ' : 'created ') + ago(S.daysBetween(localDay(h[0].t), t));
  }
  const NOWRAP = 'white-space:nowrap', WRAP = 'white-space:normal;overflow-wrap:anywhere;min-width:9em'; // a very long name wraps instead of pushing the other columns off the screen
  const LONG = 10; // a longer table scrolls inside its panel, so the sections below stay in reach

  function rows(list, cols) {
    return list.map((o) => '<tr tabindex="0" data-open="' + esc(o.id) + '">' + cols.map((c) => '<td' + (c.main ? ' class="main"' : c.num ? ' class="num"' : '') + (c.st ? ' style="' + c.st + '"' : '') + (c.main || c.h === 'Order' ? '' : ' data-h="' + c.h + '"') + '>' + c.f(o) + '</td>').join('') + '</tr>').join('');
  }
  const table = (list, cols) => '<div class="tablewrap' + (list.length > LONG ? ' tall' : '') + '"><table class="orders stack"><thead><tr>' + cols.map((c) => '<th' + (c.num ? ' class="num"' : '') + '>' + c.h + '</th>').join('') + '</tr></thead><tbody>' + rows(list, cols) + '</tbody></table></div>';

  U.views.dash = (el) => {
    const t = S.today(), all = S.orders(), open = all.filter(S.isOpen);
    const late = open.filter(S.isLate).sort((a, b) => a.due.localeCompare(b.due) || byNo(a, b));
    const soon = open.filter((o) => o.due && o.due >= t && o.due <= S.addDays(t, 6)).sort((a, b) => a.due.localeCompare(b.due) || byNo(a, b));
    const weekAgo = S.addDays(t, -6); // today and the six days before it
    const done = all.filter((o) => o.step === 'done' && !o.cancelled && o.doneAt && o.doneAt >= weekAgo).sort((a, b) => b.doneAt.localeCompare(a.doneAt) || byNo(a, b));
    const overdue = (o) => o.due && o.doneAt > o.due ? S.daysBetween(o.due, o.doneAt) : 0, doneLate = done.filter(overdue).length;
    const noDate = open.filter((o) => !o.due).sort(byNo);
    const steps = S.STEPS.filter((s) => s.owner), counts = steps.map((s) => open.filter((o) => o.step === s.key));
    const tile = (n, label, sub, cls, to) => '<button type="button" class="tile ' + (cls || '') + '" data-goto="' + to + '" style="text-align:left;align-content:start"><span class="n">' + n + '</span><span class="l">' + label + '</span><span class="s" style="overflow-wrap:anywhere">' + sub + '</span></button>';
    const who = (o) => { const p = S.ownerOf(S.step(o.step).owner); return esc(p.name) + ' <span class="muted">(' + esc(p.title) + ')</span>'; };
    const when = (o) => { const n = S.daysBetween(t, o.due); return n === 0 ? 'today' : n === 1 ? 'tomorrow' : esc(U.fmtDate(o.due)); };
    const cOrder = { h: 'Order', f: (o) => '#' + esc(o.no) }, cCust = { h: 'Customer', main: true, st: WRAP, f: (o) => '<b>' + esc(o.customer) + '</b>' };
    const cStep = { h: 'Step', f: (o) => '<span class="chip s-' + esc(o.step) + '">' + esc(S.step(o.step).label) + '</span>' };
    const cVal = { h: 'Value', num: true, f: (o) => U.money(cents(o) / 100) };
    const panel = (id, title, n, body) => '<section class="panel" id="' + id + '" tabindex="-1"><h3>' + title + (n == null ? '' : ' <span class="count">' + n + '</span>') + '</h3>' + body + '</section>';

    el.innerHTML = '<div class="pagehead"><div><h2>Dashboard</h2><p class="muted">Nobody fills this in. It is counted from the orders as the team moves them.</p></div></div>' +
      '<div class="tiles">' + tile(open.length, 'Open orders', open.length ? 'worth ' + U.money(sum(open)) : 'nothing in work', '', 'dash-open') +
      tile(late.length, 'Late', late.length ? (late.length > 1 ? 'the longest by ' : 'by ') + U.plural(S.daysBetween(late[0].due, t), 'day') : open.length ? 'nothing is overdue' : 'no open orders', late.length ? 'bad' : 'good', 'dash-late') +
      tile(soon.length, 'Due in the next 7 days', soon.length ? 'next: ' + esc(soon[0].customer) + ', ' + when(soon[0]) : 'nothing due', '', 'dash-soon') +
      tile(done.length, 'Delivered in the last 7 days', done.length ? U.money(sum(done)) + (doneLate ? ', ' + doneLate + ' after the due date' : ', all on time') : 'nothing delivered', 'good', 'dash-done') + '</div>' +
      panel('dash-open', 'Where the open orders are', null, '<div class="pipe">' + steps.map((s, i) => {
        const n = counts[i].length, l = counts[i].filter(S.isLate).length, p = S.ownerOf(s.owner);
        // The bar is this step's share of all open orders (so equal counts never look "full"); the red part is the late ones.
        const w = n ? Math.max(2, Math.round(n / open.length * 100)) : 0, red = n ? Math.round(l / n * 100) : 0;
        return '<div class="prow"><span class="pl">' + esc(s.label) + '<small>' + esc(p.name) + ', ' + esc(p.title) + '</small></span><span class="bar" title="' + n + ' of ' + U.plural(open.length, 'open order') + '"><i style="width:' + w + '%' + (l ? ';background:linear-gradient(90deg,var(--red) ' + red + '%,var(--blue) ' + red + '%)' : '') + '"></i></span><span class="pn">' + n + (l ? ' <em>' + l + ' late</em>' : '') + '</span></div>';
      }).join('') + '</div>') +
      panel('dash-late', 'Late', late.length, (late.length ? table(late, [cOrder, cCust, { h: 'Was due', f: (o) => esc(U.fmtDate(o.due)) }, { h: 'Late by', f: (o) => '<span class="due late">' + U.plural(S.daysBetween(o.due, t), 'day') + '</span>' }, cStep, { h: 'Waiting on', f: who }, { h: 'Last movement', st: NOWRAP, f: (o) => esc(lastMove(o, t)) }]) : '<p class="empty">Nothing is late.</p>') +
        (noDate.length ? '<p class="muted" style="margin-top:10px">' + U.plural(noDate.length, 'open order') + ' ' + (noDate.length === 1 ? 'has' : 'have') + ' no due date, so ' + (noDate.length === 1 ? 'it' : 'they') + ' can never show as late: ' +
          noDate.slice(0, 6).map((o) => '<button type="button" class="link" data-open="' + esc(o.id) + '">#' + esc(o.no) + '</button>').join(', ') + (noDate.length > 6 ? ' and ' + (noDate.length - 6) + ' more, at the end of All orders' : '') + '.</p>' : '')) +
      '<div class="split">' + panel('dash-soon', 'Due in the next 7 days', soon.length, soon.length ? table(soon, [cOrder, cCust, { h: 'Due', f: (o) => { const d = U.dueText(o); return '<span class="due ' + d.c + '">' + esc(d.t) + '</span>'; } }, cStep]) : '<p class="empty">Nothing is due in the next 7 days.</p>') +
      panel('dash-done', 'Delivered in the last 7 days', done.length, done.length ? table(done, [cOrder, cCust, { h: 'Delivered', st: NOWRAP, f: (o) => ago(S.daysBetween(o.doneAt, t)) },
        { h: 'On time', st: NOWRAP, f: (o) => !o.due ? '<span class="muted">no due date</span>' : overdue(o) ? '<span class="due warn">' + U.plural(overdue(o), 'day') + ' late</span>' : '<span class="muted">on time</span>' }, cVal]) : '<p class="empty">Nothing was delivered in the last 7 days.</p>') + '</div>';
    // A tile leads to its list further down the page.
    el.onclick = (e) => {
      const b = e.target.closest('[data-goto]'), p = b && document.getElementById(b.dataset.goto);
      if (!p) return;
      p.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
      p.focus({ preventScroll: true });
    };
  };
})();
