/* ui-screens.js - helpers, calculations and screens */
let tab = 'home', recMonth = '', recAcc = '', RF = {}, AF = {}, openGroups = {}, homeMonth = '', recQ = '', asOf = '', curPerson = '';
const OUT_TYPES = ['Lend', 'Repay'], IN_TYPES = ['Borrow', 'Collect'], PERSON_TYPES = OUT_TYPES.concat(IN_TYPES);
const GROUPS = ['Cash', 'Bank', 'Credit Card'];
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = v => Number(v) || 0;
const pad = n => String(n).padStart(2, '0');
function inr(n) { return (n < 0 ? '-' : '') + '₹' + Math.abs(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
function today() { return ymd(new Date()); }
function dmy(s) { const p = String(s).slice(0, 10).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : s; }
function opts(list, sel) { return list.map(x => '<option value="' + esc(x) + '"' + (x === sel ? ' selected' : '') + '>' + esc(x) + '</option>').join(''); }
function fld(label, inner) { return '<label class="f">' + label + '</label>' + inner; }
function toast(m) { const t = $('toast'); t.textContent = m; t.style.display = 'block'; clearTimeout(t._h); t._h = setTimeout(() => t.style.display = 'none', 2600); }
/* ---------- back button: every screen and popup is a history step ---------- */
let pendingBack = false;
function snap() { return { tab: tab, curPerson: curPerson, recAcc: recAcc, recMonth: recMonth, recQ: recQ }; }
function pushNav() {
  const s = snap();
  if (history.state && JSON.stringify(history.state) === JSON.stringify(s)) return;
  history.pushState(s, '');
}
function modal(h) {
  $('sheet').innerHTML = h;
  if (!$('ov').classList.contains('show')) history.pushState(Object.assign(snap(), { modal: true }), '');
  $('ov').classList.add('show');
}
function closeModal() {
  if (!$('ov').classList.contains('show')) return;
  $('ov').classList.remove('show');
  if (history.state && history.state.modal) { pendingBack = true; history.back(); }
}
window.addEventListener('popstate', e => {
  if (pendingBack) { pendingBack = false; return; }
  if ($('ov').classList.contains('show')) { $('ov').classList.remove('show'); return; }
  const st = e.state;
  if (!st || st.modal) return;
  tab = st.tab || 'home'; curPerson = st.curPerson || ''; recAcc = st.recAcc || ''; recMonth = st.recMonth || ''; recQ = st.recQ || '';
  render(); window.scrollTo(0, 0);
});
function showErr(m) { if ($('err')) $('err').textContent = m; else toast(m); }

/* ---------- data ---------- */
function sortedRecords() {
  return D.records.map((r, i) => Object.assign({ _i: i }, r))
    .sort((a, b) => String(b.Date).localeCompare(String(a.Date)) || b._i - a._i);
}

// change in the balance of account `acc` caused by record r
function effect(r, acc) {
  const amt = num(r.Amount); let e = 0;
  if (r.Account === acc) {
    if (r.Type === 'Income' || IN_TYPES.indexOf(r.Type) >= 0) e += amt;
    else if (r.Type === 'Expense' || r.Type === 'Transfer' || OUT_TYPES.indexOf(r.Type) >= 0) e -= amt;
  }
  if (r.Type === 'Transfer' && r.ToAccount === acc) e += amt;
  return e;
}

// balances of all accounts; upTo (yyyy-mm-dd) = balance at the end of that date
function calc(upTo) {
  const m = {};
  D.accounts.forEach(a => m[a.Name] = { a: a, bal: num(a.OpeningBalance) });
  D.records.forEach(r => {
    if (upTo && String(r.Date).slice(0, 10) > upTo) return;
    if (m[r.Account]) m[r.Account].bal += effect(r, r.Account);
    if (r.Type === 'Transfer' && m[r.ToAccount]) m[r.ToAccount].bal += effect(r, r.ToAccount);
  });
  return m;
}

function balOn(name, upTo) { const x = calc(upTo)[name]; return x ? x.bal : 0; }

// balance of one account after each of its records (by record ID)
function runBal(name) {
  const a = D.accounts.find(x => x.Name === name), out = {};
  if (!a) return out;
  let bal = num(a.OpeningBalance);
  D.records.map((r, i) => Object.assign({ _i: i }, r)).filter(r => r.Account === name || r.ToAccount === name)
    .sort((x, y) => String(x.Date).localeCompare(String(y.Date)) || x._i - y._i)
    .forEach(r => { bal += effect(r, name); out[r.ID] = bal; });
  return out;
}

function balText(name, b) {
  const a = D.accounts.find(x => x.Name === name);
  return a && a.Type === 'Credit Card' ? 'Outstanding ' + inr(Math.max(0, -b)) : 'Balance ' + inr(b);
}

function setAsOf(v) { asOf = (v && v < today()) ? v : ''; render(); }

function nextDue(day) {
  const t = new Date(); t.setHours(0, 0, 0, 0);
  const mk = (y, m) => new Date(y, m, Math.min(day, new Date(y, m + 1, 0).getDate()));
  let d = mk(t.getFullYear(), t.getMonth());
  if (d < t) d = mk(t.getFullYear(), t.getMonth() + 1);
  return Math.round((d - t) / 864e5);
}

function budgetCalc(b) {
  const t = new Date(); let s, e;
  if (b.Period === 'Weekly') {
    const st = new Date(t.getFullYear(), t.getMonth(), t.getDate() - ((t.getDay() + 6) % 7));
    s = ymd(st); e = ymd(new Date(st.getFullYear(), st.getMonth(), st.getDate() + 6));
  } else if (b.Period === 'Yearly') {
    s = t.getFullYear() + '-01-01'; e = t.getFullYear() + '-12-31';
  } else {
    s = t.getFullYear() + '-' + pad(t.getMonth() + 1) + '-01'; e = t.getFullYear() + '-' + pad(t.getMonth() + 1) + '-31';
  }
  const cats = String(b.Categories || '').split(',').map(x => x.trim()).filter(Boolean);
  let spent = 0;
  D.records.forEach(r => {
    const d = String(r.Date).slice(0, 10);
    if (r.Type === 'Expense' && d >= s && d <= e && (!cats.length || cats.indexOf(r.Category) >= 0)) spent += num(r.Amount);
  });
  const amt = num(b.Amount);
  return { spent: spent, amt: amt, left: amt - spent, pct: amt > 0 ? Math.min(100, spent / amt * 100) : 0, over: spent > amt };
}

/* ---------- screens ---------- */
function go(t) { tab = t; render(); window.scrollTo(0, 0); pushNav(); }

function viewAccount(id) {
  const a = D.accounts.find(x => x.ID === id);
  recAcc = a ? a.Name : '';
  recMonth = '';
  recQ = '';
  go('records');
}

function render() {
  const v = $('view');
  ({ home: rHome, records: rRecords, budgets: rBudgets, people: rPeople, accounts: rAccounts })[tab](v);
  document.querySelectorAll('nav button[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
}

// mode 'view' = open its records, mode 'edit' = open the edit form
function accCard(x, mode) {
  const a = x.a, b = x.bal, fn = (mode === 'edit' ? 'openAccount' : 'viewAccount') + '(\'' + a.ID + '\')';
  if (a.Type === 'Credit Card') {
    const out = Math.max(0, -b), lim = num(a.CreditLimit), pct = lim > 0 ? Math.min(100, out / lim * 100) : 0;
    return '<div class="card" onclick="' + fn + '"><div class="row"><b>' + esc(a.Name) + '</b><span class="tag">Credit Card</span></div>' +
      '<div class="lbl">Outstanding</div><div class="big neg">' + inr(out) + '</div>' +
      (lim > 0 ? '<div class="bar ' + (pct > 85 ? 'over' : '') + '"><i style="width:' + pct + '%"></i></div><div class="sub">Available ' + inr(lim - out) + ' | Limit ' + inr(lim) + '</div>' : '') + (asOf ? '' : stmtHtml(a)) + '</div>';
  }
  return '<div class="card" onclick="' + fn + '"><div class="row"><b>' + esc(a.Name) + '</b><span class="tag">' + esc(a.Type) + '</span></div>' +
    '<div class="lbl">Balance</div><div class="big ' + (b < 0 ? 'neg' : '') + '">' + inr(b) + '</div></div>';
}

// showDate: date in the sub line; acct: when one account is open, transfers show + / -; bal: balance text after this record
function recRow(r, showDate, acct, bal) {
  const t = r.Type, isP = PERSON_TYPES.indexOf(t) >= 0;
  let sign = (t === 'Income' || IN_TYPES.indexOf(t) >= 0) ? '+' : (t === 'Expense' || OUT_TYPES.indexOf(t) >= 0) ? '-' : '';
  if (t === 'Transfer' && acct) sign = r.Account === acct ? '-' : '+';
  const title = t === 'Transfer' ? esc(r.Account) + ' → ' + esc(r.ToAccount) : isP ? esc(personLabel(r)) : esc(r.Category || '-');
  const sub = [t === 'Transfer' ? 'Transfer' : esc(r.Account), showDate ? dmy(r.Date) : ''].filter(Boolean).join(' | ');
  const note = String(r.Note || '').trim();
  return '<div class="rec" onclick="openRecord(\'' + r.ID + '\')"><div class="dot ' + (isP ? 'Person' : t) + '"></div><div class="mid"><div class="t">' + title + '</div><div class="s">' + sub + '</div>' +
    (note ? '<div class="n">' + esc(note) + '</div>' : '') + (bal ? '<div class="s">' + bal + '</div>' : '') + '</div><div class="amt ' + (isP ? 'Person' : t) + '">' + sign + inr(num(r.Amount)) + '</div></div>';
}

function budgetRow(b) {
  const c = budgetCalc(b);
  return '<div class="card" onclick="openBudget(\'' + b.ID + '\')"><div class="row"><b>' + esc(b.Name) + '</b><span class="tag">' + esc(b.Period) + '</span></div>' +
    '<div class="bar ' + (c.over ? 'over' : '') + '"><i style="width:' + c.pct + '%"></i></div>' +
    '<div class="sub ' + (c.over ? 'warn' : '') + '">' + inr(c.spent) + ' spent of ' + inr(c.amt) + (c.over ? ' | ' + inr(-c.left) + ' over budget' : ' | ' + inr(c.left) + ' left') + '</div></div>';
}

function rHome(v) {
  const m = calc(asOf); let net = 0, alerts = '';
  Object.values(m).forEach(x => {
    net += x.bal;
    if (!asOf && x.a.Type === 'Credit Card') {
      const i = cardInfo(x.a);
      if (i && i.due > 0 && i.dd && i.days <= 7) {
        alerts += '<div class="alert">' + esc(x.a.Name) + ': pay ' + inr(i.due) + ' by ' + dmy(i.dd) + ' (' +
          (i.days < 0 ? 'overdue by ' + (-i.days) + (i.days === -1 ? ' day' : ' days') : i.days === 0 ? 'due today' : i.days + (i.days === 1 ? ' day left' : ' days left')) + ')</div>';
      }
    }
  });
  const ym = homeMonth || today().slice(0, 7); let inc = 0, exp = 0;
  D.records.forEach(r => {
    if (String(r.Date).slice(0, 7) === ym) { if (r.Type === 'Income') inc += num(r.Amount); if (r.Type === 'Expense') exp += num(r.Amount); }
  });
  let h = '<div class="mrow"><span>Month</span><input type="month" value="' + ym + '" onchange="homeMonth=this.value;render()"></div>' +
    '<div class="mrow"><span>Balance on</span><input type="date" value="' + (asOf || today()) + '" max="' + today() + '" onchange="setAsOf(this.value)"></div>' +
    (asOf ? '<div class="alert warnbox">Showing balances as of ' + dmy(asOf) + ' <button class="link" onclick="setAsOf(\'\')">Back to today</button></div>' : '') +
    '<div class="hero"><div class="lbl">Total balance' + (asOf ? ' on ' + dmy(asOf) : '') + '</div><div class="net">' + inr(net) + '</div><div class="note">Cash + Bank - Credit Card outstanding</div>' +
    '<div class="two"><div>Income<b>' + inr(inc) + '</b></div><div>Expense<b>' + inr(exp) + '</b></div></div></div>' + alerts;
  const sorted = sortAcc(Object.values(m));
  h += '<h2>Accounts</h2>' + (sorted.length ? '<div class="hint">Tap a group to expand it, then tap an account to see its records</div>' +
    GROUPS.map(t => { const it = sorted.filter(x => x.a.Type === t); return it.length ? groupCard(t, it) : ''; }).join('') :
    (cfg().url ? '<div class="empty">No accounts yet. If you already use the Sheet, tap Sync at the top. Otherwise add an account in the Accounts tab.</div>' : '<div class="card"><b>Welcome</b><div class="sub">To load your data from the Google Sheet, tap the gear icon at the top and enter your sync URL and secret key. You can also add accounts here without internet.</div></div>'));
  h += peopleCard();
  h += catChart(ym);
  if (D.budgets.length) h += '<h2>Budgets</h2>' + D.budgets.map(budgetRow).join('');
  const last = sortedRecords().slice(0, 10);
  h += '<h2>Last 10 records</h2>' + (last.length ? last.map(r => recRow(r, true, '')).join('') : '<div class="empty">No records yet. Tap + to add your first one.</div>');
  v.innerHTML = h;
}

function recFiltered() {
  let list = sortedRecords();
  if (recAcc) list = list.filter(r => r.Account === recAcc || r.ToAccount === recAcc);
  if (recMonth) list = list.filter(r => String(r.Date).slice(0, 7) === recMonth);
  const q = recQ.trim().toLowerCase();
  if (q) list = list.filter(r => [r.Note, r.Category, r.Account, r.ToAccount, r.Type, r.Amount, personName(r.Person)].join(' ').toLowerCase().indexOf(q) >= 0);
  if (!recMonth && !q) list = list.slice(0, 300);
  return list;
}

function drawRecList() {
  const list = recFiltered(); let inc = 0, exp = 0, h = '';
  list.forEach(r => { if (r.Type === 'Income') inc += num(r.Amount); if (r.Type === 'Expense') exp += num(r.Amount); });
  if (!list.length) h = '<div class="empty">No records found</div>';
  else h = '<div class="hint">' + list.length + (list.length === 1 ? ' record' : ' records') + ' | Income ' + inr(inc) + ' | Expense ' + inr(exp) + '</div>';
  let cur = '';
  const rb = recAcc ? runBal(recAcc) : null;
  const acc = recAcc ? D.accounts.find(a => a.Name === recAcc) : null;
  let sd = [], sp = 0;
  if (acc && acc.Type === 'Credit Card' && num(acc.BillingDay) && !recQ.trim() && list.length) sd = stmtDates(acc, String(list[list.length - 1].Date).slice(0, 10));
  list.forEach(r => {
    const d = String(r.Date).slice(0, 10);
    while (sp < sd.length && sd[sp] >= d) { h += stmtMark(acc, sd[sp]); sp++; }
    if (d !== cur) { cur = d; h += '<div class="dayh">' + dmy(d) + '</div>'; }
    h += recRow(r, false, recAcc, rb && rb[r.ID] !== undefined ? balText(recAcc, rb[r.ID]) : '');
  });
  $('reclist').innerHTML = h;
}

function rRecords(v) {
  if (recAcc && !D.accounts.some(a => a.Name === recAcc)) recAcc = '';
  let h = '';
  const x = recAcc ? calc(asOf)[recAcc] : null;
  if (x) {
    const card = x.a.Type === 'Credit Card';
    h += '<div class="card"><div class="row"><b>' + esc(recAcc) + '</b><span class="tag">' + esc(x.a.Type) + '</span></div><div class="lbl">' + (card ? 'Outstanding' : 'Balance') + (asOf ? ' on ' + dmy(asOf) : ' now') + '</div><div class="big ' + (x.bal < 0 ? 'neg' : '') + '">' + inr(card ? Math.max(0, -x.bal) : x.bal) + '</div>' +
      '<div class="mrow" style="margin:10px 0 0"><span>Check on date</span><input type="date" value="' + (asOf || today()) + '" max="' + today() + '" onchange="setAsOf(this.value)"></div>' +
      (asOf ? '<button class="link" onclick="setAsOf(\'\')">Back to today</button>' : '') + (card && !asOf ? stmtHtml(x.a) : '') + '</div>';
  }
  h += '<input type="search" id="rq" placeholder="Search note, category or amount" value="' + esc(recQ) + '" oninput="recQ=this.value;drawRecList()">';
  h += '<div class="filter"><select onchange="recAcc=this.value;render()"><option value="">All accounts</option>' + opts(D.accounts.map(a => a.Name), recAcc) + '</select>' +
    '<input type="month" value="' + esc(recMonth) + '" onchange="recMonth=this.value;render()"></div>';
  if (recAcc || recMonth || recQ) h += '<button class="link" onclick="recAcc=\'\';recMonth=\'\';recQ=\'\';render()">Clear filters</button>';
  h += '<div id="reclist"></div>';
  v.innerHTML = h;
  drawRecList();
}

function rBudgets(v) {
  v.innerHTML = (D.budgets.length ? D.budgets.map(budgetRow).join('') : '<div class="empty">No budgets yet. Add one with the button below.</div>') +
    '<button class="btn add" onclick="openBudget()">+ Add budget</button>';
}

function rAccounts(v) {
  const m = calc();
  let h = '<h2>Accounts</h2><div class="hint">Tap an account to edit it</div>' + sortAcc(Object.values(m)).map(x => accCard(x, 'edit')).join('');
  h += '<h2>Categories</h2>';
  ['Expense', 'Income'].forEach(t => {
    h += '<div class="card"><b>' + t + '</b>' + D.categories.filter(c => c.Type === t).map(c =>
      '<div class="row" style="padding:8px 0;border-top:1px solid var(--bd);margin-top:8px"><span>' + esc(c.Name) + '</span><button class="tag" style="border:0;color:var(--exp)" onclick="delCategory(\'' + c.ID + '\')">Remove</button></div>').join('') + '</div>';
  });
  h += '<div style="height:70px"></div><button class="fab2" onclick="openAddMenu()" aria-label="Add">+</button>';
  v.innerHTML = h;
}

/* ---------- statements and category chart ---------- */
function stmtCycle(day) {
  const t = new Date(); t.setHours(0, 0, 0, 0);
  const mk = (y, m) => new Date(y, m, Math.min(day, new Date(y, m + 1, 0).getDate()));
  const nx = d => new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
  let e = mk(t.getFullYear(), t.getMonth());
  if (e < t) e = mk(t.getFullYear(), t.getMonth() + 1);
  const pe = mk(e.getFullYear(), e.getMonth() - 1);
  const ppe = mk(pe.getFullYear(), pe.getMonth() - 1);
  return { cur: [ymd(nx(pe)), ymd(e)], prev: [ymd(nx(ppe)), ymd(pe)] };
}

// past statement dates of a card, newest first, going back until `minDate`
function stmtDates(a, minDate) {
  const day = num(a.BillingDay), out = [];
  if (!day) return out;
  let d = new Date(stmtCycle(day).prev[1] + 'T00:00:00');
  for (let i = 0; i < 120; i++) {
    const s = ymd(d);
    out.push(s);
    if (s < minDate) break;
    const y = d.getFullYear(), m = d.getMonth() - 1;
    d = new Date(y, m, Math.min(day, new Date(y, m + 1, 0).getDate()));
  }
  return out;
}

// line shown between two statements in the records list
function stmtMark(a, B) {
  const bal = Math.max(0, -balOn(a.Name, B));
  return '<div class="stmark"><span>Statement closed ' + dmy(B) + ' | ' + inr(bal) + '</span><small>Entries above this line belong to the next statement</small></div>';
}

function spendOn(acc, s, e) {
  let t = 0;
  D.records.forEach(r => {
    const d = String(r.Date).slice(0, 10);
    if (r.Type === 'Expense' && r.Account === acc && d >= s && d <= e) t += num(r.Amount);
  });
  return t;
}

// due date of a statement: the first due day after the statement date
function dueDateFor(stmtDate, billDay, dueDay) {
  const sd = new Date(stmtDate + 'T00:00:00');
  const y = sd.getFullYear(), m = sd.getMonth() + (dueDay <= billDay ? 1 : 0);
  return ymd(new Date(y, m, Math.min(dueDay, new Date(y, m + 1, 0).getDate())));
}

// statement-wise status of a credit card (null if billing date is not set)
function cardInfo(a) {
  const day = num(a.BillingDay);
  if (!day) return null;
  const c = stmtCycle(day), L = c.prev[1], t = today();
  const stmtBal = Math.max(0, -balOn(a.Name, L));
  let paid = 0;
  // anything that reduces the outstanding after the statement date: bill payment (Transfer), a person paying the bill (Borrow), cashback or refund (Income)
  D.records.forEach(r => {
    const d = String(r.Date).slice(0, 10), e = effect(r, a.Name);
    if (d > L && d <= t && e > 0) paid += e;
  });
  const due = Math.max(0, Math.round((stmtBal - paid) * 100) / 100);
  const dd = num(a.DueDay) ? dueDateFor(L, day, num(a.DueDay)) : '';
  const days = dd ? Math.round((new Date(dd + 'T00:00:00') - new Date(t + 'T00:00:00')) / 864e5) : null;
  return { L: L, stmtBal: stmtBal, paid: paid, due: due, dd: dd, days: days, cur: c.cur, curSpend: spendOn(a.Name, c.cur[0], c.cur[1]) };
}

function stmtHtml(a) {
  const i = cardInfo(a);
  if (!i) return '<div class="sub">Add the billing date to see the statement-wise due</div>';
  const row = (label, small, val, cls) => '<div class="srow"><span>' + label + (small ? '<small>' + small + '</small>' : '') + '</span><b class="' + (cls || '') + '">' + val + '</b></div>';
  let when = 'Nothing to pay';
  if (i.due > 0) when = !i.dd ? 'Set the due date' : 'Pay by ' + dmy(i.dd) + (i.days < 0 ? ' (overdue ' + (-i.days) + (i.days === -1 ? ' day)' : ' days)') : i.days === 0 ? ' (today)' : ' (' + i.days + (i.days === 1 ? ' day left)' : ' days left)'));
  return '<div class="stm">' + row('Last statement', dmy(i.L), inr(i.stmtBal)) + row('Paid or credited after statement', 'Bill payments, cashback, refunds', inr(i.paid)) +
    row('Amount due now', when, inr(i.due), i.due > 0 && i.dd && i.days <= 5 ? 'neg' : '') +
    row('Current statement so far', dmy(i.cur[0]) + ' to ' + dmy(i.cur[1]), inr(i.curSpend)) + '</div>';
}

const PAL = ['#0f3d3e', '#e8a33d', '#b83a2e', '#3b5ba5', '#1e7b4f', '#8a5a9e', '#7d8b84'];
function inr0(n) { return '₹' + Math.round(n).toLocaleString('en-IN'); }

function catChart(ym) {
  const by = {}; let tot = 0;
  D.records.forEach(r => {
    if (r.Type === 'Expense' && String(r.Date).slice(0, 7) === ym) { const c = r.Category || 'Other'; by[c] = (by[c] || 0) + num(r.Amount); tot += num(r.Amount); }
  });
  let h = '<h2>Spending by category</h2>';
  if (!tot) return h + '<div class="card"><div class="empty" style="padding:10px">No expenses in this month</div></div>';
  let items = Object.keys(by).map(k => ({ n: k, v: by[k] })).sort((a, b) => b.v - a.v);
  if (items.length > 6) { const rest = items.slice(6).reduce((x, y) => x + y.v, 0); items = items.slice(0, 6); items.push({ n: 'Others', v: rest }); }
  let off = 25;
  let svg = '<svg viewBox="0 0 42 42" width="170" height="170"><circle cx="21" cy="21" r="15.9155" fill="none" stroke="#edf1f0" stroke-width="6"/>';
  items.forEach((x, i) => {
    const p = x.v / tot * 100;
    svg += '<circle cx="21" cy="21" r="15.9155" fill="none" stroke="' + PAL[i] + '" stroke-width="6" stroke-dasharray="' + p + ' ' + (100 - p) + '" stroke-dashoffset="' + off + '"/>';
    off -= p;
  });
  svg += '<text x="21" y="20" text-anchor="middle" font-size="3" fill="#68766f">Expense</text><text x="21" y="24.5" text-anchor="middle" font-size="3.4" font-weight="700" fill="#18231f">' + inr0(tot) + '</text></svg>';
  return h + '<div class="card"><div class="pie">' + svg + '</div>' + items.map((x, i) =>
    '<div class="leg"><i style="background:' + PAL[i] + '"></i><span>' + esc(x.n) + '</span><b>' + inr(x.v) + '</b><em>' + Math.round(x.v / tot * 100) + '%</em></div>').join('') + '</div>';
}

/* ---------- groups and add menu ---------- */
function sortAcc(list) {
  return list.slice().sort((x, y) => GROUPS.indexOf(x.a.Type) - GROUPS.indexOf(y.a.Type) || String(x.a.Name).localeCompare(String(y.a.Name)));
}

function toggleGroup(t) { openGroups[t] = !openGroups[t]; render(); }

function groupCard(t, items) {
  const open = !!openGroups[t], card = t === 'Credit Card';
  let total = 0, out = 0, lim = 0;
  items.forEach(x => { total += x.bal; out += Math.max(0, -x.bal); lim += num(x.a.CreditLimit); });
  const pct = lim > 0 ? Math.min(100, out / lim * 100) : 0;
  let body;
  if (card) {
    body = '<div class="lbl">Total outstanding</div><div class="big neg">' + inr(out) + '</div>' +
      (lim > 0 ? '<div class="bar ' + (pct > 85 ? 'over' : '') + '"><i style="width:' + pct + '%"></i></div><div class="sub">Available ' + inr(lim - out) + ' | Total limit ' + inr(lim) + '</div>' : '');
  } else {
    body = '<div class="lbl">Total balance</div><div class="big ' + (total < 0 ? 'neg' : '') + '">' + inr(total) + '</div>';
  }
  return '<div class="card"><div class="ghead" onclick="toggleGroup(\'' + t + '\')"><div class="row"><b>' + t + '</b><span class="tag">' +
    items.length + (items.length === 1 ? ' account' : ' accounts') + ' ' + (open ? '▲' : '▼') + '</span></div>' + body + '</div>' +
    (open ? '<div class="inner">' + items.map(x => accCard(x, 'view')).join('') + '</div>' : '') + '</div>';
}

function openAddMenu() {
  modal('<h3>Add new</h3>' +
    '<button class="pick" onclick="openAccount()"><b>Account</b><span>Cash, Bank or Credit Card</span></button>' +
    '<button class="pick" onclick="openCategory()"><b>Category</b><span>Expense or Income category</span></button>');
}
