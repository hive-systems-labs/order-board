/* The owner's page: open orders, what is late, what was done this week. Computed from the same list everyone works in. */
(function () {
  const S = Store, U = UI, esc = U.esc;
  const sum = (list) => list.reduce((a, o) => a + S.total(o), 0);
  const lastMove = (o) => S.daysBetween(o.history[o.history.length - 1].t.slice(0, 10), S.today());
  const ago = (n) => n <= 0 ? 'today' : n === 1 ? 'yesterday' : n + ' days ago';

  function rows(list, cols) {
    return list.map((o) => '<tr tabindex="0" data-open="' + o.id + '">' + cols.map((c) => '<td' + (c.num ? ' class="num"' : '') + '>' + c.f(o) + '</td>').join('') + '</tr>').join('');
  }
  const table = (list, cols) => '<div class="tablewrap"><table class="orders"><thead><tr>' + cols.map((c) => '<th' + (c.num ? ' class="num"' : '') + '>' + c.h + '</th>').join('') + '</tr></thead><tbody>' + rows(list, cols) + '</tbody></table></div>';

  U.views.dash = (el) => {
    const t = S.today(), all = S.orders(), open = all.filter((o) => o.step !== 'done');
    const late = open.filter(S.isLate).sort((a, b) => a.due.localeCompare(b.due));
    const soon = open.filter((o) => o.due && o.due >= t && o.due <= S.addDays(t, 6)).sort((a, b) => a.due.localeCompare(b.due));
    const weekAgo = S.addDays(t, -6);
    const done = all.filter((o) => o.step === 'done' && o.doneAt && o.doneAt >= weekAgo).sort((a, b) => b.doneAt.localeCompare(a.doneAt));
    const noDate = open.filter((o) => !o.due).length;
    const steps = S.STEPS.filter((s) => s.owner), counts = steps.map((s) => open.filter((o) => o.step === s.key)), max = Math.max(1, ...counts.map((c) => c.length));
    const tile = (n, label, sub, cls) => '<div class="tile ' + (cls || '') + '"><span class="n">' + n + '</span><span class="l">' + label + '</span><span class="s">' + sub + '</span></div>';
    const who = (o) => { const p = S.ownerOf(S.step(o.step).owner); return esc(p.name) + ' <span class="muted">(' + esc(p.title) + ')</span>'; };
    const cOrder = { h: 'Order', f: (o) => '#' + esc(o.no) }, cCust = { h: 'Customer', f: (o) => '<b>' + esc(o.customer) + '</b>' };
    const cStep = { h: 'Step', f: (o) => '<span class="chip s-' + o.step + '">' + esc(S.step(o.step).label) + '</span>' };
    const cVal = { h: 'Value', num: true, f: (o) => U.money(S.total(o)) };

    el.innerHTML = '<div class="pagehead"><div><h2>Dashboard</h2><p class="muted">Nobody fills this in. It is counted from the orders as the team moves them.</p></div></div>' +
      '<div class="tiles">' + tile(open.length, 'Open orders', U.money(sum(open)) + ' in work') + tile(late.length, 'Late', late.length ? 'oldest is ' + U.plural(S.daysBetween(late[0].due, t), 'day') + ' over' : 'nothing is overdue', late.length ? 'bad' : 'good') +
      tile(soon.length, 'Due in the next 7 days', soon.length ? 'next: ' + esc(soon[0].customer) : 'nothing due') + tile(done.length, 'Delivered this week', U.money(sum(done)) + ' delivered', 'good') + '</div>' +
      '<section class="panel"><h3>Where the open orders are</h3><div class="pipe">' + steps.map((s, i) => {
        const n = counts[i].length, l = counts[i].filter(S.isLate).length, p = S.ownerOf(s.owner);
        return '<div class="prow"><span class="pl">' + esc(s.label) + '<small>' + esc(p.name) + ', ' + esc(p.title) + '</small></span><span class="bar"><i style="width:' + Math.round(n / max * 100) + '%"></i></span><span class="pn">' + n + (l ? ' <em>' + l + ' late</em>' : '') + '</span></div>';
      }).join('') + '</div></section>' +
      '<section class="panel"><h3>Late <span class="count">' + late.length + '</span></h3>' + (late.length ? table(late, [cOrder, cCust, { h: 'Was due', f: (o) => U.fmtDate(o.due) }, { h: 'Late by', f: (o) => '<span class="due late">' + U.plural(S.daysBetween(o.due, t), 'day') + '</span>' }, cStep, { h: 'Waiting on', f: who }, { h: 'Last movement', f: (o) => ago(lastMove(o)) }]) : '<p class="empty">Nothing is late.</p>') + '</section>' +
      '<div class="split"><section class="panel"><h3>Due in the next 7 days <span class="count">' + soon.length + '</span></h3>' + (soon.length ? table(soon, [cOrder, cCust, { h: 'Due', f: (o) => { const d = U.dueText(o); return '<span class="due ' + d.c + '">' + d.t + '</span>'; } }, cStep]) : '<p class="empty">Nothing is due this week.</p>') + '</section>' +
      '<section class="panel"><h3>Delivered this week <span class="count">' + done.length + '</span></h3>' + (done.length ? table(done, [cOrder, cCust, { h: 'Delivered', f: (o) => ago(S.daysBetween(o.doneAt, t)) }, cVal]) : '<p class="empty">Nothing delivered in the last 7 days.</p>') + '</section></div>' +
      (noDate ? '<p class="muted">' + U.plural(noDate, 'open order') + ' ' + (noDate === 1 ? 'has' : 'have') + ' no due date and cannot be counted as late. Find them under All orders.</p>' : '');
  };
})();
