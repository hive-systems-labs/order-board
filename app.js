/* Shell: who is signed in, which pages that person gets, messages, and the "about" page. */
(function () {
  const S = window.Store;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const fmtDate = (s) => { if (!s) return 'no date'; const p = s.split('-'); return +p[2] + ' ' + MONTHS[+p[1] - 1] + (p[0] !== S.today().slice(0, 4) ? ' ' + p[0] : ''); };
  const fmtTime = (t) => { const d = new Date(t); return isNaN(d) ? '' : fmtDate(t.slice(0, 10)) + ', ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
  const money = (n) => '€' + Number(n || 0).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
  function dueText(o) {
    if (!o.due) return { t: 'No due date', c: 'warn' };
    if (o.step === 'done') return { t: 'Was due ' + fmtDate(o.due), c: '' };
    const n = S.daysBetween(S.today(), o.due);
    if (n < 0) return { t: plural(-n, 'day') + ' late', c: 'late' };
    if (n === 0) return { t: 'Due today', c: 'warn' };
    return { t: n === 1 ? 'Due tomorrow' : 'Due ' + fmtDate(o.due), c: '' };
  }

  const NAV = { owner: ['dash', 'all', 'import', 'about'], office: ['work', 'all', 'about'], workshop: ['work', 'about'], dispatch: ['work', 'about'] };
  const LABEL = { dash: 'Dashboard', work: 'My work', all: 'All orders', import: 'Bring in the Excel file', about: 'About this demo' };
  let meId = 'viktor', view = 'dash';
  try { meId = sessionStorage.getItem('orderboard.me') || meId; } catch (e) { /* private mode */ }
  const me = () => S.person(meId);

  function toast(html, ms) {
    const el = document.createElement('div');
    el.className = 'toast'; el.innerHTML = html;
    $('toasts').appendChild(el);
    setTimeout(() => el.remove(), ms || 5000);
  }
  function render() {
    const nav = NAV[me().role];
    if (!nav.includes(view)) view = nav[0];
    $('nav').innerHTML = nav.map((k) => '<button type="button" data-view="' + k + '"' + (k === view ? ' aria-current="page"' : '') + '>' + LABEL[k] + '</button>').join('');
    $('who').value = meId;
    $('whonote').textContent = { owner: 'sees everything, plus the dashboard', office: 'takes orders and confirms them', workshop: 'sees only what has to be made', dispatch: 'sees only what has to go out' }[me().role];
    UI.views[view]($('view'));
  }
  function go(v) { view = v; render(); window.scrollTo(0, 0); }

  const UI = { $, esc, fmtDate, fmtTime, money, plural, dueText, me, toast, render, go, views: {}, hooks: [] };
  window.UI = UI;

  UI.views.about = (el) => {
    el.innerHTML = '<div class="panel prose"><h2>What this is</h2>' +
      '<p>A working sketch of the internal app described in the brief: one shared list of orders that moves through steps, a separate view for each person, a dashboard for the owner, and a one-time move of the old Excel data. It is here so you can click through the idea before anything is built.</p>' +
      '<h3>Try these four things</h3><ol>' +
      '<li><b>Switch person</b> (top right). Tomas in the workshop sees only what he has to make, with no prices. Viktor, the owner, sees everything.</li>' +
      '<li><b>Move an order.</b> As Tomas, press <i>Start work</i>. Switch to Viktor: the dashboard and the order history already show it, with the name and the time.</li>' +
      '<li><b>Two people, one order.</b> As Maria, open an order, press <i>Edit</i>, then <i>Have a colleague change this order now</i>. Change the note yourself and save. Nothing is overwritten: you are shown both versions and choose.</li>' +
      '<li><b>Bring in the Excel file.</b> As Viktor, open that page and use the sample file. It has the usual problems (three date formats, the same customer spelled four ways, a repeated order number) and each one is shown before anything is imported.</li></ol>' +
      '<p>You can also open this page in two browser windows, pick a different person in each, and watch a change made in one appear in the other.</p>' +
      '<h3>What I would leave out of the first version</h3>' +
      '<div class="cols"><div><h4>In version 1</h4><ul><li>Orders and their steps, named the way your team names them</li><li>A login for each person, with three or four roles</li><li>The owner dashboard: open, late, done this week</li><li>The Excel data moved in once, with a list of the rows that need a look</li><li>A history on every order: who changed what, and when</li><li>A nightly backup and an export back to Excel</li></ul></div>' +
      '<div><h4>Later, if it is still wanted</h4><ul><li>Invoices and accounting links</li><li>Emails or messages to customers</li><li>Stock and purchasing</li><li>A login for customers</li><li>A phone app (the pages already work in a phone browser)</li><li>Custom reports and a screen to edit roles</li></ul></div></div>' +
      '<p>The reason is the one in the brief: if the app is harder than the file, people go back to the file. Each screen here has one list and one large button.</p>' +
      '<h3>What is not real here</h3><ul>' +
      '<li><b>No server and no passwords.</b> The data is sample data kept in this browser, so the person switch stands in for a login. The real app keeps it in a database (PostgreSQL) behind real accounts, and the rule that refuses a save made from an old version runs there.</li>' +
      '<li><b>The company, customers and orders are invented.</b> The steps are a guess at a typical process; yours replace them.</li>' +
      '<li><b>Role limits here hide things on the page.</b> In the real app the server enforces them, so a person cannot fetch what they are not allowed to see.</li></ul>' +
      '<p><button type="button" id="reset">Reset the sample data</button></p></div>';
    $('reset').onclick = () => { S.reset(); toast('Sample data is back to the start.'); };
  };

  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-view]');
    if (b) go(b.dataset.view);
  });
  S.onChange((source, news) => {
    if (source === 'remote') news.forEach((n) => toast('<b>' + esc(S.person(n.h.who).name) + '</b> ' + esc(n.h.what) + ' <span class="muted">#' + esc(n.order.no) + ', in another window</span>'));
    render();
    UI.hooks.forEach((fn) => fn(source, news));
  });
  UI.start = () => {
    $('who').innerHTML = S.PEOPLE.map((p) => '<option value="' + p.id + '">' + esc(p.name) + ' · ' + esc(p.title) + '</option>').join('');
    $('who').onchange = (e) => {
      meId = e.target.value; view = NAV[me().role][0];
      try { sessionStorage.setItem('orderboard.me', meId); } catch (err) { /* private mode */ }
      render();
    };
    render();
  };
})();
