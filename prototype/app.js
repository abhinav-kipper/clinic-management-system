{
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const icon = n => `<svg class="i" aria-hidden="true"><use href="#i-${n}"/></svg>`;
  const peso = n => (n < 0 ? '−' : '') + '₱' + Math.abs(n).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const money = n => `<span class="money">${peso(n)}</span>`;
  const clock = m => `${(Math.floor(m / 60) + 11) % 12 + 1}:${String(m % 60).padStart(2, '0')} ${m < 720 ? 'AM' : 'PM'}`;
  const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
  const sum = list => list.reduce((a, p) => a + p.amount, 0);

  const PAGES = [
    ['today', 'Today', 'sun'],
    ['myday', 'My day', 'sun'],
    ['appointments', 'Appointments', 'calendar-days'],
    ['patients', 'Patients', 'users'],
    ['checkout', 'Checkout', 'receipt'],
    ['close', 'Daily close', 'wallet'],
    ['reports', 'Reports', 'chart-column'],
    ['online', 'Online booking', 'globe'],
    ['guide', 'Guide', 'book-open'], // reached from its own link above the person button
  ];
  const STATUS = {
    done: ['Done', 'ok', 'done'], unbilled: ['Not paid', 'bad', 'done'], now: ['In treatment', 'now', 'now'],
    here: ['Waiting', 'warn', 'here'], booked: ['Confirmed', '', ''], unsure: ['Not confirmed', 'warn', ''], noshow: ['No-show', '', 'gone'],
  };

  // One app. The login decides which pages and buttons a person has; the first page is where they land.
  const ROLES = {
    // who: the name on the sign-in page
    owner: { who: 'Owner', name: 'Owner', icon: 'store', note: 'Sees everything, approves, closes the day', as: 'Owner', pages: ['today', 'appointments', 'patients', 'checkout', 'close', 'reports', 'online', 'guide'] },
    desk: { who: 'Front desk', name: 'Front desk', icon: 'calendar-days', note: 'Books, checks in, takes payment', as: 'Front desk', pages: ['appointments', 'patients', 'checkout', 'close', 'guide'] },
    doctor: { who: 'Carla', job: 'Nurse', name: 'Doctor or nurse', icon: 'stethoscope', note: 'Own patients and medical notes', as: 'Carla, nurse', staff: 'carla', pages: ['myday', 'patients', 'guide'] },
    therapist: { who: 'Lea', job: 'Aesthetician', name: 'Aesthetician', icon: 'sparkles', note: 'Own patients and treatments', as: 'Lea, aesthetician', staff: 'lea', pages: ['myday', 'patients', 'guide'] },
  };
  const role = () => ROLES[state.role], care = () => !!role().staff, owner = () => state.role === 'owner', by = () => role().as;

  let state = null;
  let before = null, toastTimer = 0, openId = null, pop = '', mon = null; // pop: which small window is open, mon: the month it shows
  // Treatments share three rooms; consultations use the doctor's own room.
  const rooms = list => { [...list].sort((a, b) => a.t - b.t).forEach((v, i, all) => { v.room = inDoctors(serviceOf(v)) ? 'Doctor’s room' : ['Room 1', 'Room 2', 'Room 3'].find(r => !all.slice(0, i).some(x => x.room === r && x.t + x.len > v.t)); }); return list; };
  const setClock = day => { NOW = DAYS[day][2] || NOON; };
  const fresh = day => { setClock(day); const d = DAYS[day][1](); d.outs ||= []; d.close = { pieces: {}, counted: null, ok: {}, stage: 'open', why: '' }; d.people = PEOPLE(); d.days = WEEK(d.people); Object.values(d.days).forEach(rooms); rooms(d.visits); d.shop = SHOP(d.days, d.people); d.cancelled = []; d.reminded = {}; d.texts = {}; d.wording = ''; d.online = { on: 1, hide: ['tattoo', 'scar'], prices: 1 }; const mon = 6; d.days[mon].push({ ...book('o1', at(15), 'joy', 'Joana Perez', 'signature', 'unsure', 'To pay on the day', { pack: '', online: 1, phone: '0917 000 0852' }), room: 'Room 1' }); return { day, data: d, date: 0, view: null, earlier: false, all: false, q: '', filter: 'all', role: 'owner' }; };
  state = fresh('normal');
  const D = () => state.data;
  const dayVisits = i => i ? D().days[i] : D().visits;
  const dayOf = id => SPAN.find(i => dayVisits(i).some(v => v.id === id));
  // Visits from before the calendar starts are kept on the patient's card
  const pastOf = (p, k) => {
    const x = p.past[k], i = SPAN.find(i => DATES[i].iso === x.date), v = i !== undefined && dayVisits(i).find(v => v.patient === p.name && sidOf(v) === x.sid), s = service(x.sid);
    return v || { id: `h-${p.id}-${k}`, iso: x.date, t: OPEN + (k * 3 + s.price) % 8 * 60, len: s.len, who: x.who, patient: p.name, phone: p.phone, service: s.name, short: s.short, price: x.pack ? 0 : s.price, pack: x.pack, status: 'done', how: x.pack ? 'Package' : ['Cash', 'GCash', 'Card'][k % 3], room: inDoctors(s) ? 'Doctor’s room' : 'Room 1' };
  };
  const visit = id => { if (id?.startsWith('h-')) { const [, a, k] = id.split('-'); return pastOf(person(a), k); } for (const i of SPAN) { const v = dayVisits(i).find(v => v.id === id); if (v) return v; } };

  const look = v => care() && v.status === 'unbilled' ? STATUS.done : [v.status === 'unbilled' && held(bill(v.id)) ? 'Owner to decide' : partPaid(v) ? 'Part paid' : STATUS[v.status][0], STATUS[v.status][1]];

  /* ---------- What each task says ---------- */
  // A discount always keeps its share of the bill (pct). When pesos were typed, those are kept too, and are what people read.
  const cutOn = (x, sub) => r2(Math.min(x.base ?? x.price, sub) * x.pct / 100), cut = t => cutOn(t, t.price);
  const offAmt = (x, sub = Infinity) => x.pesos ? `₱${plain(cutOn(x, sub))}` : `${+x.pct.toFixed(2)}%`;
  const TASK = {
    close: { icon: 'wallet' },
    discount: {
      icon: 'tag', title: t => `Approve ${offAmt(t)} off?`,
      line: t => `${esc(t.patient)}, ${esc(t.service)}. ${money(t.price)} becomes ${money(t.price - cut(t))}.`,
      facts: t => { const b = bill(t.bill || t.visit), sub = b ? sums(b).sub : t.price, c = cutOn(t, sub); return [['Patient', esc(t.patient)], ['Service', esc(b ? what(b) : t.service)], ['Normal price', money(sub)], [`Discount, ${t.pesos ? 'about ' : ''}${t.pesos ? Math.round(t.pct) || 'under 1' : +t.pct.toFixed(2)}%`, money(-c)], ['Patient pays', money(sub - c), 1], ['Asked by', `${t.by}, ${clock(t.t)}`], ['Reason given', esc(t.why)]]; },
      yes: 'Approve discount', no: 'Decline', noNeedsNote: 'Write a short reason, so the front desk can explain it to the patient.',
    },
    refund: {
      icon: 'undo-2', title: t => `Approve a refund of ${peso(t.amount)}?`,
      line: t => `${esc(t.patient)}. ${esc(t.why)}.`,
      facts: t => [['Patient', esc(t.patient)], ['For', esc(t.what)], ['Paid', money(t.paid)], ['Give back', money(t.amount), 1], ['How', t.how === 'Cash' ? 'Cash from the drawer' : `Back to ${t.how === 'Card' ? 'the card' : t.how}`], ['Asked by', `${t.by}, ${clock(t.t)}`], ['Reason given', esc(t.why)]],
      yes: 'Approve refund', no: 'Decline', noNeedsNote: 'Write a short reason, so the front desk can explain it to the patient.',
    },
    gcash: {
      icon: 'smartphone', title: t => t.how === 'Bank transfer' ? 'Check a bank transfer' : 'Check a GCash payment',
      line: t => `${esc(t.patient)}, ${money(t.amount)}. Reference ${esc(t.ref)}.`,
      intro: t => `Open the clinic’s ${t.how === 'Bank transfer' ? 'bank account' : 'GCash'} and look for this payment. A screenshot from the patient is not enough.`,
      facts: t => [['Patient', esc(t.patient)], ['Amount', money(t.amount), 1], ['Reference', esc(t.ref)], ['For', esc(t.what)], ['Recorded', clock(t.t)]],
      yes: 'Yes, the money is there', no: 'I can’t find it',
    },
    unbilled: {
      icon: 'receipt-text', bad: 1, title: () => 'Treatment done but not paid',
      line: t => `${esc(t.patient)}, ${esc(t.service)}, ${money(t.price)}.`,
      facts: t => [['Patient', esc(t.patient)], ['Treatment', esc(t.service)], ['Price', money(t.price), 1], ['Done by', `${esc(t.staff)}, finished ${clock(t.t)}`]],
      yes: 'Ask the front desk to take payment', no: 'No charge for this one', noNeedsNote: 'Write why there is no charge. It is saved in the history.',
    },
    extend: {
      icon: 'package', title: t => `Give ${esc(t.patient)} more time?`,
      facts: t => [['Patient', esc(t.patient)], ['Package', esc(t.title)], ['Not used', plural(t.left, 'paid session')], ['Ended', date(t.was, 1)], ['New end date', date(t.ends, 1), 1], ['Asked by', `${t.by}, ${clock(t.t)}`], ['Reason given', esc(t.why)]],
      yes: 'Approve more time', no: 'Decline', noNeedsNote: 'Write a short reason, so the front desk can explain it to the patient.',
    },
    stock: {
      icon: 'package', title: t => `${esc(t.item)} is running low`,
      line: t => `${t.left} ${t.left === 1 ? t.unit.replace(/s$/, '') : t.unit} left. You asked to be told at ${t.low}.`,
      facts: t => [['Item', esc(t.item)], ['Left', `${t.left} ${t.left === 1 ? t.unit.replace(/s$/, '') : t.unit}`, 1], ['Warn me at', `${t.low} ${t.unit}`]],
      yes: 'Add to the reorder list', no: 'Not now',
    },
  };

  /* ---------- What happens when a task is settled ---------- */
  const settle = (t, yes, note) => {
    const v = t.visit && visit(t.visit), d = D();
    let said;
    if (t.kind === 'discount') {
      const b = bill(t.bill || t.visit); if (b) b.off = { pct: t.pct, pesos: t.pesos, base: t.price, why: t.why, state: yes ? 'ok' : 'no' };
      if (yes) { if (v && !v.pack) { v.full = v.full || v.price; v.price = r2(v.full - v.full * t.pct / 100); v.pay = `To pay ${peso(v.price)}, ${offAmt(t)} discount approved`; } said = `Approved ${offAmt(t)} discount for ${t.patient}`; }
      else { if (v) v.pay = 'Discount declined'; said = `Declined ${offAmt(t)} discount for ${t.patient}`; }
      if (yes && b && !b.done) { d.tasks = d.tasks.filter(x => x !== t); if (!sums(b).due && !needsName(b)) { finishBill(b); b.just = false; } } // already paid at the lower price, or free
    } else if (t.kind === 'refund') {
      if (yes) { d.payments.push({ how: t.how, amount: -t.amount, bill: t.bill, t: NOW, by: 'Owner' }); if (t.how === 'Cash') d.close.counted = null; said = `Approved ${peso(t.amount)} refund for ${t.patient}`; }
      else said = `Declined ${peso(t.amount)} refund for ${t.patient}`;
    } else if (t.kind === 'gcash') {
      if (yes) { delete d.payments.find(p => p.id === t.payment).unchecked; if (v) v.pay = `${peso(t.amount)} paid in advance by GCash`; said = `Checked ${t.how || 'GCash'} ${peso(t.amount)} from ${t.patient}`; }
      else { t.missing = true; said = `Could not find ${t.how || 'GCash'} ${peso(t.amount)} from ${t.patient}`; }
    } else if (t.kind === 'extend') {
      said = yes ? extend(t.pid, t.pack, t.ends) : `Declined more time for ${t.patient}`;
    } else if (t.kind === 'unbilled') {
      if (yes) { t.asked = true; said = `Asked the front desk to take payment from ${t.patient}`; }
      else { v.status = 'done'; v.price = 0; v.pay = 'No charge, approved by the owner'; said = `No charge approved for ${t.patient}`; }
    } else {
      if (yes) d.reorder.push(t.item);
      said = yes ? `Added ${t.item} to the reorder list` : `Left ${t.item} for later`;
    }
    if (!t.missing && !(t.kind === 'unbilled' && yes)) d.tasks = d.tasks.filter(x => x !== t);
    d.log.unshift({ t: NOW, said, note, go: t.pid ? `patients/${t.pid}` : t.bill || t.visit ? `checkout/${t.bill || t.visit}` : '' });
    return said;
  };

  /* ---------- Today ---------- */
  const pct = m => (m - OPEN) / (CLOSE - OPEN) * 100;
  const nick = n => { const p = n.split(' '); return `${esc(p[0])}<em> ${esc(p[p.length - 1][0])}.</em>`; };
  const initials = n => { const p = n.replace(/[^\p{L}\d ]/gu, '').trim().split(/ +/); return p[0] ? p[0][0] + p[p.length - 1][0] : '?'; }; // letters and digits only: patients type their own names online
  const staff = id => STAFF.find(s => s.id === id);
  const checked = () => D().payments.filter(p => !p.unchecked);

  const slot = (v, style = '') => {
    const st = STATUS[v.status], label = `${clock(v.t)}, ${v.patient}, ${v.service}, ${staff(v.who).short}, ${st[0]}`;
    const gone = Math.max(0, Math.min(100, (NOW - v.t) / v.len * 100));
    return `<button class="slot s-${v.status} w-${v.who} ${seeing() && kindToday(v) !== seeing() ? 'dim' : ''}" data-visit="${v.id}" style="left:${pct(v.t)}%;width:calc(${v.len / 7.2}% - 3px);--p:${gone}%;${style}" aria-label="${esc(label)}" title="${esc(label)}"><i>${initials(v.patient)}</i><span><b>${nick(v.patient)}</b><small>${esc(v.short)}</small></span></button>`;
  };
  const at01 = () => Math.max(0, Math.min(1, pct(NOW) / 100));
  const hours = () => { let o = ''; for (let h = 10; h <= 22; h += 2) o += Math.abs(h * 60 - NOW) < 55 ? '' : `<span style="left:${pct(h * 60)}%">${(h + 11) % 12 + 1} ${h < 12 ? 'AM' : 'PM'}</span>`; return `<div class="hours" aria-hidden="true">${o}</div>`; };
  const nowLine = () => `<div class="nowline ${at01() > .97 ? 'end' : at01() < .03 ? 'start' : ''}" aria-hidden="true"><span>${clock(NOW)}</span></div>`;

  // One row for each staff member. On a phone the row scrolls sideways and opens at the current time.
  const lanes = () => `<section class="day lanes" aria-label="The clinic’s day by staff member"><div class="names">${STAFF.map(s => `<b>${s.short}</b>`).join('')}</div>
    <div class="reach" id="reach"><div class="strip" style="--at:${at01()}">${hours()}${STAFF.map(s => `<div class="track">${D().visits.filter(v => v.who === s.id).map(v => slot(v)).join('')}</div>`).join('')}${nowLine()}</div></div></section>`;

  const away = i => { const n = Math.abs(i), far = n % 7 || n < 14 ? plural(n, 'day') : plural(n / 7, 'week'); return i === 1 ? 'Tomorrow' : i === -1 ? 'Yesterday' : i > 0 ? `In ${far}` : `${far} ago`; };
  // The date as a leaf from a wall calendar
  const when = (i, page, title) => { const [wd, rest] = DATES[i].full.split(', '), [n, m] = rest.split(' '); return `<div class="when"><span class="leaf" aria-hidden="true"><b>${m.slice(0, 3)}</b><span>${n}</span></span><div><h1 tabindex="-1" id="h1">${page ? `<span class="sr">${page}, </span>` : ''}${title || (i ? wd : 'Today')}<span class="sr">, ${i ? rest : DATES[i].full}</span></h1><p>${i ? away(i) : page ? `<span class="wide">${wd}</span><span class="slim">${page}</span>` : wd}</p></div></div>`; };
  // Today has two looks: a schedule by staff member, or a list. A phone starts with the list.
  const kindToday = v => ['booked', 'unsure'].includes(v.status) ? 'ahead' : v.status;
  const seeing = () => state.see && D().visits.some(v => kindToday(v) === state.see) ? state.see : '';
  const lookNow = () => state.look || (matchMedia('(max-width:760px)').matches ? 'list' : 'plan');
  const overview = () => { const l = lookNow(); return `<div class="overview">${tally(D().visits)}<div class="seg" id="t-look" role="group" aria-label="Show the day as">${[['plan', 'Schedule', 'chart-no-axes-gantt'], ['list', 'List', 'list']].map(([k, n, ic]) => `<button id="look-${k}" data-look="${k}" aria-pressed="${l === k}">${icon(ic)}${n}</button>`).join('')}</div></div>`; };
  // Counters that also explain the colours, and show only that kind when tapped
  const tally = l => {
    const n = (...s) => l.filter(v => s.includes(v.status)).length;
    const all = [['done', n('done')], ['now', n('now')], ['here', n('here')], ['unbilled', n('unbilled')], ['ahead', n('booked', 'unsure')], ['noshow', n('noshow')]];
    return `<ul class="tally" aria-label="Show only">${all.filter(a => a[1]).map(([k, x]) => `<li><button id="see-${k}" data-see="${k}" aria-pressed="${seeing() === k}"><b class="${KINDS[k][1]}">${x}</b>${KINDS[k][0]}</button></li>`).join('')}</ul>`;
  };
  const inside = () => {
    const l = D().visits.filter(v => ['now', 'here'].includes(v.status)).sort((a, b) => a.t - b.t);
    return `<div class="inside" role="group" aria-label="In the clinic now"><span class="lab">${l.length ? 'In the clinic' : 'Nobody in the clinic'}</span>${l.slice(0, 4).map(v => { const on = v.status === 'now', p = Math.max(4, Math.min(100, (NOW - v.t) / v.len * 100)); return `<button class="guest ${v.status}" data-visit="${v.id}"><span class="ring" style="--p:${on ? p : 100}%"><i>${initials(v.patient)}</i></span><span><b>${esc(v.patient.split(' ')[0])}</b><small>${on ? `Until ${clock(v.t + v.len)}` : 'Waiting'}</small></span></button>`; }).join('')}${l.length > 4 ? `<button class="btn plain" data-see="here" aria-label="${l.length - 4} more in the clinic">+${l.length - 4}</button>` : ''}</div>`;
  };

  // Tasks: one line of what, one line of why, the amount on the right
  const BRIEF = {
    discount: t => [`${offAmt(t)} discount for ${t.patient}`, t.why, -cut(t)],
    refund: t => [`Refund for ${t.patient}`, t.why, t.amount],
    gcash: t => [`${t.how || 'GCash'} from ${t.patient}`, t.missing ? 'Not found yet. Open to sort it out.' : 'Check that it arrived', t.amount],
    extend: t => [`More time for ${t.patient}`, `${plural(t.left, 'unused session')}. ${t.why}`, null],
    unbilled: t => [`${t.patient} has not paid`, t.service, t.price],
    close: () => ['Daily close is ready', closeWord(), null],
    stock: t => [`${t.item} is running low`, `${t.left} ${t.left === 1 ? t.unit.replace(/s$/, '') : t.unit} left`, null],
  };
  const line = t => {
    const [what, why, amt] = BRIEF[t.kind](t);
    return `<li><button class="line k-${t.kind}" id="${t.id}" data-task="${t.id}"><span class="mark">${icon(TASK[t.kind].icon)}</span><span class="what"><strong>${esc(what)}</strong><small>${t.waiting ? '<b class="waits">Patient is here.</b> ' : ''}${esc(why)}</small></span>${amt === null ? '' : `<span class="amt">${money(amt)}</span>`}${icon('chevron-right')}</button></li>`;
  };
  // Two parts: what somebody or some money is waiting for, and what can wait
  const LATER = ['stock'];
  const mine = () => D().tasks.filter(t => !t.asked), urgent = () => mine().filter(t => !LATER.includes(t.kind)), calm = () => mine().filter(t => LATER.includes(t.kind));
  const count = n => n ? `<span class="count">${n}</span>` : '';
  const allClear = `<div class="clear"><span class="mark">${icon('check')}</span><div><h3>Nothing needs you right now</h3><p>New requests will show up here.</p></div></div>`;
  const list = (tasks, max) => { const some = state.all ? tasks : tasks.slice(0, max); return `<ul class="lines">${some.map(line).join('')}</ul>${tasks.length > some.length ? `<button class="btn soft wide" data-do="all">Show ${tasks.length - some.length} more</button>` : ''}`; };
  const settled = () => { const log = D().log; return log.length ? `<details id="log"${state.logOpen ? ' open' : ''}><summary>Settled today (${log.length})</summary><ul class="log">${log.map(l => `<li><time>${clock(l.t)}</time><span>${l.go ? `<a href="#${l.go}">${esc(l.said)}</a>` : esc(l.said)}. By the owner.${l.note ? ` “${esc(l.note)}”` : ''}</span></li>`).join('')}</ul></details>` : ''; };
  const needs = () => {
    const m = urgent(), theirs = D().tasks.filter(t => t.asked);
    return `<section class="card needs"><h2 id="needs" tabindex="-1">Needs you now ${count(m.length)}</h2>${m.length ? list(m, 5) : allClear}${theirs.length ? `<p class="note">With the front desk: payment from ${theirs.map(t => `<a href="#checkout/${t.visit}">${esc(t.patient)}</a>`).join(', ')}.</p>` : ''}${settled()}</section>`;
  };
  const canWait = () => {
    const l = calm(), buy = D().reorder;
    return l.length || buy.length ? `<section class="card later"><h2 id="later" tabindex="-1">Can wait <span class="num">${l.length + buy.length}</span></h2>${l.length ? `<ul class="lines">${l.map(line).join('')}</ul>` : ''}${buy.length ? `<div class="tobuy"><h3>To buy</h3><ul>${buy.map((x, i) => `<li>${icon('shopping-bag')}<span>${esc(x)}</span><button class="btn" data-bought="${i}">Bought</button></li>`).join('')}</ul></div>` : ''}</section>` : '';
  };

  // Only unusual appointments get a coloured label. "Confirmed" is normal, so it stays quiet.
  const appts = () => {
    const all = [...D().visits].sort((a, b) => a.t - b.t);
    const next = all.filter(v => !['done', 'unbilled', 'noshow'].includes(v.status)), k = seeing(), show = k ? all.filter(v => kindToday(v) === k) : state.earlier ? all : next.slice(0, matchMedia('(max-width:760px)').matches ? 3 : 6);
    return `<section class="card next day" aria-label="The clinic’s day as a list"><h2>${k ? KINDS[k][0] : state.earlier ? 'All appointments' : 'Now and next'}</h2>${show.length ? `<ul class="lines">${show.map(v => `<li><button class="line" data-visit="${v.id}"><time>${clock(v.t)}</time><span class="what"><strong>${esc(v.patient)}</strong><small>${esc(v.service)}, ${staff(v.who).short}</small></span>${v.status === 'booked' ? '' : `<span class="tag ${look(v)[1]}">${look(v)[0]}</span>`}</button></li>`).join('')}</ul>` : '<p class="note">No more appointments today.</p>'}
      ${!k && (all.length > show.length || state.earlier) ? `<button class="btn soft wide" id="earlier" data-do="earlier">${state.earlier ? 'Show less' : `Show all ${all.length}`}</button>` : ''}</section>`;
  };

  // Money by how it was paid. Every line opens the payments behind it.
  const shortNames = l => { const n = [...new Set(l)]; return n.length > 2 ? `${n.length} patients` : n.map(esc).join(', '); };
  const wayList = () => {
    const ok = checked(), wait = D().payments.filter(p => p.unchecked), owe = toPay(), un = owe.reduce((a, b) => a + sums(b).due, 0), parts = Object.keys(HOW).map((h, i) => [h, ok.filter(p => p.how === h), i + 1]).filter(p => p[1].length);
    const row = (at, dot, name, small, n, cls = '') => `<li><${at.startsWith('href') ? 'a' : 'button type="button"'} class="mline ${cls}" ${at}>${dot ? `<i class="m${dot}"></i>` : ''}<span>${name}${small ? `<small>${small}</small>` : ''}</span><b>${money(n)}</b>${icon('chevron-right')}</${at.startsWith('href') ? 'a' : 'button'}></li>`;
    const t = wait.length === 1 && owner() && !shutDay() && D().tasks.find(t => t.payment === wait[0].id);
    return `<div class="split" aria-hidden="true">${parts.map(([, l, i]) => `<span class="m${i}" style="flex:${Math.max(0, sum(l))}"></span>`).join('')}</div><ul class="mlist">${parts.map(([h, l, i]) => row(`data-ways="${h}"`, i, h, '', sum(l))).join('')}
      ${wait.length && page()[0] === 'today' ? row(t ? `data-task="${t.id}"` : 'data-ways="wait"', 0, 'Not checked yet', shortNames(wait.map(p => whoPays(bill(p.bill)))), sum(wait), 'warn') : ''}${un && page()[0] === 'today' ? row(owe.length === 1 ? `href="#checkout/${owe[0].id}"` : 'href="#checkout"', 0, 'Not paid yet', shortNames(owe.map(whoPays)), un, 'bad') : ''}</ul>`;
  };
  const openPays = h => {
    const l = D().payments.filter(p => h === 'wait' ? p.unchecked : p.how === h).map(p => ({ p, b: bill(p.bill) })).map(x => ({ ...x, t: x.p.t || x.b.done || NOW })).sort((a, b) => a.t - b.t);
    $('panel').innerHTML = `<div class="panel">${panelHead(h === 'wait' ? 'Payments to check' : `${h} today`)}<div class="pbody"><ul class="lines">${l.map(({ p, b, t }) => { const k = D().tasks.find(x => x.payment === p.id), act = h === 'wait' && k && owner() && !shutDay(); return `<li><${act ? `button data-task="${k.id}"` : `a href="#checkout/${b.id}"`} class="line person">${face(b.patient)}<span class="what"><strong>${esc(whoPays(b))}</strong><small>${clock(t)}${p.ref ? `, ending in ${esc(p.ref)}` : ''}</small></span>${lost(p) ? '<span class="tag bad">Not found</span>' : p.unchecked && h !== 'wait' ? '<span class="tag warn">Not checked</span>' : p.amount < 0 ? '<span class="tag">Refund</span>' : ''}<span class="amt">${money(p.amount)}</span>${icon('chevron-right')}</${act ? 'button' : 'a'}></li>`; }).join('')}</ul><div class="ptotal"><span>${plural(l.length, 'payment')}</span><b>${peso(sum(l.map(x => x.p)))}</b></div></div></div>`;
    show(true);
  };
  const moneyBox = () => `<section class="card cash"><h2>Money today</h2><p class="total">${money(sum(checked()))}</p><p class="note">Received and checked</p>${wayList()}<a class="btn soft wide" href="#close">Go to daily close</a></section>`;

  const today = () => `<div class="bar">${when(0)}${inside()}</div>${overview()}${lookNow() === 'plan' ? lanes() : appts()}<div class="grid"><div class="stack">${needs()}${canWait()}</div>${moneyBox()}</div>${practice()}`;

  const people4 = () => `<ul class="people">${Object.entries(ROLES).map(([k, r]) => `<li><button data-as="${k}" aria-pressed="${k === state.role}"><span class="who4">${icon(r.icon)}</span><span><b>${r.who}${r.job ? `, ${r.job.toLowerCase()}` : ''}</b><small>${r.note}</small></span>${k === state.role ? icon('check') : ''}</button></li>`).join('')}</ul>`;
  /* ---------- Small sounds: soft, low and short, made by the browser itself (no sound files) ---------- */
  // Rules: a tap is barely there, only something finished gets a melody, a mistake is low and never harsh. One sound at a time.
  let snd = 1, ac = null, due1 = '', dueT = 0; try { snd = localStorage.getItem('mb-sound') !== 'off'; } catch {}
  // Tapping, opening and closing stay silent. Only a result is heard.
  // note = [pitch in Hz, start in ms, length in ms, loudness]
  const SOUNDS = {
    good: [[392, 0, 260, .05], [523, 95, 340, .05]], paid: [[349, 0, 260, .05], [440, 90, 260, .05], [523, 180, 460, .055]], news: [[440, 0, 260, .045], [349, 130, 340, .045]],
    undo: [[440, 0, 180, .04], [330, 90, 260, .04]], oops: [[196, 0, 150, .06], [175, 120, 220, .055]],
    chapter: [[262, 0, 300, .045], [330, 100, 300, .045], [392, 200, 320, .045], [523, 310, 620, .05]],
    finish: [[262, 0, 320, .045], [330, 110, 320, .045], [392, 220, 320, .045], [523, 330, 420, .05], [392, 480, 300, .035], [523, 600, 1100, .05], [330, 600, 1100, .035], [659, 610, 1100, .03]],
  }, LOUD = Object.keys(SOUNDS);
  const play = name => {
    try {
      ac ||= new (window.AudioContext || window.webkitAudioContext)(); if (ac.state !== 'running') ac.resume();
      const soft = ac.createBiquadFilter(); soft.type = 'lowpass'; soft.frequency.value = 1500; const all = ac.createGain(); all.gain.value = 1.8; soft.connect(all).connect(ac.destination);
      for (const [hz, at, ms, loud] of SOUNDS[name]) {
        const o = ac.createOscillator(), g = ac.createGain(), a = ac.currentTime + .01 + at / 1000, z = a + ms / 1000; o.type = ms > 150 ? 'triangle' : 'sine';
        o.frequency.setValueAtTime(hz, a);
        g.gain.setValueAtTime(0.0001, a); g.gain.exponentialRampToValueAtTime(loud, a + .012); g.gain.exponentialRampToValueAtTime(0.0001, z);
        o.connect(g).connect(soft); o.start(a); o.stop(z + .02);
      }
    } catch {}
  };
  // Several things can happen on one tap: only the most telling one is heard
  const ping = name => { if (!snd || document.hidden || !navigator.userActivation?.hasBeenActive && navigator.userActivation) return; if (LOUD.indexOf(name) >= LOUD.indexOf(due1)) due1 = name; dueT ||= setTimeout(() => { const n = due1; due1 = ''; dueT = 0; play(n); }, 25); };
  const errs1 = () => [...document.querySelectorAll('.err')].filter(e => e.textContent.trim() && e.getClientRects().length).length;
  document.addEventListener('click', e => { if (e.target.closest?.('.main')) setTimeout(() => errs1() && ping('oops'), 15); });
  // A small speaker beside Guide. Only its picture changes, so nothing around it redraws
  const sndBtn = () => `<button class="snd" data-do="sound" aria-label="Sound" aria-pressed="${!!snd}" title="${snd ? 'Sound is on' : 'Sound is off'}">${icon(snd ? 'volume-2' : 'volume-x')}</button>`;
  const leave = `<button class="signout" data-do="signout">${icon('log-out')}Sign out</button>`;
  // One button. In the real app it only shows who is signed in and "Sign out"; choosing a person is for this practice version.
  const tryAs = id => `<div class="popper"><button class="acct" id="${id}" data-pop="role" aria-haspopup="true" aria-expanded="${pop === 'role'}"><span class="who4">${icon(role().icon)}</span><span><small>Signed in as</small><b>${role().who}${role().job ? `, ${role().job.toLowerCase()}` : ''}</b></span>${icon('chevrons-up-down')}</button>${pop === 'role' ? `<div class="pop up" role="group" aria-label="See the app as"><p class="pophead">See the app as <small>Only in this practice version</small></p>${people4()}${leave}</div>` : ''}</div>`;
  const practice = () => `<footer class="practice"><span>Practice version. Real menu, made-up patients and payments.</span><fieldset><legend class="sr">Choose a sample day</legend>${Object.entries(DAYS).map(([k, [name]]) => `<button class="btn" id="day-${k}" data-day="${k}" aria-pressed="${state.day === k}">${name}</button>`).join('')}</fieldset><button class="btn plain" id="reset" data-do="reset">Start over</button></footer>`;


  /* ---------- Signing in: tap your name, then your PIN ---------- */
  let who = '', pin = '', tries = 5, busy = false;
  const TRIES = 5;
  const gate = () => {
    const r = ROLES[who], day = DATES[0].full, logo = '<img src="brand/logo.png" alt="Max Beaut Advanced Aesthetics, Alabang" width="168" height="168">';
    return `<section class="gate ${r ? 'pinned' : ''}">${r ? `<div class="keys"><span class="who4">${icon(r.icon)}</span><h1 tabindex="-1" id="h1">${r.who}</h1><p id="pin-say" class="${tries < TRIES ? 'bad' : ''}" role="status">${tries < TRIES ? `That PIN is not right. ${plural(tries, 'try', 'tries')} left.` : 'Enter your PIN'}</p>
      <div class="pin ${tries < TRIES && !pin ? 'shake' : ''}" role="img" aria-label="${pin.length} of 4 numbers entered">${[0, 1, 2, 3].map(i => `<i class="${i < pin.length ? 'on' : ''}"></i>`).join('')}</div>
      <div class="pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button id="key-${n}" data-key="${n}">${n}</button>`).join('')}<button class="aux" id="notme" data-who="">Back</button><button id="key-0" data-key="0">0</button><button class="aux" id="key-del" data-key="del" aria-label="Delete the last number"${pin ? '' : ' disabled'}>${icon('delete')}</button></div>
      <button class="btn plain" data-do="forgot">Forgot your PIN?</button></div>` : `${logo}<h1 tabindex="-1" id="h1">Who is signing in?</h1><p>${day}, ${clock(NOW)}</p>
      <ul class="faces">${Object.entries(ROLES).map(([k, x]) => `<li><button id="who-${k}" data-who="${k}"><span class="who4">${icon(x.icon)}</span><b>${x.who}</b><small>${x.job || (k === 'owner' ? 'Runs the clinic' : 'Bookings and payments')}</small></button></li>`).join('')}</ul><div class="gates"><button class="btn plain" data-do="notlisted">My name is not here</button><a class="btn plain" href="#book" id="as-patient">Try it as a patient</a></div>`}
      <p class="fine">Practice version. ${r ? 'Any 4 numbers work, so don’t use a real PIN.' : 'Real menu, made-up patients and payments.'}</p></section>`;
  };
  const key = k => {
    if (busy) return; if (k === 'del') { pin = pin.slice(0, -1); return draw('key-del'); }
    if (pin.length > 3) return; if (!pin) tries = Math.max(tries, 1); pin += k; draw('key-' + k); if (pin.length < 4) return;
    busy = true;
    setTimeout(() => { busy = false; if (pin === '0000') { pin = ''; tries = Math.max(1, tries - 1); return draw('key-0'); } enter(who); }, 260);
  };
  const enter = as => { who = pin = ''; tries = TRIES; state.in = 1; becomes(as, 1); };
  const keepIn = as => { try { as ? sessionStorage.setItem('mb-as', as) : sessionStorage.removeItem('mb-as'); } catch {} };
  const tellMe = (title, text) => { $('panel').innerHTML = `<div class="panel">${panelHead(title)}<div class="pbody">${text.map(([ic, x]) => `<p class="hintline">${icon(ic)}<span>${x}</span></p>`).join('')}</div><div class="pfoot"><button class="btn main big" data-do="close">OK</button></div></div>`; show(true); };
  document.addEventListener('keydown', e => { if (state.in || !who || $('panel').open || e.ctrlKey || e.metaKey) return; if (/^\d$/.test(e.key)) key(e.key); else if (e.key === 'Backspace') key('del'); else if (e.key === 'Escape') { who = pin = ''; tries = TRIES; draw(); $('h1').focus(); } });

  /* ---------- My day: for the people who treat ---------- */
  const myday = () => {
    const l = D().visits.filter(v => v.who === role().staff).sort((a, b) => a.t - b.t), v = ['now', 'here'].map(s => l.find(x => x.status === s)).find(Boolean) || l.find(x => ['booked', 'unsure'].includes(x.status)), p = v && byName(v.patient), more = l.filter(x => x !== v);
    const act = v && { here: ['now', 'Start treatment'], now: ['unbilled', 'Treatment finished'] }[v.status];
    return `<div class="bar">${when(0, 'My day')}</div>
      <div class="grid duo">${v ? `<section class="card mine"><p class="lab">${{ now: 'With you now', here: 'Waiting for you' }[v.status] || 'Next'}</p><div class="whom">${face(v.patient, 'big')}<div><h2>${esc(v.patient)}</h2><p>${esc(v.service)}</p></div></div>
        ${meta([['clock', `${clock(v.t)} to ${clock(v.t + v.len)}`], ['door-open', v.room + (serviceOf(v)?.machine ? `, ${serviceOf(v).machine}` : '')]])}
        ${p?.alert ? `<p class="wait">${icon('shield-alert')}${state.role === 'doctor' ? 'Read the medical notes before any treatment.' : 'Ask the nurse or doctor before any treatment.'}</p>` : ''}
        ${steps(v, 0)}${act ? `<button class="btn main big" data-status="${v.id} ${act[0]}">${act[1]}</button>` : `<p class="hintline">${icon('clock')}Not here yet. The front desk checks patients in.</p>`}${p ? `<a class="btn big" href="#patients/${p.id}">Patient page</a>` : ''}</section>`
      : `<section class="card"><div class="clear"><span class="mark">${icon('check')}</span><div><h3>No more patients today</h3><p>New bookings for you show up here.</p></div></div></section>`}
      <section class="card"><h2>${v ? 'The rest of your day' : 'Your day'} ${more.length ? `<span class="num">${more.length}</span>` : ''}</h2>${more.length ? `<ul class="lines">${more.map(x => `<li><button class="line" data-visit="${x.id}"><time>${clock(x.t)}</time><span class="what"><strong>${esc(x.patient)}</strong><small>${esc(x.service)}</small></span>${x.status === 'booked' ? '' : `<span class="tag ${look(x)[1]}">${look(x)[0]}</span>`}</button></li>`).join('')}</ul>` : '<p class="note">Nobody else booked.</p>'}</section></div>${practice()}`;
  };

  /* ---------- Side panel ---------- */
  const facts = list => `<dl class="facts">${list.map(([a, b, key]) => `<div class="${key ? 'key' : ''}"><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl>`;
  const panelHead = title => `<div class="phead"><h2 id="ptitle">${title}</h2><button class="icon" data-do="close" aria-label="Close">${icon('x')}</button></div>`;
  const taskLinks = t => { const p = byName(t.patient), b = t.bill || t.visit || (t.payment && D().payments.find(x => x.id === t.payment)?.bill), on = location.hash.slice(1); return `<div class="links">${b && t.kind !== 'unbilled' && on !== `checkout/${b}` ? `<a class="btn" href="#checkout/${b}">See the bill</a>` : ''}${p && on !== `patients/${p.id}` ? `<a class="btn" href="#patients/${p.id}">Patient page</a>` : ''}</div>`; };
  // Money that never arrived: call the patient, then look again or take it another way
  const lostBox = (x, inTask) => { const pay = x.payment ? D().payments.find(p => p.id === x.payment) : x, t = D().tasks.find(t => t.payment === pay.id), who = whoPays(bill(pay.bill)), ph = byName(who)?.phone; return `<div class="answer lost"><p>${icon('triangle-alert')}<span>${peso(pay.amount)} by ${pay.how} was not found. Ask ${esc(who)}${ph ? `, ${ph},` : ''} to show it in their app.</span></p>${shutDay() ? '' : `${owner() && !inTask ? `<button type="button" class="btn" data-task="${t.id}">Look again</button>` : ''}<button type="button" class="btn" data-gone="${pay.id}">Take the payment another way</button>`}</div>`; };
  const openTask = id => {
    const t = D().tasks.find(x => x.id === id), k = TASK[t.kind];
    openId = id;
    $('panel').innerHTML = `<form class="panel" novalidate>${panelHead(k.title(t))}<div class="pbody">${k.intro ? `<p>${k.intro(t)}</p>` : ''}${facts(k.facts(t))}
      ${t.missing ? lostBox(t, 1) : ''}${taskLinks(t)}${t.kind === 'stock' ? '' : '<label for="note">Your note <span id="opt">(optional)</span></label><textarea id="note" aria-describedby="err"></textarea><p class="err" id="err" role="alert"></p>'}</div>
      <div class="pfoot">${t.kind === 'unbilled' ? `<a class="btn main big" href="#checkout/${t.visit}">Take payment, ${peso(dueOf(visit(t.visit)))}</a>` : ''}<button type="button" class="btn ${t.kind === 'unbilled' ? '' : 'main'} big" data-settle="yes">${k.yes}</button><button type="button" class="btn big" data-settle="no">${k.no}</button></div></form>`;
    show(true);
  };
  // One panel for everything. Booking on a wide screen sits beside the calendar instead of covering it.
  let bk = null, resume = null, next = null, trail = []; // trail: the pages behind this one, so Back returns to where the person came from
  const backTo = () => trail.at(-1) || page()[0];
  const wide = () => matchMedia('(min-width:1140px)').matches;
  const show = modal => {
    const p = $('panel');
    if (p.open && p.classList.contains('beside') !== !modal) p.close();
    p.classList.toggle('beside', !modal);
    document.body.classList.toggle('booking', !modal);
    if (!p.open) modal ? p.showModal() : p.show();
    p.scrollTop = 0;
  };
  $('panel').addEventListener('close', () => {
    if ($('panel').open) return;
    document.body.classList.remove('booking');
    const had = bk; bk = null; pf = null;
    if (resume) { bk = resume; resume = null; drawBook('bk-save'); show(!wide()); draw(); } // back to the unfinished booking
    else if (had) draw();
  });

  // The journey of one visit, and whose step it is. "Paid" is never a button: it follows from recording the money.
  const steps = (v, i) => {
    const b = bill(v.id), at = { booked: 0, unsure: 0, here: 1, now: 1, unbilled: 2, done: 4 }[v.status], w = staff(v.who).short, free = !b.done && v.status === 'done';
    if (i || at === undefined) return '';
    const l = [['Arrived', 'Front desk', at > 0], [v.status === 'now' ? 'In treatment' : at > 1 ? 'Treated' : 'Treatment', w, at > 1], [v.pack ? 'Package' : free ? 'No charge' : b.done ? 'Paid' : 'Payment', v.pack ? 'Automatic' : 'Front desk', at > 3 || !!b.done]], next = l.findIndex(x => !x[2]);
    return `<ol class="steps" aria-label="Where this visit is">${l.map(([n, who, ok], k) => `<li class="${ok ? 'ok' : k === next ? 'todo1' : ''}"${k === next ? ' aria-current="step"' : ''}><span>${ok ? icon('check') : k + 1}</span><b>${n}</b><small>${who}</small></li>`).join('')}</ol>`;
  };
  const payFacts = v => {
    if (v.how) return v.pack ? [['Payment', 'Used one package session']] : [['Paid', money(v.price), 1], ['How', v.how]];
    const b = bill(v.id), s = sums(b);
    if (v.pack) return [['Payment', v.status === 'done' ? 'Used one package session' : 'Uses one package session']];
    if (!v.price && !s.pays.length) return [['Payment', esc(v.pay)]];
    const how = s.pays.map(p => `${p.amount < 0 ? 'Refund, ' : ''}${p.how} ${peso(Math.abs(p.amount))}${p.unchecked ? ', not checked yet' : ''}`).join('<br>');
    if (b.done) return [['Paid', money(s.paid), 1], ['How', how], ['Taken by', `${s.pays[0]?.by || 'Front desk'}, ${clock(b.done)}`], ['Invoice', b.invoice ? esc(b.invoice) : 'No number yet']];
    return [['Price', money(v.full || v.price)], ...(s.cutBy ? [[b.off.pesos ? 'Discount' : `Discount, ${offAmt(b.off)}`, money(-s.cutBy)]] : []), ...(s.paid ? [['Paid ahead', how]] : []), ['To pay', money(s.due), 1]];
  };
  const openVisit = id => {
    const v = visit(id), st = look(v), i = v.iso ? -99 : dayOf(id), ask = D().tasks.find(t => t.visit === id && t.kind === 'discount'), p = byName(v.patient), b0 = bill(id), here = cur()?.visit === id, due = sums(b0).due;
    if (bk) { resume = bk; bk = null; }
    openId = null;
    const b = (to, text, main) => `<button class="btn ${main === 1 ? 'main big' : main ? 'big' : ''}" data-status="${id} ${to}">${text}</button>`, go = (text, cls = 'btn big') => here ? '' : `<a class="${cls}" href="#checkout/${id}">${text}</a>`;
    const move = i < 0 ? `<button class="btn" data-redo="${id}">Book a new time</button>` : `<button class="btn" data-move="${id}">${v.status === 'noshow' ? 'Book a new time' : 'Move'}</button>`;
    const treat = { here: b('now', 'Start treatment', 1), now: !care() && due ? b('unbilled pay', `Finish and take payment, ${peso(due)}`, 1) + b('unbilled', 'Finish, pay later', 2) : b('unbilled', 'Treatment finished', 1) };
    const first = i ? (v.status === 'unsure' && !care() ? b('booked', 'Patient confirmed', 1) : '') : (care() ? treat : { booked: b('here', 'Patient has arrived', 1), unsure: b('here', 'Patient has arrived', 1), ...treat, unbilled: go(`Take payment, ${peso(due)}`, 'btn main big') })[v.status] || '';
    const rest = care() ? '' : { booked: move + (i === 0 ? b('noshow', 'No-show') : ''), unsure: move + (i === 0 ? b('booked', 'They confirmed') + b('noshow', 'No-show') : ''), here: b('booked', 'Not here yet'), noshow: move + (i < 0 ? '' : b('here', 'Came late')), done: p ? `<button class="btn" data-redo="${id}">Book next visit</button>` : '' }[v.status] || '';
    const canCancel = !care() && ['booked', 'unsure'].includes(v.status), early = i >= 0 && !care() && due && !shutDay() && ['booked', 'unsure', 'here', 'now'].includes(v.status);
    const web = v.online && v.status === 'unsure' && !care() && i >= 0, same = web && D().people.find(x => digits(x.phone) === digits(v.phone));
    const wait = care() ? { booked: 'The front desk checks patients in when they arrive.', unsure: 'The front desk checks patients in when they arrive.', unbilled: 'Your part is done. The front desk takes the payment.' }[v.status] : '';
    $('panel').innerHTML = `<div class="panel">${panelHead(esc(v.patient))}<div class="pbody">${web ? `<p><span class="tag warn">Booked online</span></p>` : steps(v, i) || `<p><span class="tag ${st[1]}">${st[0]}</span></p>`}${facts([
      ['When', `${v.iso ? date(v.iso, 1) : i ? DATES[i].full : 'Today'}, ${clock(v.t)} to ${clock(v.t + v.len)}`], ['Service', esc(v.service)], ['With', staff(v.who).name], ['Where', v.room + (serviceOf(v)?.machine ? `, ${serviceOf(v).machine}` : '')], ...(serviceOf(v)?.med && ['booked', 'unsure', 'here'].includes(v.status) ? [['Needed first', 'Assessment and signed consent']] : []),
      ...(v.phone || p ? [['Mobile', esc(v.phone || p.phone)]] : []), ...(care() || v.status === 'noshow' ? [] : payFacts(v)), ...(v.note ? [['Note', esc(v.note)]] : []), ...(v.moved ? [['Moved', esc(v.moved)]] : [])])}
      ${web ? `${same || p ? `<p class="hintline">${icon('users')}<span>${same ? `This number belongs to ${esc(same.name)}.` : `There is already a ${esc(p.name)} with another number. Ask if it is the same person.`}</span></p>` : ''}<label for="on-text">Message to ${esc(firstOf(v))}</label><textarea id="on-text" rows="5">${esc(webText(v, i))}</textarea>` : ''}${wait ? `<p class="hintline">${icon('clock')}${wait}</p>` : ''}${care() ? '' : [ask, ...sums(b0).pays.filter(x => x.unchecked).map(x => D().tasks.find(t => t.payment === x.id))].filter(Boolean).map(t => owner() ? `<button class="btn big" data-task="${t.id}">${TASK[t.kind].title(t)}</button>` : t === ask ? `<p class="hintline">${icon('tag')}Asked the owner for ${offAmt(t)} off. No need to wait: the payment can go on.</p>` : '').join('')}
      <div class="links">${early && !web ? go('Pay now or leave a deposit', 'btn') : ''}${!care() && b0.done ? go('See receipt', 'btn') : ''}${p && pid() !== p.id ? `<a class="btn" href="#patients/${p.id}">Patient page</a>` : ''}${!v.iso && !care() && page()[0] !== 'appointments' ? `<button class="btn" data-spot="${id}">See in calendar</button>` : ''}</div></div>
      <div class="pfoot">${web ? `<button class="btn main big" id="on-yes" data-webyes="${id}">Confirm and copy message</button><div class="mini">${move}</div>` : `${first}${rest ? `<div class="mini">${rest}</div>` : ''}`}${canCancel ? `<button class="btn drop big" data-cancel="${id}">Cancel appointment</button>` : ''}${web || first || rest ? '' : '<button class="btn big" data-do="close">Close</button>'}</div></div>`;
    show(true);
  };
  const after1 = (said, id, go) => { state.fresh = id; $('panel').close(); draw(); state.fresh = null; $('h1').focus({ preventScroll: true }); toast(said, go); };
  const setStatus = (id, to, then) => {
    const v = visit(id); before = JSON.stringify(state);
    if (to === 'unbilled' && (!v.price || D().bills[id]?.done)) to = 'done';
    v.status = to; if (to !== 'unsure' && v.online && !byName(v.patient)) addPerson({ name: v.patient, phone: v.phone, source: 'Booked online' });
    if (to === 'unbilled') v.pay = 'Ready for checkout';
    if (to === 'done' && v.pack) v.pay = 'Used one package session';
    const owes = to === 'unbilled';
    if (owes && care()) state.news = id;
    if (owes && then) { const was = before; next = () => { toast(`${v.patient}: treatment finished.`); before = was; }; location.hash = `checkout/${id}`; return; }
    after1(`${v.patient}: ${{ here: 'arrived', now: 'treatment started', unbilled: care() ? 'treatment finished. The front desk takes the payment' : 'treatment finished, ready to pay', done: v.pack ? 'treatment finished, one package session used' : 'treatment finished', noshow: 'marked as no-show', booked: 'confirmed' }[to]}.`, id, owes && !care() ? `checkout/${id}` : '');
  };
  const takeOut = id => { const i = dayOf(id), l = dayVisits(i); return l.splice(l.findIndex(v => v.id === id), 1)[0]; };
  const cancelVisit = id => {
    before = JSON.stringify(state);
    const i = dayOf(id), v = takeOut(id);
    D().cancelled.push({ ...v, day: i });
    D().tasks = D().tasks.filter(t => !(t.visit === id && t.kind === 'discount'));
    after1(`Cancelled ${v.patient}, ${clock(v.t)}. The time is free again.`);
  };

  /* ---------- Appointments page ---------- */
  const viewNow = () => state.view || (matchMedia('(max-width:760px)').matches ? 'list' : 'cal');
  const kind = v => v.service;
  const extra = v => ({ unbilled: partPaid(v) ? 'Part paid' : 'Not paid', now: 'In treatment', here: 'Waiting', unsure: 'Not confirmed', noshow: 'No-show' })[v.status];
  const block = v => {
    const label = `${clock(v.t)}, ${v.patient}, ${v.service}, ${STATUS[v.status][0]}`, gone = Math.max(0, Math.min(100, (NOW - v.t) / v.len * 100));
    return `<button class="slot s-${v.status} ${state.fresh === v.id ? 'fresh' : ''} ${onlyNow() && kindOf(v) !== onlyNow() ? 'dim' : ''}" data-visit="${v.id}" style="--t:${pct(v.t)};--l:${v.len / 7.2};--p:${gone}%" aria-label="${esc(label)}" title="${esc(label)}"><b>${esc(v.patient)}</b><small>${extra(v) ? `${extra(v)}, ${esc(kind(v))}` : esc(kind(v))}</small></button>`;
  };
  const calendar = () => {
    const i = state.date, list = dayVisits(i), g = ghost();
    let axis = ''; for (let h = 10; h <= 22; h++) if (i || Math.abs(h * 60 - NOW) > 18) axis += `<span style="top:${pct(h * 60)}%">${(h + 11) % 12 + 1} ${h < 12 ? 'AM' : 'PM'}</span>`;
    return `<div class="calwrap"><section class="cal" id="cal" tabindex="0" aria-label="Calendar for ${DATES[i].full}"><div class="chead"><span></span>${STAFF.map(s => `<div><b>${s.short}</b><small>${s.role}</small></div>`).join('')}</div>
      <div class="cbody"><div class="axis" aria-hidden="true">${axis}</div>${STAFF.map(s => `<div class="col${i < 0 ? ' over' : ''}" data-col="${s.id}" style="--gone:${i < 0 ? 100 : i ? 0 : pct(NOW)}%">${list.filter(v => v.who === s.id).sort((a, b) => a.t - b.t).map(block).join('')}${g && g.who === s.id ? `<div class="ghost" style="--t:${pct(g.t)};--l:${g.len / 7.2}">${clock(g.t)}<br>${esc(g.name)}</div>` : ''}<div class="hint" hidden></div></div>`).join('')}${i ? '' : `<div class="cnow" aria-hidden="true" style="--at:${at01()}"><span>${clock(NOW)}</span></div>`}</div></section>${i ? '' : `<button class="btn" id="tonow" data-do="tonow" hidden>${icon('clock')}Back to now</button>`}</div>`;
  };
  const row = v => `<li class="${['done', 'noshow'].includes(v.status) ? 'past' : ''}"><button class="line" data-visit="${v.id}"><time>${clock(v.t)}</time><span class="what"><strong>${esc(v.patient)}</strong><small>${esc(v.service)}, ${staff(v.who).short}</small></span>${v.status === 'booked' ? '' : `<span class="tag ${look(v)[1]}">${look(v)[0]}</span>`}</button></li>`;
  const dayList = () => {
    const pick = onlyNow(), all = dayVisits(state.date).filter(v => !pick || kindOf(v) === pick).sort((a, b) => a.t - b.t), parts = [['Morning', 0, 720], ['Afternoon', 720, 1080], ['Evening', 1080, 1440]];
    // Today opens on what is still to come. Finished visits fold away above it.
    const over = state.date || pick ? [] : all.filter(v => ['done', 'noshow'].includes(v.status)), rest = all.filter(v => !over.includes(v));
    if (!state.date && all.length) return `<section class="card daylist">${over.length ? `<button class="fold" id="earlier" data-do="earlier" aria-expanded="${!!state.earlier}">${icon('chevron-right')}Finished <span>${over.length}</span></button>${state.earlier ? `<ul class="lines">${over.map(row).join('')}</ul>` : ''}` : ''}<p class="nowmark"><span>${clock(NOW)}</span></p>${rest.length ? `<ul class="lines">${rest.map(row).join('')}</ul>` : '<p class="note">No more appointments today.</p>'}</section>`;
    return `<section class="card daylist">${parts.map(([n, a, b]) => { const l = all.filter(v => v.t >= a && v.t < b); return l.length ? `<h2>${n}</h2><ul class="lines">${l.map(row).join('')}</ul>` : ''; }).join('') || `<div class="clear"><div><h3>No appointments yet</h3><p>${state.date < 0 ? 'Nobody was booked on this day.' : 'Press New appointment to book the first one.'}</p></div></div>`}</section>`;
  };
  const QUICK = SERVICES.filter(s => ['visit', 'basic', 'd-lip', 'exilift'].includes(s.id)); // one short treatment for each kind of room, person and machine is enough to know
  const isFull = i => !DATES[i].shut && !QUICK.some(s => near(i, NOW, s, 'any').length);
  // One month on a small wall calendar. Used to jump to a date and to choose the day of a booking.
  const month = (sel, key) => {
    const rep7 = key === 'rep', list = [...new Set(SPAN.filter(i => !rep7 || i <= 0).map(i => DATES[i].iso.slice(0, 7)))], m = list.includes(mon) ? mon : DATES[sel].iso.slice(0, 7), at = list.indexOf(m), days = SPAN.filter(i => DATES[i].iso.startsWith(m)), first = new Date(m + '-01'), size = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate(), book = key === 'bkday';
    const cell = n => {
      const i = days.find(x => DATES[x].n === n), d = DATES[i]; if (!d) return `<button type="button" disabled>${n}</button>`;
      const off = book ? i < 0 || d.shut : rep7 && i > 0, k = dayVisits(i).length, [a, z] = rep7 ? picked() : [sel, sel], on = i >= a && i <= z;
      return `<button type="button" data-${key}="${i}" class="${i ? '' : 'isnow'} ${on && z > a ? `run ${i === a ? 'from' : i === z ? 'upto' : ''}` : ''} ${d.shut ? 'isshut' : k && !off && !rep7 ? 'has' : ''}" aria-pressed="${on}"${off ? ' disabled' : ''} aria-label="${d.full}, ${d.shut ? 'closed' : plural(k, 'appointment')}">${n}</button>`;
    };
    return `<div class="month"><div class="mhead"><button type="button" class="icon" id="${key}-prev" data-mon="${list[at - 1] || ''}"${at ? '' : ' disabled'} aria-label="Previous month">${icon('chevron-left')}</button><b aria-live="polite">${first.toLocaleDateString('en-GB', { timeZone: 'UTC', month: 'long', year: 'numeric' })}</b><button type="button" class="icon" id="${key}-next" data-mon="${list[at + 1] || ''}"${list[at + 1] ? '' : ' disabled'} aria-label="Next month">${icon('chevron-right')}</button></div>
      <div class="mgrid">${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(x => `<small>${x}</small>`).join('')}${'<i></i>'.repeat(first.getUTCDay())}${Array.from({ length: size }, (_, k) => cell(k + 1)).join('')}</div></div>`;
  };
  // Where visits stand, as one small button. Choosing a line highlights those visits.
  const KINDS = { done: ['Done', 'g'], now: ['In treatment', 'b'], here: ['Waiting', 'o'], unbilled: ['Not paid', 'r'], ahead: ['Coming up', 'w'], booked: ['Confirmed', 'w'], unsure: ['Not confirmed', 'u'], noshow: ['No-show', 'x'] };
  const kindOf = v => !state.date && ['booked', 'unsure'].includes(v.status) ? 'ahead' : v.status;
  const onlyNow = () => state.only && dayVisits(state.date).some(v => kindOf(v) === state.only) ? state.only : '';
  const counter = l => {
    if (!l.length) return DATES[state.date].shut ? '' : `<span class="lab none">${state.date < 0 ? 'Nobody was booked' : 'Nothing booked yet'}</span>`;
    const n = k => l.filter(v => kindOf(v) === k).length, all = Object.keys(KINDS).filter(n), on = onlyNow();
    return `<div class="popper"><button class="btn ${on ? 'on' : ''}" id="count" data-pop="count" aria-haspopup="true" aria-expanded="${pop === 'count'}">${on ? `<i class="dot ${KINDS[on][1]}"></i>${n(on)} ${KINDS[on][0].toLowerCase()}` : `<span class="dots3" aria-hidden="true">${all.map(k => `<i class="dot ${KINDS[k][1]}"></i>`).join('')}</span>${plural(l.length, 'visit')}`}${icon('chevron-down')}</button>
      ${pop === 'count' ? `<div class="pop" role="group" aria-label="Appointments by status"><ul class="kinds tally">${all.map(k => `<li><button data-only="${k}" aria-pressed="${on === k}"><b class="${KINDS[k][1]}">${n(k)}</b>${KINDS[k][0]}${on === k ? icon('check') : ''}</button></li>`).join('')}${on ? `<li><button data-only="" aria-pressed="false"><b>${l.length}</b>Show all</button></li>` : ''}</ul></div>` : ''}</div>`;
  };
  const strip7 = i => {
    const start = i - DATES[i].dow, step = d => Math.max(SPAN[0], Math.min(SPAN.at(-1), i + d));
    const tile = k => {
      const x = DATES[k], l = dayVisits(k), full = k >= 0 && isFull(k), load = l.length ? Math.max(8, Math.min(100, l.reduce((a, v) => a + v.len, 0) / (CLOSE - OPEN) / STAFF.length * 100)) : 0;
      return `<button id="d${k}" data-date="${k}" class="${k ? '' : 'isnow'} ${k < 0 ? 'was' : ''}" aria-pressed="${k === i}" aria-label="${x.full}, ${x.shut ? 'closed' : full ? 'full' : plural(l.length, 'appointment')}"><small>${x.wd}</small><b>${x.n}</b>${x.shut ? '<i>Closed</i>' : full ? '<i>Full</i>' : `<i class="load" style="--v:${load}%"></i>`}</button>`;
    };
    return `<div class="week"><button class="icon" id="wk-prev" data-date="${step(-7)}" aria-label="Week before"${start <= SPAN[0] ? ' disabled' : ''}>${icon('chevron-left')}</button><div role="group" aria-label="Choose a day" id="week">${[0, 1, 2, 3, 4, 5, 6].map(x => tile(start + x)).join('')}</div><button class="icon" id="wk-next" data-date="${step(7)}" aria-label="Week after"${start + 6 >= SPAN.at(-1) ? ' disabled' : ''}>${icon('chevron-right')}</button></div>`;
  };
  // The front desk's next job: people whose treatment is finished
  const payStrip = () => { const l = toPay().filter(want); return l.length && !shutDay() ? `<div class="ready" role="group" aria-label="Ready to pay"><span class="lab">Ready to pay</span>${l.slice(0, 3).map(b => `<a class="guest owes" href="#checkout/${b.id}"><span class="ring"><i>${b.patient ? initials(b.patient) : '–'}</i></span><span><b>${esc(b.patient ? b.patient.split(' ').slice(0, 2).join(' ') : 'No name')}</b><small>${peso(want(b))}</small></span>${icon('chevron-right')}</a>`).join('')}${l.length > 3 ? `<a class="btn" href="#checkout">+${l.length - 3} more</a>` : ''}</div>` : ''; };
  // People who booked by themselves and wait for an answer
  const webStrip = () => { const l = SPAN.filter(i => i >= 0).flatMap(i => dayVisits(i).filter(v => v.online && v.status === 'unsure').map(v => ({ v, i }))); return l.length ? `<div class="ready web" role="group" aria-label="Booked online, to confirm"><span class="lab">Booked online</span>${l.slice(0, 3).map(({ v, i }) => `<button class="guest here" data-visit="${v.id}"><span class="ring"><i>${initials(v.patient)}</i></span><span><b>${esc(v.patient.split(' ').slice(0, 2).join(' '))}</b><small>${i ? `${DATES[i].wd} ${DATES[i].n}` : 'Today'}, ${clock(v.t)}</small></span>${icon('chevron-right')}</button>`).join('')}${l.length > 3 ? `<span class="lab">+${l.length - 3} more</span>` : ''}</div>` : ''; };
  const appointments = () => {
    const i = state.date, d = DATES[i], l = dayVisits(i), view = viewNow(), left = toRemind().length, gone = D().cancelled.filter(v => v.day === i);
    return `<div class="bar ahead"><div class="popper pick">${when(i, 'Appointments')}<button id="pickday" data-pop="month" aria-haspopup="true" aria-expanded="${pop === 'month'}" aria-label="Choose another date">${icon('chevron-down')}</button>${pop === 'month' ? `<div class="pop" role="group" aria-label="Choose a date">${month(i, 'date')}</div>` : ''}</div>
      <div class="tools">${i ? '<button class="btn" id="back0" data-date="0">Today</button>' : ''}${counter(l)}<button class="btn" id="remind" data-do="remind" aria-label="Reminders${left ? `, ${left} to send` : ''}">${icon('message-circle')}<span class="word">Reminders</span>${left ? `<span class="count">${left}</span>` : ''}</button>
      <div class="seg" role="group" aria-label="Show as"><button id="v-cal" data-do="cal" aria-pressed="${view === 'cal'}" aria-label="Calendar">${icon('calendar-days')}<span class="word">Calendar</span></button><button id="v-list" data-do="list" aria-pressed="${view === 'list'}" aria-label="List">${icon('list')}<span class="word">List</span></button></div></div>
      <button class="btn main" id="new" data-do="new" aria-label="New appointment">${icon('calendar-plus')}<span>New<span class="more"> appointment</span></span></button>${strip7(i)}</div>
      ${d.shut ? `<section class="shut"><h2>Closed for ${d.shut}</h2><p>${i < 0 ? 'Nobody was booked on this day.' : 'Nobody can be booked on this day.'}</p><button class="btn" data-date="${i + 1}">Go to ${DATES[i + 1].full}</button></section>` : (i ? '' : `<div class="strips">${payStrip()}${webStrip()}</div>`) + (view === 'cal' ? calendar() : dayList())}
      ${gone.length ? `<details><summary>Cancelled (${gone.length})</summary><ul class="log">${gone.map(v => `<li><time>${clock(v.t)}</time><span>${byName(v.patient) ? `<a href="#patients/${byName(v.patient).id}">${esc(v.patient)}</a>` : esc(v.patient)}, ${esc(v.service)}</span></li>`).join('')}</ul></details>` : ''}${practice()}`;
  };
  // On a phone the week can also be swiped
  let swipe = null;
  document.addEventListener('touchstart', e => { swipe = e.target.closest('#week') ? e.touches[0].clientX : null; }, { passive: true });
  document.addEventListener('touchend', e => { if (swipe === null) return; const far = e.changedTouches[0].clientX - swipe; swipe = null; if (Math.abs(far) > 50) $(far > 0 ? 'wk-prev' : 'wk-next').click(); }, { passive: true });
  // The calendar opens at the current time, or at the first booking on other days, and stays put when it is redrawn.
  const seen = () => { const c = $('cal'), h = c.querySelector('.chead').offsetHeight, y = m => 12 + (c.querySelector('.col').offsetHeight) * pct(m) / 100; return { c, y, room: c.clientHeight - h, top: c.scrollTop }; };
  const toNow = smooth => { const { c, y, room } = seen(); c.scrollTo({ top: y(at01() ? Math.min(NOW, CLOSE) : OPEN) - room * .24, behavior: smooth && !matchMedia('(prefers-reduced-motion:reduce)').matches ? 'smooth' : 'instant' }); };
  const peek = (t, len) => { const { c, y, room, top } = seen(); if (y(t) < top + 8 || y(t + len) > top + room - 8) c.scrollTo({ top: y(t) - room * .3, behavior: 'instant' }); };
  const nowSeen = () => { const b = $('tonow'); if (!b) return; const { y, room, top } = seen(); b.hidden = !at01() || at01() === 1 || y(NOW) > top && y(NOW) < top + room; };
  const place = old => {
    const r = $('reach'); if (r) r.scrollLeft = old.reach ?? r.scrollWidth * at01() - r.clientWidth * .3;
    if (!$('cal')) return;
    if (old.date === state.date) $('cal').scrollTop = old.top; else if (!state.date) toNow(); else { const l = dayVisits(state.date); $('cal').scrollTop = l.length ? seen().y(Math.min(...l.map(v => v.t)) - 20) : 0; }
    const g = ghost(), f = state.fresh && visit(state.fresh); if (f) peek(f.t, f.len); else if (g) peek(g.t, g.len);
    $('cal').addEventListener('scroll', nowSeen, { passive: true }); nowSeen();
  };

  /* ---------- Is this time free? ---------- */
  const service = id => SERVICES.find(s => s.id === id);
  // ₱1,999, from ₱1,699 when it depends on the size, or ₱219 per piece
  const costs = s => `${s.from ? 'from ' : ''}₱${plain(s.price)}${s.per ? ` per ${s.per}` : ''}`;
  const clash = (i, t, s, who, skip, name) => {
    if (i < 0) return 'That day has already passed.';
    if (DATES[i].shut) return `The clinic is closed for ${DATES[i].shut}.`;
    if (!i && t < NOW) return 'That time has already passed.';
    if (t < OPEN || t + s.len > CLOSE) return `This takes ${s.len} minutes and the clinic closes at ${clock(CLOSE)}.`;
    const same = dayVisits(i).filter(v => v.id !== skip && v.status !== 'noshow' && v.t < t + s.len && v.t + v.len > t);
    const his = same.find(v => v.who === who); if (his) return `${staff(who).short} is booked with ${his.patient} from ${clock(his.t)} to ${clock(his.t + his.len)}.`;
    const busy1 = s.machine && same.find(v => serviceOf(v)?.machine === s.machine); if (busy1) return `The ${s.machine} is being used by ${staff(busy1.who).short} from ${clock(busy1.t)} to ${clock(busy1.t + busy1.len)}.`;
    const twice = name && same.find(v => v.patient === name); if (twice) return `${name} is already booked with ${staff(twice.who).short} from ${clock(twice.t)} to ${clock(twice.t + twice.len)}.`;
    if (!roomAt(i, t, s, skip)) return 'All the rooms are taken at that time.';
    return '';
  };
  const roomAt = (i, t, s, skip) => {
    const used = dayVisits(i).filter(v => v.id !== skip && v.status !== 'noshow' && v.t < t + s.len && v.t + v.len > t).map(v => v.room);
    return (inDoctors(s) ? ['Doctor’s room'] : ['Room 1', 'Room 2', 'Room 3']).find(r => !used.includes(r));
  };
  // Nearest free time before and after, for each person who can do this service
  const near = (i, t, s, who, skip, name) => {
    const found = [], add = (x, w) => { if (x !== undefined && !found.some(f => f.t === x && (f.who === w || who === 'any'))) found.push({ t: x, who: w, far: Math.abs(x - t) + (who !== 'any' && w !== who ? 5 : 0) }); };
    const steps = []; for (let x = OPEN; x < CLOSE; x += 15) steps.push(x);
    for (const w of s.who) {
      const free = steps.filter(x => !clash(i, x, s, w, skip, name));
      add(free.filter(x => x <= t).pop(), w); add(free.find(x => x >= t), w);
    }
    return found.sort((a, b) => a.far - b.far).slice(0, 3);
  };
  const soon3 = s => {
    const out = [], able = bk.who === 'any' ? s.who : [bk.who];
    for (let t = OPEN; t < CLOSE && out.length < 3; t += 15) { const who = able.find(w => !clash(bk.day, t, s, w, bk.id, bk.name)); if (who && !(out.length && t - out.at(-1).t < 60)) out.push({ t, who }); }
    return out;
  };
  const verdict = () => {
    const s = service(bk.sid); if (!s) return null;
    if (bk.t == null) return { idle: 'First free times', other: soon3(s) };
    const able = bk.who === 'any' ? s.who : [bk.who], who = able.find(w => !clash(bk.day, bk.t, s, w, bk.id, bk.name));
    if (who) return { who, room: roomAt(bk.day, bk.t, s, bk.id) };
    const why = able.map(w => clash(bk.day, bk.t, s, w, bk.id, bk.name));
    return { why: new Set(why).size === 1 ? why[0] : `Nobody who does this is free at ${clock(bk.t)}.`, other: near(bk.day, bk.t, s, bk.who, bk.id, bk.name) };
  };
  const ghost = () => { if (!bk || bk.mode === 'walkin' || bk.day !== state.date || bk.t == null) return null; const s = service(bk.sid), a = s && verdict(); return s ? a.who && { who: a.who, t: bk.t, len: s.len, name: bk.name || 'New appointment' } : bk.who !== 'any' && { who: bk.who, t: bk.t, len: 60, name: bk.name || 'New appointment' }; };
  const nextDay = () => { const s = service(bk.sid); for (let i = bk.day + 1; DATES[i]; i++) { const f = near(i, bk.t ?? OPEN, s, bk.who, bk.id, bk.name)[0]; if (f) return { ...f, day: i }; } };
  const offer = (o, day) => `<button type="button" class="btn" data-slot="${day} ${o.t} ${o.who}">${day !== bk.day ? `${DATES[day].full}, ` : ''}${clock(o.t)}<span>${staff(o.who).short}</span></button>`;
  const answer = () => {
    const a = verdict(); if (!a) return '';
    if (a.who) return `<div class="answer"><p>${icon('check')}<span>${clock(bk.t)} is free with ${staff(a.who).short}, in ${a.room.replace('Doctor', 'the doctor')}.</span></p></div>`;
    const far = !a.other.length && nextDay();
    return `<div class="answer ${a.why ? 'no' : 'idle'}"><p>${a.why ? icon('triangle-alert') : ''}<span>${a.why ? `${esc(a.why)}${a.other.length ? ' Free instead:' : ''}` : a.other.length ? a.idle : DATES[bk.day].shut ? 'The clinic is closed that day.' : 'No free time left that day.'}</span></p>${a.other.map(o => offer(o, bk.day)).join('')}${far ? offer(far, far.day) : ''}</div>`;
  };

  /* ---------- Booking, walk-ins and moving ---------- */
  const matches = () => { const q = bk.name.trim().toLowerCase(); return q.length < 2 ? [] : seek(q).slice(0, 3); };
  const found = () => { const m = matches(); return m.length ? `<ul class="found">${m.map(p => `<li><button type="button" data-known="${p.id}"><b>${esc(p.name)}</b><small>${p.phone}. ${esc(lastSeen(p))}</small></button></li>`).join('')}</ul>` : ''; };
  const soonest = s => s.who.map(w => { let t = NOW; while (t < CLOSE && clash(0, t, s, w, null, bk.name)) t += 5; return { w, t }; }).filter(x => x.t < CLOSE).sort((a, b) => a.t - b.t);
  // About 90 treatments: what this patient usually has comes first, then the groups of the menu. Typing searches all of them.
  const treat = (s, id = '') => `<li><button type="button"${id ? ` id="${id}"` : ''} data-treat="${s.id}"><b>${s.name}</b><small>${s.gift ? `${s.len} min, free session` : `${s.len} min, ${costs(s)}`}${s.info ? `. ${s.info}` : ''}</small></button></li>`;
  const usual = () => {
    const p = bk.known && byName(bk.name); if (!p) return [];
    const mine = p.packs.filter(k => k.ends >= dayIso(bk.day) && punches(p, k).open > 0).map(k => k.sid), had = [...visitsOf(p).filter(x => !x.i).map(x => sidOf(x.v)), ...p.past.map(x => x.sid)].filter(id => !service(id).gift);
    return [...new Set([...mine, ...had])].slice(0, 3).map(service);
  };
  const AKA = { 'HIFU 7D': 'ultraformer', Botox: 'botulinum toxin', 'Hair removal': 'laser diode', Fillers: 'filler', 'Skin boosters': 'booster', 'Wart removal': 'cautery', Injections: 'injection', PRP: 'platelet' };
  const treatments = () => {
    const q = (bk.find || '').trim().toLowerCase(), g = MENU.find(x => x.cat === bk.cat);
    if (q) {
      const words = q.split(/\s+/), l = SERVICES.filter(s => s.cat && words.every(w => `${s.name} ${s.cat} ${AKA[s.cat] || ''} ${s.info || ''}`.toLowerCase().includes(w)));
      return l.length ? `<ul class="found">${l.slice(0, 8).map(s => treat(s)).join('')}</ul>${l.length > 8 ? `<p class="note">${l.length - 8} more. Type more letters to find them.</p>` : ''}` : '<p class="note">Nothing on the menu has that name.</p>';
    }
    if (g) return `<button type="button" class="btn plain" data-cat="">${icon('arrow-left')}All groups</button><h3>${g.cat}</h3><ul class="found">${SERVICES.filter(s => s.cat === g.cat).map(s => treat(s)).join('')}</ul>`;
    const u = usual();
    return `${u.length ? `<h3>Usual for ${esc(firstOf({ patient: bk.name }))}</h3><ul class="found">${u.map((s, i) => treat(s, 'bk-u' + i)).join('')}</ul><h3>All treatments</h3>` : ''}<div class="cats">${MENU.map(x => `<button type="button" data-cat="${x.cat}">${x.cat}</button>`).join('')}</div>`;
  };
  document.addEventListener('click', e => {
    const c = bk && e.target.closest?.('#bk-pick [data-cat]'), x = bk && e.target.closest?.('#bk-pick [data-treat]');
    if (c) { bk.cat = c.dataset.cat; bk.find = ''; $('bk-service').value = ''; $('bk-list').innerHTML = treatments(); $('bk-list').querySelector('button').focus({ preventScroll: true }); $('bk-pick').scrollIntoView({ block: 'nearest', behavior: quiet() ? 'instant' : 'smooth' }); }
    if (x) { bk.find = ''; bk.cat = ''; setBook({ sid: x.dataset.treat }, 'bk-service'); }
  });
  document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'bk-service' && e.target.matches('input')) { e.preventDefault(); if (e.target.value.trim()) $('bk-list').querySelector('[data-treat]')?.click(); } });
  const drawBook = focusId => {
    const s = service(bk.sid), walk = bk.mode === 'walkin', move = bk.mode === 'move', bad = k => bk.err === k ? ' aria-invalid="true" aria-describedby="bk-err"' : '', err = (k, text) => bk.err === k ? `<p class="err" id="bk-err" role="alert">${text}</p>` : '';
    const quick = walk && s ? soonest(s) : []; if (walk && s && !quick.some(q => q.w === bk.who)) bk.who = quick[0]?.w;
    const a = !walk && s ? verdict() : null, times = []; for (let t = OPEN; t < CLOSE - 30; t += 15) if (bk.day || t >= NOW) times.push(t);
    const go = walk ? 'Add walk-in' : a?.who ? `${move ? 'Move to' : 'Book'} ${bk.day !== 0 || move ? `${DATES[bk.day].wd} ${DATES[bk.day].n}, ` : ''}${clock(bk.t)} with ${staff(a.who).short}` : move ? 'Move appointment' : 'Book appointment';
    const keep = $('panel').scrollTop;
    $('panel').innerHTML = `<form class="panel" id="book" novalidate autocomplete="off">${panelHead(move ? `Move ${esc(bk.name)}` : 'New appointment')}<div class="pbody">
      ${move ? `<p>${esc(s.name)}, now on ${dayOf(bk.id) ? DATES[dayOf(bk.id)].full : 'today'} at ${clock(visit(bk.id).t)}.</p>` : `<fieldset class="field"><legend class="sr">When are they coming?</legend><div class="modes">${[['new', 'calendar-plus', 'Book a time', 'Calling or messaging'], ['walkin', 'footprints', 'Here now', 'Walk-in, next free time']].map(([m, ic, n, x]) => `<label><input type="radio" name="mode" id="m-${m}" value="${m}"${(m === 'walkin') === walk ? ' checked' : ''}><span>${icon(ic)}<b>${n}</b><small>${x}</small></span></label>`).join('')}</div></fieldset>
      <div class="field">${bk.known ? `<label>Patient</label><div class="chosen"><div><b>${esc(bk.name)}</b><small>${esc(bk.phone)}</small></div><button type="button" class="btn plain" data-do="change">Change</button></div>` : `<label for="bk-name">Patient’s name or mobile number</label><input type="text" id="bk-name" value="${esc(bk.name)}"${bad('name')}>${err('name', 'Enter the patient’s name.')}<div id="bk-found">${found()}</div>`}</div>
      <div class="field" id="bk-new"${bk.known || bk.name.trim().length < 2 ? ' hidden' : ''}><label for="bk-phone">Mobile number <span>(new patient)</span></label><input type="tel" id="bk-phone" value="${esc(bk.phone)}" placeholder="0917 000 0000"${bad('phone')}>${err('phone', 'Enter a mobile number with 11 digits.')}${bk.err === 'twin' ? `<div class="answer no" role="alert"><p>${icon('triangle-alert')}<span>This number belongs to ${esc(twin('', bk.phone).name)}.</span></p><button type="button" class="btn" data-known="${twin('', bk.phone).id}">Use ${esc(twin('', bk.phone).name)}</button></div>` : ''}</div>
      <div class="field" id="bk-pick">${s ? `<label>Treatment</label><div class="chosen"><div><b>${s.name}</b><small>${s.gift ? `${s.len} min` : `${s.len} min, ${costs(s)}`}</small></div><button type="button" class="btn plain" id="bk-service" data-do="retreat">Change</button></div>` : `<label for="bk-service">Treatment</label><div class="search">${icon('search')}<input type="text" id="bk-service" value="${esc(bk.find || '')}" placeholder="Search the menu" autocomplete="off"${bad('service')}></div>`}${err('service', 'Choose a treatment.')}${s ? '' : `<div id="bk-list">${treatments()}</div>`}${s?.med ? `<p class="uses first1">${icon('stethoscope')}Needs the doctor’s assessment and a signed consent first.</p>` : ''}${s && packFor(bk.name, bk.sid, bk.day) ? `<p class="uses">${icon('package')}Uses one session of the ${esc(packFor(bk.name, bk.sid, bk.day).title)}. Nothing to pay.</p>` : ''}</div>`}
      ${walk ? s ? `<fieldset class="field"><legend>Who can take them</legend><div class="picks tall">${quick.map(q => `<label><input type="radio" name="who" id="w-${q.w}" value="${q.w}"${q.w === bk.who ? ' checked' : ''}><span>${staff(q.w).short}<small>${q.t === NOW ? 'Free now' : `Free at ${clock(q.t)}`}</small></span></label>`).join('') || '<p>Nobody is free for this today.</p>'}</div></fieldset>` : '' : `<div class="two field"><div><label for="bk-day">Day</label><button type="button" class="pickd" id="bk-day" data-pop="bkday" aria-expanded="${pop === 'bkday'}">${bk.day ? `${DATES[bk.day].wd} ${date(DATES[bk.day].iso).replace(/ \d{4}$/, '')}` : 'Today'}${icon('chevron-down')}</button></div><div><label for="bk-time">Time</label><select id="bk-time"${bad('time')}><option value="">Choose</option>${times.map(t => `<option value="${t}"${t === bk.t ? ' selected' : ''}>${clock(t)}</option>`).join('')}</select></div>${pop === 'bkday' ? `<div class="inmonth">${month(bk.day, 'bkday')}</div>` : ''}</div>${err('time', a?.why ? 'That time is taken. Pick one of the free times.' : 'Choose a time.')}
      ${s && s.who.length > 1 ? `<fieldset class="field"><legend>With</legend><div class="picks">${['any', ...s.who].map(w => `<label><input type="radio" name="who" id="w-${w}" value="${w}"${w === bk.who ? ' checked' : ''}><span>${w === 'any' ? 'Anyone free' : staff(w).short}</span></label>`).join('')}</div></fieldset>` : ''}<div class="field" aria-live="polite">${answer()}</div>`}
      ${move ? '' : `<label for="bk-note">Note <span>(optional)</span></label><textarea id="bk-note">${esc(bk.note)}</textarea>`}</div>
      <div class="pfoot"><button class="btn main big" id="bk-save">${go}</button></div></form>`;
    $('panel').scrollTop = keep;
    if (focusId === 'bk-service' && !bk.err && $('bk-u0')) focusId = 'bk-u0'; // no keyboard over the list
    if (focusId) $(focusId)?.focus({ preventScroll: focusId !== 'bk-save' && !bk.err });
  };
  const openBook = b => {
    if (page()[0] !== 'appointments') { next = () => openBook(b); location.hash = 'appointments'; return; }
    resume = null; pop = '';
    bk = { name: '', phone: '', known: false, sid: '', who: 'any', t: null, note: '', err: '', ...b };
    if (bk.mode === 'walkin') state.date = 0; else state.date = bk.day;
    drawBook(); show(!wide()); draw();
    $(bk.mode === 'move' ? 'bk-day' : bk.known ? $('bk-u0') ? 'bk-u0' : 'bk-service' : 'bk-name').focus({ preventScroll: true });
  };
  const setBook = (change, focusId) => {
    Object.assign(bk, change, { err: '' });
    const s = service(bk.sid);
    if (s && bk.who !== 'any' && !s.who.includes(bk.who)) bk.who = 'any';
    if (!bk.day && bk.t != null && bk.t < NOW) bk.t = null;
    if (bk.mode !== 'walkin') state.date = bk.day;
    drawBook(focusId || document.activeElement?.id); draw();
  };
  const saveBook = () => {
    const s = service(bk.sid), a = s && bk.mode !== 'walkin' ? verdict() : null, fail = (k, id) => { bk.err = k; drawBook(id); $(id)?.scrollIntoView({ block: 'center' }); };
    if (!bk.name.trim()) return fail('name', 'bk-name');
    if (bk.mode !== 'move' && !bk.known && bk.phone.replace(/\D/g, '').length !== 11) return fail('phone', 'bk-phone');
    if (bk.mode !== 'move' && !bk.known) { if (twin('', bk.phone)) return fail('twin', 'bk-phone'); const same = byName(bk.name.trim()); if (same) { bk.known = true; bk.phone = same.phone; } }
    if (!s) return fail('service', 'bk-service');
    if (a && !a.who) return fail('time', 'bk-time');
    const walk = bk.mode === 'walkin', who = walk ? bk.who : a.who, t = walk ? soonest(s).find(q => q.w === who)?.t : bk.t, day = walk ? 0 : bk.day;
    if (t === undefined) return;
    before = JSON.stringify(state);
    const room = roomAt(day, t, s, bk.id), when = `${day ? DATES[day].full : 'today'} at ${clock(t)} with ${staff(who).short}`;
    let v, said;
    if (bk.mode === 'move') {
      const from = `From ${dayOf(bk.id) ? DATES[dayOf(bk.id)].full : 'today'}, ${clock(visit(bk.id).t)}`;
      v = Object.assign(takeOut(bk.id), { t, who, room, moved: from }); if (v.status === 'noshow') v.status = 'booked';
      if (v.pay === 'Nothing to pay') v.pay = 'To pay on the day';
      if (v.pack) { const k = packFor(v.patient, bk.sid, day); v.pack = k?.id || ''; v.price = k ? 0 : s.price; v.pay = k ? 'Uses one package session' : 'To pay on the day'; }
      said = `Moved ${v.patient} to ${when}.`;
    } else {
      const k = packFor(bk.name.trim(), bk.sid, day);
      if (!byName(bk.name.trim())) addPerson({ name: bk.name.trim(), phone: bk.phone });
      v = { id: 'n' + (state.n = (state.n || 0) + 1), t, len: s.len, who, patient: bk.name.trim(), phone: bk.phone, service: s.name, short: s.short, price: k ? 0 : s.price, pack: k?.id || '', status: walk ? 'here' : 'booked', pay: k ? 'Uses one package session' : 'To pay on the day', note: bk.note.trim(), room };
      said = walk ? `${v.patient} is checked in. ${staff(who).short} is ${t === NOW ? 'free now' : `free at ${clock(t)}`}.` : `Booked ${v.patient}, ${when}.`;
    }
    dayVisits(day).push(v); state.date = day; bk = null;
    after1(said, v.id);
  };
  document.addEventListener('input', e => {
    if (!bk) return;
    const { id, value } = e.target;
    if (id === 'bk-name') { bk.name = value; $('bk-found').innerHTML = found(); $('bk-new').hidden = value.trim().length < 2 || matches().length > 0; }
    if (id === 'bk-service') { bk.find = value; $('bk-list').innerHTML = treatments(); }
    if (id === 'bk-phone') bk.phone = value;
    if (id === 'bk-note') bk.note = value;
  });
  document.addEventListener('change', e => {
    if (!bk) return;
    const { id, value, name } = e.target;
    if (name === 'mode') setBook({ mode: value, who: 'any', ...(value === 'walkin' ? { day: 0 } : {}) }, 'm-' + value);
    if (id === 'bk-time') setBook({ t: value ? +value : null });
    if (name === 'who') setBook({ who: value });
  });
  const onScreen = all => [...all].find(e => e.getClientRects().length); // the one that is on the screen
  const shutPop = () => { const all = [...document.querySelectorAll(`[data-pop="${pop}"]`)]; pop = ''; document.querySelectorAll('.pop').forEach(x => x.remove()); all.forEach(t => t.setAttribute('aria-expanded', 'false')); return onScreen(all); };
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && pop && pop !== 'bkday') { e.preventDefault(); shutPop()?.focus(); return; } if (e.key === 'Escape' && $('panel').open && $('panel').classList.contains('beside')) $('panel').close(); });

  // Pointing at an empty time shows what a click would book
  const timeAt = (c, e) => { const r = c.getBoundingClientRect(), t = OPEN + Math.floor((e.clientY - r.top) / r.height * 24) * 30; return t >= CLOSE || state.date < 0 || (!state.date && t < NOW) ? 0 : t; };
  document.addEventListener('pointermove', e => {
    if (e.pointerType === 'touch') return;
    const c = e.target.classList?.contains('col') ? e.target : null, t = c && timeAt(c, e);
    document.querySelectorAll('.hint').forEach(h => { const on = t && h.parentNode === c; h.hidden = !on; if (on) { h.style.cssText = `--t:${pct(t)};--l:${30 / 7.2}`; h.textContent = `Book ${clock(t)}`; } });
  });

  /* ---------- Reminders for tomorrow ---------- */
  const toRemind = () => dayVisits(1).filter(v => !D().reminded[v.id]);
  // No treatment names: other people may see the patient's phone.
  const WORDS = 'Hi {name}, this is Max Beaut Alabang. We look forward to seeing you tomorrow, {day}, at {time}. Please reply YES to confirm, or tell us if you need another time.';
  const firstOf = v => v.patient.split(' ')[0];
  const fill = (w, v) => w.replace(/\{(name|day|time)\}/g, (_, k) => ({ name: firstOf(v), day: DATES[1].full, time: clock(v.t) })[k]);
  // Edits are kept with blanks for the name, day and time, so they stay right if the visit moves or the wording is used for everyone.
  const blanks = (text, v) => text.split(DATES[1].full).join('{day}').split(clock(v.t)).join('{time}').replace(new RegExp(`(?<!\\p{L})${firstOf(v).replace(/[^\p{L}\d]/gu, '\\$&')}(?!\\p{L})`, 'gu'), '{name}');
  const shared = () => D().wording || WORDS;
  const words = v => fill(D().texts[v.id] ?? shared(), v);
  let rmOpen = null;
  const openRemind = focusId => {
    const l = [...dayVisits(1)].sort((a, b) => a.t - b.t), sent = l.filter(v => D().reminded[v.id]).length;
    if (!l.some(v => v.id === rmOpen)) rmOpen = (toRemind().sort((a, b) => a.t - b.t)[0] || l[0])?.id;
    $('panel').innerHTML = `<div class="panel">${panelHead('Remind tomorrow’s patients')}<div class="pbody">${l.length ? `<div class="sent"><span class="pips" aria-hidden="true">${l.map(v => `<i class="${D().reminded[v.id] ? 'on' : ''}"></i>`).join('')}</span>${sent} of ${l.length} copied</div>
      <ul class="remind">${l.map(v => { const on = v.id === rmOpen, did = D().reminded[v.id], own = D().texts[v.id] != null; return `<li class="${on ? 'open' : ''}"><button class="line" id="o-${v.id}" data-rm="${v.id}" aria-expanded="${on}"><span class="mark ${did ? 'did' : ''}">${did ? icon('check') : initials(v.patient)}</span><span class="what"><strong>${esc(v.patient)}</strong><small>${clock(v.t)}, ${esc(v.phone || byName(v.patient)?.phone || '')}</small></span>${v.status === 'unsure' ? '<span class="tag warn">Not confirmed</span>' : did ? '<span class="tag ok">Copied</span>' : ''}</button>
        ${on ? `<div class="edit"><label for="rm-text">Message <span>(you can change it)</span></label><textarea id="rm-text" rows="6" aria-describedby="copy-err">${esc(words(v))}</textarea><p class="err" id="copy-err" role="alert"></p>
        <button class="btn main big" id="r-${v.id}" data-copy="${v.id}">${icon('copy')}${did ? 'Copy again' : 'Copy message'}</button><div class="own" id="rm-own"${own ? '' : ' hidden'}><button class="btn" data-do="wordall">Use this wording for everyone</button><button class="btn plain" data-do="wordback">Undo my changes</button></div>
        ${v.status === 'unsure' && did ? `<button class="btn big" data-yes="${v.id}">They said yes</button>` : ''}</div>` : ''}</li>`; }).join('')}</ul>${D().wording ? '<button class="btn plain wide" data-do="wordfirst">Go back to the original wording</button>' : ''}<p class="note">Paste the message into Viber, Messenger or a text.</p>` : '<p>Nobody is booked for tomorrow yet.</p>'}</div></div>`;
    show(true);
    if (focusId) $(focusId)?.focus({ preventScroll: true });
  };
  const again = focusId => { const top = $('panel').scrollTop; draw(); openRemind(focusId); $('panel').scrollTop = top; const f = focusId && $(focusId); f?.scrollIntoView({ block: 'nearest' }); };
  document.addEventListener('input', e => {
    if (e.target.id !== 'rm-text') return;
    const v = visit(rmOpen), w = blanks(e.target.value, v); if (w === shared()) delete D().texts[v.id]; else D().texts[v.id] = w;
    $('rm-own').hidden = D().texts[v.id] == null; $('copy-err').textContent = '';
  });
  const copyFor = async id => {
    const text = words(visit(id)); let ok = false;
    if (!text.trim()) { $('copy-err').textContent = 'The message is empty. Write something first.'; return $('rm-text').focus(); }
    try { await navigator.clipboard.writeText(text); ok = true; } catch { $('rm-text').select(); try { ok = document.execCommand('copy'); } catch {} }
    if (!ok) { $('copy-err').textContent = 'This browser blocked copying. The message is selected, so copy it by hand.'; return $('rm-text').select(); }
    D().reminded[id] = true;
    // Someone who has not confirmed stays open, so "They said yes" is right there. Otherwise go on to the next person.
    const nxt = visit(id).status === 'unsure' ? null : toRemind().sort((a, b) => a.t - b.t)[0]; if (nxt) rmOpen = nxt.id;
    again('r-' + rmOpen);
  };

  /* ---------- Online booking: the link for Google Maps, and the page patients see ---------- */
  const LINK = 'https://book.example.com'; // an example until the real app has its own address
  // Doctor's treatments are never booked directly: the menu says assessment and consent come first
  const WEBCATS = MENU.filter(g => !g.med), NOTWEB = MENU.filter(g => g.med).map(g => g.cat);
  const offeredOnline = () => SERVICES.filter(s => s.cat && !s.med && !D().online.hide.includes(s.id)), wdOf = i => new Date(DATES[i].iso).toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'long' });
  const webText = (v, i) => `Hi ${firstOf(v)}, this is Max Beaut Alabang. Your appointment is confirmed for ${i ? DATES[i].full : 'today'} at ${clock(v.t)}. If you need another time, please tell us.`;
  const confirmWeb = async id => {
    const text = $('on-text').value; let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch { $('on-text').select(); try { ok = document.execCommand('copy'); } catch {} }
    setStatus(id, 'booked'); toast(`${visit(id).patient} is confirmed.${ok ? ' The message is copied, so paste it to the patient.' : ' Now tell the patient.'}`);
  };
  const shown = (n, all) => n === all ? all === 1 ? 'Shown' : `All ${all} shown` : n ? `${n} of ${all} shown` : 'Hidden';
  const flip = (key, on, name, small) => `<li><button class="flip" id="fl-${key}" data-flip="${key}" role="switch" aria-checked="${!!on}"><span><b>${name}</b>${small ? `<small>${small}</small>` : ''}</span><i></i></button></li>`;
  const onlinePage = () => { const o = D().online; return `<div class="bar"><div class="head"><h1 tabindex="-1" id="h1">Online booking</h1></div><div class="does"><a class="btn main" href="#book" id="see-book">${icon('eye')}See what patients see</a></div></div>
    <div class="grid duo"><div class="stack">
      <section class="card" id="ol-link"><ul class="flips">${flip('on', o.on, 'Patients can book online', 'Turn it off when you are full or away')}</ul>
        <div class="linkbox"><span>${icon('globe')}${LINK.replace('https://', '')}</span><button class="btn" data-do="copylink">${icon('copy')}<span id="cl-say">Copy link</span></button></div>
        <p class="note">This is an example. You get the real link when the real app is ready.</p></section>
      <section class="card" id="ol-maps"><h2>Put it on Google Maps</h2><div class="gmap" aria-hidden="true"><b>Max Beaut Alabang</b><small>Aesthetic clinic</small><p><span>${icon('navigation')}Directions</span><span>${icon('bookmark')}Save</span><span class="hot">${icon('calendar-plus')}Book</span></p></div>
        <ol class="nums"><li><b>Open the clinic on Google</b><span>Sign in with the Google account that manages the clinic, then search for the clinic’s name.</span></li><li><b>Choose Bookings</b><span>It is in the clinic’s Business Profile. In Google Maps, look under Edit profile.</span></li><li><b>Add the link</b><span>Paste the link and save it. If there is more than one, make yours the preferred link.</span></li></ol>
        <p class="note">Some buttons have other names in some countries. <a href="https://support.google.com/business/answer/6218037" target="_blank" rel="noopener">See Google’s own steps</a>. The same link also works on Facebook, Instagram and Viber.</p></section></div>
      <div class="stack"><section class="card" id="ol-list"><h2>What patients can book</h2>${WEBCATS.map((g, k) => { const l = SERVICES.filter(s => s.cat === g.cat), n = l.filter(s => !o.hide.includes(s.id)).length; return `<details class="grp" data-grp="${k}"><summary><b>${g.cat}</b><small>${shown(n, l.length)}</small>${icon('chevron-down')}</summary><ul class="flips">${l.map(s => flip(s.id, !o.hide.includes(s.id), s.item, `${s.len} min, ${costs(s)}`)).join('')}</ul></details>`; }).join('')}</section>
      <section class="card" id="ol-doc"><h2>Only after a consultation</h2><ul class="tags1">${NOTWEB.map(n => `<li>${n}</li>`).join('')}</ul><p class="note">These need the doctor’s assessment and a signed consent, so patients book a consultation first.</p></section>
      <section class="card" id="ol-price"><ul class="flips">${flip('prices', o.prices, 'Show prices', 'Patients see the price of each treatment')}</ul></section></div></div>${practice()}`; };
  document.addEventListener('click', e => {
    const f = e.target.closest?.('[data-flip]'), y = e.target.closest?.('[data-webyes]'); if (y) confirmWeb(y.dataset.webyes); if (!f) return;
    const k = f.dataset.flip, o = D().online, on = f.getAttribute('aria-checked') !== 'true'; f.setAttribute('aria-checked', on); // only the switch changes, nothing is redrawn
    if (k === 'on' || k === 'prices') o[k] = +on; else { o.hide = on ? o.hide.filter(x => x !== k) : [...o.hide, k]; const g = f.closest('.grp'), l = [...g.querySelectorAll('.flip')]; g.querySelector('summary small').textContent = shown(l.filter(x => x.getAttribute('aria-checked') === 'true').length, l.length); }
  });

  // The patient chooses a treatment, a day and a time. Only times that really work are shown, and never why another one is taken.
  let obk = { sid: '', day: null, t: null, from: 0, name: '', phone: '', err: '', done: null };
  const AHEAD = 28, NOTICE = 120; // up to four weeks ahead, at least two hours before
  const freeTimes = (i, s) => { const out = []; if (!DATES[i].shut) for (let t = OPEN; t < CLOSE; t += 30) { if (!i && t < NOW + NOTICE) continue; const who = s.who.find(w => !clash(i, t, s, w)); if (who) out.push({ t, who }); } return out; };
  const openDays = s => Array.from({ length: AHEAD }, (_, i) => i).filter(i => freeTimes(i, s).length);
  const bookPage = () => {
    const o = D().online, b = obk, s = service(b.sid), top = `<header class="ptop1"><img src="brand/logo.png" alt="Max Beaut Advanced Aesthetics, Alabang" width="104" height="104"><h1 tabindex="-1" id="h1">${b.done ? 'We have your request' : 'Book an appointment'}</h1><ul class="meta"><li>${icon('map-pin')}Parkway Corporate Center, Alabang</li><li>${icon('clock')}${clock(OPEN)} to ${clock(CLOSE)}</li></ul></header>`;
    const foot = `<footer class="pubfoot"><p>Practice version. Nothing is really booked, so please use a made-up name and number.</p><button class="btn plain" data-do="asdesk">${icon('calendar-days')}See it as the front desk</button><button class="btn plain" data-do="leavebook">${icon('arrow-left')}Back to the app</button></footer>`;
    const wrap = x => `<div class="pub1">${top}${x}${foot}</div>`;
    if (!o.on || !offeredOnline().length) return wrap(`<section class="card pcard"><h2>Online booking is closed right now</h2><p class="note">Please call or message the clinic instead.</p></section>`);
    if (b.done) return wrap(`<section class="card pcard"><ul class="ticket"><li>${icon('sparkles')}<span><small>Treatment</small><b>${b.done.service}</b></span></li><li>${icon('calendar-days')}<span><small>Day and time</small><b>${b.done.when}</b></span></li><li>${icon('phone')}<span><small>We message you on</small><b>${esc(b.done.phone)}</b></span></li></ul><p class="next1">${icon('message-circle')}<span>The time is kept for you. The clinic sends you a message to confirm it.</span></p><button class="btn big" data-do="bookagain">Book another appointment</button></section>`);
    const chosen = (text, small, step) => `<section class="card pcard picked"><div><b>${text}</b><small>${small}</small></div><button class="btn" data-ob="back ${step}" id="ob-back${step}">Change</button></section>`, cost = x => o.prices ? `, ${costs(x)}` : '';
    const all = offeredOnline(), inCat = g => all.filter(x => x.cat === g.cat), g1 = WEBCATS[b.cat], rowOf = (id, go, name, small) => `<li><button class="line" id="${id}" data-ob="${go}"><span class="what"><strong>${name}</strong><small>${small}</small></span>${icon('chevron-right')}</button></li>`, sure = o.prices ? '<p class="note">The clinic confirms the final price with you.</p>' : '';
    if (!s && g1) return wrap(`${chosen(g1.cat, plural(inCat(g1).length, 'treatment'), 0)}<section class="card pcard"><h2>Which one?</h2><ul class="lines">${inCat(g1).map(x => rowOf(`ob-${x.id}`, `sid ${x.id}`, x.item, `${x.len} minutes${cost(x)}${x.info ? `<br>${x.info}` : ''}`)).join('')}</ul>${sure}</section>`);
    if (!s) return wrap(`<section class="card pcard"><h2>What would you like?</h2><ul class="lines">${WEBCATS.map((g, k) => { const l = inCat(g); return l.length && g.cat !== 'Consultation' ? rowOf(`oc-${k}`, `cat ${k}`, g.cat, `${plural(l.length, 'treatment')}${o.prices ? `, from ₱${plain(Math.min(...l.map(x => x.price)))}` : ''}`) : ''; }).join('')}${all.some(x => x.id === 'visit') ? rowOf('ob-visit', 'sid visit', 'Consultation with the doctor', 'First step for botox, fillers, skin boosters, threadlift and wart removal') : ''}</ul></section>`);
    const one = chosen(s.name, `${s.len} minutes${cost(s)}`, 1);
    if (b.t === null) {
      const days = Array.from({ length: 7 }, (_, k) => b.from + k), l = b.day === null ? [] : freeTimes(b.day, s), part = [['Morning', 0, 720], ['Afternoon', 720, 1020], ['Evening', 1020, 1440]].map(([n, a, z]) => [n, l.filter(x => x.t >= a && x.t < z)]).filter(x => x[1].length);
      return wrap(`${one}<section class="card pcard"><h2>When would you like to come?</h2><p class="mon">${wdOf(b.day ?? b.from)}, ${date(DATES[b.day ?? b.from].iso, 1)}</p><div class="week odays"><button class="icon" id="ob-prev" data-ob="from ${b.from - 7}" aria-label="Week before"${b.from ? '' : ' disabled'}>${icon('chevron-left')}</button><div role="group" aria-label="Choose a day">${days.map(i => { const x = DATES[i], n = freeTimes(i, s).length; return `<button id="od${i}" data-ob="day ${i}" aria-pressed="${i === b.day}" aria-label="${x.full}${n ? '' : x.shut ? ', closed' : ', full'}"${n ? '' : ' disabled'}><small>${x.wd}</small><b>${x.n}</b><i>${n ? '' : x.shut ? 'Closed' : 'Full'}</i></button>`; }).join('')}</div><button class="icon" id="ob-next" data-ob="from ${b.from + 7}" aria-label="Week after"${b.from + 7 >= AHEAD ? ' disabled' : ''}>${icon('chevron-right')}</button></div>
        ${b.err === 'gone' ? `<p class="err" role="alert">That time was just taken. Please choose another one.</p>` : ''}${part.length ? part.map(([n, x]) => `<h3>${n}</h3><div class="times">${x.map(y => `<button class="btn" id="ot${y.t}" data-ob="t ${y.t}">${clock(y.t)}</button>`).join('')}</div>`).join('') : '<p class="note">No free time this week. Try the next one.</p>'}</section>`);
    }
    const bad = k => b.err === k ? ' aria-invalid="true" aria-describedby="ob-err"' : '', say = (k, x) => b.err === k ? `<p class="err" id="ob-err" role="alert">${x}</p>` : '';
    return wrap(`${one}${chosen(`${wdOf(b.day)}, ${date(DATES[b.day].iso, 1)}`, clock(b.t), 2)}<form class="card pcard" id="ask1" novalidate><h2>Who is coming?</h2><div class="field"><label for="ob-name">Your name</label><input type="text" id="ob-name" autocomplete="name" value="${esc(b.name)}"${bad('name')}>${say('name', 'Please type your name.')}</div><div class="field"><label for="ob-phone">Mobile number</label><input type="tel" id="ob-phone" autocomplete="tel" placeholder="0917 000 0000" value="${esc(b.phone)}"${bad('phone')}>${say('phone', 'Please type a mobile number with 11 digits.')}</div><button class="btn main big" id="ob-go">Request this time</button><p class="note">We use your number only for this appointment.</p></form>`);
  };
  const obBack = { 0: { sid: '', cat: null, t: null, day: null }, 1: { sid: '', t: null, day: null }, 2: { t: null } };
  const toDay = () => { const s = service(obk.sid), d = openDays(s), i = d.find(x => x >= obk.from && x < obk.from + 7); obk.day = i ?? null; };
  const obGo = (key, val) => {
    obk.err = '';
    if (key === 'sid') { Object.assign(obk, { sid: val, t: null }); const d = openDays(service(val))[0] ?? 0; obk.from = Math.floor(d / 7) * 7; toDay(); }
    if (key === 'from') { obk.from = Math.max(0, Math.min(AHEAD - 7, +val)); toDay(); }
    if (key === 'day') obk.day = +val;
    if (key === 't') obk.t = +val;
    if (key === 'cat') obk.cat = +val;
    if (key === 'back') Object.assign(obk, obBack[val]);
    draw(); if (!$(document.activeElement?.id) || ['cat', 'sid', 't', 'back'].includes(key)) { $('h1').focus({ preventScroll: true }); document.querySelector('.pcard:not(.picked)')?.scrollIntoView({ block: 'nearest', behavior: quiet() ? 'instant' : 'smooth' }); }
  };
  document.addEventListener('click', e => { const x = e.target.closest?.('[data-ob]'); if (x) obGo(...x.dataset.ob.split(' ')); });
  document.addEventListener('input', e => { if (e.target.id === 'ob-name') obk.name = e.target.value; if (e.target.id === 'ob-phone') obk.phone = e.target.value; });
  const askFor = () => {
    const s = service(obk.sid), fail = (k, id) => { obk.err = k; draw(id); ping('oops'); };
    if (!obk.name.trim()) return fail('name', 'ob-name');
    if (digits(obk.phone).length !== 11) return fail('phone', 'ob-phone');
    const f = freeTimes(obk.day, s).find(x => x.t === obk.t); if (!f) { obk.t = null; return fail('gone', 'h1'); }
    const n = digits(obk.phone), phone = `${n.slice(0, 4)} ${n.slice(4, 7)} ${n.slice(7)}`;
    dayVisits(obk.day).push({ id: 'o' + Date.now().toString(36), t: f.t, len: s.len, who: f.who, patient: obk.name.trim().replace(/\s+/g, ' ').slice(0, 60), phone, service: s.name, short: s.short, price: s.price, pack: '', status: 'unsure', online: 1, pay: 'To pay on the day', room: roomAt(obk.day, f.t, s) });
    obk = { sid: '', day: null, t: null, from: 0, name: '', phone: '', err: '', done: { service: s.name, when: `${wdOf(obk.day)}, ${date(DATES[obk.day].iso, 1)}, ${clock(f.t)}`, phone } };
    before = null; draw(); scrollTo(0, 0); $('h1').focus({ preventScroll: true }); ping('good');
  };

  /* ---------- Patients ---------- */
  const person = id => D().people.find(p => p.id === id);
  const byName = n => D().people.find(p => p.name === n);
  const digits = s => s.replace(/\D/g, '');
  const dayIso = i => new Date(Date.parse(TODAY) + i * 864e5).toISOString().slice(0, 10);
  const date = (iso, long) => new Date(iso).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: long ? 'long' : 'short', ...(iso.startsWith(TODAY.slice(0, 4)) ? {} : { year: 'numeric' }) }).replace('Sept ', 'Sep ').replace(/Sept$/, 'Sep');
  const visitsOf = p => SPAN.filter(i => i >= 0).flatMap(i => dayVisits(i).filter(v => v.patient === p.name).map(v => ({ v, i }))).sort((a, b) => a.i - b.i || a.v.t - b.v.t);
  const OVER = ['done', 'unbilled', 'noshow'];

  // A package is a punch card. Finishing a treatment stamps it; booking one holds a place.
  const punches = (p, k) => {
    const mine = visitsOf(p).filter(x => x.v.pack === k.id);
    const used = [...p.past.map((x, n) => x.pack === k.id && { d: x.date, n }).filter(Boolean), ...mine.filter(x => x.v.status === 'done').map(x => ({ d: dayIso(x.i), id: x.v.id }))].sort((a, b) => a.d < b.d ? -1 : 1);
    const held = mine.filter(x => !['done', 'noshow'].includes(x.v.status)).map(x => ({ d: dayIso(x.i), id: x.v.id }));
    return { used, held, left: k.total - used.length, open: k.total - used.length - held.length, over: k.ends < TODAY };
  };
  const packFor = (name, sid, i) => { const p = byName(name); return p?.packs.find(k => k.sid === sid && k.ends >= dayIso(i) && punches(p, k).open > 0); };
  const lastSeen = p => { const t = visitsOf(p).find(x => !x.i && ['done', 'unbilled', 'now', 'here'].includes(x.v.status)); return t ? `${kind(t.v)} with ${staff(t.v.who).short}, today` : p.past[0] ? `${service(p.past[0].sid).name} with ${staff(p.past[0].who).short}, ${date(p.past[0].date, 1)}` : 'No visits yet'; };
  // Worth a phone call: due with nothing booked, or paid sessions about to be lost
  const toCall = p => {
    const booked = visitsOf(p).some(x => !OVER.includes(x.v.status));
    if (p.due && p.due <= TODAY && !booked) return `Due since ${date(p.due)}`;
    const k = p.packs.find(k => { const s = punches(p, k); return !s.over && s.open > 0 && k.ends <= dayIso(30); });
    return k ? `${plural(punches(p, k).open, 'paid session')} to book before ${date(k.ends)}` : '';
  };

  const FILTER = { all: ['All', () => true], today: ['Booked today', p => visitsOf(p).some(x => !x.i)], call: ['To call', p => toCall(p)] };
  const seek = (q, list = D().people) => { const s = q.trim().toLowerCase(), n = digits(s); return s ? list.filter(p => p.name.toLowerCase().includes(s) || (n.length > 2 && digits(p.phone).includes(n))) : list; };
  const dots = (used, total) => `<span class="dots" aria-hidden="true">${Array.from({ length: total }, (_, i) => `<i class="${i < used ? 'on' : ''}"></i>`).join('')}</span>`;
  const packWord = p => { const k = p.packs.find(k => !punches(p, k).over && punches(p, k).left) || p.packs.find(k => punches(p, k).over && punches(p, k).left); if (!k) return ''; const s = punches(p, k); return s.over ? '<span class="tag bad">Package expired</span>' : `${dots(s.used.length, k.total)}<span class="n">${s.left} left</span>`; };
  const patientRows = () => {
    const l = seek(state.q, D().people.filter(FILTER[state.filter][1])).sort((a, b) => a.name.localeCompare(b.name));
    if (!l.length) return state.q.trim() ? `<div class="clear"><div><h3>No patient called “${esc(state.q.trim())}”${state.filter === 'all' ? '' : ' in this list'}</h3><p>Check the spelling, or try the mobile number.</p>${state.filter === 'all' ? '<button class="btn" data-do="newfrom">Add as a new patient</button>' : '<button class="btn" data-filter="all">Search all patients</button>'}</div></div>` : `<div class="clear"><span class="mark">${icon('check')}</span><div><h3>Nobody in this list</h3><p>${state.filter === 'call' ? 'Everyone who is due has a booking.' : 'Patients appear here when they are booked for today.'}</p></div></div>`;
    return `<ul class="lines">${l.map(p => { const why = state.filter === 'call' && toCall(p); return `<li><a class="line person" href="#patients/${p.id}"><span class="face">${initials(p.name)}</span><span class="what"><strong>${esc(p.name)}</strong><small>${p.phone}</small></span><span class="seen ${why ? 'why' : ''}">${why ? `<span class="tag warn">${why}</span>` : esc(lastSeen(p))}</span><span class="pk">${packWord(p)}</span>${icon('chevron-right')}</a></li>`; }).join('')}</ul>`;
  };
  const patients = () => `<div class="bar"><div class="head"><h1 tabindex="-1" id="h1">Patients</h1></div>${care() ? '' : `<div class="does"><button class="btn main" id="addp" data-do="addp">${icon('user-plus')}New patient</button></div>`}</div>
    <div class="bar find"><div class="search">${icon('search')}<label class="sr" for="q">Search by name or mobile number</label><input type="text" id="q" value="${esc(state.q)}" placeholder="Name or mobile number" autocomplete="off"></div><div class="seg" role="group" aria-label="Show">${Object.entries(FILTER).filter(([k]) => k !== 'call' || !care()).map(([k, [n, f]]) => { const c = D().people.filter(f).length; return `<button id="f-${k}" data-filter="${k}" aria-pressed="${state.filter === k}">${n}${c ? ` <span class="${k === 'call' ? 'count' : 'num'}">${c}</span>` : ''}</button>`; }).join('')}</div></div>
    <section class="card" id="found" aria-live="polite">${patientRows()}</section>${practice()}`;

  /* ---------- One patient ---------- */
  const punchCard = (p, k) => {
    const s = punches(p, k), dates = [...s.used.map(x => ['used', x.d, x.id || pastOf(p, x.n).id]), ...s.held.map(x => ['held', x.d, x.id])], asked = D().tasks.some(t => t.kind === 'extend' && t.pack === k.id);
    const stamps = Array.from({ length: k.total }, (_, i) => { const [st, d, id] = dates[i] || ['open'], el = id ? 'button' : 'div'; return `<li class="${st}"><${el}${id ? ` data-visit="${id}"` : ''}><span>${st === 'used' ? icon('check') : i + 1}</span><small>${st === 'used' ? `<span class="sr">Used </span>${date(d)}` : st === 'held' ? `Booked ${d === TODAY ? 'today' : date(d)}` : s.over ? 'Unused' : 'Free'}</small></${el}></li>`; }).join('');
    return `<section class="card punch ${s.over ? 'over' : ''}"><div class="ptop"><div><h2>${esc(k.title)}</h2>${meta([!s.over && ['calendar-days', `Until ${date(k.ends)}`], ['receipt', care() ? `Bought ${date(k.bought)}` : k.price ? `${peso(k.price)} on ${date(k.bought)}` : `Part of an offer, ${date(k.bought)}`], k.longer && ['clock', esc(k.longer)]])}</div>
      <p class="left">${s.over ? `<span class="tag bad">Expired ${date(k.ends, 1)}</span>` : `<b>${s.left}</b> of ${k.total} left`}</p></div><ol class="stamps">${stamps}</ol>
      ${s.over ? `<div class="foot"><p>${plural(s.left, 'paid session')} not used.</p>${care() ? '' : asked ? owner() ? `<button class="btn" data-task="${D().tasks.find(t => t.kind === 'extend' && t.pack === k.id).id}">Answer the request for more time</button>` : '<p class="tag warn">Asked the owner</p>' : `<button class="btn" id="longer" data-longer="${p.id} ${k.id}">${state.role === 'desk' ? 'Ask the owner for more time' : 'Give more time'}</button>`}</div>` : s.open && !care() ? `<div class="foot"><button class="btn" data-bookfor="${p.id} ${k.sid}">Book next session</button></div>` : ''}</section>`;
  };
  // One history for the patient: visits and things they bought. Every line opens.
  const visitCards = p => {
    const cash = !care(), all = visitsOf(p), day = iso => iso === TODAY ? 'Today' : date(iso);
    const line1 = ({ v, iso }, pay) => `<li><button class="line" data-visit="${v.id}"><time class="day2">${iso > TODAY ? `${new Date(iso).toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'short' })} ${date(iso).replace(/ \d{4}$/, '')}` : day(iso)}${v.iso ? '' : `<small>${clock(v.t)}</small>`}</time><span class="what"><strong>${esc(v.service)}</strong><small>${staff(v.who).name}</small></span>${v.status === 'booked' || pay && v.status === 'done' ? '' : `<span class="tag ${look(v)[1]}">${look(v)[0]}</span>`}${pay && cash && v.status === 'done' ? `<span class="amt">${v.pack ? 'Package' : money(v.price)}</span>` : ''}${icon('chevron-right')}</button></li>`;
    const bought = ({ iso, t, name, price, key }) => `<li><button class="line" data-bought1="${key}"><time class="day2">${day(iso)}${t ? `<small>${clock(t)}</small>` : ''}</time><span class="what"><strong>${esc(name)}</strong><small>Bought</small></span><span class="amt">${money(price)}</span>${icon('chevron-right')}</button></li>`;
    const ahead = all.filter(x => !OVER.includes(x.v.status)).map(({ v, i }) => ({ v, iso: dayIso(i) }));
    const gone = [...all.filter(x => OVER.includes(x.v.status)).map(({ v, i }) => ({ v, iso: dayIso(i), t: v.t })), ...p.past.map((x, k) => { const v = pastOf(p, k); return { v, iso: x.date, t: v.t }; }),
      ...(cash ? [...Object.values(D().bills).filter(b => !b.visit && b.done && b.patient === p.name).map(b => ({ iso: TODAY, t: b.done, name: what(b), price: sums(b).total, key: b.id })), ...p.packs.filter(k => k.price && k.bought < TODAY).map(k => ({ iso: k.bought, name: k.title, price: k.price, key: k.id }))] : [])].sort((a, b) => a.iso === b.iso ? (b.t || 0) - (a.t || 0) : a.iso < b.iso ? 1 : -1), show = state.history ? gone : gone.slice(0, 5);
    return `<section class="card"><h2>Coming up</h2>${ahead.length ? `<ul class="lines">${ahead.map(x => line1(x)).join('')}</ul>` : '<p class="note">Nothing booked.</p>'}</section>
      <section class="card past1"><h2>History</h2>${gone.length ? `<ul class="lines">${show.map(g => g.v ? line1(g, 1) : bought(g)).join('')}</ul>${gone.length > 5 ? `<button class="btn soft wide" id="history" data-do="history">${state.history ? 'Show less' : `Show all ${gone.length}`}</button>` : ''}` : '<p class="note">This will be the first visit.</p>'}</section>`;
  };
  const openBuy = key => {
    const p = person(pid()), k = p.packs.find(x => x.id === key), b = !k && bill(key), s = b && sums(b);
    $('panel').innerHTML = `<div class="panel">${panelHead(esc(k ? k.title : what(b)))}<div class="pbody">${facts([['Bought', k ? date(k.bought, 1) : `Today, ${clock(b.done)}`], ...(k ? [['Sessions', `${punches(p, k).used.length} of ${k.total} used`], [punches(p, k).over ? 'Ended' : 'Use before', date(k.ends, 1)]] : lines(b).map(l => [esc(l.name), money(l.price)])), ['Paid', money(k ? k.price : s.total), 1], ['How', k ? 'Card' : s.pays.map(x => x.how).join(', ')], ...(k ? [] : [['Invoice', b.invoice ? esc(b.invoice) : 'No number yet']])])}</div>
      <div class="pfoot">${k ? '' : `<a class="btn main big" href="#checkout/${b.id}">See receipt</a>`}<button class="btn big" data-do="close">Close</button></div></div>`;
    show(true);
  };
  const privateCard = p => {
    const c = p.clinical;
    if (state.role !== 'doctor') return `<section class="card locked"><span class="mark">${icon('lock')}</span><div><h2>Medical notes are private</h2><p>Only the doctor and nurse can open them.</p></div></section>`;
    return `<section class="card notes"><h2>Medical notes</h2>${c ? facts([['Allergies', p.alert && c.allergies !== 'None known' ? `<span class="waits">${esc(c.allergies)}</span>` : esc(c.allergies)], ['Conditions', esc(c.conditions)], ['Medicines', esc(c.medicines)], ['Skin', esc(c.skin)]]) : '<p class="note">No assessment yet.</p>'}
      ${c?.notes.length ? `<ul class="signed">${c.notes.map(([d, by, text]) => `<li><p>${esc(text)}</p><small>Signed by ${esc(by)}, ${d === TODAY ? 'today' : date(d, 1)}</small></li>`).join('')}</ul>` : ''}
      <form id="addnote" class="inset"><label for="cnote">Add a note</label><textarea id="cnote" aria-describedby="cnote-err"></textarea><p class="err" id="cnote-err" role="alert"></p><button class="btn">Sign and save</button></form><p class="note">A signed note stays as it is. Add a new one to correct it.</p></section>`;
  };
  const meta = l => `<ul class="meta">${l.filter(Boolean).map(([ic, t]) => `<li>${icon(ic)}${t}</li>`).join('')}</ul>`;
  const patientPage = p => {
    const age = p.born ? Math.floor((Date.parse(TODAY) - Date.parse(p.born)) / 31557600000) : 0, call = toCall(p), active = p.packs.filter(k => punches(p, k).left), finished = p.packs.filter(k => !punches(p, k).left);
    const all = visitsOf(p), year = p.past.filter(x => x.date.startsWith(TODAY.slice(0, 4))), doneNow = all.filter(x => !x.i && ['done', 'unbilled'].includes(x.v.status)), owes = all.filter(x => x.v.status === 'unbilled'), owed = owes.reduce((a, x) => a + dueOf(x.v), 0);
    const spent = year.filter(x => !x.pack).reduce((a, x) => a + service(x.sid).price, 0) + doneNow.filter(x => x.v.status === 'done' && !x.v.pack).reduce((a, x) => a + x.v.price, 0) + p.packs.filter(k => k.bought.startsWith(TODAY.slice(0, 4))).reduce((a, k) => a + k.price, 0);
    const warn = [p.alert && ['shield-alert', state.role === 'doctor' ? 'Read the medical notes before any treatment.' : 'Ask the nurse or doctor before any treatment.'], !p.signed && ['file-text', 'Privacy notice not signed yet.', '<button class="btn" data-do="sign">Mark as signed</button>'], call && ['phone', call + '.'], owed && !care() && ['receipt-text', `${peso(owed)} to pay.`, `<a class="btn" href="#checkout/${owes[0].v.id}">Take payment</a>`, 1]].filter(Boolean);
    return `<div class="crumb"><a class="btn plain" href="#${backTo()}">${icon('arrow-left')}${placeName(backTo())}</a></div>
      <div class="bar who"><span class="face big">${initials(p.name)}</span><div class="head"><h1 tabindex="-1" id="h1">${esc(p.name)}</h1>${meta([['phone', p.phone], age && ['cake', `${age} years`], ['calendar-days', `Since ${new Date(p.since + '-01').toLocaleDateString('en-GB', { timeZone: 'UTC', month: 'short', year: 'numeric' })}`]])}</div><div class="does">${care() ? '' : `<button class="btn" id="edit" data-do="edit">${icon('pencil')}Edit</button><button class="btn main" data-bookfor="${p.id}">${icon('calendar-plus')}Book appointment</button>`}</div></div>
      ${warn.length ? `<ul class="heads">${warn.map(([ic, text, act = '', bad]) => `<li class="${bad ? 'bad' : ''}">${icon(ic)}<span>${text}</span>${act}</li>`).join('')}</ul>` : ''}
      <div class="grid duo"><div class="stack">${active.map(k => punchCard(p, k)).join('')}${visitCards(p)}</div><div class="stack">${state.role === 'doctor' ? privateCard(p) : ''}
      ${state.role === 'owner' ? `<section class="card"><h2>This year</h2><div class="inset">${facts([['Paid', money(spent), 1], ['Visits', year.length + doneNow.length], ...(owed ? [['Not paid yet', money(owed)]] : [])])}</div></section>` : ''}
      <section class="card"><h2>Details</h2><div class="inset">${facts([['Mobile', p.phone], ['Birthday', p.born ? new Date(p.born).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' }) : 'Not given'], ['Heard about us', esc(p.source || 'Not asked')], ['Privacy notice', p.signed ? 'Signed' : 'Not signed yet']])}</div>${!active.length || finished.length ? `<p class="note">${finished.length ? `Finished: ${finished.map(k => `${esc(k.title)}, ${k.total} of ${k.total} used`).join('. ')}.` : 'No package yet.'}</p>` : ''}${care() ? '' : `<button class="btn soft wide" data-sell="${p.id}">${icon('package')}Sell a package</button>`}</section>
      ${state.role === 'doctor' ? '' : privateCard(p)}</div></div>${practice()}`;
  };

  /* ---------- New patient and editing ---------- */
  let pf = null;
  const twin = (name, phone, skip) => D().people.find(x => x.id !== skip && (digits(phone).length === 11 && digits(x.phone) === digits(phone) || name.trim() && x.name.toLowerCase() === name.trim().toLowerCase()));
  const twinBox = () => { const t = pf && twin(pf.name, pf.phone, pf.id); return t ? `<div class="answer no"><p>${icon('triangle-alert')}<span>${esc(t.name)} is already a patient with ${digits(t.phone) === digits(pf.phone) ? 'this number' : 'this name'}.</span></p><a class="btn" href="#patients/${t.id}">Open that record<span>${t.phone}</span></a></div>` : ''; };
  const drawPerson = focusId => {
    const bad = k => pf.err === k ? ' aria-invalid="true" aria-describedby="pf-err"' : '', err = (k, t) => pf.err === k ? `<p class="err" id="pf-err" role="alert">${t}</p>` : '';
    $('panel').innerHTML = `<form class="panel" id="person" novalidate autocomplete="off">${panelHead(pf.id ? 'Edit details' : 'New patient')}<div class="pbody">
      <div class="field"><label for="pf-name">Full name</label><input type="text" id="pf-name" value="${esc(pf.name)}"${bad('name')}>${err('name', 'Enter the patient’s name.')}</div>
      <div class="field"><label for="pf-phone">Mobile number</label><input type="tel" id="pf-phone" value="${esc(pf.phone)}" placeholder="0917 000 0000"${bad('phone')}>${err('phone', 'Enter a mobile number with 11 digits.')}</div>
      <div id="twin" class="field" aria-live="polite">${twinBox()}</div>
      <div class="field"><label for="pf-born">Birthday <span>(optional)</span></label><input type="date" id="pf-born" value="${pf.born || ''}" max="${TODAY}"></div>
      <div class="field"><label for="pf-source">How did they hear about the clinic? <span>(optional)</span></label><select id="pf-source"><option value="">Not asked</option>${['Friend', 'Facebook', 'Instagram', 'TikTok', 'Walked in'].map(s => `<option${s === pf.source ? ' selected' : ''}>${s}</option>`).join('')}</select></div>
      <label class="tick"><input type="checkbox" id="pf-signed"${pf.signed ? ' checked' : ''}><span>The patient has read and signed the privacy notice</span></label></div>
      <div class="pfoot"><button class="btn main big">${pf.id ? 'Save changes' : 'Add patient'}</button></div></form>`;
    if (focusId) $(focusId).focus();
  };
  const openPerson = p => { pf = { name: '', phone: '', born: '', source: '', signed: false, ...p, err: '' }; drawPerson(); show(true); $('pf-name').focus(); };
  const addPerson = x => { const p = { id: 'p' + D().people.length, born: '', since: TODAY.slice(0, 7), source: '', signed: false, clinical: null, packs: [], past: [], ...x }; const n = digits(p.phone); p.phone = `${n.slice(0, 4)} ${n.slice(4, 7)} ${n.slice(7)}`; D().people.push(p); return p; };
  const savePerson = () => {
    const fail = k => { pf.err = k; drawPerson('pf-' + k); };
    pf.name = pf.name.trim().replace(/\s+/g, ' ');
    if (!pf.name) return fail('name');
    if (digits(pf.phone).length !== 11) return fail('phone');
    if (twin(pf.name, pf.phone, pf.id)) { pf.err = ''; drawPerson(); return $('twin').querySelector('a').focus(); }
    before = JSON.stringify(state);
    const { err, id, forBill, ...x } = pf;
    if (id) {
      const p = person(id), old = p.name, n = digits(x.phone);
      Object.assign(p, x, { phone: `${n.slice(0, 4)} ${n.slice(4, 7)} ${n.slice(7)}` });
      SPAN.forEach(i => dayVisits(i).forEach(v => { if (v.patient === old) { v.patient = p.name; v.phone = p.phone; } }));
      D().tasks.forEach(t => { if (t.patient === old) t.patient = p.name; }); Object.values(D().bills).forEach(b => { if (b.patient === old) b.patient = p.name; });
      return after1(`Saved ${p.name}’s details.`);
    }
    const p = addPerson(x); if (forBill) { D().bills[forBill].patient = p.name; pay.err = ''; return after1(`Added ${p.name}.`); }
    $('panel').close();
    next = () => toast(`Added ${p.name}.`); const was = before; location.hash = 'patients/' + p.id;
    addEventListener('hashchange', () => { before = was; }, { once: true });
  };

  /* ---------- More time on an expired package ---------- */
  let more = null;
  const later = m => { const d = new Date(TODAY); d.setUTCMonth(d.getUTCMonth() + m, 1); const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate(); d.setUTCDate(Math.min(+TODAY.slice(8), last)); return d.toISOString().slice(0, 10); };
  // A visit already booked at full price should use the package once it is valid again
  const switchable = (p, k, ends) => visitsOf(p).filter(({ v, i }) => !v.pack && ['booked', 'unsure', 'here'].includes(v.status) && v.service === service(k.sid).name && dayIso(i) <= ends).slice(0, punches(p, k).open);
  const extend = (pid, kid, ends, why) => {
    const p = person(pid), k = p.packs.find(x => x.id === kid), sw = switchable(p, k, ends);
    k.longer = `Extended, was ${date(k.ends)}`; k.ends = ends;
    sw.forEach(({ v }) => { v.pack = k.id; v.price = 0; v.pay = 'Uses one package session'; });
    return `${p.name}’s package now ends ${date(ends, 1)}`;
  };
  const openMore = (pid, kid) => {
    const p = person(pid), k = p.packs.find(x => x.id === kid), s = punches(p, k), desk = state.role === 'desk', sw = switchable(p, k, later(1));
    more = { pid, kid };
    $('panel').innerHTML = `<form class="panel" id="more" novalidate>${panelHead(desk ? 'Ask for more time' : 'Give more time')}<div class="pbody">${facts([['Patient', esc(p.name)], ['Package', esc(k.title)], ['Not used', plural(s.left, 'session'), 1], ['Ended', date(k.ends, 1)]])}
      ${sw.length ? `<div class="answer no field"><p>${icon('receipt-text')}<span>${sw[0].i ? DATES[sw[0].i].full : 'Today'} at ${clock(sw[0].v.t)} is booked at ${peso(sw[0].v.price)}. With more time, it uses a package session instead.</span></p></div>` : ''}
      <fieldset class="field"><legend>New end date</legend><div class="picks tall">${[1, 2, 3].map(m => `<label><input type="radio" name="months" value="${m}"${m === 1 ? ' checked' : ''}><span>${plural(m, 'month')}<small>${date(later(m), 1)}</small></span></label>`).join('')}</div></fieldset>
      <label for="more-why">Reason</label><textarea id="more-why" aria-describedby="more-err"></textarea><p class="err" id="more-err" role="alert"></p></div><div class="pfoot"><button class="btn main big">${desk ? 'Send to the owner' : 'Give more time'}</button></div></form>`;
    show(true);
  };
  const saveMore = f => {
    const why = $('more-why').value.trim(), ends = later(+f.elements.months.value), p = person(more.pid), k = p.packs.find(x => x.id === more.kid);
    if (!why) { $('more-err').textContent = 'Write a short reason. It is saved in the history.'; $('more-why').setAttribute('aria-invalid', 'true'); return $('more-why').focus(); }
    before = JSON.stringify(state);
    if (state.role === 'desk') { D().tasks.unshift({ id: 'x' + (state.n = (state.n || 0) + 1), kind: 'extend', patient: p.name, pid: p.id, pack: k.id, ends, title: k.title, left: punches(p, k).left, was: k.ends, why, by: by(), t: NOW }); return after1('Sent to the owner. It is now on their Today page.'); }
    const said = extend(p.id, k.id, ends); D().log.unshift({ t: NOW, said, note: why, go: `patients/${p.id}` }); after1(said + '.');
  };
  document.addEventListener('input', e => {
    const { id, value } = e.target;
    if (id === 'q') { state.q = value; $('found').innerHTML = patientRows(); }
    if (pf && /^pf-(name|phone|born)$/.test(id)) { pf[id.slice(3)] = value; if (id !== 'pf-born') $('twin').innerHTML = twinBox(); }
  });
  document.addEventListener('change', e => { if (pf && e.target.id === 'pf-source') pf.source = e.target.value; if (pf && e.target.id === 'pf-signed') pf.signed = e.target.checked; });

  /* ---------- Checkout: one bill for each visit or sale ---------- */
  const HOW = { Cash: 'banknote', GCash: 'smartphone', Card: 'credit-card', 'Bank transfer': 'landmark' };
  const FREE_PCT = 10; // the front desk may give this much without asking
  const r2 = n => Math.round(n * 100) / 100;
  const product = id => PRODUCTS.find(x => x.id === id), plan = id => PACKAGES.find(x => x.id === id);
  const sidOf = v => serviceOf(v)?.id;
  const bill = id => { const v = visit(id); if (v) D().bills[id] ||= { id, visit: id, patient: v.patient, items: [] }; const b = D().bills[id]; return b && (!b.visit || v) ? b : null; };
  const ofVisit = b => b.visit ? visit(b.visit) : null;
  // A discount is either waiting with the owner (still a task) or already decided (kept on the bill)
  const asked = b => D().tasks.find(t => t.kind === 'discount' && (t.bill || t.visit) === b.id);
  const refunding = b => D().tasks.find(t => t.kind === 'refund' && t.bill === b.id);
  const covers = (ref, v) => [plan(ref).sid, plan(ref).also].includes(sidOf(v));
  const newPack = b => { const v = ofVisit(b); return v && !v.pack && b.first !== false ? b.items.find(x => x.kind === 'pack' && covers(x.ref, v)) : null; };
  const lines = b => {
    const v = ofVisit(b), out = [];
    if (v) { const sv = serviceOf(v), k = v.pack && byName(v.patient)?.packs.find(x => x.id === v.pack), first = newPack(b); out.push({ name: v.service, sub: k ? `One session of the ${k.title}` : first ? 'First session of the new package' : `${staff(v.who).short}, ${dayOf(v.id) ? `${DATES[dayOf(v.id)].wd} ${DATES[dayOf(v.id)].n}, ` : ''}${clock(v.t)}`, price: v.pack || first ? 0 : v.full || v.price, icon: k || first ? 'package' : 'sparkles', free: !!(k || first), ...(sv?.per ? { count: v.n || 1, qty: v.n || 1, per: sv } : {}) }); }
    b.items.forEach((x, i) => { const d = x.kind === 'pack' ? plan(x.ref) : x.kind === 'product' ? product(x.ref) : x; out.push({ i, kind: x.kind, qty: x.qty || 1, name: d.name, sub: x.kind === 'pack' ? `${plural(d.total, 'session')}, ${d.months} months${d.gift ? `, ${d.gift.total} free LED sessions` : ''}` : x.kind === 'product' ? `${peso(d.price)} each` : 'Package', price: d.price * (x.qty || 1), icon: x.kind === 'product' ? 'shopping-bag' : 'package' }); });
    return out;
  };
  const sums = b => {
    const sub = r2(lines(b).reduce((a, l) => a + l.price, 0)), o = b.off, cutBy = o?.state === 'ok' ? cutOn(o, sub) : 0, total = r2(sub - cutBy);
    const pays = D().payments.filter(p => p.bill === b.id), paid = r2(sum(pays));
    return { sub, cutBy, total, pays, paid, due: b.done ? 0 : Math.max(0, r2(total - paid)), over: b.done ? 0 : Math.max(0, r2(paid - total)) };
  };
  const dueOf = v => sums(bill(v.id)).due;
  const partPaid = v => v.status === 'unbilled' && sums(bill(v.id)).paid > 0;
  // While the owner thinks about a discount, the desk can already take the lower price. The rest waits.
  const want = b => { const { due, sub } = sums(b), ask = asked(b); return ask ? Math.max(0, r2(due - cutOn(ask, sub))) : due; };
  const held = b => !!b && !b.done && !!asked(b) && sums(b).due > 0 && !want(b);
  const drafts = () => Object.values(D().bills).filter(b => !b.visit && !b.done && (b.items.length || sums(b).paid));
  const toPay = () => [...D().visits.filter(v => v.status === 'unbilled').sort((a, b) => a.t - b.t).map(v => bill(v.id)), ...drafts()];
  const what = b => lines(b).map(l => l.name).join(', ') || 'New sale';
  const whoPays = b => b.patient || 'No name';
  const face = (n, big) => `<span class="face ${big || ''}">${n ? initials(n) : icon('shopping-bag')}</span>`;

  /* ---------- Checkout: who is paying ---------- */
  const billRow = (b, tag) => { const s = sums(b), v = ofVisit(b), ask = asked(b), nudge = !owner() && D().tasks.some(t => t.asked && t.visit === b.id); return `<li><a class="line person" href="#checkout/${b.id}">${face(b.patient)}<span class="what"><strong>${esc(whoPays(b))}</strong><small>${esc(what(b))}</small></span>${nudge ? '<span class="tag warn">The owner is asking</span>' : held(b) ? '<span class="tag warn">Owner to decide</span>' : ask ? `<span class="tag warn">${owner() ? `Approve ${offAmt(ask)} off?` : `Asked for ${offAmt(ask)} off`}</span>` : s.paid && s.due ? '<span class="tag warn">Part paid</span>' : tag && v ? `<span class="tag ${look(v)[1]}">${look(v)[0]}</span>` : ''}<span class="amt">${s.due ? money(s.due) : s.paid ? 'Paid ahead' : lines(b).some(l => l.free) ? 'Package' : money(0)}</span>${icon('chevron-right')}</a></li>`; };
  const checkout = () => {
    const now = toPay().filter(want), fix = Object.values(D().bills).filter(b => held(b) || sums(b).pays.some(lost)), soon = D().visits.filter(v => ['now', 'here'].includes(v.status) && !bill(v.id).done && !held(bill(v.id))).sort((a, b) => a.t - b.t).map(v => bill(v.id)), paidList = Object.values(D().bills).filter(b => b.done && !fix.includes(b)).sort((a, b) => b.done - a.done);
    return `<div class="bar"><div class="head"><h1 tabindex="-1" id="h1">Checkout</h1></div><div class="does"><button class="btn main" id="sale" data-do="sale">${icon('plus')}New sale</button></div></div>
      <div class="grid even"><div class="stack">${fix.length ? `<section class="card"><h2>To sort out</h2><ul class="lines">${fix.map(b => `<li><a class="line person" href="#checkout/${b.id}">${face(b.patient)}<span class="what"><strong>${esc(whoPays(b))}</strong><small>${held(b) ? `${sums(b).paid ? `Paid ${peso(sums(b).paid)}. ` : ''}The ${offAmt(asked(b))} discount needs the owner’s OK` : `${sums(b).pays.find(lost).how} payment never arrived`}</small></span>${held(b) ? '<span class="tag warn">Owner to decide</span>' : '<span class="tag bad">Not found</span>'}<span class="amt">${money(held(b) ? sums(b).due : sums(b).pays.find(lost).amount)}</span>${icon('chevron-right')}</a></li>`).join('')}</ul></section>` : ''}<section class="card"><h2>Ready to pay ${count(now.length)}</h2>${now.length ? `<ul class="lines">${now.map(b => billRow(b)).join('')}</ul>` : `<div class="clear"><span class="mark">${icon('check')}</span><div><h3>Everyone has paid</h3><p>Patients appear here when their treatment is finished.</p></div></div>`}</section>
      ${soon.length ? `<section class="card"><h2>Still in the clinic</h2><ul class="lines">${soon.map(b => billRow(b, 1)).join('')}</ul></section>` : ''}</div>
      <section class="card"><h2>Paid today ${paidList.length ? `<span class="num">${paidList.length}</span>` : ''}</h2>${paidList.length ? `<ul class="lines">${paidList.map(b => { const s = sums(b), back = s.pays.some(p => p.amount < 0); return `<li><a class="line person" href="#checkout/${b.id}">${face(b.patient)}<span class="what"><strong>${esc(whoPays(b))}</strong><small>${esc(what(b))}</small></span>${s.pays.some(p => p.unchecked) ? '<span class="tag warn">Not checked</span>' : back ? '<span class="tag">Refunded</span>' : !b.invoice && s.total ? '<span class="tag warn">No invoice</span>' : ''}<span class="ways-used">${[...new Set(s.pays.map(p => p.how))].map(h => `<span title="${h}">${icon(HOW[h])}<span class="sr">${h}</span></span>`).join('')}</span><span class="amt">${s.pays.length ? money(s.paid) : 'Package'}</span></a></li>`; }).join('')}</ul>` : '<p class="note">No payments yet today.</p>'}</section></div>${practice()}`;
  };

  /* ---------- Checkout: one bill ---------- */
  let pay = { how: 'Cash', got: null, ref: '', seen: false, err: '' };
  const amount = s => { const n = parseFloat(String(s).replace(/[^\d.]/g, '')); return isNaN(n) ? 0 : r2(n); };
  const plain = n => n.toLocaleString('en-PH', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
  const proof = h => h === 'GCash' || h === 'Bank transfer';
  // Notes a patient is likely to hand over
  const notes = due => [...new Set([due, ...[500, 1000, 5000].map(k => Math.ceil(due / k) * k)])].sort((a, b) => a - b).slice(0, 3);
  const payView = b => {
    const due = want(b), got = pay.got === null ? due : amount(pay.got), rest = r2(due - got);
    return { got, box: pay.how === 'Cash' && rest < 0 ? `<span>Change</span><b>${money(-rest)}</b>` : rest > 0 && got ? `<span>Left to pay after this</span><b>${money(rest)}</b>` : '', go: got ? `Take ${peso(Math.min(got, pay.how === 'Cash' ? due : got))}` : 'Take payment' };
  };
  const payForm = b => {
    const due = want(b), v = payView(b), val = pay.got === null ? plain(due) : pay.got, cash = pay.how === 'Cash', bad = k => pay.err[0] === k ? ' aria-invalid="true" aria-describedby="pay-err"' : '', err = k => pay.err[0] === k ? `<p class="err" id="pay-err" role="alert">${pay.err[1]}</p>` : '';
    return `<form id="pay" novalidate autocomplete="off"><fieldset class="field"><legend class="sr">How are they paying?</legend><div class="ways">${Object.entries(HOW).map(([h, ic]) => `<label><input type="radio" name="how" id="how-${ic}" value="${h}"${h === pay.how ? ' checked' : ''}><span>${icon(ic)}${h}</span></label>`).join('')}</div></fieldset>
      <div class="field"><label for="pay-got">${cash ? 'Cash received' : 'Amount'}</label><div class="pesos"><span aria-hidden="true">₱</span><input type="text" inputmode="decimal" id="pay-got" value="${esc(val)}"${bad('got')}></div>${err('got')}${cash ? `<div class="mini quick">${notes(due).map((n, i) => `<button type="button" class="btn" data-got="${n}" aria-pressed="${n === v.got}">${i || n !== due ? `₱${plain(n)}` : 'Exact'}</button>`).join('')}</div>` : ''}</div>
      ${proof(pay.how) ? `<div class="field"><label for="pay-ref">Last 4 digits of the reference</label><input type="text" inputmode="numeric" maxlength="4" id="pay-ref" value="${esc(pay.ref)}"${bad('ref')}>${err('ref')}</div><label class="tick field"><input type="checkbox" id="pay-seen"${pay.seen ? ' checked' : ''}><span>I can see the money in the clinic’s ${pay.how === 'GCash' ? 'GCash' : 'bank account'}</span></label><p class="hintline" id="pay-ask"${pay.seen ? ' hidden' : ''}>${icon('clock')}Not visible yet? ${owner() ? 'It goes on your Today list to check later.' : 'The owner will be asked to check it.'}</p>` : pay.how === 'Card' ? `<p class="hintline">${icon('credit-card')}Charge the card terminal first, then record it here.</p>` : ''}
      <div class="change" id="change" aria-live="polite">${v.box}</div>${err('who')}<button class="btn main big" id="pay-go">${v.go}</button></form>`;
  };
  const lost = p => D().tasks.some(t => t.payment === p.id && t.missing);
  const splitBar = s => `<div class="split" aria-hidden="true">${s.pays.filter(p => p.amount > 0).map(p => `<span class="m${Object.keys(HOW).indexOf(p.how) + 1}" style="flex:${p.amount}"></span>`).join('')}${s.due ? `<span class="rest" style="flex:${s.due}"></span>` : ''}</div>`;
  const payRows = (s, b) => s.pays.map(p => `<li>${icon(p.amount < 0 ? 'undo-2' : HOW[p.how])}<span>${p.amount < 0 ? `Refund, ${p.how === 'Cash' ? 'cash' : p.how}` : p.how}<small>${clock(p.t || b.done || NOW)}, ${esc(p.by || 'Front desk')}${p.ref ? `<br>Ending in ${esc(p.ref)}` : ''}</small></span>${lost(p) ? '<span class="tag bad">Not found</span>' : p.unchecked ? owner() && !shutDay() && D().tasks.some(t => t.payment === p.id) ? `<button type="button" class="btn small" data-task="${D().tasks.find(t => t.payment === p.id).id}">Check it</button>` : '<span class="tag warn">Not checked</span>' : ''}<b>${money(p.amount)}</b></li>`).join('');
  const tillCard = b => {
    const s = sums(b), ask = asked(b), some = lines(b).length;
    if (b.done) {
      const back = refunding(b), gave = s.pays.find(p => p.t === b.done && p.got > p.amount), left = s.paid;
      return `<section class="card till done"><span class="big-check">${icon('check')}</span><p class="lab">${s.pays.length ? 'Paid' : 'Nothing to pay'}</p>${s.pays.length ? `<p class="due">${money(s.total)}</p>` : ''}
        ${gave && b.just ? `<div class="change"><span>Give change</span><b>${money(gave.got - gave.amount)}</b></div>` : ''}${s.pays.length ? `<ul class="got">${payRows(s, b)}</ul>` : ''}${s.pays.filter(lost).map(p => lostBox(p)).join('')}
        ${s.total ? `<form id="invoice" novalidate autocomplete="off"><label for="inv">Official invoice number</label><div class="join"><input type="text" id="inv" value="${esc(b.invoice || '')}" placeholder="From the invoice booklet" aria-describedby="inv-err"><button class="btn">Save</button></div><p class="err" id="inv-err" role="alert"></p></form>` : ''}
        ${b.just ? `<a class="btn main big" href="#${backTo()}">Back to ${placeName(backTo())}</a>` : ''}${b.patient && byName(b.patient) ? `<button class="btn big" data-bookfor="${byName(b.patient).id}">${icon('calendar-plus')}Book next appointment</button>` : ''}
        ${back ? owner() ? `<button class="btn big" data-task="${back.id}">Answer the refund request, ${peso(back.amount)}</button>` : `<p class="wait">${icon('clock')}Asked the owner for a refund of ${peso(back.amount)}</p>` : left > 0 && !shutDay() ? '<button class="btn plain big" id="refund" data-do="refund">Refund</button>' : ''}</section>`;
    }
    const extras = s.cutBy || s.paid, less = ask ? cutOn(ask, s.sub) : 0, back1 = `<a class="btn main big" href="#${backTo()}">Back to ${placeName(backTo())}</a>`;
    const askBox = !ask || shutDay() ? '' : owner() ? `<div class="answer ask"><p>${icon('tag')}<span>${esc(ask.by)} asks for ${offAmt(ask)} off. “${esc(ask.why)}”</span></p><div class="ifyes"><span>${peso(s.sub)} becomes</span><b>${money(s.sub - less)}</b></div><div class="mini"><button type="button" class="btn" data-okoff="${ask.id}">Approve</button><button type="button" class="btn" data-task="${ask.id}">Decline</button></div></div>`
      : `<div class="answer ask"><p>${icon('tag')}<span>${held(b) ? `The patient can go. ${peso(less)} waits for the owner’s answer, and this bill finishes by itself when they say yes.` : `Asked the owner for ${offAmt(ask)} off. No need to wait: take ${peso(want(b))} now. If they say no, ${peso(less)} is left to pay.`}</span></p><button type="button" class="btn" data-do="fullprice">Take the full price instead</button></div>`;
    return `<section class="card till"><p class="lab">${!some ? 'Nothing on the bill yet' : held(b) ? s.paid ? 'Paid' : 'To pay now' : s.paid && !s.due ? 'Paid ahead' : s.paid ? 'Left to pay' : 'To pay'}</p>${some ? `<p class="due" id="due">${money(held(b) || s.paid && !s.due ? s.paid : want(b))}</p>` : ''}
      ${s.paid ? splitBar(s) : ''}${extras ? `<ul class="got">${s.cutBy ? `<li>${icon('tag')}<span>${b.off.pesos ? 'Discount' : `${offAmt(b.off)} discount`}</span><b>${money(-s.cutBy)}</b></li>` : ''}${payRows(s, b)}</ul>` : ''}${s.pays.filter(lost).map(p => lostBox(p)).join('')}${s.over ? `<p class="wait">${icon('undo-2')}${peso(s.over)} was paid too much. Ask for a refund after finishing.</p>` : ''}
      ${!some ? `<p class="hintline">${icon('plus')}Add a product or package first.</p>` : shutDay() ? `<p class="wait">${icon('lock')}Today is closed, so no more payments can be added to it.</p>` : held(b) ? askBox + back1 : s.due ? askBox + payForm(b) : `<button class="btn main big" data-do="settle">Finish</button>`}</section>`;
  };
  const billPage = b => {
    const v = ofVisit(b), p = byName(b.patient), ls = lines(b), s = sums(b), ask = asked(b), o = ask ? { ...ask, state: 'asked' } : b.off, k = v && !v.pack && !newPack(b) && !b.done && packFor(v.patient, sidOf(v), 0), mayFirst = v && !v.pack && !b.done && b.items.find(x => x.kind === 'pack' && covers(x.ref, v));
    const sv = v && serviceOf(v), sized = sv?.from && !b.done && !s.paid && !v.pack;
    const item = l => l.per && !b.done && !s.paid ? `<li><span class="mark">${icon(l.icon)}</span><span class="what"><strong>${esc(l.name)}</strong><small>₱${plain(l.per.price)} per ${l.per.per}</small></span><span class="step"><button class="icon" id="less-v" data-count="${l.count - 1}" aria-label="One less"${l.count < 2 ? ' disabled' : ''}>${icon('minus')}</button><b>${l.count}</b><button class="icon" id="more-v" data-count="${l.count + 1}" aria-label="One more">${icon('plus')}</button></span><span class="amt">${money(l.price)}</span></li>` : `<li><span class="mark">${icon(l.icon)}</span><span class="what"><strong>${esc(l.name)}</strong><small>${esc(l.sub)}</small></span>${l.i !== undefined && !b.done ? `<span class="step">${l.kind === 'product' ? `<button class="icon" id="less-${l.i}" data-qty="${l.i} -1" aria-label="${l.qty > 1 ? 'One less' : 'Remove'} ${esc(l.name)}">${icon(l.qty > 1 ? 'minus' : 'trash-2')}</button><b>${l.qty}</b><button class="icon" id="more-${l.i}" data-qty="${l.i} 1" aria-label="One more ${esc(l.name)}">${icon('plus')}</button>` : `<button class="icon" data-qty="${l.i} -1" aria-label="Remove ${esc(l.name)}">${icon('trash-2')}</button>`}</span>` : l.qty > 1 ? `<span class="tag">× ${l.qty}</span>` : ''}<span class="amt">${l.free ? '<span class="tag ok">Package</span>' : money(l.price)}</span></li>`;
    return `<div class="crumb"><a class="btn plain" href="#${backTo()}">${icon('arrow-left')}${placeName(backTo())}</a>${!b.visit && !b.done && !s.paid && ls.length ? `<button class="btn plain" data-do="discard">${icon('trash-2')}Discard sale</button>` : ''}</div>
      ${b.patient ? `<div class="bar who">${face(b.patient, 'big')}<div class="head"><h1 tabindex="-1" id="h1">${esc(b.patient)}</h1>${meta([p && ['phone', p.phone], v && !b.done && ['calendar-days', `${dayOf(v.id) ? DATES[dayOf(v.id)].full : 'Today'}, ${clock(v.t)}`], b.done && ['clock', `Paid ${clock(b.done)}`], b.invoice && ['receipt-text', `Invoice ${esc(b.invoice)}`]])}</div><div class="does">${v ? `<button class="btn" id="appt" data-visit="${v.id}">Appointment</button>` : ''}${p ? `<a class="btn" href="#patients/${p.id}">Patient page</a>` : ''}</div></div>`
      : `<div class="bar"><div class="head"><h1 tabindex="-1" id="h1">${b.done ? 'Sale' : 'New sale'}</h1></div></div>${b.done ? '' : `<div class="payer"><label for="payer">Patient <span>(needed for packages)</span></label><div class="search">${icon('search')}<input type="text" id="payer" value="${esc(b.find || '')}" placeholder="Name or mobile number"></div><div id="payer-found">${payerFound(b)}</div></div>`}`}
      <div class="grid duo"><section class="card bill"><h2>Bill</h2><ul class="items">${ls.map(item).join('') || '<li class="none">Nothing on the bill yet.</li>'}
      ${o ? `<li class="off ${o.state}"><span class="mark">${icon('tag')}</span><span class="what"><strong>${offAmt(o, s.sub)} discount</strong><small>${esc(o.why)}</small></span>${o.state === 'asked' ? `<span class="tag warn">${owner() ? 'Needs your OK' : 'Asked the owner'}</span>` : o.state === 'no' ? '<span class="tag bad">Declined</span>' : ''}${o.state === 'asked' || b.done || s.paid ? '' : `<button class="icon" data-do="nodiscount" aria-label="Remove discount">${icon('x')}</button>`}<span class="amt">${o.state === 'ok' ? money(-s.cutBy) : ''}</span></li>` : ''}</ul>
      ${sized ? `<form class="sized" id="sized" novalidate><label for="size-n">Price for this size</label><span class="pesos"><span aria-hidden="true">₱</span><input type="text" inputmode="decimal" id="size-n" value="${plain(v.price)}" aria-describedby="size-err"></span><button class="btn">Save</button><p class="err" id="size-err" role="alert"></p></form>` : ''}
      ${k ? `<div class="offer">${dots(punches(p, k).used.length, k.total)}<span><b>${esc(k.title)}</b><small>${punches(p, k).open} left</small></span><button class="btn" data-usepack="${k.id}">Use one session</button></div>` : v?.pack && !b.done ? '<button class="btn plain" data-usepack="">Pay for this visit instead</button>' : ''}
      ${mayFirst ? `<label class="tick inset"><input type="checkbox" id="first"${b.first === false ? '' : ' checked'}><span>Use the first session for today’s ${esc(kind(v))}</span></label>` : ''}
      ${b.done ? '' : `<div class="adders"><button class="btn" id="add-product" data-add="product">${icon('shopping-bag')}Add product</button><button class="btn" id="add-pack" data-add="pack">${icon('package')}Sell package</button>${ls.length && !o && s.sub && !s.paid ? `<button class="btn" id="add-off" data-do="discount">${icon('tag')}Discount</button>` : ''}</div>`}</section>${tillCard(b)}</div>${practice()}`;
  };
  const placeName = h => { const [a, id] = h.split('/'); return a === 'patients' && person(id) ? esc(person(id).name) : a === 'checkout' && id ? 'Bill' : h === 'patients' ? 'All patients' : (PAGES.find(p => p[0] === a) || PAGES[4])[1]; };
  const cur = () => page()[0] === 'checkout' ? bill(pid()) : null;
  const payerFound = b => { const q = (b.find || '').trim(); if (q.length < 2) return ''; const l = seek(q).slice(0, 3); return `<div class="found">${l.length ? `<ul>${l.map(p => `<li><button type="button" data-payer="${p.id}"><b>${esc(p.name)}</b><small>${p.phone}</small></button></li>`).join('')}</ul>` : '<button type="button" data-do="newpayer"><b>Add as a new patient</b></button>'}</div>`; };

  // Packages: the ones for today's treatment first, then the year-end offers or one group of the menu
  const packRow = s => `<li class="packs1"><b>${s.name}</b><div>${PACKAGES.filter(x => x.sid === s.id && !x.offer).map(x => `<button type="button" data-put="pack ${x.id}"><span>${x.total} sessions<small>Saves ₱${plain(s.price * x.total - x.price)}</small></span><b>₱${plain(x.price)}</b></button>`).join('')}</div></li>`;
  const offerRow = x => `<li><button class="line" data-put="pack ${x.id}"><span class="mark">${icon('sparkles')}</span><span class="what"><strong>${x.item}</strong><small>${plural(x.total, 'session')}${x.also ? ' each' : ''}, and ${x.gift.total} free LED</small></span><span class="amt">₱${plain(x.price)}</span></button></li>`;
  const drawAdd = cat => {
    const b = cur(), v = ofVisit(b), mine = v && serviceOf(v), sold = SERVICES.filter(s => s.s5), groups = ['Year-end offers', ...new Set(sold.map(s => s.cat))];
    const fits = mine ? PACKAGES.filter(x => x.offer && covers(x.id, v)) : [];
    $('panel').innerHTML = `<div class="panel">${panelHead('Sell a package')}<div class="pbody">${mine?.s5 || fits.length ? `<h3>For today’s treatment</h3><ul class="lines shop">${mine.s5 ? packRow(mine) : ''}${fits.map(offerRow).join('')}</ul><h3>All packages</h3>` : ''}<div class="cats" role="group" aria-label="Show">${groups.map(g => `<button type="button" id="sg-${groups.indexOf(g)}" data-shop="${g}" aria-pressed="${g === cat}">${g}</button>`).join('')}</div>
      <ul class="lines shop">${cat === groups[0] ? PACKAGES.filter(x => x.offer).map(offerRow).join('') : sold.filter(s => s.cat === cat).map(packRow).join('')}</ul></div></div>`;
  };
  document.addEventListener('click', e => { const x = e.target.closest?.('[data-shop]'); if (x) { const id = x.id, y = $('panel').scrollTop; drawAdd(x.dataset.shop); $('panel').scrollTop = y; $(id).focus({ preventScroll: true }); } });
  const openAdd = kindOf => {
    if (kindOf === 'pack') drawAdd('Year-end offers');
    else $('panel').innerHTML = `<div class="panel">${panelHead('Add a product')}<div class="pbody"><ul class="lines shop">${PRODUCTS.map(x => `<li><button class="line" data-put="product ${x.id}"><span class="mark">${icon('shopping-bag')}</span><span class="what"><strong>${esc(x.name)}</strong></span><span class="amt">${money(x.price)}</span></button></li>`).join('')}</ul></div></div>`;
    show(true);
  };
  const putItem = (kindOf, ref) => {
    const b = cur(); before = JSON.stringify(state);
    const same = kindOf === 'product' && b.items.find(x => x.kind === 'product' && x.ref === ref);
    if (same) same.qty++; else b.items.push({ kind: kindOf, ref, qty: 1 });
    pay.got = null; pay.err = ''; after1(`Added ${(kindOf === 'pack' ? plan(ref) : product(ref)).name}.`);
  };

  /* ---------- Discounts ---------- */
  let off = null;
  // Type a percentage or pesos, or tap a common one. What decides is the money taken off, so both ways have the same limit.
  const offTyped = () => { const { sub } = sums(cur()), n = off.n, pct = off.way === 'pct' ? n : n / sub * 100, over = pct > 100; return { sub, n, over, pct, less: over ? 0 : r2(sub * pct / 100), free: r2(sub * FREE_PCT / 100) }; };
  const offQuick = () => off.way === 'pct' ? [5, 10, 15, 20] : [100, 200, 500, 1000].filter(n => n < sums(cur()).sub);
  const offView = () => {
    const { sub, n, over, pct, less, free } = offTyped(), big = !owner() && less > free, x = { price: sub, pct, pesos: off.way === 'pct' ? 0 : n };
    $('off-new').innerHTML = less ? `<span>New total<small>${off.way === 'pct' ? peso(less) : `${pct < 1 ? 'Under 1' : Math.round(pct)}%`} off</small></span><b>${money(r2(sub - less))}</b>` : '';
    $('off-n-err').textContent = over ? off.way === 'pct' ? '100% is the most.' : `The bill is only ${peso(sub)}.` : ''; if (over) $('off-n').setAttribute('aria-invalid', 'true'); else $('off-n').removeAttribute('aria-invalid');
    $('off-new').classList.toggle('off', big);
    if (!owner()) { $('off-ask').classList.toggle('toowner', big); $('off-ask').innerHTML = `${icon(big ? 'tag' : 'check')}<span>${big ? 'The owner has to agree. You can take the lower price meanwhile.' : `You can give up to ${FREE_PCT}% yourself, ${peso(free)} on this bill.`}</span>`; }
    $('off-go').textContent = big ? 'Ask the owner' : less ? `Give ${offAmt(x)} off` : 'Give discount';
    document.querySelectorAll('#off [data-off]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.off === n)); return { x, big, less, over };
  };
  const offWay = () => { const p = off.way === 'pct'; document.querySelectorAll('#off [data-offin]').forEach(b => b.setAttribute('aria-pressed', b.dataset.offin === off.way)); $('off-unit').textContent = p ? '%' : '₱'; $('off-box').classList.toggle('after', p); $('off-quick').innerHTML = offQuick().map(n => `<button type="button" class="btn" data-off="${n}" aria-pressed="false">${p ? `${n}%` : `₱${plain(n)}`}</button>`).join(''); offView(); };
  const openOff = () => {
    off = { way: 'pct', n: 0 };
    $('panel').innerHTML = `<form class="panel" id="off" novalidate autocomplete="off">${panelHead('Give a discount')}<div class="pbody"><div class="field" id="off-much"><div class="howmuch"><label for="off-n">How much</label><div class="seg" role="group" aria-label="Type it as"><button type="button" data-offin="pct">Percent</button><button type="button" data-offin="pesos">Pesos</button></div></div>
      <div class="pesos" id="off-box"><span aria-hidden="true" id="off-unit"></span><input type="text" inputmode="decimal" id="off-n" aria-describedby="off-n-err"></div><p class="err" id="off-n-err" role="alert"></p><div class="mini quick" id="off-quick"></div></div>
      <div class="change field" id="off-new" aria-live="polite"></div>${owner() ? '' : '<p class="hintline field" id="off-ask" aria-live="polite"></p>'}
      <label for="off-why">Reason</label><textarea id="off-why" aria-describedby="off-err"></textarea><p class="err" id="off-err" role="alert"></p></div><div class="pfoot"><button class="btn main big" id="off-go"></button></div></form>`;
    offWay(); show(true);
  };
  document.addEventListener('input', e => {
    if (e.target.id !== 'off-n') return; const s = e.target.value, to = s.includes('%') ? 'pct' : /₱|php/i.test(s) ? 'pesos' : off.way; // "15%" or "₱200" typed in full also works
    off.n = amount(s); if (to !== off.way) { off.way = to; e.target.value = s.replace(/[^\d.,]/g, ''); offWay(); } else offView();
  });
  document.addEventListener('click', e => {
    const q = e.target.closest?.('[data-off]'), w = e.target.closest?.('[data-offin]');
    if (q) { off.n = +q.dataset.off; $('off-n').value = plain(off.n); offView(); }
    if (w && w.dataset.offin !== off.way) { off.way = w.dataset.offin; offWay(); $('off-n').focus(); }
  });
  const saveOff = () => {
    const b = cur(), why = $('off-why').value.trim(), { x, big, less, over } = offView();
    if (!less || over) { if (!over) $('off-n-err').textContent = 'Type how much, or tap one below.'; $('off-n').setAttribute('aria-invalid', 'true'); return $('off-n').focus(); }
    if (!why) { $('off-err').textContent = 'Write a short reason. It is saved with the bill.'; $('off-why').setAttribute('aria-invalid', 'true'); return $('off-why').focus(); }
    before = JSON.stringify(state); pay.got = null;
    if (!big) { b.off = { pct: x.pct, pesos: x.pesos, base: x.price, why, state: 'ok' }; return after1(`${offAmt(x)} discount added.`); }
    D().tasks.unshift({ id: 'x' + (state.n = (state.n || 0) + 1), kind: 'discount', bill: b.id, visit: b.visit, patient: whoPays(b), service: what(b), ...x, why, by: by(), t: NOW, waiting: true });
    after1('Sent to the owner. It is now on their Today page.');
  };

  /* ---------- Taking the money ---------- */
  const byWay = s => { const l = [...new Set(s.pays.filter(p => p.amount > 0).map(p => p.how === 'Cash' ? 'in cash' : `by ${p.how === 'GCash' ? 'GCash' : p.how.toLowerCase()}`))]; return l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l.at(-1)}` : l[0]; };
  const needsName = b => b.items.some(x => x.kind === 'pack') && !b.patient;
  const finishBill = b => {
    const v = ofVisit(b), p = byName(b.patient), first = newPack(b), s = sums(b);
    if (!b.given) b.items.filter(x => x.kind === 'pack').forEach(x => {
      // One card for each treatment in it. The price is on the first card only, so nothing is counted twice.
      const d = plan(x.ref), cards = [{ title: d.also ? `${service(d.sid).name} year-end offer` : d.name, sid: d.sid, total: d.total, price: d.price }];
      if (d.also) cards.push({ title: `${service(d.also).name} year-end offer`, sid: d.also, total: d.total, price: 0 });
      if (d.gift) cards.push({ title: service(d.gift.sid).name, ...d.gift, price: 0 });
      cards.forEach(c => { const id = `${p.id}k${p.packs.length}`; p.packs.push({ id, ...c, bought: TODAY, ends: later(d.months) }); if (x === first && c.sid === sidOf(v)) { v.full = v.full || v.price; v.pack = id; v.price = 0; } });
    });
    b.given = true;
    if (v) {
      if (b.off?.state === 'ok' && !v.pack) { v.full = v.full || v.price; v.price = r2(v.full - v.full * b.off.pct / 100); }
      if (v.status === 'unbilled') v.status = 'done';
      v.pay = v.pack ? 'Used one package session' : s.pays.length ? `Paid ${byWay(s)}` : 'No charge';
      D().tasks = D().tasks.filter(t => !(t.kind === 'unbilled' && t.visit === b.visit));
    }
    Object.values(D().bills).forEach(x => { x.just = false; });
    b.done = NOW; b.just = true;
  };
  const takePay = () => {
    const b = cur(), due = want(b), got = payView(b).got, fail = (k, text) => { pay.err = [k, text]; draw(k === 'who' ? 'payer' : 'pay-' + k); };
    const size = $('size-n'); if (size && r2(+size.value.replace(/[₱,\s]/g, '')) !== ofVisit(b).price) return size.form.requestSubmit(); // a price was typed but not saved yet
    if (needsName(b)) return fail('who', 'Choose the patient first, so the package goes on their card.');
    if (!got) return fail('got', 'Enter the amount.');
    if (pay.how !== 'Cash' && got > due) return fail('got', `Only ${peso(due)} is left to pay.`);
    if (proof(pay.how) && !/^\d{4}$/.test(pay.ref)) return fail('ref', 'Enter the last 4 digits, so the payment can be found later.');
    before = JSON.stringify(state);
    const p = { id: 'q' + (state.n = (state.n || 0) + 1), bill: b.id, how: pay.how, amount: Math.min(got, due), t: NOW, by: by() };
    if (pay.how === 'Cash') D().close.counted = null; unsend();
    if (pay.how === 'Cash' && got > due) p.got = got;
    if (proof(pay.how)) { p.ref = pay.ref; if (!pay.seen) { p.unchecked = true; D().tasks.push({ id: 'x' + p.id, kind: 'gcash', how: pay.how, patient: whoPays(b), payment: p.id, what: what(b), amount: p.amount, ref: `ending in ${pay.ref}`, t: NOW }); } }
    D().payments.push(p);
    pay = { how: 'Cash', got: null, ref: '', seen: false, err: '' };
    const s = sums(b); if (!s.due) finishBill(b);
    after1(held(b) ? `Took ${peso(p.amount)}. The owner decides about the last ${peso(s.due)}.` : s.due ? `Took ${peso(p.amount)}. ${peso(want(b))} left to pay.` : `${b.patient || 'Sale'}: paid.`);
  };
  const goneMoney = id => {
    const d = D(), p = d.payments.find(x => x.id === id), b = bill(p.bill), v = ofVisit(b); before = JSON.stringify(state); unsend();
    d.payments = d.payments.filter(x => x !== p); d.tasks = d.tasks.filter(t => t.payment !== id); d.close.ok[p.how] = false; b.done = 0; b.just = false; if (v?.status === 'done') v.status = 'unbilled';
    const said = `Removed ${p.how} ${peso(p.amount)} from ${whoPays(b)}, it never arrived`; d.log.unshift({ t: NOW, said, note: '', go: `checkout/${b.id}` });
    const was = before, tell = () => { toast(`${peso(p.amount)} is to pay again.`); before = was; };
    $('panel').close(); if (cur()?.id === b.id) { draw(); tell(); } else { next = tell; location.hash = `checkout/${b.id}`; }
  };
  const settleFree = () => { const b = cur(); if (needsName(b)) { pay.err = ['who', '']; return draw('payer'); } before = JSON.stringify(state); finishBill(b); after1('Finished.'); };
  // The menu price of these is only where it starts: the size, or the number of pieces, decides
  const priceVisit = (n, more) => { const b = cur(), v = ofVisit(b), task = D().tasks.find(t => t.kind === 'unbilled' && t.visit === v.id); before = JSON.stringify(state); pay.got = null; Object.assign(v, more, { price: n }, v.full ? { full: n } : {}); if (task) task.price = n; };
  document.addEventListener('click', e => { const x = e.target.closest?.('[data-count]'); if (x && !x.disabled) { const n = Math.max(1, Math.min(99, +x.dataset.count)); priceVisit(r2(serviceOf(ofVisit(cur())).price * n), { n }); draw(x.id); } });
  document.addEventListener('submit', e => {
    if (e.target.id !== 'sized') return; e.preventDefault();
    const n = r2(+$('size-n').value.replace(/[₱,\s]/g, '')), min = serviceOf(ofVisit(cur())).price, bad = !(n > 0) ? 'Type the price.' : n < min ? `The menu starts at ₱${plain(min)}. To go lower, use Discount.` : n > 1e6 ? 'That is more than ₱1,000,000. Check the number.' : '';
    if (bad) { $('size-err').textContent = bad; $('size-n').setAttribute('aria-invalid', 'true'); return $('size-n').focus(); }
    priceVisit(n); draw('size-n'); toast(`The price is now ${peso(n)}.`);
  });
  const usePack = id => { const b = cur(), v = ofVisit(b); before = JSON.stringify(state); pay.got = null; if (id) { v.full = v.full || v.price; v.pack = id; v.price = 0; } else { v.pack = ''; v.full = 0; v.price = service(sidOf(v)).price * (v.n || 1); } draw('h1'); toast(id ? 'Using one package session.' : 'Back to the normal price.'); };
  const saveInvoice = (b = cur(), at = 'inv') => {
    const n = $(at).value.trim(), twice = n && Object.values(D().bills).find(x => x !== b && x.invoice === n);
    if (!n || twice) { $(at + '-err').textContent = n ? `Invoice ${n} is already used for ${whoPays(twice)}.` : 'Enter the number first.'; $(at).setAttribute('aria-invalid', 'true'); return $(at).focus(); }
    before = JSON.stringify(state); b.invoice = n; after1(`Saved invoice ${n}.`);
  };
  const openRefund = () => {
    const b = cur(), s = sums(b), ways = [...new Set(s.pays.map(p => p.how))];
    $('panel').innerHTML = `<form class="panel" id="back" novalidate autocomplete="off">${panelHead(owner() ? 'Give a refund' : 'Ask for a refund')}<div class="pbody"><div class="field"><label for="back-amt">Amount to give back</label><div class="pesos"><span aria-hidden="true">₱</span><input type="text" inputmode="decimal" id="back-amt" value="${plain(s.paid)}" aria-describedby="back-amt-err"></div><p class="err" id="back-amt-err" role="alert"></p></div>
      <fieldset class="field"><legend>Give it back by</legend><div class="picks">${ways.map((h, i) => `<label><input type="radio" name="back" value="${h}"${i ? '' : ' checked'}><span>${h}</span></label>`).join('')}</div></fieldset>
      <label for="back-why">Reason</label><textarea id="back-why" aria-describedby="back-err"></textarea><p class="err" id="back-err" role="alert"></p>${b.items.some(x => x.kind === 'pack') ? `<p class="hintline">${icon('package')}Unused package sessions stay on the patient’s card for now.</p>` : ''}</div><div class="pfoot"><button class="btn main big">${owner() ? 'Give refund' : 'Send to the owner'}</button></div></form>`;
    show(true);
  };
  const saveRefund = f => {
    const b = cur(), s = sums(b), amt = amount($('back-amt').value), why = $('back-why').value.trim(), h = f.elements.back.value || f.querySelector('[name=back]:checked').value;
    $('back-amt-err').textContent = !amt ? 'Enter the amount.' : amt > s.paid ? `Only ${peso(s.paid)} can be given back.` : ''; $('back-err').textContent = why ? '' : 'Write a short reason, so it can be explained later.';
    if (!amt || amt > s.paid) return $('back-amt').focus(); if (!why) return $('back-why').focus();
    before = JSON.stringify(state);
    if (owner()) { D().payments.push({ how: h, amount: -amt, bill: b.id, t: NOW, by: by(), why }); if (h === 'Cash') D().close.counted = null; return after1(`Refunded ${peso(amt)}.`); }
    D().tasks.unshift({ id: 'x' + (state.n = (state.n || 0) + 1), kind: 'refund', bill: b.id, patient: whoPays(b), what: what(b), paid: s.paid, amount: amt, how: h, why, by: by(), t: NOW });
    after1('Sent to the owner. It is now on their Today page.');
  };
  const newSale = patient => {
    let b = Object.values(D().bills).find(x => !x.visit && !x.done && !x.items.length);
    if (!b) { const id = 's' + (state.n = (state.n || 0) + 1) + 'n'; b = D().bills[id] = { id, visit: '', items: [] }; }
    b.patient = patient || ''; b.find = '';
    if (patient) next = () => openAdd('pack');
    location.hash = 'checkout/' + b.id;
  };
  document.addEventListener('input', e => {
    const { id, value } = e.target, b = cur(); if (!b) return;
    if (id === 'payer') { b.find = value; $('payer-found').innerHTML = payerFound(b); }
    if (id === 'pay-ref') pay.ref = value.trim();
    if (id === 'pay-got') { pay.got = value; const v = payView(b); $('change').innerHTML = v.box; $('pay-go').textContent = v.go; document.querySelectorAll('[data-got]').forEach(x => x.setAttribute('aria-pressed', +x.dataset.got === v.got)); }
  });
  document.addEventListener('change', e => {
    const { id, name, value, checked: on } = e.target;
    if (name === 'how') { pay = { ...pay, how: value, err: '', got: value === 'Cash' ? pay.got : amount(pay.got ?? 0) > want(cur()) ? null : pay.got }; draw(id); }
    if (id === 'pay-seen') { pay.seen = on; $('pay-ask').hidden = on; }
    if (id === 'first') { cur().first = on; pay.got = null; draw('first'); }
  });

  /* ---------- Daily close: four checks, then one signature ---------- */
  const NOTES = [1000, 500, 200, 100, 50, 20];
  const shutDay = () => D().close.stage === 'closed';
  const unsend = () => { const c = D().close; if (c.stage === 'sent') { c.stage = 'open'; D().tasks = D().tasks.filter(t => t.kind !== 'close'); } };
  const pieces = () => r2(NOTES.reduce((a, n) => a + n * (D().close.pieces[n] || 0), 0) + (D().close.pieces.coins || 0));
  const drawer = () => {
    const cash = D().payments.filter(p => p.how === 'Cash'), got = sum(cash.filter(p => p.amount > 0)), back = -sum(cash.filter(p => p.amount < 0)), out = sum(D().outs);
    return { got, back, out, should: r2(FLOAT + got - back - out) };
  };
  const check = () => {
    const c = D().close, l = D().visits, open = l.filter(v => ['booked', 'unsure', 'here', 'now'].includes(v.status)).sort((a, b) => a.t - b.t), unpaid = toPay();
    const ways = ['GCash', 'Card', 'Bank transfer'].map(h => { const pays = D().payments.filter(p => p.how === h), wait = pays.filter(p => p.unchecked); return { h, pays, wait, ok: !wait.length && !!c.ok[h] }; }).filter(w => w.pays.length);
    const bare = Object.values(D().bills).filter(b => b.done && sums(b).total && !b.invoice), diff = c.counted === null ? null : r2(c.counted - drawer().should);
    // Say who and how much, and take the reader there. Long lists are counted and point at the step instead.
    const each = (l, f, many, part) => l.length > 3 ? [{ text: many, at: `data-jump="${part}"` }] : l.map(f), can = owner() && !shutDay();
    const left = [
      ...each(unpaid, b => { const t = asked(b); return held(b) ? { text: `${whoPays(b)}: discount needs ${owner() ? 'your' : 'the owner’s'} OK`, n: sums(b).due, at: can ? `data-task="${t.id}"` : `href="#checkout/${b.id}"` } : { text: `${whoPays(b)} still has to pay`, n: sums(b).due, at: `href="#checkout/${b.id}"` }; }, `${unpaid.length} patients still have to pay`, 'part1'),
      ...(diff ? [{ text: `Cash is ${gap(diff)}`, at: 'data-jump="part2"' }] : []),
      ...ways.filter(w => !w.ok).flatMap(w => w.wait.length ? w.wait.map(p => { const t = D().tasks.find(t => t.payment === p.id), n = whoPays(bill(p.bill)); return { text: `${n}’s ${w.h} ${lost(p) ? 'was not found' : 'is not checked'}`, n: p.amount, at: can && t ? `data-task="${t.id}"` : `href="#checkout/${p.bill}"` }; }) : [{ text: `${w.h} total is not matched yet`, at: 'data-jump="part3"' }]),
      ...each(bare, b => ({ text: `${whoPays(b)} has no invoice number`, at: shutDay() ? `href="#checkout/${b.id}"` : `data-jump="n-${b.id}"` }), `${bare.length} sales have no invoice number`, 'part4')];
    const done = [!open.length && !unpaid.length, diff === 0, ways.every(w => w.ok), !bare.length];
    return { open, unpaid, ways, bare, diff, left, done };
  };
  const gap = d => `${peso(Math.abs(d))} ${d < 0 ? 'short' : 'over'}`;
  const closeWord = () => { const { left } = check(); return left.length ? left.length > 1 ? `${left[0].text}, and ${left.length - 1} more` : left[0].text : 'Everything matches'; };
  const stepCard = (n, title, ok, body, tag = '') => `<section class="card part ${ok ? 'ok' : ''}" id="part${n}"><h2><span class="stepno">${ok ? `${icon('check')}<span class="sr">Done</span>` : n}</span>${title}${tag}</h2>${body}</section>`;

  const partVisits = k => {
    const rows = [...k.unpaid.map(b => `<li><a class="line person" href="#checkout/${b.id}">${face(b.patient)}<span class="what"><strong>${esc(whoPays(b))}</strong><small>${esc(what(b))}, <b class="owes">not paid</b></small></span><span class="amt">${money(sums(b).due)}</span>${icon('chevron-right')}</a></li>`),
      ...k.open.map(v => `<li><button class="line person" data-visit="${v.id}">${face(v.patient)}<span class="what"><strong>${esc(v.patient)}</strong><small>${clock(v.t)}, ${esc(v.service)}</small></span><span class="tag ${STATUS[v.status][1]}">${STATUS[v.status][0]}</span>${icon('chevron-right')}</button></li>`)];
    const seen = D().visits.filter(v => v.status === 'done').length;
    return stepCard(1, 'Visits and payments', k.done[0], rows.length ? `<ul class="lines">${rows.slice(0, 4).join('')}</ul>${rows.length > 4 ? `<button class="btn soft wide" data-see="${k.open.length ? 'ahead' : 'unbilled'}">See all ${rows.length} in Appointments</button>` : ''}` : `<p class="note">${plural(seen, 'visit')} finished, nobody left to pay.</p>`);
  };
  const partCash = k => {
    const c = D().close, d = drawer(), outs = D().outs, shut = shutDay();
    if (c.counted === null) return stepCard(2, 'Count the cash', false, `<form id="count" class="inset" novalidate autocomplete="off"><p class="hint2">How many of each are in the drawer?</p><div class="pieces">${NOTES.map(n => `<label for="p-${n}"><b>₱${plain(n)}</b><input type="text" inputmode="numeric" id="p-${n}" data-piece="${n}" value="${c.pieces[n] || ''}" placeholder="0"><span id="s-${n}">${c.pieces[n] ? `₱${plain(n * c.pieces[n])}` : ''}</span></label>`).join('')}<label for="p-coins"><b>Coins, ₱</b><input type="text" inputmode="decimal" id="p-coins" data-piece="coins" value="${c.pieces.coins || ''}" placeholder="0"><span></span></label></div>
        <div class="ptotal"><span>In the drawer</span><b id="piece-total">${peso(pieces())}</b></div><p class="err" id="count-err" role="alert"></p><button class="btn big" id="count-go">Done counting</button></form>
        ${outRows(outs, 1)}`);
    return stepCard(2, 'Count the cash', k.diff === 0, `<div class="inset"><div class="change ${k.diff ? 'off' : ''}"><span>${k.diff ? (k.diff < 0 ? 'Short' : 'Over') : 'The drawer matches'}</span><b>${k.diff ? peso(Math.abs(k.diff)) : icon('check')}</b></div>
      ${facts([['Started with', money(FLOAT)], ['Cash received', money(d.got)], ...(d.back ? [['Refunds in cash', money(-d.back)]] : []), ...(d.out ? [['Taken out', money(-d.out)]] : []), ['Should be there', money(d.should)], ['Counted', money(c.counted), 1]])}</div>${shut ? '' : `<div class="foot2"><button class="btn" data-do="recount">Count again</button></div>${outRows(outs, k.diff)}`}`);
  };
  const outRows = (outs, add) => `<div class="outs">${outs.length ? `<h3>Cash taken out today</h3><ul>${outs.map(o => `<li><span>${esc(o.what)}</span><b>${money(o.amount)}</b></li>`).join('')}</ul>` : ''}${add ? `<button class="btn plain" id="out-add" data-do="out">${icon('plus')}Cash taken out for something</button>` : ''}</div>`;
  const WHERE = { GCash: 'the clinic’s GCash', Card: 'the card terminal', 'Bank transfer': 'the bank account' };
  const partWays = k => stepCard(3, 'Match GCash and card', k.done[2], k.ways.length ? `<ul class="match">${k.ways.map(w => `<li><button class="mrow" data-ways="${w.h}">${icon(HOW[w.h])}<span class="what"><strong>${w.h}</strong><small>See ${plural(w.pays.filter(p => p.amount > 0).length, 'payment')}</small></span><b>${money(sum(w.pays))}</b>${icon('chevron-right')}</button>
      ${w.wait.map(p => { const t = D().tasks.find(x => x.payment === p.id); return `<div class="mwait"><span>${peso(p.amount)} from <a href="#checkout/${p.bill}">${esc(whoPays(bill(p.bill)))}</a> ${lost(p) ? 'was not found' : 'is not checked'}</span>${owner() && t && !shutDay() ? `<button class="btn" data-task="${t.id}">Check it</button>` : shutDay() ? '' : '<span class="tag warn">Owner checks it</span>'}</div>`; }).join('')}
      ${w.wait.length ? '' : `<label class="tick"><input type="checkbox" id="ok-${w.h.split(' ')[0]}" data-match="${w.h}"${w.ok ? ' checked' : ''}${shutDay() ? ' disabled' : ''}><span>Same total in ${WHERE[w.h]}</span></label>`}</li>`).join('')}</ul>` : '<p class="note">No GCash, card or bank payments today.</p>');
  const partBills = k => stepCard(4, 'Invoice numbers', k.done[3], k.bare.length ? `<ul class="lines">${k.bare.map(b => `<li><a class="line person" href="#checkout/${b.id}">${face(b.patient)}<span class="what"><strong>${esc(whoPays(b))}</strong><small>${esc(what(b))}</small></span><span class="amt">${money(sums(b).total)}</span>${icon('chevron-right')}</a>${shutDay() ? '' : `<form class="invrow" data-inv="${b.id}" novalidate autocomplete="off"><label class="sr" for="n-${b.id}">Invoice number for ${esc(whoPays(b))}</label><div class="join"><input type="text" id="n-${b.id}" placeholder="Number from the booklet" aria-describedby="n-${b.id}-err"><button class="btn">Save</button></div><p class="err" id="n-${b.id}-err" role="alert"></p></form>`}</li>`).join('')}</ul>` : '<p class="note">Every sale has its invoice number.</p>');

  const signCard = k => {
    const c = D().close, ok = checked(), totals = wayList();
    const todo = l => l.length ? `<ul class="todo">${l.map(x => { const el = x.at.startsWith('href') ? 'a' : 'button'; return `<li><${el}${el === 'button' ? ' type="button"' : ''} ${x.at}>${icon('triangle-alert')}<span>${esc(x.text)}</span>${x.n ? `<b>${peso(x.n)}</b>` : ''}${icon('chevron-right')}</${el}></li>`; }).join('')}</ul>` : '', left = todo(k.left);
    if (c.stage === 'closed') return `<section class="card till done"><span class="big-check">${icon('lock')}</span><p class="lab">Day closed</p><p class="due">${money(sum(ok))}</p>${totals}
      <div class="stash"><div>${icon('wallet')}<span>Leave in the drawer</span><b>${money(Math.min(FLOAT, c.counted))}</b></div><div>${icon('lock')}<span>Put away</span><b>${money(Math.max(0, r2(c.counted - FLOAT)))}</b></div></div>
      ${left}${c.why ? `<p class="said">“${esc(c.why)}”</p>` : ''}<p class="note">Counted by ${esc(c.countedBy)}. Closed by ${esc(c.closedBy)}, ${clock(c.at)}. Nothing here can be changed now; a correction is added as a new entry.</p></section>`;
    return `<section class="card till"><p class="lab">Received today</p><p class="due">${money(sum(ok))}</p>${totals}
      ${c.stage === 'sent' && !owner() ? `<p class="wait">${icon('clock')}Sent to the owner. They close the day.</p>` : `<form id="shut" novalidate>${todo(k.open.length ? [{ text: k.open.length > 1 ? `${k.open.length} visits still to finish` : `${k.open[0].patient}’s visit is not finished`, at: k.open.length > 1 ? 'data-jump="part1"' : `data-visit="${k.open[0].id}"` }, ...k.left] : k.left)}
      ${k.left.length && !k.open.length && c.counted !== null ? `<label for="why">${owner() ? 'Reason' : 'Note for the owner <span>(optional)</span>'}</label><textarea id="why" aria-describedby="shut-err">${esc(c.why)}</textarea>` : ''}<p class="err" id="shut-err" role="alert"></p><button class="btn main big" id="shut-go">${owner() ? 'Close the day' : 'Send to the owner'}</button></form>`}</section>`;
  };
  const closing = () => {
    const k = check(), n = k.done.filter(Boolean).length, early = NOW < CLOSE && k.open.length;
    return `<div class="bar">${when(0, '', 'Daily close')}<div class="sent">${shutDay() ? '<span class="tag ok">Closed</span>' : `<span class="pips" aria-hidden="true">${k.done.map(x => `<i class="${x ? 'on' : ''}"></i>`).join('')}</span>${n} of 4 done`}</div></div>
      ${early ? `<div class="offer still"><span>${icon('clock')}</span><span><b>The clinic is still open</b><small>This page is for after the last patient.</small></span><button class="btn" data-do="skip">Practice: skip to closing time</button></div>` : ''}
      <div class="grid duo"><div class="stack">${partVisits(k)}${partCash(k)}${partWays(k)}${partBills(k)}</div>${signCard(k)}</div>${practice()}`;
  };
  const saveCount = () => {
    const c = D().close; if (!pieces()) { $('count-err').textContent = 'Enter how many of each you have.'; return $('p-1000').focus(); }
    before = JSON.stringify(state); unsend(); c.counted = pieces(); c.countedBy = by(); const { diff } = check(); draw(); $('h1').focus({ preventScroll: true }); toast(diff ? `Counted. The drawer is ${gap(diff)}.` : 'Counted. The drawer matches.');
  };
  const openOut = () => { $('panel').innerHTML = `<form class="panel" id="out" novalidate autocomplete="off">${panelHead('Cash taken out')}<div class="pbody"><div class="field"><label for="out-what">What was it for?</label><input type="text" id="out-what" aria-describedby="out-what-err"><p class="err" id="out-what-err" role="alert"></p></div><div class="field"><label for="out-amt">Amount</label><div class="pesos"><span aria-hidden="true">₱</span><input type="text" inputmode="decimal" id="out-amt" aria-describedby="out-amt-err"></div><p class="err" id="out-amt-err" role="alert"></p></div></div><div class="pfoot"><button class="btn main big">Save</button></div></form>`; show(true); };
  const saveOut = () => {
    const what = $('out-what').value.trim(), amt = amount($('out-amt').value);
    $('out-what-err').textContent = what ? '' : 'Write what it was for.'; $('out-amt-err').textContent = amt ? '' : 'Enter the amount.';
    if (!what) return $('out-what').focus(); if (!amt) return $('out-amt').focus();
    before = JSON.stringify(state); unsend(); D().outs.push({ what, amount: amt, t: NOW, by: by() }); after1(`Saved ${peso(amt)} taken out for ${what}.`);
  };
  const saveClose = () => {
    const c = D().close, k = check(), fail = (text, el) => { $('shut-err').textContent = text; $(el)?.focus(); };
    if (k.open.length) return fail(`${plural(k.open.length, 'visit')} must be finished, moved or marked as no-show first.`);
    if (c.counted === null) return fail('Count the cash first.', 'p-1000');
    if (owner() && k.left.length && !c.why.trim()) return fail('Write a short reason for what is still open.', 'why');
    before = JSON.stringify(state); c.why = c.why.trim(); D().tasks = D().tasks.filter(t => t.kind !== 'close');
    if (owner()) { c.stage = 'closed'; c.closedBy = by(); c.at = NOW; }
    else { c.stage = 'sent'; D().tasks.unshift({ id: 'x' + (state.n = (state.n || 0) + 1), kind: 'close', by: by(), t: NOW }); }
    draw(); $('h1').focus({ preventScroll: true }); scrollTo(0, 0); toast(owner() ? 'The day is closed.' : 'Sent to the owner. It is now on their Today page.');
  };
  document.addEventListener('input', e => {
    const n = e.target.dataset.piece; if (e.target.id === 'why') D().close.why = e.target.value; if (!n) return;
    const x = amount(e.target.value); D().close.pieces[n] = n === 'coins' ? x : Math.floor(x); if ($('s-' + n)) $('s-' + n).textContent = x ? `₱${plain(n * Math.floor(x))}` : ''; $('piece-total').textContent = peso(pieces());
  });
  document.addEventListener('change', e => { const h = e.target.dataset.match; if (h) { D().close.ok[h] = e.target.checked; draw(e.target.id); } });

  /* ---------- Reports: the money of any day, week, month or stretch of days ---------- */
  let grow = true, first1 = null, lister = null; // grow: play the opening movement once, first1: first day of an unfinished choice
  const rep = () => state.rep ||= { by: 'month', at: 0 };
  const short = (n, max) => '₱' + (max <= 10000 || !n ? n.toLocaleString('en-PH') : `${plain(n / 1000)}K`);
  const whole = n => (n < 0 ? '−' : '') + '₱' + Math.abs(n).toLocaleString('en-PH', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
  const dm = (i, year) => date(DATES[i].iso).split(' ').slice(0, year ? 3 : 2).join(' '), monthOf = i => DATES[i].full.split(' ').at(-1);
  const spanOf = r => { const d = DATES[r.at]; if (r.by === 'custom') return [r.from, r.to]; if (r.by === 'day') return [r.at, r.at]; if (r.by === 'week') return [r.at - d.dow, r.at - d.dow + 6]; const a = r.at - d.n + 1, [y, m] = d.iso.split('-'); return [a, a + new Date(Date.UTC(+y, +m, 0)).getUTCDate() - 1]; };
  const picked = () => first1 === null ? spanOf(rep()) : [first1, first1];
  const between = (a, z) => SPAN.filter(i => i >= a && i <= z);
  const EARLY = 'Deposits and part payments';
  // Every peso received on one day, split over what it paid for. Totals on the page all come from this list, so they always agree.
  const takings = i => {
    if (i > 0) return [];
    if (i) return [...dayVisits(i).filter(v => v.status === 'done' && v.price).map(v => ({ i, t: v.t + v.len, patient: v.patient, how: v.how, amount: v.price, items: [{ name: v.service, icon: 'sparkles', n: 1, amount: v.price }], at: `data-visit="${v.id}"` })),
      ...(D().shop[i] || []).map(x => ({ i, t: x.t, patient: x.patient, how: x.how, amount: x.price, items: [{ name: x.name, icon: x.kind === 'pack' ? 'package' : 'shopping-bag', n: 1, amount: x.price }], at: `data-rp="buy ${i} ${x.id}"` }))];
    const seen = {};
    return checked().map(p => {
      const b = bill(p.bill), ls = lines(b).filter(l => l.price), all = ls.reduce((a, l) => a + l.price, 0); let left = p.amount;
      const items = b.done && all ? ls.map((l, k) => { const part = k === ls.length - 1 ? r2(left) : r2(p.amount * l.price / all); left -= part; return { name: l.name, icon: l.icon, n: seen[b.id] ? 0 : l.qty || 1, amount: part }; }) : [{ name: EARLY, icon: 'clock', n: 1, amount: p.amount }];
      seen[b.id] = 1; return { i, t: p.t || b.done || NOW, patient: whoPays(b), how: p.how, amount: p.amount, items, at: `href="#checkout/${b.id}"` };
    });
  };
  const moneyIn = (a, z, upTo) => between(a, z).flatMap(i => takings(i).filter(x => !upTo || i < z || x.t <= upTo));
  const seenIn = (a, z, want) => between(a, Math.min(0, z)).flatMap(i => dayVisits(i).filter(want).map(v => ({ i, t: v.t, patient: v.patient, sub: v.service, amount: v.pack ? null : v.full || v.price, at: `data-visit="${v.id}"` })));
  const repName = (r = rep()) => {
    const [a, z] = spanOf(r), d = DATES[r.at], run = DATES[a].iso.slice(0, 7) === DATES[z].iso.slice(0, 7) ? `${DATES[a].n} to ${dm(z)}` : `${dm(a)} to ${dm(z)}`;
    if (r.by === 'day') return { title: r.at ? r.at === -1 ? 'Yesterday' : d.full.split(',')[0] : 'Today', sub: d.full.split(', ')[1], leaf: [dm(r.at).split(' ')[1], d.n] };
    if (r.by === 'week') { const k = (0 - DATES[0].dow - a) / 7; return { title: k ? k === 1 ? 'Last week' : `${k} weeks ago` : 'This week', sub: run, leaf: [dm(a).split(' ')[1], DATES[a].n] }; }
    if (r.by === 'month') return { title: monthOf(r.at), sub: z >= 0 ? 'This month' : d.iso.slice(0, 4), leaf: [d.iso.slice(0, 4), dm(r.at).split(' ')[1]] };
    return { title: run, sub: plural(z - a + 1, 'day'), leaf: [dm(a).split(' ')[1], DATES[a].n] };
  };
  // Compared with the same stretch before it. If this one is not finished yet, only the same part of the one before is counted.
  const versus = total => {
    const r = rep(), [a, z] = spanOf(r), live = z >= 0, end = Math.min(0, z), wd = DATES[r.at]?.full.split(',')[0];
    const back = r.by === 'day' || r.by === 'week' ? 7 : r.by === 'month' ? (a - 1 >= SPAN[0] ? DATES[a - 1].n : 999) : z - a + 1, from = a - back; if (from < SPAN[0]) return null;
    const to = live ? Math.min(from + end - a, a - 1) : r.by === 'month' ? a - 1 : z - back, was = sum(moneyIn(from, to, live ? NOW : 0)); if (!was) return null;
    const name = { day: r.at ? `the ${wd} before` : `last ${wd}`, week: live ? 'last week' : 'the week before', month: monthOf(from), custom: `the ${plural(back, 'day')} before` }[r.by];
    return { by: total - was, text: `than ${live && r.by === 'month' ? `1 to ${DATES[to].n} ${name}` : live && r.by !== 'custom' ? `by this time ${name}` : name}` };
  };
  const buckets = () => {
    const [a, z] = spanOf(rep()), all = moneyIn(a, z), n = z - a + 1, cell = (list, x) => ({ ...x, list, sum: sum(list) });
    if (n === 1) return Array.from({ length: 12 }, (_, k) => { const h = 10 + k, hr = `${(h + 11) % 12 + 1}`; return cell(all.filter(p => Math.max(10, Math.min(21, Math.floor(p.t / 60))) === h), { label: hr, small: h < 12 ? 'AM' : 'PM', name: `${clock(h * 60)} to ${clock(h * 60 + 60)}`, off: a === 0 && h * 60 > NOW, key: k % 3 === 0 }); });
    if (n <= 31) return between(a, z).map((i, k) => cell(all.filter(p => p.i === i), { i, label: DATES[i].n, small: n <= 7 ? DATES[i].wd : '', name: DATES[i].full, off: i > 0, shut: DATES[i].shut, now: !i, key: n <= 7 || k % 5 === 0 }));
    const out = []; for (let s = a; s <= z;) { const e = Math.min(z, s + 6 - DATES[s].dow), s1 = s; out.push(cell(all.filter(p => p.i >= s1 && p.i <= e), { week: [s, e], label: dm(s), name: `${dm(s)} to ${dm(e)}`, key: out.length % 4 === 0 })); s = e + 1; } return out;
  };
  const chart = bs => {
    const top = Math.max(...bs.map(b => b.sum), 1), mag = 10 ** Math.floor(Math.log10(top / 3)), step = [1, 2, 2.5, 5, 10].map(x => x * mag).find(s => s * 4 >= top * 1.08) || mag * 10, max = step * Math.ceil(top * 1.08 / step), best = bs.reduce((m, b) => b.sum > m.sum ? b : m, bs[0]), start = Math.max(0, bs.indexOf(best));
    return `<div class="plot" id="plot"><div class="ylines" aria-hidden="true">${Array.from({ length: Math.round(max / step) + 1 }, (_, k) => `<span style="bottom:${k * step / max * 100}%"><b>${short(k * step, max)}</b></span>`).join('')}</div>
      <div class="cols n${bs.length > 12 ? 'many' : 'few'} ${bs[0].week ? bs.length > 16 ? 'thin' : 'long7' : ''}" role="group" aria-label="Money received. Left and right arrow keys move between bars.">${bs.map((b, k) => `<button type="button" id="bar${k}" data-rp="bar ${k}" tabindex="${k === start ? 0 : -1}" class="${b === best && b.sum ? 'best' : ''} ${b.key ? 'key' : ''} ${b.now ? 'now' : ''} ${k > bs.length - 4 ? 'last' : ''}"${b.off ? ' disabled' : ''} aria-label="${b.name}, ${b.shut ? 'closed' : b.off ? 'not yet' : `${whole(b.sum)}, ${plural(b.list.length, 'payment')}`}" style="--h:${b.sum / max * 100}%;--p:${b.sum / max};--d:${Math.round(k / bs.length * 450)}ms"><span class="rise">${b.sum > 0 ? '<i></i>' : '<u></u>'}</span>${b === best && b.sum ? `<span class="cap" aria-hidden="true">${whole(b.sum)}</span>` : ''}<span class="x" aria-hidden="true">${b.label}${b.small ? `<small>${b.small}</small>` : ''}</span></button>`).join('')}</div><div class="tip" id="tip" hidden></div></div>`;
  };
  const asTable = bs => { const ways = Object.keys(HOW).filter(h => bs.some(b => b.list.some(p => p.how === h))); return `<div class="figures"><table><caption class="sr">Money received</caption><thead><tr><th scope="col">${bs[0].week ? 'Week' : bs[0].i === undefined ? 'Hour' : 'Day'}</th>${ways.map(h => `<th scope="col" class="way">${h}</th>`).join('')}<th scope="col">Total</th></tr></thead><tbody>${bs.map((b, k) => b.off ? '' : `<tr><th scope="row"><button data-rp="bar ${k}" id="row${k}">${b.name}</button></th>${ways.map(h => { const n = sum(b.list.filter(p => p.how === h)); return `<td class="way">${n ? whole(n) : '–'}</td>`; }).join('')}<td>${b.shut ? 'Closed' : b.sum ? whole(b.sum) : '–'}</td></tr>`).join('')}</tbody></table></div>`; };
  const up = (n, f = 'whole') => `<span class="sr">${f === 'whole' ? whole(n) : n}</span><span aria-hidden="true" data-up="${n}" data-as="${f}">${f === 'whole' ? whole(n) : n}</span>`;
  const soldList = all => { const m = {}; all.forEach(p => p.items.forEach(x => { const s = m[x.name] ||= { name: x.name, icon: x.icon, n: 0, amount: 0 }; s.n += x.n; s.amount = r2(s.amount + x.amount); })); return Object.values(m).sort((a, b) => b.amount - a.amount); };
  const repPick = () => {
    const r = rep(), custom = pop === 'repc' || r.by === 'custom';
    if (!custom && r.by === 'month') { const ms = [...new Set(SPAN.filter(i => i <= 0).map(i => DATES[i].iso.slice(0, 7)))].slice(1), here = DATES[r.at].iso.slice(0, 7); return `<div class="months">${ms.map(m => { const i = Math.min(0, Math.round((Date.parse(m + '-01') - Date.parse(TODAY)) / 864e5)); return `<button type="button" data-rp="month ${i}" aria-pressed="${m === here}">${monthOf(i)}</button>`; }).join('')}</div>`; }
    return `${custom ? `<div class="presets">${[[7, 'Last 7 days'], [30, 'Last 30 days'], [91, 'Last 3 months']].map(([n, x]) => `<button type="button" class="btn" data-rp="last ${n}">${x}</button>`).join('')}</div><p class="whichday" role="status">${first1 === null ? 'Or choose the first day' : `From ${dm(first1)}. Now choose the last day`}</p>` : ''}${month(first1 ?? Math.min(0, spanOf(r)[1]), 'rep')}`;
  };
  const reports = () => {
    const r = rep(), [a, z] = spanOf(r), n = repName(), bs = buckets(), all = bs.flatMap(b => b.list), total = r2(sum(all)), vs = versus(total), wait = z >= 0 ? D().payments.filter(p => p.unchecked) : [];
    const prev = r.by === 'custom' ? 2 * a - z - 1 : r.by === 'month' ? a - DATES[Math.max(SPAN[0], a - 1)].n : a - 1, open = between(a, Math.min(-1, z)).filter(i => !DATES[i].shut), full = open.length ? Math.round(sum(moneyIn(open[0], open.at(-1))) / open.length) : 0;
    const came = seenIn(a, z, v => ['done', 'unbilled'].includes(v.status)), none = seenIn(a, z, v => v.status === 'noshow'), packs = seenIn(a, z, v => v.status === 'done' && v.pack);
    const stat = (name, n, cmd, f) => { const el = cmd && n ? 'button' : 'div'; return `<${el}${el === 'button' ? ` type="button" data-rp="${cmd}"` : ''} class="fig"><span>${name}</span><b>${up(n, f)}</b></${el}>`; };
    const ways = Object.keys(HOW).map((h, k) => [h, r2(sum(all.filter(p => p.how === h))), k + 1]).filter(w => w[1] > 0), sold = soldList(all).filter(s => s.amount > 0), most = sold[0]?.amount || 1, show = state.soldAll ? sold : sold.slice(0, 6);
    return `<div class="bar ahead reps">${r.up ? `<div class="crumb"><button class="btn plain" id="rep-up" data-rp="up">${icon('arrow-left')}${repName(r.up).title}</button></div>` : ''}<div class="popper pick"><div class="when ${n.title.length > 13 ? 'long' : ''}"><span class="leaf ${isNaN(n.leaf[1]) ? 'word' : ''}" aria-hidden="true"><b>${n.leaf[0]}</b><span>${n.leaf[1]}</span></span><div><h1 tabindex="-1" id="h1"><span class="sr">Reports, </span>${n.title}</h1><p>${n.sub}</p></div></div><button id="pickrep" data-pop="rep" aria-haspopup="true" aria-expanded="${pop === 'rep'}" aria-label="Choose another ${r.by === 'custom' ? 'range of days' : r.by}">${icon('chevron-down')}</button>${pop === 'rep' ? `<div class="pop" role="group" aria-label="Choose dates">${repPick()}</div>` : ''}</div>
      <div class="turn"><button class="icon" id="rep-prev" data-rp="go -1" aria-label="Earlier"${prev < SPAN[0] ? ' disabled' : ''}>${icon('chevron-left')}</button><button class="icon" id="rep-next" data-rp="go 1" aria-label="Later"${z >= 0 ? ' disabled' : ''}>${icon('chevron-right')}</button></div>
      <div class="popper range"><div class="seg" role="group" aria-label="Show">${[['day', 'Day'], ['week', 'Week'], ['month', 'Month']].map(([k, x]) => `<button id="by-${k}" data-rp="by ${k}" aria-pressed="${r.by === k}">${x}</button>`).join('')}<button id="by-custom" data-pop="repc" aria-haspopup="true" aria-expanded="${pop === 'repc'}" aria-pressed="${r.by === 'custom'}">Custom</button></div>${pop === 'repc' ? `<div class="pop right" role="group" aria-label="Choose the first and last day">${repPick()}</div>` : ''}</div></div>
      <section class="show" aria-labelledby="got"><div class="lead"><div><h2 id="got">Money received</h2><p class="hero">${up(total)}</p>${vs ? `<p class="vs ${vs.by < 0 ? 'less' : ''}"><i>${icon(vs.by < 0 ? 'trending-down' : 'trending-up')}</i><span>${vs.by ? `<b>${whole(Math.abs(vs.by))} ${vs.by < 0 ? 'less' : 'more'}</b> ${vs.text}` : `The same as ${vs.text.replace(/^than /, '')}`}</span></p>` : ''}${wait.length ? `<button class="btn await" data-ways="wait">${icon('clock')}${whole(sum(wait))} not checked yet</button>` : ''}</div>
        <div class="figs">${r.by === 'day' || a === z ? stat('Payments', all.length, 'all', 'n') : stat('Average day', full)}${stat('Patients treated', came.length, 'came', 'n')}${stat('Package sessions', packs.length, 'packs', 'n')}${stat('No-shows', none.length, 'none', 'n')}</div></div>
        ${state.asTable ? asTable(bs) : chart(bs)}<button class="btn plain swap" id="swap" data-rp="table">${icon(state.asTable ? 'chart-column' : 'list')}${state.asTable ? 'Show the chart' : 'Show as a table'}</button></section>
      ${all.length ? `<div class="grid halves"><section class="card"><h2>How people paid</h2><div class="split" aria-hidden="true">${ways.map(([, x, k]) => `<span class="w${k}" style="flex:${x}"></span>`).join('')}</div><ul class="mlist">${ways.map(([h, x, k]) => `<li><button type="button" class="mline" data-rp="way ${h}"><i class="w${k}"></i><span>${h}</span><small>${Math.round(x / total * 100) || '<1'}%</small><b>${up(x)}</b>${icon('chevron-right')}</button></li>`).join('')}</ul></section>
      <section class="card"><h2>What sold</h2><ul class="sold">${show.map((s, k) => `<li><button type="button" data-rp="sold ${esc(s.name)}"><span class="mark">${icon(s.icon)}</span><span class="nm">${esc(s.name)}</span><small>${s.n || ''}</small><b>${up(s.amount)}</b><span class="track" style="--v:${s.amount / most * 100}%;--d:${k * 60}ms"><i></i></span>${icon('chevron-right')}</button></li>`).join('')}</ul>${sold.length > 6 ? `<button class="btn soft wide" id="soldall" data-rp="soldall">${state.soldAll ? 'Show less' : `Show all ${sold.length}`}</button>` : ''}</section></div>` : ''}${practice()}`;
  };
  // Numbers climb with the bars. The final number is always there for screen readers, and a timer makes sure it is reached.
  const climb = () => {
    if (matchMedia('(prefers-reduced-motion:reduce)').matches) return;
    const els = [...document.querySelectorAll('[data-up]')].map(e => ({ e, n: +e.dataset.up, f: e.dataset.as === 'whole' ? whole : String, end: e.textContent })), t0 = performance.now(), last = () => els.forEach(x => { x.e.textContent = x.end; });
    const tick = t => { const k = Math.min(1, Math.max(0, (t - t0) / 1300)), p = 1 - (1 - k) ** 4; if (!els[0]?.e.isConnected) return; if (k === 1) return last(); els.forEach(x => { x.e.textContent = x.f(Math.round(x.n * p)); }); requestAnimationFrame(tick); };
    els.forEach(x => { x.e.textContent = x.f(0); }); requestAnimationFrame(tick); setTimeout(last, 1500);
  };
  const tipFor = b => {
    const tip = $('tip'), plot = $('plot'); if (!tip) return; plot.querySelectorAll('.sel').forEach(x => x.classList.remove('sel')); plot.classList.toggle('on', !!b); tip.hidden = !b; if (!b) return;
    const x = buckets()[+b.id.slice(3)]; b.classList.add('sel'); tip.innerHTML = `<b>${x.shut ? 'Closed' : whole(x.sum)}</b><span>${x.name}</span>${x.list.length ? `<small>${plural(x.list.length, 'payment')}${touch ? '. Tap again to open' : ''}</small>` : ''}`;
    const p = plot.getBoundingClientRect(), q = b.getBoundingClientRect(), w = tip.offsetWidth; tip.style.left = Math.max(0, Math.min(p.width - w, q.left - p.left + q.width / 2 - w / 2)) + 'px'; tip.style.bottom = `calc(${getComputedStyle(b).getPropertyValue('--h')} * ${b.querySelector('.rise').offsetHeight / p.height} + ${p.height - (b.querySelector('.rise').getBoundingClientRect().bottom - p.top) + 12}px)`;
  };
  let touch = false;
  addEventListener('pointerdown', e => { touch = e.pointerType === 'touch'; }, true);
  document.addEventListener('pointerover', e => { if (e.pointerType === 'touch' || !$('plot')) return; const b = e.target.closest('.cols button:enabled'); if (b) tipFor(b); else if (!e.target.closest('.cols')) tipFor(null); });
  document.addEventListener('focusin', e => { if (e.target.matches('.cols button') && e.target.matches(':focus-visible')) tipFor(e.target); });
  document.addEventListener('keydown', e => { const b = e.target.closest?.('.cols button'), d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!b || !d) return; e.preventDefault(); let n = b; do n = d > 0 ? n.nextElementSibling : n.previousElementSibling; while (n?.disabled); if (n) { b.tabIndex = -1; n.tabIndex = 0; n.focus(); tipFor(n); } });
  // The payments or visits behind a number, newest first, one heading per day
  const openRows = (title, rows, all, top) => {
    lister = { title, rows, all }; const days = [...new Set(rows.map(x => x.i))].sort((a, b) => b - a), some = []; let n = 0;
    for (const i of days) { if (!all && n > 80) break; const l = rows.filter(x => x.i === i).sort((a, b) => b.t - a.t); n += l.length; some.push([i, l]); }
    $('panel').innerHTML = `<div class="panel" data-list>${panelHead(esc(title))}<div class="pbody"><div class="ptotal first"><span>${plural(rows.length, rows[0]?.sub ? 'visit' : 'payment')}</span>${rows[0]?.sub ? '' : `<b>${peso(sum(rows))}</b>`}</div>${some.map(([i, l]) => `<h3 class="dayh">${i ? DATES[i].full : 'Today'}</h3><ul class="lines">${l.map(x => { const el = x.at.startsWith('href') ? 'a' : 'button'; return `<li><${el} class="line person" ${x.at}>${face(x.patient === 'No name' ? '' : x.patient)}<span class="what"><strong>${esc(x.patient)}</strong><small>${esc(x.sub || x.items.map(y => y.name).join(', '))}</small></span><span class="amt">${x.amount === null ? 'Package' : money(x.part ?? x.amount)}</span>${icon('chevron-right')}</${el}></li>`; }).join('')}</ul>`).join('')}${n < rows.length ? `<button class="btn big" data-rp="more">Show all ${rows.length}</button>` : ''}</div></div>`;
    show(true); $('panel').scrollTop = top || 0;
  };
  const listed = open => { const from = $('panel').open && $('panel').querySelector('[data-list]') && lister, top = $('panel').scrollTop; open(); if (from) { from.top = top; lister = from; $('panel').querySelector('.pbody').insertAdjacentHTML('afterbegin', `<button class="btn plain tolist" data-rp="list">${icon('arrow-left')}${esc(from.title)}</button>`); } };
  const repDo = text => {
    const [cmd, ...rest] = text.split(' '), arg = rest.join(' '), r = rep(), [a, z] = spanOf(r), n = repName(), all = () => moneyIn(a, z);
    const to = (x, id) => { state.rep = x; pop = ''; first1 = null; grow = true; state.soldAll = false; draw(id); };
    if (cmd === 'by') { const at = Math.max(SPAN[0], Math.min(0, r.by === arg ? r.at ?? 0 : arg === 'day' && a <= 0 && z >= 0 ? 0 : r.by === 'custom' ? z : Math.min(0, z))); to({ by: arg, at }, 'by-' + arg); }
    if (cmd === 'go') { const d = +arg, k = z - a + 1; let x; if (r.by === 'custom') { const s = Math.min(d * k, -z); x = { by: 'custom', from: a + s, to: z + s }; } else x = { by: r.by, at: Math.min(0, d > 0 ? z + 1 : r.by === 'week' ? a - 7 : a - 1) }; to(x, d > 0 ? 'rep-next' : 'rep-prev'); if ($('rep-next').disabled && d > 0) $('rep-prev').focus({ preventScroll: true }); }
    if (cmd === 'month') to({ by: 'month', at: +arg }, 'pickrep');
    if (cmd === 'last') to({ by: 'custom', from: 1 - arg, to: 0 }, 'by-custom');
    if (cmd === 'up') to(r.up, 'h1');
    if (cmd === 'table') { state.asTable = !state.asTable; draw('swap'); }
    if (cmd === 'soldall') { state.soldAll = !state.soldAll; draw('soldall'); }
    if (cmd === 'bar') {
      const bar = $('bar' + arg), b = buckets()[+arg]; if (touch && bar && !bar.classList.contains('sel')) return tipFor(bar);
      if (b.week) to({ by: 'week', at: b.week[0], up: { ...r } }, 'h1'); else if (b.i !== undefined) to({ by: 'day', at: b.i, up: { ...r } }, 'h1'); else if (b.list.length) openRows(`${n.title}, ${b.name}`, b.list);
    }
    if (cmd === 'way') openRows(`${arg}, ${n.title}`, all().filter(p => p.how === arg));
    if (cmd === 'sold') openRows(`${arg}, ${n.title}`, all().flatMap(p => p.items.filter(x => x.name === arg).map(x => ({ ...p, amount: x.amount }))));
    if (cmd === 'all') openRows(`Payments, ${n.title}`, all());
    if (cmd === 'came') openRows(`Patients treated, ${n.title}`, seenIn(a, z, v => ['done', 'unbilled'].includes(v.status)));
    if (cmd === 'packs') openRows(`Package sessions, ${n.title}`, seenIn(a, z, v => v.status === 'done' && v.pack));
    if (cmd === 'none') openRows(`No-shows, ${n.title}`, seenIn(a, z, v => v.status === 'noshow'));
    if (cmd === 'more') openRows(lister.title, lister.rows, 1, $('panel').scrollTop);
    if (cmd === 'list') openRows(lister.title, lister.rows, lister.all, lister.top);
    if (cmd === 'buy') listed(() => { const [i, id] = rest, x = D().shop[i].find(x => x.id === id), p = byName(x.patient); $('panel').innerHTML = `<div class="panel">${panelHead(esc(x.name))}<div class="pbody">${facts([['Patient', esc(x.patient)], ['When', `${DATES[i].full}, ${clock(x.t)}`], ['Paid', money(x.price), 1], ['How', x.how]])}${p ? `<div class="links"><a class="btn" href="#patients/${p.id}">Patient page</a></div>` : ''}</div></div>`; show(true); });
  };
  const repDay = i => {
    const r = rep(), custom = pop === 'repc' || r.by === 'custom';
    if (!custom) { state.rep = { by: r.by, at: i }; pop = ''; grow = true; return draw('pickrep'); }
    if (first1 === null) { first1 = i; draw(); return document.querySelector(`[data-rep="${i}"]`)?.focus({ preventScroll: true }); }
    state.rep = { by: 'custom', from: Math.min(first1, i), to: Math.max(first1, i) }; if (first1 === i) state.rep = { by: 'day', at: i }; first1 = null; pop = ''; grow = true; draw('by-custom');
  };

  /* ---------- The guide: short chapters shown on the real pages, with a practice day ---------- */
  const guide = () => GUIDE[state.role];
  // What each role has seen and finished
  let book1 = {}, tour = null; // tour: { ch, i, back } while a chapter is running; back is the day as it was
  try { book1 = JSON.parse(localStorage.getItem('mb-guide')) || {}; if (book1.done) book1 = { owner: book1 }; } catch {}
  const learnt = () => ({ seen: 0, done: [], ...book1[state.role] });
  const learn = x => { book1[state.role] = { ...learnt(), ...x }; try { localStorage.setItem('mb-guide', JSON.stringify(book1)); } catch {} };
  const upNext = () => guide().chapters.findIndex(c => !learnt().done.includes(c.id));
  const guideLink = () => { const g = guide(); if (!g) return ''; const n = g.chapters.filter(c => learnt().done.includes(c.id)).length, all = g.chapters.length; return `<a class="glink" href="#guide"${page()[0] === 'guide' ? ' aria-current="page"' : ''}>${icon('book-open')}Guide<small>${n === all ? icon('check') + '<span class="sr">All chapters done</span>' : `${n} of ${all}`}</small></a>`; };
  const guidePage = () => {
    const g = guide(), at = upNext(), n = g.chapters.filter(c => learnt().done.includes(c.id)).length, c = g.chapters[at];
    const row = (c, k) => { const ok = learnt().done.includes(c.id); return `<li><button class="line" id="ch-${c.id}" data-tour="${k}"${ok ? ` aria-label="${c.title}, done. Do it again"` : ''}><span class="mark ${ok ? 'ok' : ''}">${icon(ok ? 'check' : c.icon)}</span><span class="what"><strong>${c.title}</strong><small>${c.line}</small></span>${ok ? '<span class="tag ok">Done</span>' : ''}${icon(ok ? 'rotate-ccw' : 'chevron-right')}</button></li>`; };
    return `<div class="bar gbar"><div class="head"><h1 id="h1" tabindex="-1">Guide</h1></div><div class="sent">${n} of ${plural(g.chapters.length, 'chapter')} done<span class="pips" aria-hidden="true">${g.chapters.map(c => `<i class="${learnt().done.includes(c.id) ? 'on' : ''}"></i>`).join('')}</span></div></div>
      <section class="gnext">${art(c ? 'day' : 'colours')}<div><p>${c ? n ? 'Next' : 'Start here' : 'All done'}</p><h2>${c ? c.title : 'You know your way around'}</h2><p>${c ? 'It takes about a minute. You practise on the real pages with made-up patients, so nothing you tap is saved.' : 'Open any chapter again whenever you like.'}</p><div class="does">${c ? `<button class="btn main big" data-tour="${at}">${n ? 'Go on' : 'Start'}</button>` : `<a class="btn main big" href="#${role().pages[0]}">Go to ${PAGES.find(p => p[0] === role().pages[0])[1]}</a>`}<button class="btn big again" data-hello="0">${icon(n ? 'rotate-ccw' : 'sparkles')}${n ? 'Start again from the beginning' : 'See the welcome'}</button></div></div></section>
      <div class="grid"><section class="card">${g.parts.map((name, i) => `<h2 class="gpart">${name}</h2><ul class="lines">${g.chapters.map((c, k) => c.part === i ? row(c, k) : '').join('')}</ul>`).join('')}</section>
      <div class="stack"><section class="card asks"><h2>Quick answers</h2>${g.answers.map(([q, a, id]) => `<details><summary>${q}${icon('chevron-down')}</summary><p>${a}</p><button class="btn" data-tour="${g.chapters.findIndex(c => c.id === id)}">Show me</button></details>`).join('')}</section>
      <section class="card"><h2>What the colours mean</h2><ul class="colkeys">${[['done', care() ? 'Treatment finished' : 'Finished and paid'], ['now', 'Treatment going on now'], ['here', 'Here, waiting for the treatment'], ...(care() ? [] : [['unbilled', 'Treatment finished, not paid yet']]), ['ahead', 'Not here yet'], ['noshow', 'Did not come']].map(([k, x]) => `<li><b class="chip ${KINDS[k][1]}">${KINDS[k][0]}</b>${x}</li>`).join('')}</ul></section></div></div>${practice()}`;
  };
  // Small moving pictures, drawn with the app's own shapes
  const art = k => `<div class="art a-${k}" aria-hidden="true">${k === 'day' ? `${[[6, 20, 'g', 34, 22, 'b'], [16, 18, 'g', 62, 24, 'w'], [4, 16, 'r', 48, 22, 'o'], [24, 22, 'g', 70, 18, 'w']].map(([a, b, c, d, e, f], i) => `<span class="lane"><i class="${c}" style="left:${a}%;width:${b}%;--d:${i * 90}ms"></i><i class="${f}" style="left:${d}%;width:${e}%;--d:${i * 90 + 260}ms"></i></span>`).join('')}<em></em>` : k === 'colours' ? [['g', 'Done'], ['o', 'Waiting'], ['b', 'In treatment'], ['r', 'Not paid']].map(([c, n], i) => `<b class="chip ${c}" style="--d:${i * 140}ms">${n}</b>`).join('') : k === 'path' ? [['door-open', 'Arrived', !care()], ['sparkles', 'Treatment', care()], ['banknote', 'Paid', !care()]].map(([x, n, you], i) => `<span class="${you ? 'you' : ''}" style="--d:${i * 260}ms"><i>${icon(x)}</i>${n}</span>`).join('') : `<span class="trio">${['calendar-days', 'stethoscope', 'sparkles'].map((x, i) => `<i style="--d:${i * 120}ms">${icon(x)}</i>`).join('')}</span><svg viewBox="0 0 200 44"><path d="M30 2C30 30 100 14 100 42M100 2V42M170 2C170 30 100 14 100 42"/></svg><i class="boss">${icon('store')}</i>`}</div>`;
  const hello = i => {
    const h = guide().hello, x = h[i], last = i === h.length - 1; learn({ seen: 1 });
    $('hello').innerHTML = `${art(x.art)}<div class="hbody"><h2 id="htitle" tabindex="-1">${x.h}</h2><p>${x.p}</p></div><div class="hfoot"><span class="dotline" aria-hidden="true">${h.map((_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('')}</span><button class="btn plain" data-hello="x">${last ? 'Later' : 'Skip'}</button>${last ? '<button class="btn main big" data-tour="0">Show me how</button>' : `<button class="btn main big" data-hello="${i + 1}">Next</button>`}</div>`;
    if (!$('hello').open) $('hello').showModal(); $('htitle').focus({ preventScroll: true });
  };
  const offer1 = () => {
    learn({ seen: 1 });
    $('hello').innerHTML = `${art('day')}<div class="hbody"><h2 id="htitle" tabindex="-1">You are now ${care() ? `${role().who}, the ${role().job.toLowerCase()}` : owner() ? 'the owner' : 'at the front desk'}</h2><p>Would you like a short guide for this role? You can also open it later: tap Guide in the menu.</p></div><div class="hfoot"><button class="btn plain" data-hello="x">Not now</button><button class="btn main big" data-hello="0">Show me the guide</button></div>`;
    if (!$('hello').open) $('hello').showModal(); $('htitle').focus({ preventScroll: true });
  };
  $('hello').addEventListener('close', () => draw(page()[0] === 'guide' ? 'h1' : undefined));

  const tourEl = $('tour'), shade = $('tshade'), ring = $('tring'), coach = $('coach');
  const now1 = () => tour?.ch.steps[tour.i], quiet = () => matchMedia('(prefers-reduced-motion:reduce)').matches;
  const ease1 = k => k < .5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2, mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
  // The way to a page, as the person will walk it later: the three lines on a phone, the side menu on a computer
  const road = on => {
    const home = role().pages[0], to = on.split('/')[0], name = PAGES.find(p => p[0] === to)[1]; if (to === home) return [];
    const phone = !$('nav').getClientRects().length;
    return [...phone ? [{ on: home, at: '#open-menu', tap: 1, until: '#menu[open]', h: 'Open the menu', p: 'Tap the three lines at the top.' }] : [],
      { on: phone ? '' : home, at: `#nav a[href="#${to}"],#menu a[href="#${to}"]`, tap: 1, page: to, h: `Go to ${name}`, p: `Tap ${name} in the ${phone ? '' : 'side '}menu.` }];
  };
  const startTour = k => {
    const back = tour?.back || JSON.stringify(state), ch = guide().chapters[k];
    // Starting from the welcome means starting over
    if ($('hello').open) { learn({ done: [] }); $('hello').close(); } $('menu').close(); $('panel').close(); pop = ''; hideToast(); trail = [];
    state = { ...fresh(ch.day || 'normal'), role: state.role, in: 1, look: wide() ? 'plan' : null };
    for (const [id, to] of Object.entries(ch.set || {})) visit(id).status = to;
    tour = { ch: { ...ch, steps: [...road(ch.steps[0].on), ...ch.steps] }, k, i: 0, back }; coach.innerHTML = ''; $('paper')?.remove(); tourEl.classList.add('first'); toStep(0, 1); requestAnimationFrame(follow);
  };
  // Somebody tried something on a lit part, and it opened a panel or another page
  const strayed = () => tour?.used && location.hash.slice(1) !== tour.hash, inPanel = s => $('panel').open && !(s.at.startsWith('#panel') || $('panel').querySelector(s.at)), peeking = () => { const s = now1(); return !!s?.free && (strayed() || inPanel(s)); };
  const toStep = (i, first) => {
    const steps = tour.ch.steps, did = tour.touched; if (steps[i]?.did && !did) i++;
    // What was only tried is put back, so the next step finds everything in its place
    const lost = strayed(), old = now1(); if (tour.used && !old?.keep && steps[i]) { state = JSON.parse(tour.mark); pay = { how: 'Cash', got: null, ref: '', seen: false, err: '' }; pop = ''; if (old.back) onScreen(document.querySelectorAll(old.back))?.click(); if (!lost) draw(); }
    const s = steps[i]; Object.assign(tour, { i, touched: 0, used: 0, came: '', wait: 0, spot: '', go: { wait: 1 }, look: 0 }); tourEl.classList.add('moving'); tourEl.classList.remove('used'); ring.className = '';
    if ($('panel').open && !(s && $('panel').querySelector(s.at))) $('panel').close();
    if ($('menu').open && !s?.at.includes('#menu')) $('menu').close();
    if (!s) { learn({ done: [...new Set([...learnt().done, tour.ch.id])] }); hideToast(); }
    if (s?.ready) { const c = D().close; if (c.counted === null) { c.counted = drawer().should; c.countedBy = by(); } if (owner()) c.why ||= 'Practice day'; draw(); }
    const to = s?.on || (s && lost ? tour.hash : '');
    if (to && location.hash.slice(1) !== to) { tour.nav = 1; next = arrive; location.hash = to; } else { if (first) { draw(); scrollTo(0, 0); } arrive(); }
  };
  const words1 = () => {
    const { ch, i } = tour, s = ch.steps[i], n = ch.steps.length, more = upNext(), all = guide().chapters, was = ch.steps[i - 1], peek = peeking();
    coach.className = s ? '' : 'end';
    coach.innerHTML = s ? `<div class="ctop"><span>${ch.title}</span><button class="icon" data-coach="leave" aria-label="Leave the guide">${icon('x')}</button></div><h2 id="ctitle" tabindex="-1">${peek ? 'Have a look' : s.h}</h2><p>${peek ? `This opens when you tap there. Tap ${i === n - 1 ? 'Finish' : 'Next'} to go on.` : s.p}</p><div class="cfoot"><span class="dotline" role="img" aria-label="Step ${i + 1} of ${n}">${ch.steps.map((_, x) => `<i class="${x === i ? 'on' : x < i ? 'was' : ''}"></i>`).join('')}</span>${i && !peek && !was.tap && !was.may && !was.did ? '<button class="btn plain" data-coach="back">Back</button>' : ''}${s.tap ? `<button class="btn" data-coach="press">${s.type ? 'Type it for me' : 'Do it for me'}</button>` : `<button class="btn main" data-coach="next">${i === n - 1 ? 'Finish' : 'Next'}</button>`}</div>`
      : `<span class="big-check">${icon('check')}</span><h2 id="ctitle" tabindex="-1">${more < 0 ? 'You finished the guide!' : 'Chapter done'}</h2><p>${more < 0 ? 'You are ready to start. Tap Guide in the menu whenever you want to see a chapter again.' : ch.end}</p><div class="cfoot">${more >= 0 ? `<button class="btn main big" data-coach="more">Next: ${all[more].title}</button>` : ''}<button class="btn ${more < 0 ? 'main big' : 'plain'}" data-coach="leave">Back to the guide</button></div>`;
  };
  // The old note fades, the new one is written, then the light sets off
  const arrive = () => {
    const me = tour, i = tour.i; tour.hash = location.hash.slice(1); tour.mark = JSON.stringify(state); clearTimeout(tour.timer);
    tour.timer = setTimeout(() => { if (tour !== me || tour.i !== i) return; words1(); bring(); $('ctitle')?.focus({ preventScroll: true }); }, coach.innerHTML && !quiet() ? 160 : 30);
  };
  const aim = () => { const s = now1(); return s && (peeking() ? strayed() ? $('view') : $('panel') : onScreen(document.querySelectorAll(s.at)) || (s.or && onScreen(document.querySelectorAll(s.or)))); };
  const rectOf = t => { let { left, top, right, bottom } = t.getBoundingClientRect(); const p = now1().free && t.parentElement?.querySelector(':scope > .pop'); if (p) { const r = p.getBoundingClientRect(); left = Math.min(left, r.left); top = Math.min(top, r.top); right = Math.max(right, r.right); bottom = Math.max(bottom, r.bottom); } return { left, top, right, bottom, height: bottom - top }; };
  // Find how far to scroll so that the part and its note both fit. The scrolling itself is done slowly, together with the light
  const bring = () => {
    const t = aim(), place = t ? `${location.hash}|${t.closest('#panel') ? $('ptitle')?.textContent : t.closest('#menu') ? 'menu' : ''}` : tour.place, all = [];
    if (t && !peeking()) {
      for (let e = t.parentElement; e; e = e.parentElement) if (e === document.documentElement || (e !== document.body && e.scrollHeight > e.clientHeight + 1)) all.push([e, e.scrollTop, e.scrollLeft]);
      let box = t.parentElement; while (box && box !== document.body && !(/auto|scroll/.test(getComputedStyle(box).overflowY) && box.scrollHeight > box.clientHeight + 1)) box = box.parentElement;
      if (box && box !== document.body) t.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
      const r = rectOf(t), room = innerHeight - coach.offsetHeight - 40, top = Math.max(24, (room - r.height) / 2);
      if (!t.closest('#panel,#menu,.side,.toast') && !(box && box !== document.body && innerWidth >= 700) && (r.top < 20 || r.bottom > room)) scrollBy({ top: r.top - top, behavior: 'instant' });
    }
    const moves = all.map(([e, y, x]) => { const m = { e, y, x, y2: e.scrollTop, x2: e.scrollLeft }; if (!quiet()) e.scrollTo({ top: y, left: x, behavior: 'instant' }); return m; }).filter(m => m.y !== m.y2 || m.x !== m.x2);
    const far = moves.reduce((a, m) => a + m.y2 - m.y, 0), anew = place !== tour.place, had = tour.now; tour.place = place;
    tour.go = quiet() ? null : { t0: performance.now(), from: had, open: anew && had ? 260 : 0, hold: anew ? 320 : 0, run: Math.min(1300, 750 + Math.abs(far) * .55), moves, far, anew };
    if (!tour.go) land();
  };
  const land = () => { const s = now1(); tourEl.classList.remove('moving', 'first'); ring.className = s?.tap || s?.may ? 'tap' : s ? 'land' : ''; if (!s && !tour?.party) { tour.party = 1; const all = upNext() < 0; ping(all ? 'finish' : 'chapter'); party(all); } };
  const follow = () => {
    if (!tour) return;
    let s = now1(); const host = [$('menu'), $('panel')].find(d => d.matches(':modal')) || document.body;
    if (tourEl.parentNode !== host) { const had = tourEl.contains(document.activeElement); host.append(tourEl); if (had || host !== document.body) setTimeout(() => $('ctitle')?.focus({ preventScroll: true })); }
    if (!tourEl.matches(':popover-open')) tourEl.showPopover();
    if (s?.hold) clearTimeout(toastTimer);
    if ((s?.tap || s?.may) && tour.touched && performance.now() > tour.wait && (!s.page || tour.came === s.page) && (!s.until || onScreen(document.querySelectorAll(s.until))) && !(s.gone && document.querySelector(s.gone))) { toStep(tour.i + 1); return requestAnimationFrame(follow); }
    if (s && !tour.go?.wait && !!tour.look !== peeking()) { tour.look = peeking(); tour.spot = ''; tour.go = { wait: 1 }; tourEl.classList.add('moving'); ring.className = ''; const me = tour, i = tour.i; setTimeout(() => { if (tour !== me || tour.i !== i) return; words1(); bring(); $('ctitle')?.focus({ preventScroll: true }); }, quiet() ? 0 : 160); }
    const W = innerWidth, H = innerHeight, g = tour.go, all = [-40, -40, W + 40, H + 40];
    // Where the light is on its way: first the whole new page or panel, then slowly in to the part
    const run = g && !g.wait ? performance.now() - g.t0 : 0, k = g && !g.wait ? ease1(Math.max(0, Math.min(1, (run - g.open - g.hold) / g.run))) : 1;
    if (g && !g.wait) for (const m of g.moves) m.e.scrollTo({ top: m.y + (m.y2 - m.y) * k, left: m.x + (m.x2 - m.x) * k, behavior: 'instant' });
    const t = aim(), r = t && rectOf(t), pad = 7;
    const x = r ? Math.max(5, r.left - pad) : W / 2, y = r ? Math.max(5, r.top - pad) : H / 2, x2 = r ? Math.min(W - 5, r.right + pad) : x, y2 = r ? Math.min(H - 5, r.bottom + pad) : y, w = Math.max(0, x2 - x), h = Math.max(0, y2 - y);
    let at = [x, y, Math.max(x, x2), Math.max(y, y2)];
    if (g?.wait || (!t && s && tour.touched)) at = tour.now || all;
    else if (g) {
      const box = t?.closest('#panel,#menu'), b = box?.getBoundingClientRect(), whole = b ? [Math.max(0, b.left), b.top, Math.min(W, b.right), b.bottom] : all;
      at = g.anew ? run < g.open ? mix(g.from, whole, ease1(run / g.open)) : mix(whole, at, k) : mix((g.from || all).map((v, i) => i % 2 ? v - g.far * k : v), at, k);
      if (run >= g.open + g.hold + g.run) { tour.go = null; land(); }
    }
    tour.now = at;
    const cw = coach.offsetWidth, ch = coach.offsetHeight, spot = [...at, x, y, x2, y2, W, H, cw, ch].map(Math.round).join();
    if (spot !== tour.spot) {
      tour.spot = spot;
      const [a1, b1, a2, b2] = at, w1 = a2 - a1, h1 = b2 - b1, q = Math.max(0, Math.min(18, w1 / 2, h1 / 2)), a = `a${q} ${q} 0 0 1`;
      const o = 120; shade.style.clipPath = `path(evenodd,"M0 0H${W + 2 * o}V${H + 2 * o}H0ZM${a1 + q + o} ${b1 + o}h${w1 - 2 * q}${a} ${q} ${q}v${h1 - 2 * q}${a} ${-q} ${q}h${2 * q - w1}${a} ${-q} ${-q}v${2 * q - h1}${a} ${q} ${-q}Z")`;
      ring.hidden = w1 < 2 || h1 < 2; ring.style.cssText = `left:${a1}px;top:${b1}px;width:${w1}px;height:${h1}px`;
      let cx, cy; const gap = 14, mid = (lo, v, hi) => Math.max(lo, Math.min(v, hi));
      if (!w || !h) { cx = (W - cw) / 2; cy = (H - ch) / 2; }
      else if (W < 700) { cx = (W - cw) / 2; cy = y2 + gap + ch <= H - 10 || y - gap - ch < 10 ? Math.min(H - ch - 12, Math.max(y2 + gap, H - ch - 12)) : Math.max(12, y - gap - ch); }
      else if (s.side && x - gap - cw >= 12) { cx = x - gap - cw; cy = mid(12, y2 - ch, H - ch - 12); }
      else if (y2 + gap + ch <= H - 12) { cx = mid(12, x, W - cw - 12); cy = y2 + gap; }
      else if (y - gap - ch >= 12) { cx = mid(12, x, W - cw - 12); cy = y - gap - ch; }
      else if (x2 + gap + cw <= W - 12) { cx = x2 + gap; cy = mid(12, y, H - ch - 12); }
      else if (x - gap - cw >= 12) { cx = x - gap - cw; cy = mid(12, y, H - ch - 12); }
      else { cx = x2 - cw - 16; cy = H - ch - 24; }
      if (!g?.wait) coach.style.transform = `translate(${Math.round(cx)}px,${Math.round(cy)}px)`; // the fading note stays where it was read
    }
    requestAnimationFrame(follow);
  };
  // Coloured paper: a little after each chapter, a lot when the whole guide is finished
  const party = big => {
    if (quiet()) return; $('paper')?.remove();
    const c = document.createElement('canvas'), k = Math.min(2, devicePixelRatio || 1), W = innerWidth, H = innerHeight, x = c.getContext('2d'), box = coach.getBoundingClientRect(), cols = ['#6F4E27', '#C8A26A', '#E2A64E', '#A9CDB4', '#F0BE93', '#FFFFFF', '#E9DCC8'];
    c.id = 'paper'; c.setAttribute('aria-hidden', 'true'); c.width = W * k; c.height = H * k; x.scale(k, k); tourEl.insertBefore(c, coach);
    const slim = W < 700, bits = Array.from({ length: big ? 170 : 56 }, (_, i) => { const left = i % 2, late = big && i > 100 ? 650 : 0, up = (big ? 13 : 10) * (.55 + Math.random() * .6), out = slim ? -(Math.random() * 6 - 1.2) : (big ? 9 : 6) * Math.random() + 1;
      return { x: left ? box.left + 30 : box.right - 30, y: box.top + 24, vx: left ? -out : out, vy: -up, late: late + Math.random() * 120, w: 6 + Math.random() * 6, h: 9 + Math.random() * 8, r: Math.random() * 6, s: (Math.random() - .5) * .24, f: Math.random() * 6, fs: .08 + Math.random() * .12, c: cols[i % cols.length], round: i % 5 === 0 }; });
    const t0 = performance.now(), last = big ? 4200 : 2600; let was = t0;
    const fall = now => {
      if (!c.isConnected) return; const e = now - t0, dt = Math.min(3, (now - was) / 16.7); was = now; x.clearRect(0, 0, W, H); if (e > last) return c.remove();
      x.globalAlpha = Math.min(1, (last - e) / 700);
      for (const b of bits) { if (e < b.late) continue; b.vx *= .985 ** dt; b.vy = Math.min(b.vy + .3 * dt, 3.4); b.x += (b.vx + Math.sin(b.f) * .7) * dt; b.y += b.vy * dt; b.r += b.s * dt; b.f += b.fs * dt; x.save(); x.translate(b.x, b.y); x.rotate(b.r); x.scale(1, Math.cos(b.f)); x.fillStyle = b.c; x.beginPath(); b.round ? x.arc(0, 0, b.w / 2, 0, 7) : x.roundRect(-b.w / 2, -b.h / 2, b.w, b.h, 2); x.fill(); x.restore(); }
      requestAnimationFrame(fall);
    };
    requestAnimationFrame(fall);
  };
  const endTour = () => {
    if (!tour) return; state = JSON.parse(tour.back); setClock(state.day); tour = null; next = null; trail = []; pop = ''; hideToast(); $('panel').close(); $('menu').close();
    tourEl.hidePopover(); $('paper')?.remove(); tourEl.classList.remove('moving', 'used'); document.body.append(tourEl);
    if (location.hash === '#guide') { draw(); $('h1').focus({ preventScroll: true }); scrollTo(0, 0); } else location.hash = 'guide';
    if (!quiet()) $('view').animate({ opacity: [0, 1] }, 300);
  };
  // "Do it for me": show the press or the typing, then really do it
  const doIt = () => {
    const s = now1(), me = tour, i = tour.i, here = () => tour === me && tour.i === i, t = aim(); if (tour.busy === i) return; tour.busy = i;
    const end = () => { if (tour === me) me.busy = null; };
    if (!t) { end(); return toStep(i + 1); }
    if (s.type) {
      if (t.value === s.type) { end(); tour.wait = 0; return; }
      const all = s.type.length, put = n => { if (!here()) return end(); const el = aim(); if (!el) return end(); el.value = s.type.slice(0, n); el.dispatchEvent(new Event('input', { bubbles: true })); if (!tour) return; tour.wait = performance.now() + 500; if (n < all) setTimeout(put, Math.min(160, 1100 / all), n + 1); else end(); };
      return put(quiet() ? all : 1);
    }
    if (!quiet()) (s.press && onScreen(document.querySelectorAll(s.press.replace(/ input$/, ''))) || t).animate({ scale: [1, .95, 1] }, { duration: 420, easing: 'ease-in-out' });
    setTimeout(() => {
      end(); if (!here()) return; const b = s.press ? onScreen(document.querySelectorAll(s.press)) : aim(); if (!b) return toStep(i + 1);
      b.click();
    }, quiet() ? 0 : 320);
  };
  // While a chapter runs: what the light is on works, the rest waits. A tap on the dimmed part makes the way on light up once
  const nudge = () => { const s = now1(), e = s?.tap ? ring : coach.querySelector('[data-coach=next]'); if (!e || tourEl.classList.contains('moving')) return; e.classList.remove('tap', 'hey'); void e.offsetWidth; e.classList.add(e === ring ? 'tap' : 'hey'); };
  document.addEventListener('click', e => {
    if (!tour) return;
    const s = now1(), b = e.target.closest?.('[data-coach]')?.dataset.coach, on = sel => sel && e.target.closest?.(sel);
    if (tourEl.contains(e.target)) {
      e.stopPropagation(); if (b === 'leave') return endTour(); if (tour.go?.wait) return;
      if (b === 'next') toStep(tour.i + 1); else if (b === 'back') toStep(tour.i - 1); else if (b === 'more') startTour(upNext()); else if (b === 'press') doIt(); else if (!b && e.target === shade) nudge();
      return;
    }
    if ((s?.tap || s?.may) && on(s.let || s.at)) { if (!s.type) tour.touched = 1; return; }
    const lit = aim()?.contains(e.target) || (s?.free && on('.pop')), nx = tour.ch.steps[tour.i + 1];
    if (s && !s.tap && lit && !peeking() && nx?.tap && on(nx.let || nx.at)) { Object.assign(tour, { i: tour.i + 1, touched: 1, used: 0, go: { wait: 1 } }); tourEl.classList.add('moving'); return; } // already doing the next step
    if (s?.free && lit && (peeking() ? on('[data-do=close]') && !strayed() : on('button,a,input,select,textarea,label,summary'))) { if (!peeking()) { tour.used = 1; tourEl.classList.add('used'); } return; }
    e.preventDefault(); e.stopPropagation(); nudge();
  }, true);
  for (const kind of ['input', 'change']) document.addEventListener(kind, e => { const s = now1(); if (s?.free && aim()?.contains(e.target)) { tour.used = 1; tourEl.classList.add('used'); } if (!(s?.type && kind === 'input')) return; if (e.target.closest(s.at)) { tour.touched = e.target.value ? 1 : 0; tour.wait = performance.now() + (s.type ? 1100 : 100); if (e.isTrusted && s.type && !s.until) ownWords(!!tour.touched); } }, true); // wait until they stop typing
  // Somebody writes their own sentence: give them time, and let them say when it is finished
  const ownWords = on => { if (on) tour.wait = Infinity; const b = coach.querySelector('.cfoot .btn:last-child'); b.dataset.coach = on ? 'next' : 'press'; b.textContent = on ? 'Next' : 'Type it for me'; b.classList.toggle('main', on); };
  document.addEventListener('keydown', e => {
    if (!tour) return;
    if (e.key === 'Enter' && now1()?.type && !tourEl.contains(e.target)) { e.preventDefault(); tour.wait = 0; return; }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return peeking() && !strayed() ? $('panel').close() : endTour(); }
    if (e.key !== 'Tab') return;
    // Tab goes round the lit part and the note, never to what is dimmed
    const s = now1(), can = 'button:not(:disabled),a[href],input,textarea,select', parts = peeking() ? [] : s?.tap || s?.may ? [...document.querySelectorAll(s.let || s.at)] : s?.free ? [aim()].filter(Boolean) : [], able = parts.flatMap(x => x.matches(can) ? [x] : [...x.querySelectorAll(can)]), all = [...able, ...coach.querySelectorAll('.cfoot button,.ctop button')].filter(x => x.getClientRects().length), at = all.indexOf(document.activeElement);
    e.preventDefault(); all[at < 0 ? (s?.tap && able.length && !e.shiftKey ? 0 : Math.max(0, all.findIndex(x => /next|press|more/.test(x.dataset.coach)))) : (at + (e.shiftKey ? -1 : 1) + all.length) % all.length]?.focus();
  }, true);

  /* ---------- Drawing and events ---------- */
  const pid = () => location.hash.split('/')[1];
  const page = () => { const a = location.hash.slice(1).split('/')[0], ok = role().pages; return PAGES.find(p => p[0] === (ok.includes(a) ? a : ok[0])); };
  const fit = () => { document.querySelectorAll('.lanes .slot').forEach(e => { e.classList.remove('ini'); const n = e.querySelector('b'); const r = document.createRange(); r.selectNodeContents(n); if (n.clientWidth && r.getBoundingClientRect().width > n.clientWidth + .5) e.classList.add('ini'); }); };
  addEventListener('resize', fit);
  document.fonts?.ready.then(fit);
  const draw = focusId => {
    const pub = location.hash === '#book'; document.body.classList.toggle('pub', pub); // the patients' page needs no sign-in
    if (pub) { document.body.classList.add('out'); document.body.classList.remove('night'); const f = focusId || document.activeElement?.id; $('view').innerHTML = bookPage(); if (f) $(f)?.focus({ preventScroll: true }); window.claude?.hot?.snapshot?.(() => tour ? JSON.parse(tour.back) : state); return; }
    document.body.classList.toggle('out', !state.in); if (!state.in) { document.body.classList.remove('night'); grow = true; }
    if (!state.in) { const f = focusId || document.activeElement?.id; $('view').innerHTML = gate(); if (f) $(f)?.focus({ preventScroll: true }); window.claude?.hot?.snapshot?.(() => tour ? JSON.parse(tour.back) : state); return; }
    const p = page(), n = urgent().length, tp = toPay().filter(want).length;
    const keep = focusId || document.activeElement?.id, old = { date: $('cal') ? state.shown : null, top: $('cal')?.scrollTop, reach: $('reach')?.scrollLeft };
    $('view').innerHTML = p[0] === 'today' ? today() : p[0] === 'appointments' ? appointments() : p[0] === 'patients' ? (person(pid()) ? patientPage(person(pid())) : patients()) : p[0] === 'checkout' ? (cur() ? billPage(cur()) : checkout()) : p[0] === 'myday' ? myday() : p[0] === 'reports' ? reports() : p[0] === 'online' ? onlinePage() : p[0] === 'guide' ? guidePage() : closing();
    const lit = p[0] === 'reports'; document.body.classList.toggle('night', lit); $('view').classList.toggle('grow', lit && grow); if (lit && grow) climb(); grow = !lit;
    $('nav').innerHTML = $('nav2').innerHTML = PAGES.filter(p => p[0] !== 'guide' && role().pages.includes(p[0])).map(([id, name, ic]) => `<li><a href="#${id}"${id === p[0] ? ' aria-current="page"' : ''}>${icon(ic)}${name}${id === 'today' && n ? `<b aria-label="${plural(n, 'task')} waiting">${n}</b>` : id === 'checkout' && tp ? `<b aria-label="${tp} ready to pay">${tp}</b>` : ''}</a></li>`).join('');
    $('where').textContent = p[1]; const foot = `<div class="sidefoot">${guideLink()}${sndBtn()}</div>`; $('me').innerHTML = foot + tryAs('role'); $('me2').innerHTML = foot + tryAs('role2'); $('view').classList.toggle('roomy', p[0] === 'appointments');
    fit(); place(old); state.shown = state.date;
    if (keep && $('view').contains($(keep))) $(keep).focus({ preventScroll: true });
    window.claude?.hot?.snapshot?.(() => tour ? JSON.parse(tour.back) : state);
  };
  const toast = (text, go, still) => {
    ping(still ? 'news' : /: paid\.$|^Took |^Finished|day is closed|^Sent to the owner/.test(text) ? 'paid' : 'good');
    $('toast-undo').hidden = !!still;
    $('toast-text').textContent = text;
    $('toast-go').hidden = !go; if (go) $('toast-go').href = '#' + go;
    $('toast').classList.remove('off');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $('toast').classList.add('off'), 10000);
  };
  const hideToast = () => { clearTimeout(toastTimer); $('toast').classList.add('off'); before = null; };

  const finish = (t, yes, note) => {
    before = JSON.stringify(state);
    const said = settle(t, yes, note);
    $('panel').close(); draw(); ($('needs') || $('h1')).focus({ preventScroll: true }); toast(said + '.');
  };

  const becomes = (as, home) => {
    state.role = as; pop = ''; trail = []; hideToast(); $('menu').close(); $('panel').close(); keepIn(as);
    // Someone who treats finished a patient: whoever takes the money hears about it
    const n = state.news && visit(state.news), hear = !care() && n && n.status === 'unbilled' && page()[0] !== 'close' ? () => toast(`${n.patient} is finished. ${peso(want(bill(n.id)))} to pay.`, `checkout/${n.id}`, 1) : null; if (!care()) state.news = '';
    const to = home ? role().pages[0] : page()[0];
    if (to !== location.hash.slice(1).split('/')[0]) { next = hear; location.hash = to; } else hear && setTimeout(hear);
    if (home && as !== 'owner') state.date = 0;
    draw(); $('h1').focus({ preventScroll: true }); scrollTo(0, 0);
    // The first time in a role: the welcome after signing in, a question after only switching person
    if (guide() && !learnt().seen && page()[0] !== 'guide') home ? hello(0) : offer1();
  };
  const DO = {
    cal: () => { state.view = 'cal'; draw('v-cal'); },
    tonow: () => { toNow(1); $('cal').focus({ preventScroll: true }); },
    list: () => { state.view = 'list'; draw('v-list'); },
    'new': () => openBook({ mode: 'new', day: Math.max(0, state.date) }),
    showall: () => { state.only = ''; draw('count'); },
    remind: () => { rmOpen = null; openRemind(); },
    wordall: () => { D().wording = D().texts[rmOpen]; D().texts = {}; again('r-' + rmOpen); },
    wordback: () => { delete D().texts[rmOpen]; again('rm-text'); },
    wordfirst: () => { D().wording = ''; again('r-' + rmOpen); },
    sale: () => newSale(),
    discard: () => { before = JSON.stringify(state); const was = before; delete D().bills[cur().id]; next = () => { toast('Sale discarded.'); before = was; }; location.hash = 'checkout'; },
    discount: () => openOff(),
    nodiscount: () => { before = JSON.stringify(state); const b = cur(), v = ofVisit(b); if (b.off.state === 'ok' && v && !v.pack && v.full) v.price = v.full; b.off = null; pay.got = null; draw('h1'); toast('Discount removed.'); },
    fullprice: () => { before = JSON.stringify(state); const b = cur(), t = asked(b); D().tasks = D().tasks.filter(x => x !== t); pay.got = null; draw('h1'); toast('Discount request withdrawn.'); },
    settle: () => settleFree(),
    signout: () => { state.in = 0; pop = who = pin = ''; tries = TRIES; trail = []; hideToast(); $('menu').close(); $('panel').close(); keepIn(''); draw(); $('h1').focus({ preventScroll: true }); scrollTo(0, 0); },
    copylink: async () => { let ok = true; try { await navigator.clipboard.writeText(LINK); } catch { ok = false; } $('cl-say').textContent = ok ? 'Copied' : 'Copy it by hand'; setTimeout(() => { if ($('cl-say')) $('cl-say').textContent = 'Copy link'; }, 2500); },
    bookagain: () => { obk.done = null; draw(); $('h1').focus({ preventScroll: true }); },
    leavebook: () => { obk.done = null; location.hash = state.in && owner() ? 'online' : ''; if (!location.hash) draw(); },
    asdesk: () => { obk.done = null; state.role = 'desk'; state.in = 1; state.date = 0; keepIn('desk'); location.hash = 'appointments'; },
    forgot: () => tellMe('Forgot your PIN?', who === 'owner' ? [['smartphone', 'You get a code on your own phone.'], ['lock', 'Type it here and choose a new PIN.']] : [['store', 'Ask an owner. They can clear your PIN in a few seconds.'], ['lock', 'You choose a new one yourself, so nobody else knows it.']]),
    notlisted: () => tellMe('My name is not here', [['store', 'An owner adds new people, with their job and mobile number.'], ['smartphone', 'The first time on a phone or computer, you type a code sent to that number.'], ['check', 'After that, your name is on this page.']]),
    refund: () => openRefund(),
    recount: () => { D().close.counted = null; draw('p-1000'); },
    out: () => openOut(),
    skip: () => { state.day = 'evening'; DO.reset(); },
    newpayer: () => { const b = cur(), q = b.find.trim(); openPerson({ ...(/\d{3}/.test(q) ? { phone: q } : { name: q }), forBill: b.id }); },
    addp: () => openPerson(),
    newfrom: () => openPerson(/\d{3}/.test(state.q) ? { phone: state.q } : { name: state.q.trim() }),
    edit: () => openPerson(person(pid())),
    sign: () => { before = JSON.stringify(state); const p = person(pid()); p.signed = true; after1(`${p.name} signed the privacy notice.`); },
    history: () => { state.history = !state.history; draw('history'); },
    retreat: () => { bk.find = ''; bk.cat = ''; setBook({ sid: '' }, 'bk-service'); },
    change: () => { bk.name = ''; bk.known = false; bk.phone = ''; drawBook('bk-name'); },
    close: () => $('panel').close(),
    'close-menu': () => $('menu').close(),
    all: () => { state.all = true; draw('needs'); },
    earlier: () => { state.earlier = !state.earlier; draw('earlier'); },
    reset: () => { const { view, date } = state; const { role } = state; state = { ...fresh(state.day), view, date, role, in: 1 }; hideToast(); draw('reset'); scrollTo(0, 0); },
    sound: () => { snd = !snd; try { localStorage.setItem('mb-sound', snd ? 'on' : 'off'); } catch {} document.querySelectorAll('.snd').forEach(b => { b.setAttribute('aria-pressed', !!snd); b.title = snd ? 'Sound is on' : 'Sound is off'; b.querySelector('use').setAttribute('href', snd ? '#i-volume-2' : '#i-volume-x'); }); if (snd) ping('good'); },
    undo: () => { ping('undo'); if (before) { state = JSON.parse(before); setClock(state.day); } pay.got = null; hideToast(); draw(); $('h1').focus({ preventScroll: true }); },
  };

  document.addEventListener('click', e => {
    if ((e.target.id === 'panel' && !bk) || e.target.id === 'menu') return e.target.close(); // tap outside
    const b = e.target.closest('button,a'), out = pop && pop !== 'bkday' && !e.target.closest('.pop,[data-pop]');
    if (out) shutPop();
    if (!b) { if (out) return; const c = e.target.closest('.col'), t = c && timeAt(c, e); if (t) bk && bk.mode !== 'walkin' ? setBook({ day: state.date, t, who: bk.sid && !service(bk.sid).who.includes(c.dataset.col) ? bk.who : c.dataset.col }) : openBook({ mode: 'new', day: state.date, t, who: c.dataset.col }); return; }
    const { do: act, task, visit: vis, settle: how, day, date, status, move, cancel, known, slot: sl, copy: cp, yes, filter, longer, bookfor, rm, add, put, qty, got, payer, usepack, sell, redo, pop: small, mon: turn, bkday, only, as, who: w1, key: k1, see, spot, ways, jump, gone, okoff, bought, bought1, rp, rep: rday } = b.dataset;
    if (b.dataset.tour) startTour(+b.dataset.tour);
    else if (b.dataset.hello) b.dataset.hello === 'x' ? $('hello').close() : hello(+b.dataset.hello);
    else if (rp) repDo(rp);
    else if (rday) repDay(+rday);
    else if (act) DO[act]();
    else if (small) { pop = pop === small ? '' : small; mon = null; first1 = null; if (small === 'bkday') drawBook('bk-day'); else { draw(b.id); $(b.id)?.focus(); if (pop) (onScreen(document.querySelectorAll('.pop [aria-pressed=true]')) || onScreen(document.querySelectorAll('.pop button:not(:disabled)')))?.focus({ preventScroll: true }); } }
    else if (turn) { mon = turn; if (pop === 'bkday') drawBook(b.id); else draw(b.id); }
    else if (bkday) { pop = ''; setBook({ day: +bkday }, 'bk-day'); }
    else if (only !== undefined) { state.only = only; pop = ''; draw('count'); const f = only && $('cal') && dayVisits(state.date).filter(v => kindOf(v) === only).sort((a, b) => a.t - b.t)[0]; if (f) peek(f.t, f.len); }
    else if (as) becomes(as);
    else if (w1 !== undefined) { const was = who; who = w1; pin = ''; tries = TRIES; draw(); (w1 ? $('key-1') : $('who-' + was))?.focus({ preventScroll: true }); scrollTo(0, 0); }
    else if (k1) key(k1);
    else if (b.dataset.look) { state.look = b.dataset.look; draw(b.id); }
    else if (see && page()[0] === 'today') { state.see = state.see === see ? '' : see; draw('see-' + see); document.querySelector('.reach .slot:not(.dim)')?.scrollIntoView({ block: 'nearest', inline: 'center' }); }
    else if (see) { state.date = 0; state.only = see; next = () => { const f = $('cal') && D().visits.filter(v => kindOf(v) === see).sort((a, b) => a.t - b.t)[0]; if (f) peek(f.t, f.len); }; location.hash = 'appointments'; }
    else if (spot) { const v = visit(spot); state.date = dayOf(spot); state.only = ''; $('panel').close(); next = () => { state.fresh = spot; draw(); state.fresh = null; $('cal') || document.querySelector(`[data-visit="${v.id}"]`)?.scrollIntoView({ block: 'center' }); }; location.hash = 'appointments'; }
    else if (ways) openPays(ways);
    else if (jump) { const x = $(jump), card = x.closest('.part') || x; card.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'instant' : 'smooth' }); card.classList.remove('flash'); void card.offsetWidth; card.classList.add('flash'); const f = x.matches('input') ? x : x.querySelector('input,button,a'); f?.focus({ preventScroll: true }); }
    else if (gone) goneMoney(gone);
    else if (okoff) finish(D().tasks.find(t => t.id === okoff), true, '');
    else if (bought) { before = JSON.stringify(state); const [x] = D().reorder.splice(+bought, 1); draw(); $('needs').focus({ preventScroll: true }); toast(`${x}: bought.`); }
    else if (bought1) openBuy(bought1);
    else if (task && D().tasks.find(t => t.id === task).kind === 'close') location.hash = 'close';
    else if (task) { if ($('panel').open) $('panel').close(); openTask(task); }
    else if (vis) listed(() => openVisit(vis));
    else if (filter) { state.filter = filter; draw('f-' + filter); }
    else if (add) openAdd(add);
    else if (put) putItem(...put.split(' '));
    else if (qty) { const [i, n] = qty.split(' ').map(Number), l = cur().items; before = JSON.stringify(state); l[i].qty += n; pay.got = null; if (!l[i].qty) { l.splice(i, 1); draw('h1'); toast('Removed from the bill.'); } else draw(); }
    else if (got) { pay.got = plain(+got); pay.err = ''; draw(); document.querySelector(`[data-got="${got}"]`)?.focus({ preventScroll: true }); }
    else if (payer) { cur().patient = person(payer).name; pay.err = ''; draw('h1'); }
    else if (usepack !== undefined) usePack(usepack);
    else if (sell) newSale(person(sell).name);
    else if (longer) openMore(...longer.split(' '));
    else if (bookfor) { const [id, sid = ''] = bookfor.split(' '), p = person(id); openBook({ mode: 'new', day: 0, name: p.name, phone: p.phone, known: true, sid }); }
    else if (date && +date === state.date && !state.date && $('cal') && !pop) toNow(1);
    else if (date) { const inPop = !!b.closest('.pop'); pop = ''; state.only = ''; state.date = +date; draw(inPop ? 'pickday' : b.id); if (!$(b.id)?.matches(':enabled')) $('d' + date)?.focus({ preventScroll: true }); if (bk && bk.mode !== 'walkin' && +date >= 0) setBook({ day: +date }); }
    else if (status) setStatus(...status.split(' '));
    else if (move) { const v = visit(move); openBook({ mode: 'move', id: move, name: v.patient, known: true, sid: sidOf(v), who: v.who, day: dayOf(move) }); }
    else if (redo) { const v = visit(redo); openBook({ mode: 'new', day: 0, name: v.patient, phone: v.phone || byName(v.patient)?.phone || '', known: true, sid: sidOf(v) }); }
    else if (cancel) cancelVisit(cancel);
    else if (known) { const p = person(known); bk.name = p.name; bk.phone = p.phone; bk.known = true; bk.err = ''; drawBook('bk-service'); }
    else if (sl) { const [d, t, w] = sl.split(' '); setBook({ day: +d, t: +t, who: w }, 'bk-save'); }
    else if (cp) copyFor(cp);
    else if (rm) { rmOpen = rm; again('o-' + rm); }
    else if (yes) { visit(yes).status = 'booked'; rmOpen = toRemind().sort((a, b) => a.t - b.t)[0]?.id || yes; again('r-' + rmOpen); }
    else if (day) { state.day = day; DO.reset(); $('day-' + day)?.focus({ preventScroll: true }); }
    else if (how) {
      const t = D().tasks.find(x => x.id === openId), k = TASK[t.kind], note = $('note')?.value.trim() || '';
      if (how === 'no' && k.noNeedsNote && !note) {
        $('err').textContent = k.noNeedsNote; $('opt').textContent = '(needed)';
        $('note').setAttribute('aria-invalid', 'true'); $('note').focus();
        return;
      }
      finish(t, how === 'yes', note);
    }
  });
  document.addEventListener('submit', e => { e.preventDefault(); const id = e.target.id;
    if (id === 'pay') takePay(); if (id === 'off') saveOff(); if (id === 'back') saveRefund(e.target); if (id === 'invoice') saveInvoice(); if (e.target.dataset.inv) { const at = e.target.dataset.inv; saveInvoice(D().bills[at], 'n-' + at); } if (id === 'count') saveCount(); if (id === 'out') saveOut(); if (id === 'shut') saveClose();
    if (id === 'ask1') askFor(); if (id === 'book') saveBook(); if (id === 'person') savePerson(); if (id === 'more') saveMore(e.target);
    if (id === 'addnote') {
      const text = $('cnote').value.trim(), p = person(pid());
      if (!text) { $('cnote-err').textContent = 'Write the note first.'; return $('cnote').focus(); }
      before = JSON.stringify(state);
      p.clinical ||= { allergies: 'Not asked yet', conditions: 'Not asked yet', medicines: 'Not asked yet', skin: 'Not assessed yet', notes: [] };
      p.clinical.notes.unshift([TODAY, by(), text]); draw(); toast('Note signed and saved.');
    } });
  document.addEventListener('toggle', e => { if (e.target.id === 'log') state.logOpen = e.target.open; }, true);
  $('open-menu').addEventListener('click', () => $('menu').showModal());
  $('menu').addEventListener('click', e => { if (e.target.closest('a')) $('menu').close(); }); // also when it is the page already open
  $('menu').addEventListener('close', () => { if (pop === 'role') shutPop(); });
  addEventListener('hashchange', e => { if (tour && !tour.nav && !tour.touched && !tour.used) return endTour(); if (tour) { tour.nav = 0; tour.came = page()[0]; } const was = new URL(e.oldURL).hash.slice(1) || role().pages[0]; const to = location.hash.slice(1), at = trail.indexOf(to); if (at >= 0) trail = trail.slice(0, at); else if (!to.includes('/')) trail = []; else if (was !== to) trail.push(was); hideToast(); resume = null; state.see = ''; $('menu').close(); $('panel').close(); draw(); state.history = false; pay = { how: 'Cash', got: null, ref: '', seen: false, err: '' }; scrollTo(0, 0); if ($('cal') && !bk) state.date ? 0 : toNow(); ($('q') && wide() ? $('q') : $('h1')).focus({ preventScroll: true }); if (next) { const go = next; next = null; go(); } });

  const start = old => { if (old?.data?.close && old.data.days?.[SPAN[0]] && old.data.shop && old.data.online) { state = old; if (!ROLES[state.role]) state.role = 'owner'; setClock(state.day); } else { let as = new URLSearchParams(location.search).get('as'); try { as ||= sessionStorage.getItem('mb-as'); } catch {} if (ROLES[as]) { state.role = as; state.in = 1; } } draw(); };
  window.claude?.hot?.ready ? window.claude.hot.ready(start) : start();
}
