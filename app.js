/* Shell: who is signed in, which pages that person gets, messages, and the "about" page. */
(function () {
  const S = window.Store;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const pad = (n) => String(n).padStart(2, '0');
  /* A date is 'YYYY-MM-DD'. The year is shown only when it is not this year. Anything else reads as "no date". */
  const fmtDate = (s) => {
    const p = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s == null ? '' : String(s));
    if (!p || !MONTHS[+p[2] - 1]) return 'no date';
    return +p[3] + ' ' + MONTHS[+p[2] - 1] + (p[1] !== S.today().slice(0, 4) ? ' ' + p[1] : '');
  };
  /* Day and time on this computer's clock (the stored time is UTC, so the day is not simply the first ten characters). */
  const fmtTime = (t) => {
    const d = new Date(t);
    if (t == null || t === '' || isNaN(d)) return '';
    return fmtDate(d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())) + ', ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  };
  const money = (n) => {
    n = Math.round(Number(n) * 100) / 100;
    if (!isFinite(n)) n = 0;
    return (n < 0 ? '-' : '') + '€' + Math.abs(n).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };
  const plural = (n, w) => n + ' ' + w + (Number(n) === 1 ? '' : 's');
  function dueText(o) {
    if (o.cancelled) return { t: 'Cancelled ' + fmtDate(o.cancelled), c: '' };
    if (o.step === 'done') return { t: o.due ? 'Was due ' + fmtDate(o.due) : 'No due date', c: '' };
    if (!o.due) return { t: 'No due date', c: 'warn' };
    const n = S.daysBetween(S.today(), o.due);
    if (n < 0) return { t: plural(-n, 'day') + ' late', c: 'late' };
    if (n === 0) return { t: 'Due today', c: 'warn' };
    return { t: n === 1 ? 'Due tomorrow' : 'Due ' + fmtDate(o.due), c: '' };
  }

  const NAV = { owner: ['dash', 'all', 'import', 'about'], office: ['work', 'all', 'about'], workshop: ['work', 'about'], dispatch: ['work', 'about'] };
  const LABEL = { dash: 'Dashboard', work: 'My work', all: 'All orders', import: 'Bring in the Excel file', about: 'About this demo' };
  const NOTE = { owner: 'sees every order and the dashboard', office: 'takes orders, confirms them, sees all orders', workshop: 'sees only what has to be made, no prices', dispatch: 'sees only what has to go out, no prices' };
  let meId = 'viktor';
  try { meId = sessionStorage.getItem('orderboard.me') || meId; } catch (e) { /* private mode */ }
  if (!S.PEOPLE.some((p) => p.id === meId)) meId = 'viktor';
  const me = () => S.person(meId);
  const first = () => NAV[me().role][0];

  /* The page is also in the address (#dash, #all, #about ...), so a page can be linked to and the Back button works. */
  const hashView = () => { const h = location.hash.slice(1); return Object.prototype.hasOwnProperty.call(LABEL, h) ? h : ''; };
  let view = hashView() || first(), pushNext = false;
  function syncAddress() {
    const push = pushNext; pushNext = false;
    document.title = LABEL[view] + ' · order-board';
    if (location.hash === '#' + view || (!location.hash && view === first())) return;
    try { history[push ? 'pushState' : 'replaceState'](null, '', '#' + view); } catch (e) { /* the address just stays as it was */ }
  }

  /* Messages. They wait while the pointer or the keyboard is on them, at most three show at once, and Esc or the × closes one. */
  const X = '<button type="button" data-dismiss aria-label="Close this message" style="position:absolute;top:3px;right:3px;border:0;background:none;color:#b9cbd9;font-size:20px;line-height:1;padding:4px 8px">×</button>';
  function toast(html, ms) {
    const box = $('toasts'), el = document.createElement('div');
    el.className = 'toast'; el.style.position = 'relative'; el.style.paddingRight = '36px';
    el.innerHTML = html + X;
    box.appendChild(el);
    while (box.children.length > 3) box.firstChild.remove();
    ms = Math.max(ms || 5000, el.querySelector('button:not([data-dismiss]), a') ? 10000 : 0);
    let timer = 0;
    const wait = () => { clearTimeout(timer); timer = setTimeout(() => el.remove(), ms); }, hold = () => clearTimeout(timer);
    el.addEventListener('mouseenter', hold); el.addEventListener('mouseleave', wait);
    el.addEventListener('focusin', hold); el.addEventListener('focusout', wait);
    wait();
    /* An open order is a modal dialog and would cover the message: lift the messages above it. */
    const dlg = $('dlg');
    if (dlg && dlg.open && box.showPopover) {
      try {
        if (!box.popover) { box.popover = 'manual'; box.style.cssText = 'top:auto;left:auto;width:auto;height:auto;margin:0;border:0;padding:0;background:none;overflow:visible;color:inherit'; } // undo the browser's own popover box; the place stays as in style.css
        if (box.matches(':popover-open')) box.hidePopover();
        box.showPopover();
      } catch (e) { /* older browser: the message stays behind the dialog, as before */ }
    }
    return el;
  }

  /* render() runs on every change to the data, also one made in another window. Whoever is in the middle of something keeps their place. */
  const KEEP = ['view', 'open', 'map', 'new'];
  function focusKey() {
    const a = document.activeElement;
    if (!a || !a.closest || !a.closest('#view, #nav')) return null;
    if (a.dataset.adv) return { name: 'open', value: a.dataset.adv }; // the order's own button, so a held Enter cannot move it twice
    const name = KEEP.find((k) => a.dataset[k] != null);
    return a.id ? { id: a.id, start: a.selectionStart, end: a.selectionEnd } : name ? { name, value: a.dataset[name] } : null;
  }
  function refocus(k) {
    if (!k || (document.activeElement && document.activeElement !== document.body)) return;
    const el = k.id ? $(k.id) : [...document.querySelectorAll('#view [data-' + k.name + '], #nav [data-' + k.name + ']')].find((x) => x.dataset[k.name] === k.value);
    if (!el) return;
    el.focus({ preventScroll: true });
    if (k.start != null) try { el.setSelectionRange(k.start, k.end); } catch (e) { /* not a text field */ }
  }
  function render() {
    const nav = NAV[me().role], keep = focusKey(), y = window.scrollY;
    if (!nav.includes(view)) view = nav[0];
    $('nav').innerHTML = nav.map((k) => '<button type="button" data-view="' + k + '"' + (k === view ? ' aria-current="page"' : '') + '>' + LABEL[k] + '</button>').join('');
    const bar = $('nav').getBoundingClientRect(), tab = $('nav').querySelector('[aria-current]').getBoundingClientRect();
    if (tab.left < bar.left || tab.right > bar.right) $('nav').scrollLeft += tab.right > bar.right ? tab.right - bar.right + 14 : tab.left - bar.left - 14; // on a phone the row of pages scrolls sideways
    $('who').value = meId;
    $('whonote').textContent = NOTE[me().role];
    UI.views[view]($('view'));
    syncAddress();
    refocus(keep);
    if (window.scrollY !== y) window.scrollTo(0, y);
  }
  function go(v) { view = v; pushNext = true; render(); window.scrollTo(0, 0); }

  const UI = { $, esc, fmtDate, fmtTime, money, plural, dueText, me, toast, render, go, views: {}, hooks: [] };
  window.UI = UI;

  UI.views.about = (el) => {
    el.innerHTML = '<div class="panel prose"><h2>What this is</h2>' +
      '<p>A demo of a small internal app for a team that keeps its orders in shared Excel files. Every order is in one shared list and moves through steps, each person sees only their part, the owner gets a dashboard, and the old Excel data is brought in once. It is here so you can click through the idea before anything is built.</p>' +
      '<p><b>Everything in it is made up:</b> the company, the customers and the orders. Nothing you do here is sent anywhere, so press any button you like.</p>' +
      '<h3>Four things to try</h3>' +
      '<p>Every person has this <i>About this demo</i> page, so you can always come back to the list.</p><ol>' +
      '<li><b>Switch person.</b> Use <i>Signed in as</i> at the top of the page. Tomas in the workshop sees only what he has to make, with no prices. Viktor, the owner, sees everything.</li>' +
      '<li><b>Move an order.</b> As Tomas, press <i>Start work</i> on an order. Switch to Viktor: the dashboard has already counted it. Open the order under <i>All orders</i> and its history says who did it and when.</li>' +
      '<li><b>Two people, one order.</b> As Maria, open an order, press <i>Edit</i>, then <i>Have Viktor change this order now</i>. Change the note yourself and press <i>Save</i>. Nothing is overwritten: you are shown both versions and you choose.</li>' +
      '<li><b>Bring in the Excel file.</b> As Viktor, open <i>Bring in the Excel file</i> and press <i>Use the sample file</i>. It has the usual problems (dates typed in several ways, the same customer spelled four ways, an order number entered twice), and every row with a problem is listed before anything is imported. Press the <i>Import</i> button below the list and the orders that need a look are listed with a <i>to check</i> note, until someone marks them as checked.</li></ol>' +
      '<p>Three smaller things, as Maria or Viktor under <i>All orders</i>: <i>Download as Excel</i> saves the list you are looking at. Open an order and press <i>Cancel order</i>: it is not deleted, it stays in the list with its history, and <i>Put the order back</i> undoes it. Press <i>New order</i> and type a customer the list already knows, such as Halden Bakery: the contact and the address are filled in.</p>' +
      '<p>You can also open this page in two windows of the same browser, pick a different person in each, and watch a change made in one appear in the other.</p>' +
      '<h3>What goes into the first version, and what I would leave out</h3>' +
      '<p>A first version should do a few things well. If the app is harder than the spreadsheet, people go back to the spreadsheet. That is also why each person’s own page here is one list with one large button per order.</p>' +
      '<div class="cols"><div><h4>In the first version</h4><ul><li>Orders and their steps, named the way your team names them</li><li>Each person signs in with their own account and sees only their part (three or four roles)</li><li>A warning, instead of a silent overwrite, when two people change the same order</li><li>A history on every order: who changed what, and when</li><li>The owner’s dashboard: open orders, what is late, what was delivered this week</li><li>The old Excel orders brought in once, with a list of the rows that need a look</li><li>An order that falls through is cancelled, not deleted: it stays in the list with its history</li><li>The order list saved as an Excel file whenever you want one (<i>Download as Excel</i> under <i>All orders</i>)</li><li>A daily backup (not shown in this demo)</li></ul></div>' +
      '<div><h4>Left out for now</h4><ul><li>Invoices and links to accounting software</li><li>Emails or text messages to customers</li><li>Stock and purchasing</li><li>A login for customers</li><li>A phone app (the pages already work in a phone browser)</li><li>Custom reports, and a screen where you change the roles yourself</li><li>Rebuilding the formulas of an old spreadsheet: first I would need to see what they are used for</li></ul></div></div>' +
      '<h3>What is not real here</h3><ul>' +
      '<li><b>No server and no passwords.</b> The data is kept in your own browser, and choosing a person stands in for signing in. In the real app the data is in one database on a server, each person signs in with a password, and the check that stops one person overwriting another runs on the server.</li>' +
      '<li><b>A role here only hides things on the page.</b> In the real app the server decides what each person can see and change.</li>' +
      '<li><b>The steps are a guess.</b> ' + S.STEPS.map((s) => esc(s.label)).join(', ') + ' is a typical process; your own steps replace it.</li>' +
      '<li><b>The import is the simple case.</b> It reads one sheet with one order per row. Real files are looked at first.</li></ul>' +
      '<p><button type="button" id="reset">Reset the sample data</button> <span class="muted">Puts the orders back as they were at the start, in every window of this browser.</span></p></div>';
    $('reset').onclick = () => { S.reset(); toast('The sample data is back as it was at the start.'); };
  };

  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-view]');
    if (b) return go(b.dataset.view);
    const x = e.target.closest('[data-dismiss]');
    if (x) x.closest('.toast').remove();
  });
  document.addEventListener('keydown', (e) => {
    const last = $('toasts').lastElementChild, dlg = $('dlg');
    if (e.key === 'Escape' && last && !(dlg && dlg.open)) last.remove();
  });
  window.addEventListener('popstate', () => { view = hashView() || first(); render(); });
  S.onChange((source, news) => {
    if (source === 'remote') news.forEach((n) => toast('<b>' + esc(S.person(n.h.who).name) + '</b> ' + esc(n.h.what) + ' <span class="muted">#' + esc(n.order.no) + ', in another window</span>'));
    render();
    UI.hooks.forEach((fn) => fn(source, news));
  });
  UI.start = () => {
    $('who').innerHTML = S.PEOPLE.map((p) => '<option value="' + p.id + '">' + esc(p.name) + ' · ' + esc(p.title) + '</option>').join('');
    $('who').onchange = (e) => {
      meId = e.target.value; view = first(); pushNext = true;
      try { sessionStorage.setItem('orderboard.me', meId); } catch (err) { /* private mode */ }
      $('toasts').innerHTML = ''; // an Undo left by the previous person would be recorded under the new one
      render();
      window.scrollTo(0, 0);
    };
    render();
  };
})();
