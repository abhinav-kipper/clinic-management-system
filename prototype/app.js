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
  const role = () => ROLES[state.role], care = () => !!role().staff, medic = () => state.role === 'doctor', owner = () => state.role === 'owner', by = () => role().as;

  let state = null;
  let before = null, toastTimer = 0, openId = null, pop = '', mon = null; // pop: which small window is open, mon: the month it shows
  // Treatments share three rooms; consultations use the doctor's own room.
  const rooms = list => { [...list].sort((a, b) => a.t - b.t).forEach((v, i, all) => { v.room = inDoctors(serviceOf(v)) ? 'Doctor’s room' : ['Room 1', 'Room 2', 'Room 3'].find(r => !all.slice(0, i).some(x => x.room === r && x.t + x.len > v.t)); }); return list; };
  const setClock = day => { NOW = DAYS[day][2] || NOON; };
  const fresh = day => { setClock(day); const d = DAYS[day][1](); d.outs ||= []; d.close = { pieces: {}, counted: null, ok: {}, stage: 'open', why: '' }; d.people = PEOPLE(); d.days = WEEK(d.people); Object.values(d.days).forEach(rooms); rooms(d.visits); d.made = 3; d.calls ||= []; [d.visits, ...Object.values(d.days)].flat().forEach(v => fillIn(v, d.people)); d.payments.forEach((p, k) => { p.id ||= 'm' + k; }); d.shop = SHOP(d.days, d.people); d.cancelled = []; d.reminded = {}; d.texts = {}; d.wording = ''; d.online = { on: 1, hide: ['tattoo', 'scar'], prices: 1 }; const mon = 6; d.days[mon].push({ ...book('o1', at(15), 'joy', 'Joana Perez', 'signature', 'unsure', 'To pay on the day', { pack: '', online: 1, from: 'Google Maps', phone: '0917 000 0852' }), room: 'Room 1' }); return { day, data: d, date: 0, view: null, earlier: false, all: false, q: '', filter: 'all', role: 'owner' }; };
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

  /* ---------- Several treatments in one visit, and how long each one takes ---------- */
  // Every treatment has its own time, person and room. The ones of one visit share a group, named after one of them, and one bill.
  const partsOf = v => v?.group ? dayVisits(dayOf(v.id)).filter(x => x.group === v.group).sort((a, b) => a.t - b.t) : v ? [v] : [];
  const GOING = ['booked', 'unsure', 'here', 'now'], MOVES = ['booked', 'unsure', 'here', 'noshow'];
  const toDo = v => partsOf(v).filter(x => GOING.includes(x.status));
  const waits = v => v.status === 'unbilled' && !!v.group && toDo(v).length > 0; // finished, but the patient has more to do before paying
  const stand = v => waits(v) ? 'done' : v.status;
  const nth = v => { if (!v.group) return ''; const l = partsOf(v); return `${l.indexOf(v) + 1} of ${l.length}`; };
  // When treatments leave the group (cancelled, or moved to another day), the bill stays with the ones that remain
  const splitOff = gone => {
    const g = gone[0].group; if (!g) return;
    const stay = partsOf(gone[0]).filter(x => !gone.includes(x)); if (!stay.length) return;
    const lead = stay.find(x => x.id === g) || stay[0], d = D();
    if (lead.id !== g) { const b = d.bills[g]; if (b) { delete d.bills[g]; d.bills[lead.id] = { ...b, id: lead.id, visit: lead.id }; } d.payments.forEach(p => { if (p.bill === g) p.bill = lead.id; }); d.tasks.forEach(t => { if (t.visit === g) t.visit = lead.id; if (t.bill === g) t.bill = lead.id; }); }
    const tie = l => l.forEach(x => { if (l.length > 1) x.group = l.includes(lead) ? lead.id : l[0].id; else delete x.group; }); tie(stay); tie(gone);
  };
  // The person who treats presses start and end. The clock of this practice version stands still, so the seconds come from the real one.
  const LOADED = Date.now(), startOf = v => (v.real || LOADED) - (NOW - v.began) * 6e4, minsOf = v => v.took ?? Math.max(1, Math.round((Date.now() - startOf(v)) / 6e4)), till = v => (v.status === 'now' ? v.began ?? v.t : v.t) + v.len;
  const stopped = v => { v.took = minsOf(v); delete v.real; const b = D().bills[v.group || v.id]; if (b?.done || !v.price && !(b?.items.length && sums(b).due)) { v.status = 'done'; if (v.pack) v.pay = 'Used one package session'; } else { v.status = 'unbilled'; v.pay = 'Ready for checkout'; } };
  const hms = ms => { const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(s % 60).padStart(2, '0')}`; };
  const ticker = v => { const s = Date.now() - startOf(v), over = s > v.len * 6e4; return `<div class="ticker ${over ? 'over' : ''}" data-from="${startOf(v)}" data-len="${v.len}"><span>Started ${clock(v.began)}</span><b role="timer">${hms(s)}</b><small>of ${v.len} min</small><div class="fill" aria-hidden="true"><i style="width:${Math.min(100, s / v.len / 600)}%"></i></div></div>`; };
  setInterval(() => document.querySelectorAll('.ticker').forEach(e => { const s = Date.now() - e.dataset.from, n = +e.dataset.len; e.querySelector('b').textContent = hms(s); e.querySelector('i').style.width = Math.min(100, s / n / 600) + '%'; e.classList.toggle('over', s > n * 6e4); }), 1000);
  const chain = v => v.group ? `<ol class="chain" aria-label="Treatments in this visit">${partsOf(v).map(x => `<li><button type="button" data-visit="${x.id}"${x === v ? ' aria-current="true"' : ''}><time>${clock(x.t)}</time><span><b>${esc(x.service)}</b><small>${staff(x.who).short}</small></span>${x.status === 'booked' ? '' : `<span class="tag ${look(x)[1]}">${look(x)[0]}</span>`}</button></li>`).join('')}</ol>` : '';

  const look = v => waits(v) ? ['Finished', 'ok'] : care() && v.status === 'unbilled' ? STATUS.done : [v.status === 'unbilled' && held(bill(v.id)) ? 'Owner to decide' : partPaid(v) ? 'Part paid' : STATUS[v.status][0], STATUS[v.status][1]];

  /* ---------- What each task says ---------- */
  // A discount always keeps its share of the bill (pct). When pesos were typed, those are kept too, and are what people read.
  const cutOn = (x, sub) => r2(Math.min(x.base ?? x.price, sub) * x.pct / 100), cut = t => cutOn(t, t.price);
  const offAmt = (x, sub = Infinity) => x.pesos ? `₱${plain(cutOn(x, sub))}` : `${+x.pct.toFixed(2)}%`;
  const TASK = {
    close: { icon: 'wallet' },
    discount: {
      icon: 'tag', title: t => `Approve ${offAmt(t)} off?`,
      line: t => `${esc(t.patient)}, ${esc(t.service)}. ${money(t.price)} becomes ${money(t.price - cut(t))}.`,
      facts: t => { const b = bill(t.bill || t.visit), sub = b ? sums(b).sub : t.price, c = cutOn(t, b ? sums(b).may : sub); return [['Patient', esc(t.patient)], ['Service', esc(b ? what(b) : t.service)], ['Normal price', money(sub)], [`Discount, ${t.pesos ? 'about ' : ''}${t.pesos ? Math.round(t.pct) || 'under 1' : +t.pct.toFixed(2)}%`, money(-c)], ['Patient pays', money(sub - c), 1], ['Asked by', `${t.by}, ${clock(t.t)}`], ['Reason given', esc(t.why)]]; },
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
      line: t => `${esc(t.patient)}, ${money(t.amount)}.${t.ref ? ` Reference ${esc(t.ref)}.` : ''}`,
      intro: t => `Open the clinic’s ${t.how === 'Bank transfer' ? 'bank account' : 'GCash'} and look for this payment. A screenshot from the patient is not enough.`,
      facts: t => [['Patient', esc(t.patient)], ['Amount', money(t.amount), 1], ['Reference', esc(t.ref || 'On the photo')], ['For', esc(t.what)], ['Recorded', clock(t.t)]],
      yes: 'Yes, the money is there', no: 'I can’t find it',
    },
    unbilled: {
      icon: 'receipt-text', bad: 1, title: () => 'Treatment done but not paid',
      line: t => `${esc(t.patient)}, ${esc(t.service)}, ${money(t.price)}.`,
      facts: t => [['Patient', esc(t.patient)], ['Treatment', esc(what(bill(t.visit)))], ['To pay', money(want(bill(t.visit))), 1], ['Done by', `${esc(t.staff)}, finished ${clock(t.t)}`]],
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

  /* ---------- The owner asks the front desk: call somebody, or look at a booking the owner made ---------- */
  const callKind = { call: ['phone', 'Call'], text: ['message-circle', 'Message'], new: ['calendar-plus', 'New booking'], moved: ['calendar-days', 'Moved'], cancelled: ['x', 'Cancelled'], added: ['plus', 'Treatment added'], no: ['x', 'Declined'] };
  const toDesk = () => D().calls.filter(c => !c.done), onVisit = c => c.kind !== 'cancelled' && c.visit && visit(c.visit), whenOf = v => `${dayOf(v.id) ? `${DATES[dayOf(v.id)].wd} ${DATES[dayOf(v.id)].n}` : 'Today'}, ${clock(v.t)}`;
  const callLine = c => { const v = onVisit(c); return ['cancelled', 'no'].includes(c.kind) ? `${callKind[c.kind][1]}, ${c.was.replaceAll('<br>', ' and ')}` : v ? `${callKind[c.kind][1]}, ${whenOf(v)}` : `${callKind[c.kind][1]}${c.tries ? ', no answer yet' : ''}`; };
  // Something the owner changed in the calendar, so the front desk is not surprised by it
  const tellDesk = (kind, v, was, rest) => {
    if (!owner()) return; if (kind === 'cancelled' && !rest) D().calls = D().calls.filter(c => !(c.done && c.kind !== 'cancelled' && c.visit === (v.group || v.id)));
    const l = D().calls, old = l.find(c => c.visit === (v.group || v.id) && !c.done);
    if (old?.kind === 'new' && rest) return; // the other treatments of a new booking are still coming
    if (old) { D().calls = l.filter(c => c !== old); if (old.kind === 'new' && kind === 'cancelled') return; if (old.kind === 'new') kind = 'new'; }
    D().calls.unshift({ id: 'q' + (state.n = (state.n || 0) + 1), kind, visit: v.group || v.id, patient: v.patient, was, note: '', t: NOW, tries: 0 });
  };
  // A no from the owner comes with a reason, and the front desk has to be able to explain it
  const tellNo = (t, was, note) => D().calls.unshift({ id: 'q' + (state.n = (state.n || 0) + 1), kind: 'no', bill: t.bill || t.visit, patient: t.patient, was, note, t: NOW, tries: 0 });
  const callCard = () => { const l = D().calls; return `<section class="card fordesk"><h2 id="fordesk" tabindex="-1">For the front desk ${l.length ? `<span class="num">${l.length}</span>` : ''}</h2>${l.length ? `<ul class="lines">${l.map(c => `<li><button class="line" id="${c.id}" data-callopen="${c.id}"><span class="mark">${icon(callKind[c.kind][0])}</span><span class="what"><strong>${esc(c.patient)}</strong><small>${esc(c.said || c.note || callLine(c))}</small></span><span class="tag ${c.done ? 'ok' : c.tries ? 'warn' : ''}">${c.done ? 'Done' : c.tries ? 'No answer' : 'Sent'}</span>${icon('chevron-right')}</button></li>`).join('')}</ul>` : ''}<button class="btn soft wide" id="askdesk" data-callfor="">${icon('phone')}Ask them to call somebody</button></section>`; };
  const callStrip = () => { const l = toDesk(); return l.length ? `<div class="ready calls" role="group" aria-label="From the owner"><span class="lab">From the owner</span>${l.slice(0, 3).map(c => `<button class="guest" id="s-${c.id}" data-callopen="${c.id}"><span class="ring"><i>${icon(callKind[c.kind][0])}</i></span><span><b>${esc(c.patient.split(' ').slice(0, 2).join(' '))}</b><small>${callLine(c)}</small></span>${icon('chevron-right')}</button>`).join('')}${l.length > 3 ? `<button class="btn" data-callopen="${l[3].id}">+${l.length - 3} more</button>` : ''}</div>` : ''; };
  const openCall = id => {
    const c = D().calls.find(x => x.id === id), v = onVisit(c), p = byName(c.patient), ask = ['call', 'text'].includes(c.kind), mine1 = owner(), num = c.phone || p?.phone || v?.phone;
    $('panel').innerHTML = `<div class="panel">${panelHead(ask ? `${callKind[c.kind][1]} ${esc(c.patient)}` : callKind[c.kind][1])}<div class="pbody" id="callbox" data-id="${id}">${c.note ? `<p class="quote1">${esc(c.note)}</p>` : ''}${facts([...(ask ? [] : [['Patient', esc(c.patient)]]), ...(num ? [['Mobile', `<a href="tel:${digits(num)}">${esc(num)}</a>`, ask]] : []), ...(v ? [['Treatment', partsOf(v).map(x => esc(x.service)).join('<br>')], ['When', whenOf(v), 1], ['With', staff(v.who).name]] : c.was ? [[c.kind === 'no' ? 'Asked for' : 'Was', c.was, 1]] : []), ...(c.kind === 'moved' && v?.moved ? [['Before', v.moved.replace(/^From /, '').replace(/^t/, 'T')]] : []), ['From', `Owner, ${clock(c.t)}`], ...(c.tries ? [['Tried', `${plural(c.tries, 'time')}, last at ${clock(c.tried)}`]] : []), ...(c.done ? [['Done', `${clock(c.done)}, ${esc(c.by)}`]] : []), ...(c.said ? [['Answer', esc(c.said)]] : [])])}
      ${ask && !mine1 && !c.done ? '<label for="call-said">Answer for the owner <span>(optional)</span></label><textarea id="call-said"></textarea>' : ''}<div class="links">${p ? `<a class="btn" href="#patients/${p.id}">Patient page</a>` : ''}${v ? `<button class="btn" data-visit="${v.id}">Appointment</button>` : ''}${c.bill && bill(c.bill) ? `<a class="btn" href="#checkout/${c.bill}">See the bill</a>` : ''}</div></div>
      <div class="pfoot">${c.done || mine1 ? `<button class="btn big" data-calldone="${id} off">${c.done ? 'Remove from the list' : ask ? 'Take it back' : 'Remove this note'}</button><button class="btn big" data-do="close">Close</button>` : `<button class="btn main big" id="call-ok" data-calldone="${id} yes">${ask ? c.kind === 'call' ? 'I have called' : 'Message sent' : 'I have seen it'}</button>${ask ? `<div class="mini"><button class="btn" data-calldone="${id} no">No answer</button><button class="btn" data-calldone="${id} book">Book a time</button></div>` : ''}`}</div></div>`;
    show(true);
  };
  const callDone = (id, how) => {
    const c = D().calls.find(x => x.id === id), said = $('call-said')?.value.trim() || ''; before = JSON.stringify(state); const was = before;
    if (how === 'book') { before = null; const p = byName(c.patient); if (said) c.said = said; $('panel').close(); return openBook({ mode: 'new', day: 0, name: c.patient, phone: p?.phone || c.phone || '', known: !!p, fresh: !p, call: id }); } // done once it is really booked
    if (how === 'off') { D().calls = D().calls.filter(x => x !== c); return after1(c.done ? 'Removed from the list.' : `Taken back. The front desk no longer sees it.`); }
    if (said) c.said = said;
    if (how === 'no') { c.tries++; c.tried = NOW; return after1(`${c.patient}: no answer. It stays on your list.`); }
    c.done = NOW; c.by = by();
    after1(['call', 'text'].includes(c.kind) ? `Done. The owner sees that ${c.patient} was ${c.kind === 'call' ? 'called' : 'messaged'}.` : 'Seen. The owner knows.'); before = was;
  };
  let cf = null;
  const drawAsk = focusId => {
    const bad = k => cf.err === k ? ' aria-invalid="true" aria-describedby="cl-err"' : '', err = (k, t) => cf.err === k ? `<p class="err" id="cl-err" role="alert">${t}</p>` : '';
    $('panel').innerHTML = `<form class="panel" id="callform" novalidate autocomplete="off">${panelHead('Ask the front desk')}<div class="pbody"><fieldset class="field"><legend class="sr">What should they do?</legend><div class="picks">${[['call', 'Call'], ['text', 'Message']].map(([k, n]) => `<label><input type="radio" name="clkind" id="cl-${k}" value="${k}"${cf.kind === k ? ' checked' : ''}><span>${n}</span></label>`).join('')}</div></fieldset>
      <div class="field">${cf.pid ? `<label>Who</label><div class="chosen"><div><b>${esc(cf.name)}</b><small>${esc(cf.phone)}</small></div><button type="button" class="btn plain" data-do="callother">Change</button></div>` : `<label for="cl-name">Who</label>${nameField('cl-name', cf.name, bad('name'))}${err('name', 'Choose a patient, or type a name.')}`}</div>
      ${cf.pid ? '' : `<div class="field"><label for="cl-phone">Mobile number</label><input type="tel" id="cl-phone" value="${esc(cf.phone)}" placeholder="0917 000 0000"${bad('phone')}>${err('phone', 'Enter a mobile number, like 0917 123 4567.')}</div>`}
      <label for="cl-note">What is it about?</label><textarea id="cl-note"${bad('note')}>${esc(cf.note)}</textarea>${err('note', 'A few words, so they know what to say.')}</div><div class="pfoot"><button class="btn main big" id="cl-go">Send to the front desk</button></div></form>`;
    if (focusId) $(focusId)?.focus();
  };
  const openAsk = pid1 => { const p = person(pid1); openList = ''; cf = { kind: 'call', pid: p?.id || '', name: p?.name || '', phone: p?.phone || '', note: '', err: '' }; drawAsk(); show(true); $(p ? 'cl-note' : 'cl-name').focus(); };
  const saveAsk = () => {
    const fail = (k, id) => { cf.err = k; drawAsk(id); }, name = cf.name.trim().replace(/\s+/g, ' '), n = mobile(cf.phone), known = named(name);
    if (!/\p{L}/u.test(name)) return fail('name', 'cl-name'); if (!n && (!known || !cf.pid && cf.phone.trim())) return fail('phone', 'cl-phone'); if (!cf.note.trim()) return fail('note', 'cl-note');
    before = JSON.stringify(state);
    D().calls.unshift({ id: 'q' + (state.n = (state.n || 0) + 1), kind: cf.kind, patient: known?.name || name, phone: n || known.phone, note: cf.note.trim(), t: NOW, tries: 0 });
    after1(`Sent. The front desk sees it now.`);
  };
  document.addEventListener('input', e => { if (!cf) return; const { id, value } = e.target; if (id === 'cl-name') { cf.name = value; setList(id, 1); } if (id === 'cl-phone') cf.phone = value; if (id === 'cl-note') cf.note = value; });
  document.addEventListener('change', e => { if (cf && e.target.name === 'clkind') cf.kind = e.target.value; });
  document.addEventListener('click', e => {
    const x = e.target.closest?.('[data-callopen],[data-calldone],[data-callfor],[data-callwho]'); if (!x) return; const { callopen, calldone, callfor, callwho } = x.dataset;
    if (callopen) openCall(callopen); else if (calldone) callDone(...calldone.split(' ')); else if (callwho) { const p = person(callwho); openList = ''; Object.assign(cf, { pid: p.id, name: p.name, phone: p.phone, err: '' }); drawAsk('cl-note'); } else openAsk(callfor);
  });

  /* ---------- What happens when a task is settled ---------- */
  const settle = (t, yes, note) => {
    const v = t.visit && visit(t.visit), d = D();
    let said;
    if (t.kind === 'discount') {
      const b = bill(t.bill || t.visit); if (b) b.off = { pct: t.pct, pesos: t.pesos, base: t.price, why: t.why, state: yes ? 'ok' : 'no' };
      if (yes) { for (const x of partsOf(v)) if (!x.pack) { x.full = x.full || x.price; x.price = r2(x.full - x.full * t.pct / 100); x.pay = `To pay ${peso(x.price)}, ${offAmt(t)} discount approved`; } said = `Approved ${offAmt(t)} discount for ${t.patient}`; }
      else { partsOf(v).forEach(x => { x.pay = 'Discount declined'; }); said = `Declined ${offAmt(t)} discount for ${t.patient}`; }
      if (yes && b && !b.done) { d.tasks = d.tasks.filter(x => x !== t); if (!sums(b).due && !needsName(b)) { finishBill(b); b.just = false; } } // already paid at the lower price, or free
    } else if (t.kind === 'refund') {
      if (yes) { d.payments.push({ how: t.how, amount: -t.amount, bill: t.bill, t: NOW, by: 'Owner' }); gaveBack(bill(t.bill), t.how); said = `Approved ${peso(t.amount)} refund for ${t.patient}`; }
      else said = `Declined ${peso(t.amount)} refund for ${t.patient}`;
    } else if (t.kind === 'gcash') {
      if (yes) { delete d.payments.find(p => p.id === t.payment).unchecked; d.close.ok[t.how || 'GCash'] = false; if (v) v.pay = `${peso(t.amount)} paid in advance by GCash`; said = `Checked ${t.how || 'GCash'} ${peso(t.amount)} from ${t.patient}`; }
      else { t.missing = true; said = `Could not find ${t.how || 'GCash'} ${peso(t.amount)} from ${t.patient}`; }
    } else if (t.kind === 'extend') {
      said = yes ? extend(t.pid, t.pack, t.ends) : `Declined more time for ${t.patient}`;
    } else if (t.kind === 'unbilled') {
      if (yes) { t.asked = true; said = `Asked the front desk to take payment from ${t.patient}`; }
      else { const b = bill(v.id); partsOf(v).filter(x => x.status === 'unbilled' && !x.pack).forEach(x => { x.price = x.full = 0; x.pay = 'No charge, approved by the owner'; }); b.off = null; const owes = sums(b).due > 0; partsOf(v).forEach(x => { if (x.status === 'unbilled' && !owes) x.status = 'done'; }); if (!owes && sums(b).pays.length && !sums(b).over) finishBill(b); said = `No charge approved for ${t.patient}`; }
    } else {
      if (yes) d.reorder.push(t.item);
      said = yes ? `Added ${t.item} to the reorder list` : `Left ${t.item} for later`;
    }
    if (!yes && ['discount', 'refund', 'extend'].includes(t.kind)) { tellNo(t, { discount: () => `Discount of ${offAmt(t)}`, refund: () => `Refund of ${peso(t.amount)}`, extend: () => 'More time on the package' }[t.kind](), note); const b = t.kind === 'discount' && bill(t.bill || t.visit); if (b?.off) b.off.said = note; }
    if (!t.missing && !(t.kind === 'unbilled' && yes)) d.tasks = d.tasks.filter(x => x !== t);
    d.log.unshift({ t: NOW, said, note, go: t.pid ? `patients/${t.pid}` : t.bill || t.visit ? `checkout/${t.bill || t.visit}` : '' });
    return said;
  };

  /* ---------- Today ---------- */
  const pct = m => (m - OPEN) / (CLOSE - OPEN) * 100;
  const nick = n => { const p = core(n).split(' '); return `${esc(p[0])}<em> ${esc(p[p.length - 1][0])}.</em>`; };
  const initials = n => { const p = core(n).replace(/[^\p{L}\d ]/gu, '').trim().split(/ +/); return p[0] ? p[0][0] + p[p.length - 1][0] : '?'; }; // letters and digits only: patients type their own names online
  const staff = id => STAFF.find(s => s.id === id);
  const checked = () => D().payments.filter(p => !p.unchecked);

  const slot = (v, style = '') => {
    const label = `${clock(v.t)}, ${v.patient}, ${v.service}, ${staff(v.who).short}, ${look(v)[0]}`;
    const gone = Math.max(0, Math.min(100, (NOW - (v.began ?? v.t)) / v.len * 100));
    return `<button class="slot s-${stand(v)} w-${v.who} ${seeing() && kindToday(v) !== seeing() ? 'dim' : ''}" data-visit="${v.id}" style="left:${pct(v.t)}%;width:calc(${v.len / 7.2}% - 3px);--p:${gone}%;${style}" aria-label="${esc(label)}" title="${esc(label)}"><i>${initials(v.patient)}</i><span><b>${nick(v.patient)}</b><small>${esc(v.short)}</small></span></button>`;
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
  const kindToday = v => ['booked', 'unsure'].includes(v.status) ? 'ahead' : stand(v);
  const seeing = () => state.see && D().visits.some(v => kindToday(v) === state.see) ? state.see : '';
  const lookNow = () => state.look || (matchMedia('(max-width:760px)').matches ? 'list' : 'plan');
  const overview = () => { const l = lookNow(); return `<div class="overview">${tally(D().visits)}<div class="seg" id="t-look" role="group" aria-label="Show the day as">${[['plan', 'Schedule', 'chart-no-axes-gantt'], ['list', 'List', 'list']].map(([k, n, ic]) => `<button id="look-${k}" data-look="${k}" aria-pressed="${l === k}">${icon(ic)}${n}</button>`).join('')}</div></div>`; };
  // Counters that also explain the colours, and show only that kind when tapped
  const tally = l => {
    const n = (...s) => l.filter(v => s.includes(stand(v))).length;
    const all = [['done', n('done')], ['now', n('now')], ['here', n('here')], ['unbilled', n('unbilled')], ['ahead', n('booked', 'unsure')], ['noshow', n('noshow')]];
    return `<ul class="tally" aria-label="Show only">${all.filter(a => a[1]).map(([k, x]) => `<li><button id="see-${k}" data-see="${k}" aria-pressed="${seeing() === k}"><b class="${KINDS[k][1]}">${x}</b>${KINDS[k][0]}</button></li>`).join('')}</ul>`;
  };
  const inside = () => {
    const l = D().visits.filter(v => ['now', 'here'].includes(v.status) && v === ['now', 'here'].map(s => partsOf(v).find(x => x.status === s)).find(Boolean)).sort((a, b) => a.t - b.t); // one person, one circle
    return `<div class="inside" role="group" aria-label="In the clinic now"><span class="lab">${l.length ? 'In the clinic' : 'Nobody in the clinic'}</span>${l.slice(0, 4).map(v => { const on = v.status === 'now', p = Math.max(4, Math.min(100, (NOW - (v.began ?? v.t)) / v.len * 100)); return `<button class="guest ${v.status}" data-visit="${v.id}"><span class="ring" style="--p:${on ? p : 100}%"><i>${initials(v.patient)}</i></span><span><b>${esc(v.patient.split(' ')[0])}</b><small>${on ? `Until ${clock(till(v))}` : 'Waiting'}</small></span></button>`; }).join('')}${l.length > 4 ? `<button class="btn plain" data-see="here" aria-label="${l.length - 4} more in the clinic">+${l.length - 4}</button>` : ''}</div>`;
  };

  // Tasks: one line of what, one line of why, the amount on the right
  const BRIEF = {
    discount: t => [`${offAmt(t)} discount for ${t.patient}`, t.why, -cut(t)],
    refund: t => [`Refund for ${t.patient}`, t.why, t.amount],
    gcash: t => [`${t.how || 'GCash'} from ${t.patient}`, t.missing ? 'Not found yet. Open to sort it out.' : 'Check that it arrived', t.amount],
    extend: t => [`More time for ${t.patient}`, `${plural(t.left, 'unused session')}. ${t.why}`, null],
    unbilled: t => [`${t.patient} has not paid`, what(bill(t.visit)), want(bill(t.visit))],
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
    return `<section class="card next day" aria-label="The clinic’s day as a list"><h2>${k ? KINDS[k][0] : state.earlier ? 'All appointments' : 'Now and next'}</h2>${show.length ? `<ul class="lines">${show.map(v => `<li><button class="line" data-visit="${v.id}"><time>${clock(v.t)}</time><span class="what"><strong>${esc(v.patient)}</strong><small>${esc(v.service)}, ${staff(v.who).short}${v.group ? ` (${nth(v)})` : ''}</small></span>${v.status === 'booked' ? '' : `<span class="tag ${look(v)[1]}">${look(v)[0]}</span>`}</button></li>`).join('')}</ul>` : '<p class="note">No more appointments today.</p>'}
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
    $('panel').innerHTML = `<div class="panel">${panelHead(h === 'wait' ? 'Payments to check' : `${h} today`)}<div class="pbody"><ul class="lines payrows">${l.map(({ p, b, t }) => { const k = D().tasks.find(x => x.payment === p.id), act = h === 'wait' && k && owner() && !shutDay(); return `<li><${act ? `button data-task="${k.id}"` : `a href="#checkout/${b.id}"`} class="line person">${face(b.patient)}<span class="what"><strong>${esc(whoPays(b))}</strong><small>${clock(t)}${p.ref ? `, ending in ${esc(p.ref)}` : ''}</small></span>${lost(p) ? '<span class="tag bad">Not found</span>' : p.unchecked && h !== 'wait' ? '<span class="tag warn">Not checked</span>' : p.amount < 0 ? '<span class="tag">Refund</span>' : ''}<span class="amt">${money(p.amount)}</span>${icon('chevron-right')}</${act ? 'button' : 'a'}></li>`; }).join('')}</ul><div class="ptotal"><span>${plural(l.length, 'payment')}</span><b>${peso(sum(l.map(x => x.p)))}</b></div></div></div>`;
    show(true);
  };
  const moneyBox = () => `<section class="card cash"><h2>Money today</h2><p class="total">${money(sum(checked()))}</p><p class="note">Received and checked</p>${wayList()}<a class="btn soft wide" href="#close">Go to daily close</a></section>`;

  const today = () => `<div class="bar">${when(0)}${inside()}</div>${overview()}${lookNow() === 'plan' ? lanes() : appts()}<div class="grid"><div class="stack">${needs()}${callCard()}${canWait()}</div>${moneyBox()}</div>${practice()}`;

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
    busy = true; const w = who;
    setTimeout(() => { busy = false; if (who !== w || pin.length < 4) return; if (pin === '0000') { pin = ''; tries = Math.max(1, tries - 1); return draw('key-0'); } enter(who); }, 260);
  };
  const enter = as => { who = pin = ''; tries = TRIES; state.in = 1; becomes(as, 1); };
  const keepIn = as => { try { as ? sessionStorage.setItem('mb-as', as) : sessionStorage.removeItem('mb-as'); } catch {} };
  const tellMe = (title, text) => { $('panel').innerHTML = `<div class="panel">${panelHead(title)}<div class="pbody">${text.map(([ic, x]) => `<p class="hintline">${icon(ic)}<span>${x}</span></p>`).join('')}</div><div class="pfoot"><button class="btn main big" data-do="close">OK</button></div></div>`; show(true); };
  document.addEventListener('keydown', e => { if (state.in || !who || $('panel').open || e.ctrlKey || e.metaKey) return; if (/^\d$/.test(e.key)) key(e.key); else if (e.key === 'Backspace') key('del'); else if (e.key === 'Escape') { who = pin = ''; tries = TRIES; draw(); $('h1').focus(); } });

  /* ---------- What changed for the person who treats ----------
     The app remembers the day as each of them last saw it and compares it with the day as it is now. So every change is noticed,
     whoever made it and wherever: new, another time or room, given to somebody else, cancelled. Undo needs nothing extra. */
  const planOf = v => ({ t: v.t, len: v.len, room: v.room, patient: v.patient, service: v.service });
  const seenDay = l => Object.fromEntries(STAFF.map(s => [s.id, Object.fromEntries(l.filter(v => v.who === s.id).map(v => [v.id, planOf(v)]))]));
  const news1 = who => {
    const d = D(), was = (d.told ||= seenDay(d.visits))[who] || {}, l = [];
    for (const v of d.visits) { const o = was[v.id]; if (v.who !== who || !['booked', 'unsure', 'here'].includes(v.status) || !o && v.status === 'unsure') continue; const kind = !o ? 'new' : o.t !== v.t ? 'moved' : o.room !== v.room ? 'room' : ''; if (kind) l.push({ id: v.id, kind, v, was: o, patient: v.patient }); }
    for (const [id, o] of Object.entries(was)) { const v = d.visits.find(x => x.id === id), to = v ? '' : visit(id); if (!v || v.who !== who) l.push({ id, kind: v ? 'other' : to ? 'moved' : 'cancelled', v: v || to, was: o, patient: o.patient }); }
    const groups = []; for (const x of l.sort((a, b) => (a.v || a.was).t - (b.v || b.was).t)) { const g = groups.find(g => g.patient === x.patient && g.kind === x.kind); g ? g.list.push(x) : groups.push({ patient: x.patient, kind: x.kind, list: [x] }); }
    return groups;
  };
  const newsWord = g => {
    const x = g.list[0], n = g.list.length > 1 ? `${g.list.length} treatments, ` : '', day = x.v ? dayOf(x.v.id) : 0;
    return { new: () => `${n || 'Booked, '}${clock(x.v.t)}`, moved: () => `Moved to ${day ? `${DATES[day].wd} ${DATES[day].n}, ` : ''}${clock(x.v.t)}`, room: () => `Now in ${x.v.room}`, other: () => `Now with ${staff(x.v.who).short}, ${clock(x.v.t)}`, cancelled: () => `Cancelled, ${n ? n.slice(0, -2) : clock(x.was.t)}` }[g.kind]();
  };
  const newsIcon = { new: 'calendar-plus', moved: 'calendar-days', room: 'door-open', other: 'users', cancelled: 'x' };
  const newsStrip = () => { const l = news1(role().staff); return l.length ? `<div class="ready calls told" role="group" aria-label="New for you"><span class="lab">New for you</span>${l.map(g => `<button class="guest" id="g-${g.list[0].id}" data-news="${g.list[0].id}"><span class="ring"><i>${icon(newsIcon[g.kind])}</i></span><span><b>${esc(g.patient)}</b><small>${newsWord(g)}</small></span>${icon('chevron-right')}</button>`).join('')}</div>` : ''; };
  const openNews = id => {
    const g = news1(role().staff).find(g => g.list.some(x => x.id === id)); if (!g) return; const l = g.list, a = l[0], z = l.at(-1), at = x => x.v || x.was, p = byName(g.patient), day = a.v ? dayOf(a.v.id) : 0, off = g.kind === 'cancelled', span1 = during(at(a).t, at(z).t + at(z).len).replace(/^(\d+:\d+) to (.*)(AM|PM)$/, '$1 $3 to $2$3');
    $('panel').innerHTML = `<div class="panel">${panelHead(esc(g.patient))}<div class="pbody"><p><span class="tag ${off ? 'bad' : 'warn'}">${{ new: 'New booking', moved: 'Moved', room: 'Another room', other: 'Now with somebody else', cancelled: 'Cancelled' }[g.kind]}</span></p>${facts([['Treatment', l.map(x => esc(at(x).service)).join('<br>')], [off ? 'Was' : 'When', `${day ? DATES[day].full : 'Today'}, ${span1}`, 1], ...(g.kind === 'moved' ? [['Before', `Today, ${clock(a.was.t)}`]] : []), ...(g.kind === 'other' ? [['With', staff(a.v.who).name]] : []), ...(off ? [] : [['Where', [...new Set(l.map(x => at(x).room))].map(esc).join(', ')]]), ...(g.kind === 'room' ? [['Before', esc(a.was.room)]] : []), ...(a.v?.note ? [['Note', esc(a.v.note)]] : [])])}${p ? `<div class="links"><a class="btn" href="#patients/${p.id}">Patient page</a></div>` : ''}</div><div class="pfoot"><button class="btn main big" id="told-ok" data-toldok="${id}">I have seen it</button></div></div>`;
    show(true);
  };
  const sawNews = id => {
    const me = role().staff, g = news1(me).find(g => g.list.some(x => x.id === id)); if (!g) return; before = JSON.stringify(state); const d = D();
    for (const x of g.list) { const v = d.visits.find(v => v.id === x.id && v.who === me); if (v) { d.told[me][v.id] = planOf(v); (d.saw ||= {})[v.id] = [me, NOW]; } else delete d.told[me][x.id]; }
    after1('Seen. The front desk can see that too.');
  };
  document.addEventListener('click', e => { const b = e.target.closest?.('[data-news],[data-toldok]'); if (b) b.dataset.news ? openNews(b.dataset.news) : sawNews(b.dataset.toldok); });
  // What the front desk and the owner read in the appointment: does the person who treats know about it?
  const toldLine = v => { if (care() || v.iso || dayOf(v.id)) return []; const s = staff(v.who).short, saw = D().saw?.[v.id]; return news1(v.who).some(g => g.list.some(x => x.id === v.id && x.kind !== 'other')) ? [[s, 'Told, not seen yet']] : saw?.[0] === v.who ? [[s, `Has seen it, ${clock(saw[1])}`]] : []; };

  /* ---------- My day: for the people who treat ---------- */
  const myday = () => {
    const l = D().visits.filter(v => v.who === role().staff).sort((a, b) => a.t - b.t), ready = x => toDo(x)[0] === x, v = l.find(x => x.status === 'now') || l.find(x => x.status === 'here' && ready(x)) || l.find(x => x.status === 'here') || l.find(x => ['booked', 'unsure'].includes(x.status)), p = v && byName(v.patient), more = l.filter(x => x !== v);
    const busy2 = v && partsOf(v).find(x => x !== v && x.status === 'now'), act = v && { here: ['now', busy2 ? `${staff(busy2.who).short} has finished, start now` : 'Start treatment'], now: ['unbilled', 'End treatment'] }[v.status];
    return `<div class="bar">${when(0, 'My day')}</div>${newsStrip()}
      <div class="grid duo">${v ? `<section class="card mine"><p class="lab">${busy2 ? `With ${staff(busy2.who).short} now` : { now: 'With you now', here: 'Waiting for you' }[v.status] || 'Next'}</p><div class="whom">${face(v.patient, 'big')}<div><h2>${esc(v.patient)}</h2><p>${esc(v.service)}</p></div></div>
        ${meta([['clock', `${clock(v.t)} to ${clock(v.t + v.len)}`], ['door-open', v.room + (serviceOf(v)?.machine ? `, ${serviceOf(v).machine}` : '')]])}
        ${p?.alert ? `<p class="wait">${icon('shield-alert')}${state.role === 'doctor' ? 'Read the medical notes before any treatment.' : 'Ask the nurse or doctor before any treatment.'}</p>` : ''}
        ${v.status === 'now' ? ticker(v) : ''}${chain(v)}${steps(v, 0)}${act ? `<button class="btn ${busy2 ? '' : 'main'} big" data-status="${v.id} ${act[0]}">${act[1]}</button>` : `<p class="hintline">${icon('clock')}Not here yet. The front desk checks patients in.</p>`}${p ? `<a class="btn big" href="#patients/${p.id}">Patient page</a>` : ''}</section>`
      : `<section class="card"><div class="clear"><span class="mark">${icon('check')}</span><div><h3>No more patients today</h3><p>New bookings for you show up here.</p></div></div></section>`}
      <section class="card"><h2>${v ? 'The rest of your day' : 'Your day'} ${more.length ? `<span class="num">${more.length}</span>` : ''}</h2>${more.length ? `<ul class="lines">${more.map(x => `<li><button class="line" data-visit="${x.id}"><time>${clock(x.t)}</time><span class="what"><strong>${esc(x.patient)}</strong><small>${esc(x.service)}</small></span>${x.status === 'booked' ? '' : `<span class="tag ${look(x)[1]}">${look(x)[0]}</span>`}</button></li>`).join('')}</ul>` : '<p class="note">Nobody else booked.</p>'}</section></div>${practice()}`;
  };

  /* ---------- Side panel ---------- */
  const facts = list => `<dl class="facts">${list.map(([a, b, key]) => `<div class="${key ? 'key' : ''}"><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl>`;
  const panelHead = title => `<div class="phead"><h2 id="ptitle">${title}</h2><button type="button" class="icon" data-do="close" aria-label="Close">${icon('x')}</button></div>`;
  const taskLinks = t => { const p = byName(t.patient), b = t.bill || t.visit || (t.payment && D().payments.find(x => x.id === t.payment)?.bill), on = location.hash.slice(1); return `<div class="links">${b && t.kind !== 'unbilled' && on !== `checkout/${b}` ? `<a class="btn" href="#checkout/${b}">See the bill</a>` : ''}${p && on !== `patients/${p.id}` ? `<a class="btn" href="#patients/${p.id}">Patient page</a>` : ''}</div>`; };
  // Money that never arrived: call the patient, then look again or take it another way
  const lostBox = (x, inTask) => { const pay = x.payment ? D().payments.find(p => p.id === x.payment) : x, t = D().tasks.find(t => t.payment === pay.id), who = whoPays(bill(pay.bill)), ph = byName(who)?.phone; return `<div class="answer lost"><p>${icon('triangle-alert')}<span>${peso(pay.amount)} by ${pay.how} was not found. Ask ${esc(who)}${ph ? `, ${ph},` : ''} to show it in their app.</span></p>${shutDay() ? '' : `${owner() && !inTask ? `<button type="button" class="btn" data-task="${t.id}">Look again</button>` : ''}<button type="button" class="btn" data-gone="${pay.id}">Take the payment another way</button>`}</div>`; };
  const openTask = id => {
    const t = D().tasks.find(x => x.id === id), k = TASK[t.kind];
    openId = id; const late = shutDay() && ['discount', 'refund', 'gcash', 'unbilled'].includes(t.kind);
    $('panel').innerHTML = `<form class="panel" novalidate>${panelHead(k.title(t))}<div class="pbody">${k.intro ? `<p>${k.intro(t)}</p>` : ''}${facts(k.facts(t))}${(x => x?.photo ? photoPic(x.id, x.photo, 'wide') : '')(t.payment && D().payments.find(x => x.id === t.payment))}
      ${t.missing ? lostBox(t, 1) : ''}${taskLinks(t)}${late ? `<p class="wait">${icon('lock')}Today is closed, so its money stays as it is. You can answer this tomorrow.</p>` : ''}${late || t.kind === 'stock' ? '' : '<label for="note">Your note <span id="opt">(optional)</span></label><textarea id="note" aria-describedby="err"></textarea><p class="err" id="err" role="alert"></p>'}</div>
      <div class="pfoot">${late ? '<button type="button" class="btn big" data-do="close">Close</button></div></form>' : `${t.kind === 'unbilled' ? `<a class="btn main big" href="#checkout/${t.visit}">Take payment, ${peso(want(bill(t.visit)))}</a>` : ''}<button type="button" class="btn ${t.kind === 'unbilled' ? '' : 'main'} big" data-settle="yes">${k.yes}</button><button type="button" class="btn big" data-settle="no">${k.no}</button></div></form>`}`;
    show(true);
  };
  // One panel for everything. Booking on a wide screen sits beside the calendar instead of covering it.
  let bk = null, resume = null, next = null, trail = []; // trail: the pages behind this one, so Back returns to where the person came from
  let unsaved = {}; // medical notes being written, by patient
  const goTo = (to, then) => { if (location.hash.slice(1) !== to) { next = then; location.hash = to; return; } $('panel').close(); draw(); $('h1').focus({ preventScroll: true }); then?.(); };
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
    const had = bk; bk = null; pf = null; if (pop === 'bkday') pop = '';
    if (resume && [...(resume.ids || []), ...(resume.join ? [resume.join] : [])].some(id => !visit(id))) resume = null;
    if (resume) { bk = resume; resume = null; drawBook('bk-save'); show(!wide()); draw(); } // back to the unfinished booking
    else if (had) { draw(); const at = $(bkFrom); if (at && $('view').contains(at) && !at.closest('dialog')) at.focus({ preventScroll: true }); }
  });
  $('panel').addEventListener('cancel', e => { if (e.target === $('panel') && bk && pop === 'bkday') { e.preventDefault(); pop = ''; drawBook('bk-day'); } }); // choosing no photo is also called cancel
  // The field somebody types in is never hidden behind the title or the buttons of its panel
  $('panel').addEventListener('focusin', e => {
    const p = $('panel'), x = e.target; p.style.scrollPaddingTop = `${(p.querySelector('.phead')?.offsetHeight || 0) + 8}px`; p.style.scrollPaddingBottom = `${(p.querySelector('.pfoot')?.offsetHeight || 0) + 8}px`;
    if (x.matches('textarea,select,input:not([type=radio],[type=checkbox])')) requestAnimationFrame(() => { if (!x.isConnected) return; const err = [...p.querySelectorAll('.err')].find(y => y.textContent && x.compareDocumentPosition(y) & 4 && y.getBoundingClientRect().top - x.getBoundingClientRect().bottom < 40); err?.scrollIntoView({ block: 'nearest' }); x.scrollIntoView({ block: 'nearest' }); });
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
    if (b.done) return [[v.group && partsOf(v).length > 1 ? 'Paid, whole visit' : 'Paid', money(s.paid), 1], ['How', how], ['Taken by', `${s.pays[0]?.by || 'Front desk'}, ${clock(b.done)}`], ['Invoice', b.invoice ? esc(b.invoice) : 'No number yet']];
    if (v.group && partsOf(v).length > 1) return [['Price', money(v.full || v.price)], ['Whole visit', money(s.total)], ...(s.paid ? [['Paid ahead', how]] : []), ['To pay', money(s.due), 1]];
    return [['Price', money(v.full || v.price)], ...(s.cutBy ? [[b.off.pesos ? 'Discount' : `Discount, ${offAmt(b.off)}`, money(-s.cutBy)]] : []), ...(b.items.length ? [['Products and packages', money(r2(sum(lines(b).filter(l => l.i !== undefined).map(l => ({ amount: l.price })))))]] : []), ...(s.paid ? [['Paid ahead', how]] : []), ['To pay', money(want(b)), 1]];
  };
  const openVisit = id => {
    const v = visit(id), st = look(v), i = v.iso ? -99 : dayOf(id), p = byName(v.patient), b0 = bill(id), ask = D().tasks.find(t => t.visit === b0.id && t.kind === 'discount'), here = cur()?.id === b0.id, due = want(b0), all = partsOf(v), many = all.length > 1, w = staff(v.who).short, left = toDo(v).filter(x => x !== v), busy2 = all.find(x => x !== v && x.status === 'now');
    if (bk) { resume = bk; bk = null; }
    openId = null;
    const b = (to, text, main) => `<button class="btn ${main === 1 ? 'main big' : main ? 'big' : ''}" data-status="${id} ${to}">${text}</button>`, go = (text, cls = 'btn big') => here ? '' : `<a class="${cls}" href="#checkout/${b0.id}">${text}</a>`;
    const move = i < 0 ? `<button class="btn" data-redo="${id}">Book a new time</button>` : `<button class="btn" data-move="${id}">${v.status === 'noshow' ? 'Book a new time' : 'Move'}</button>`;
    // Only the person who treats starts and ends a treatment. The desk can do it for them if they forgot.
    const treat = !care() ? { now: left.length ? b('unbilled', `End for ${w}`, 2) : due ? b('unbilled pay', `End for ${w} and take payment`, 2) + b('unbilled', 'End, pay later', 2) : b('unbilled', `End for ${w}`, 2) }
      : v.who !== role().staff ? {} : { here: busy2 ? b('now', `${staff(busy2.who).short} has finished, start now`, 2) : b('now', 'Start treatment', 1), now: b('unbilled', 'End treatment', 1) };
    const first = i ? (v.status === 'unsure' && !care() ? b('booked', 'Patient confirmed', 1) : '') : (care() ? treat : { booked: b('here', 'Patient has arrived', 1), unsure: b('here', 'Patient has arrived', 1), ...treat, unbilled: waits(v) ? '' : due ? go(`Take payment, ${peso(due)}`, 'btn main big') : go('See the bill') })[v.status] || '';
    const rest = care() ? '' : { booked: move + (i === 0 ? b('noshow', 'No-show') : ''), unsure: move + (i === 0 ? b('booked', 'They confirmed') + b('noshow', 'No-show') : ''), here: (busy2 ? '' : b('now', `Start for ${w}`)) + b('booked', 'Not here yet'), noshow: move + (i < 0 ? '' : b('here', 'Came late')), done: p ? `<button class="btn" data-redo="${id}">Book next visit</button>` : '' }[v.status] || '';
    const canCancel = !care() && ['booked', 'unsure'].includes(v.status), early = i >= 0 && !care() && due && !shutDay() && (GOING.includes(v.status) || waits(v)), more = i >= 0 && !care() && !shutDay() && !b0.done && !v.online && [...GOING, 'unbilled'].includes(v.status);
    const web = v.online && v.status === 'unsure' && !care() && i >= 0, same = web && D().people.find(x => digits(x.phone) === digits(v.phone) && x.name !== v.patient), maybe = web && !byName(v.patient) && (same || named(core(v.patient)));
    const also = v.status === 'here' && !i && D().visits.find(x => x.who === v.who && x.status === 'now' && !all.includes(x)), wait = also ? `${care() ? 'You are' : `${w} is`} still treating ${esc(also.patient)}. End that treatment first if it is finished.` : care() ? { booked: 'The front desk checks patients in when they arrive.', unsure: 'The front desk checks patients in when they arrive.', unbilled: left.length ? '' : 'Your part is done. The front desk takes the payment.', here: busy2 ? `Still with ${staff(busy2.who).short} for ${esc(busy2.service)}.` : '' }[v.status] : { here: busy2 ? `Now with ${staff(busy2.who).short}. ${w} is next.` : `${w} taps Start when the treatment begins.`, now: `${w} taps End treatment at the end.` }[i ? '' : v.status] || (waits(v) ? `Not ready to pay yet. Next: ${esc(left[0].service)} with ${staff(left[0].who).short}.` : '');
    $('panel').innerHTML = `<div class="panel">${panelHead(esc(v.patient))}<div class="pbody">${web ? `<p><span class="tag warn">Booked online</span></p>${maybe ? `<div class="answer ask" id="on-who"><p>${icon('users')}<span>${same ? `This number belongs to ${esc(same.name)}.` : `There is already a ${esc(maybe.name)} with another number.`} Is it the same person? If not, just go on.</span></p><button type="button" class="btn" data-webis="${id} ${maybe.id}">Yes, it is ${esc(maybe.name)}</button></div>` : ''}` : steps(v, i) || `<p><span class="tag ${st[1]}">${st[0]}</span></p>`}${v.status === 'now' ? ticker(v) : ''}${chain(v)}${facts([
      ['When', `${v.iso ? date(v.iso, 1) : i ? DATES[i].full : 'Today'}, ${clock(v.t)} to ${clock(v.t + v.len)}`], ['Service', esc(v.service)], ['With', staff(v.who).name], ...toldLine(v), ['Where', v.room + (serviceOf(v)?.machine ? `, ${serviceOf(v).machine}` : '')], ...(serviceOf(v)?.med && ['booked', 'unsure', 'here'].includes(v.status) ? [['Needed first', 'Assessment and signed consent']] : []),
      ...(v.took ? [['Time taken', `${v.took} min, ${v.len} planned<br>${clock(v.began)} to ${clock(v.began + v.took)}`]] : []), ...(!care() && (v.phone || p) ? [['Mobile', esc(v.phone || p.phone)]] : []), ...(care() ? [] : v.status === 'noshow' ? sums(b0).paid ? [['Paid ahead', money(sums(b0).paid), 1]] : [] : payFacts(v)), ...(web ? [['WhatsApp', waWord(v)]] : []), ...(v.from && !care() ? [['How they booked', v.from + (v.online ? ', online' : '')]] : []), ...(v.note ? [['Note', esc(v.note)]] : []), ...(v.moved ? [['Moved', esc(v.moved)]] : [])])}
      ${web ? `<label for="on-text">Message to ${esc(firstOf(v))}</label><textarea id="on-text" rows="5">${esc(webText(v, i))}</textarea>` : ''}${wait ? `<p class="hintline">${icon('clock')}${wait}</p>` : ''}${care() ? '' : [ask, ...sums(b0).pays.filter(x => x.unchecked).map(x => D().tasks.find(t => t.payment === x.id))].filter(Boolean).map(t => owner() ? `<button class="btn big" data-task="${t.id}">${TASK[t.kind].title(t)}</button>` : t === ask ? `<p class="hintline">${icon('tag')}Asked the owner for ${offAmt(t)} off. No need to wait: the payment can go on.</p>` : '').join('')}
      <div class="links">${more ? `<button class="btn" data-more1="${id}">${icon('plus')}Add a treatment</button>` : ''}${early && !web ? go('Pay now or leave a deposit', 'btn') : ''}${!care() && b0.done ? go('See receipt', 'btn') : ''}${!care() && !b0.done && v.status === 'noshow' && sums(b0).paid ? go('Give it back or keep it', 'btn') : ''}${p && pid() !== p.id ? `<a class="btn" href="#patients/${p.id}">Patient page</a>` : ''}${!v.iso && !care() && page()[0] !== 'appointments' ? `<button class="btn" data-spot="${id}">See in calendar</button>` : ''}</div></div>
      <div class="pfoot">${web ? `<button class="btn main big" id="on-yes" data-webyes="${id}">Confirm and copy message</button><div class="mini">${move}</div>` : `${first}${rest ? `<div class="mini">${rest}</div>` : ''}`}${canCancel ? web ? `<button class="btn drop" id="on-no" data-webno="${id}">Decline and copy message</button>` : many ? `<div class="mini"><button class="btn drop" data-cancel="${id}">Cancel only this one</button>${left.length ? `<button class="btn drop" data-cancel="${id} all">Cancel all ${toDo(v).filter(x => x.status !== 'now').length}</button>` : ''}</div>` : `<button class="btn drop big" data-cancel="${id}">Cancel appointment</button>` : ''}${web || first || rest ? '' : '<button class="btn big" data-do="close">Close</button>'}</div></div>`;
    show(true);
  };
  const after1 = (said, id, go) => { state.fresh = id; $('panel').close(); draw(); state.fresh = null; $('h1').focus({ preventScroll: true }); toast(said, go); };
  const setStatus = (id, to, then) => {
    const v = visit(id), all = partsOf(v);
    if (v.status === 'noshow' && to === 'here') { const late = v.t < NOW ? '' : clash(0, v.t, serviceOf(v), v.who, all.map(x => x.id), v.patient); if (late || v.t < NOW && dayVisits(0).some(x => x.who === v.who && x !== v && x.status !== 'noshow' && x.t < v.t + v.len && x.t + x.len > v.t)) { openBook({ mode: 'move', id, name: v.patient, known: true, day: 0 }); return toast(`${late || 'That time is given to somebody else.'} Choose a new time.`, '', 1); } }
    before = JSON.stringify(state);
    // Coming, confirming and staying away are about the person, so they count for every treatment of the visit
    if (['here', 'booked', 'noshow'].includes(to)) all.forEach(x => { if (x !== v && MOVES.includes(x.status)) x.status = to; });
    if (to === 'now') { all.filter(x => x !== v && x.status === 'now').forEach(stopped); v.began = NOW; v.real = Date.now(); delete v.took; }
    v.status = to; if (to !== 'unsure') all.forEach(acceptWeb);
    if (to === 'unbilled') { stopped(v); to = v.status; }
    const back = to === 'noshow' && reopen(D().bills[v.group || id]);
    const next1 = toDo(v)[0], owes = !next1 && all.some(x => x.status === 'unbilled'), over = ['unbilled', 'done'].includes(to);
    if (over && owes && care()) state.news = id;
    const too = to === 'now' && D().visits.find(x => x.id !== id && x.who === v.who && x.status === 'now');
    if (owes && over && then) { const was = before; goTo(`checkout/${bill(id).id}`, () => { toast(`${v.patient}: treatment finished.`); before = was; }); return; }
    after1(over && next1 ? `${v.patient}: ${v.service} finished. Next is ${staff(next1.who).short}, ${next1.service}.` : `${v.patient}: ${{ here: 'arrived', now: `treatment started.${too ? ` ${too.patient} is still in treatment too` : ''}`, unbilled: care() ? 'treatment finished. The front desk takes the payment' : 'treatment finished, ready to pay', done: v.pack ? 'treatment finished, one package session used' : 'treatment finished', noshow: `marked as no-show${back ? `. They already paid ${peso(back)}` : ''}`, booked: 'confirmed' }[to]}.`, id, (over && owes || back) && !care() ? `checkout/${bill(id).id}` : '');
  };
  // Saying yes to an online request: the patient gets a record, what they agreed to is kept, and a package they already paid for is used
  const acceptWeb = v => {
    if (!v.online || v.yes1) return; v.yes1 = 1; const p = byName(v.patient) || addPerson({ name: v.patient, phone: v.phone, source: v.from }); if (v.wa) p.wa = true; if (v.wa && v.offers) p.offers = true;
    const k = !v.pack && packFor(v.patient, sidOf(v), dayOf(v.id)); if (k) Object.assign(v, { pack: k.id, price: 0, pay: 'Uses one package session' });
  };
  const takeOut = id => { const i = dayOf(id), l = dayVisits(i); return l.splice(l.findIndex(v => v.id === id), 1)[0]; };
  const cancelVisit = (id, whole) => {
    before = JSON.stringify(state);
    const i = dayOf(id), v = visit(id), all = partsOf(v), gone = whole ? all.filter(x => ['booked', 'unsure', 'here'].includes(x.status)) : [v];
    if (all.length === gone.length) D().tasks = D().tasks.filter(t => !(t.visit === (v.group || id) && t.kind === 'discount'));
    tellDesk('cancelled', v, gone.map(x => `${x.service}, ${whenOf(x)}`).join('<br>'), gone.length < all.length); if (all.length === gone.length) keepMoney(v); const key = v.group || v.id, rest1 = all.find(x => !gone.includes(x)); splitOff(gone); const b = D().bills[rest1 ? rest1.group || rest1.id : key]; gone.forEach(x => D().cancelled.push({ ...takeOut(x.id), day: i })); const back = b && reopen(b);
    after1(`Cancelled ${v.patient}, ${gone.length > 1 ? `${gone.length} treatments. The times are` : `${clock(v.t)}. The time is`} free again.${back ? ` They already paid ${peso(back)}.` : ''}`, '', back ? `checkout/${b.id}` : '');
  };
  // Puts a booking in another place: another time, another person or another day
  const putAt = (v, day, { t, who, room }) => {
    const same = dayOf(v.id) === day && v.t === t; if (!same) v.moved = `From ${dayOf(v.id) ? DATES[dayOf(v.id)].full : 'today'}, ${clock(v.t)}`; takeOut(v.id); Object.assign(v, { t, who, room });
    if (v.status === 'noshow' || day && v.status === 'here') v.status = 'booked';
    if (v.pay === 'Nothing to pay') v.pay = 'To pay on the day';
    if (v.pack) { const k = packFor(v.patient, sidOf(v), day); v.pack = k?.id || ''; v.price = k ? 0 : serviceOf(v).price; v.pay = k ? 'Uses one package session' : 'To pay on the day'; }
    if (!same) delete D().reminded[v.id]; dayVisits(day).push(v); // a message already sent has the old time in it
  };

  /* ---------- Appointments page ---------- */
  const viewNow = () => state.view || (matchMedia('(max-width:760px)').matches ? 'list' : 'cal');
  const kind = v => v.service;
  const extra = v => ({ unbilled: waits(v) ? 'Finished' : partPaid(v) ? 'Part paid' : 'Not paid', now: 'In treatment', here: 'Waiting', unsure: 'Not confirmed', noshow: 'No-show' })[v.status];
  const block = v => {
    const label = `${clock(v.t)}, ${v.patient}, ${v.service}, ${byRoom() ? `${staff(v.who).short}, ` : ''}${v.group ? `treatment ${nth(v)}, ` : ''}${look(v)[0]}`, gone = Math.max(0, Math.min(100, (NOW - (v.began ?? v.t)) / v.len * 100)), say = [extra(v), v.group && nth(v), byRoom() && staff(v.who).short, esc(kind(v))].filter(Boolean).join(', ');
    return `<button class="slot s-${stand(v)} ${mayDrag(v) ? 'grabs' : ''} ${v.len < 40 ? 'tiny' : ''} ${state.fresh === v.id ? 'fresh' : ''} ${onlyNow() && kindOf(v) !== onlyNow() ? 'dim' : ''}" data-visit="${v.id}" style="--t:${pct(v.t)};--l:${v.len / 7.2};--p:${gone}%" aria-label="${esc(label)}" title="${esc(label)}"><b>${esc(v.patient)}</b><small>${say}</small></button>`;
  };
  const byRoom = () => state.cols === 'room';
  const ROOMS = ['Room 1', 'Room 2', 'Room 3', 'Doctor’s room'];
  const roomNow = r => { const v = D().visits.find(x => x.room === r && x.status === 'now'); return v ? `${staff(v.who).short} until ${clock(till(v))}` : 'Free now'; };
  const columns = i => byRoom() ? ROOMS.map(r => ({ id: r, short: r, role: i ? plural(dayVisits(i).filter(v => v.room === r && v.status !== 'noshow').length, 'visit') : roomNow(r) })) : STAFF;
  const calendar = () => {
    const i = state.date, list = dayVisits(i), gs = ghosts(), cols = columns(i), of = byRoom() ? 'room' : 'who';
    let axis = ''; for (let h = 10; h <= 22; h++) if (i || Math.abs(h * 60 - NOW) > 18) axis += `<span style="top:${pct(h * 60)}%">${(h + 11) % 12 + 1} ${h < 12 ? 'AM' : 'PM'}</span>`;
    return `<div class="calwrap"><section class="cal" id="cal" tabindex="0" aria-label="Calendar for ${DATES[i].full}"><div class="chead"><span></span>${cols.map(s => `<div><b>${s.short}</b><small>${s.role}</small></div>`).join('')}</div>
      <div class="cbody"><div class="axis" aria-hidden="true">${axis}</div>${cols.map(s => `<div class="col${i < 0 ? ' over' : ''}" data-col="${s.id}" style="--gone:${i < 0 ? 100 : i ? 0 : pct(NOW)}%">${list.filter(v => v[of] === s.id).sort((a, b) => a.t - b.t).map(block).join('')}${gs.filter(g => g[of] === s.id).map(g => `<div class="ghost" style="--t:${pct(g.t)};--l:${g.len / 7.2}">${clock(g.t)}<br>${esc(g.name)}</div>`).join('')}<div class="hint" hidden></div></div>`).join('')}${i ? '' : `<div class="cnow" aria-hidden="true" style="--at:${at01()}"><span>${clock(NOW)}</span></div>`}</div></section>${i ? '' : `<button class="btn" id="tonow" data-do="tonow" hidden>${icon('clock')}Back to now</button>`}</div>`;
  };
  const row = v => `<li class="${['done', 'noshow'].includes(v.status) ? 'past' : ''}"><button class="line" data-visit="${v.id}"><time>${clock(v.t)}</time><span class="what"><strong>${esc(v.patient)}</strong><small>${esc(v.service)}, ${staff(v.who).short}${v.group ? ` (${nth(v)})` : ''}</small></span>${v.status === 'booked' ? '' : `<span class="tag ${look(v)[1]}">${look(v)[0]}</span>`}</button></li>`;
  const dayList = () => {
    const pick = onlyNow(), all = dayVisits(state.date).filter(v => !pick || kindOf(v) === pick).sort((a, b) => a.t - b.t), parts = [['Morning', 0, 720], ['Afternoon', 720, 1080], ['Evening', 1080, 1440]];
    // Today opens on what is still to come. Finished visits fold away above it.
    const over = state.date || pick ? [] : all.filter(v => ['done', 'noshow'].includes(v.status)), rest = all.filter(v => !over.includes(v));
    if (!state.date && all.length) return `<section class="card daylist">${over.length ? `<button class="fold" id="earlier" data-do="earlier" aria-expanded="${!!state.earlier}">${icon('chevron-right')}Finished <span>${over.length}</span></button>${state.earlier ? `<ul class="lines">${over.map(row).join('')}</ul>` : ''}` : ''}<p class="nowmark"><span>${clock(NOW)}</span></p>${rest.length ? `<ul class="lines">${rest.map(row).join('')}</ul>` : '<p class="note">No more appointments today.</p>'}</section>`;
    return `<section class="card daylist">${parts.map(([n, a, b]) => { const l = all.filter(v => v.t >= a && v.t < b); return l.length ? `<h2>${n}</h2><ul class="lines">${l.map(row).join('')}</ul>` : ''; }).join('') || `<div class="clear"><div><h3>No appointments yet</h3><p>${state.date < 0 ? 'Nobody was booked on this day.' : 'Press New appointment to book the first one.'}</p></div></div>`}</section>`;
  };
  const QUICK = SERVICES.filter(s => ['visit', 'basic', 'd-lip', 'exilift'].includes(s.id)); // one short treatment for each kind of room, person and machine is enough to know
  const isFull = i => !DATES[i].shut && !QUICK.some(s => near(i, NOW, [{ sid: s.id, who: 'any' }]).length);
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
  const kindOf = v => !state.date && ['booked', 'unsure'].includes(v.status) ? 'ahead' : stand(v);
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
  const webAsks = () => SPAN.filter(i => i >= 0).flatMap(i => dayVisits(i).filter(v => v.online && v.status === 'unsure').sort((a, b) => a.t - b.t).map(v => ({ v, i })));
  const openWeb = () => { $('panel').innerHTML = `<div class="panel">${panelHead('Booked online')}<div class="pbody"><ul class="lines">${webAsks().map(({ v, i }) => `<li><button class="line person" data-visit="${v.id}">${face(v.patient)}<span class="what"><strong>${esc(v.patient)}</strong><small>${i ? DATES[i].full : 'Today'}, ${clock(v.t)}. ${esc(v.service)}</small></span>${icon('chevron-right')}</button></li>`).join('')}</ul></div></div>`; show(true); };
  const webStrip = () => { const l = webAsks(); return l.length ? `<div class="ready web" role="group" aria-label="Booked online, to confirm"><span class="lab">Booked online</span>${l.slice(0, 3).map(({ v, i }) => `<button class="guest here" data-visit="${v.id}"><span class="ring"><i>${initials(v.patient)}</i></span><span><b>${esc(v.patient.split(' ').slice(0, 2).join(' '))}</b><small>${i ? `${DATES[i].wd} ${DATES[i].n}` : 'Today'}, ${clock(v.t)}</small></span>${icon('chevron-right')}</button>`).join('')}${l.length > 3 ? `<button class="btn" id="web-all" data-do="weblist">+${l.length - 3} more</button>` : ''}</div>` : ''; };
  const appointments = () => {
    const i = state.date, d = DATES[i], l = dayVisits(i), view = viewNow(), left = toRemind().length, gone = D().cancelled.filter(v => v.day === i);
    return `<div class="bar ahead"><div class="popper pick">${when(i, 'Appointments')}<button id="pickday" data-pop="month" aria-haspopup="true" aria-expanded="${pop === 'month'}" aria-label="Choose another date">${icon('chevron-down')}</button>${pop === 'month' ? `<div class="pop" role="group" aria-label="Choose a date">${month(i, 'date')}</div>` : ''}</div>
      <div class="tools">${i ? '<button class="btn" id="back0" data-date="0">Today</button>' : ''}${counter(l)}<button class="btn" id="remind" data-do="remind" aria-label="Reminders${left ? `, ${left} to send` : ''}">${icon('message-circle')}<span class="word">Reminders</span>${left ? `<span class="count">${left}</span>` : ''}</button>
      <div class="segs">${view === 'cal' && !d.shut ? `<div class="seg" role="group" aria-label="Columns"><button id="v-staff" data-do="bystaff" aria-pressed="${!byRoom()}" aria-label="By staff member">${icon('users')}<span class="word">Staff</span></button><button id="v-room" data-do="byroom" aria-pressed="${byRoom()}" aria-label="By room">${icon('door-open')}<span class="word">Rooms</span></button></div>` : ''}<div class="seg" role="group" aria-label="Show as"><button id="v-cal" data-do="cal" aria-pressed="${view === 'cal'}" aria-label="Calendar">${icon('calendar-days')}<span class="word">Calendar</span></button><button id="v-list" data-do="list" aria-pressed="${view === 'list'}" aria-label="List">${icon('list')}<span class="word">List</span></button></div></div></div>
      <button class="btn main" id="new" data-do="new" aria-label="New appointment">${icon('calendar-plus')}<span>New<span class="more"> appointment</span></span></button>${strip7(i)}</div>
      ${d.shut ? `<section class="shut"><h2>Closed for ${d.shut}</h2><p>${i < 0 ? 'Nobody was booked on this day.' : 'Nobody can be booked on this day.'}</p><button class="btn" data-date="${i + 1}">Go to ${DATES[i + 1].full}</button></section>` : (i ? '' : `<div class="strips">${owner() ? '' : callStrip()}${payStrip()}${webStrip()}</div>`) + (view === 'cal' ? calendar() : dayList())}
      ${gone.length ? `<details><summary>Cancelled (${gone.length})</summary><ul class="log">${gone.map(v => `<li><time>${clock(v.t)}</time><span>${byName(v.patient) ? `<a href="#patients/${byName(v.patient).id}">${esc(v.patient)}</a>` : esc(v.patient)}, ${esc(v.service)}${!care() && !byName(v.patient) && v.phone ? `, ${esc(v.phone)}` : ''}</span></li>`).join('')}</ul></details>` : ''}${practice()}`;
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
    const r = $('reach'), hour = r && r.scrollWidth / 12;
    // Start just before a full hour, so that its label is not cut in half
    if (r) r.scrollLeft = old.reach ?? Math.max(0, Math.round((hour * 12 * at01() - r.clientWidth * .3) / hour) * hour - 20);
    if (!$('cal')) return;
    if (old.date === state.date) $('cal').scrollTop = old.top; else if (!state.date) toNow(); else { const l = dayVisits(state.date); $('cal').scrollTop = l.length ? seen().y(Math.min(...l.map(v => v.t)) - 20) : 0; }
    const g = ghosts()[0], f = state.fresh && visit(state.fresh); if (f) peek(f.t, f.len); else if (g) peek(g.t, g.len);
    $('cal').addEventListener('scroll', nowSeen, { passive: true }); nowSeen();
  };

  /* ---------- Is this time free? ---------- */
  const service = id => SERVICES.find(s => s.id === id);
  // 7:00 to 7:45 PM, or 11:30 AM to 12:15 PM
  const during = (a, b) => { const x = clock(a), y = clock(b); return `${x.slice(-2) === y.slice(-2) ? x.slice(0, -3) : x} to ${y}`; };
  const howLong = m => [m >= 60 ? `${Math.floor(m / 60)} h` : '', m % 60 ? `${m % 60} min` : ''].filter(Boolean).join(' ');
  // ₱1,999, from ₱1,699 when it depends on the size, or ₱219 per piece
  const costs = s => `${s.from ? 'from ' : ''}₱${plain(s.price)}${s.per ? ` per ${s.per}` : ''}`;
  const clash = (i, t, s, who, skip = [], name) => {
    if (i < 0) return 'That day has already passed.';
    if (DATES[i].shut) return `The clinic is closed for ${DATES[i].shut}.`;
    if (!i && t < NOW) return 'That time has already passed.';
    if (t < OPEN || t + s.len > CLOSE) return `This takes ${s.len} minutes and the clinic closes at ${clock(CLOSE)}.`;
    const all = dayVisits(i).filter(v => !skip.includes(v.id) && v.status !== 'noshow'), same = all.filter(v => v.t < t + s.len && v.t + v.len > t);
    const his = same.find(v => v.who === who); if (his) return `${staff(who).short} is booked with ${his.patient} from ${clock(his.t)} to ${clock(his.t + his.len)}.`;
    const busy1 = s.machine && same.find(v => serviceOf(v)?.machine === s.machine); if (busy1) return `The ${s.machine} is being used by ${staff(busy1.who).short} from ${clock(busy1.t)} to ${clock(busy1.t + busy1.len)}.`;
    const twice = name && same.find(v => v.patient === name); if (twice) return `${name} is already booked with ${staff(twice.who).short} from ${clock(twice.t)} to ${clock(twice.t + twice.len)}.`;
    // Time to clean up and prepare between two patients. The same patient may stay for the next treatment.
    const tight = all.find(v => v.who === who && v.patient !== name && v.t < t + s.len + GAP && v.t + v.len + GAP > t);
    if (tight) return tight.t < t ? `${staff(who).short} needs ${GAP} minutes after ${tight.patient}, who finishes at ${clock(tight.t + tight.len)}.` : `${staff(who).short} needs ${GAP} minutes before ${tight.patient}, who starts at ${clock(tight.t)}.`;
    if (!roomAt(i, t, s, skip)) return 'All the rooms are taken at that time.';
    return '';
  };
  // The room they are already in comes first, then one that is empty a little before and after, then any free one
  const roomAt = (i, t, s, skip = [], stay) => {
    const used = extra => dayVisits(i).filter(v => !skip.includes(v.id) && v.status !== 'noshow' && v.t < t + s.len + extra && v.t + v.len + extra > t).map(v => v.room);
    const l = inDoctors(s) ? ['Doctor’s room'] : ['Room 1', 'Room 2', 'Room 3'], now = used(0), calm1 = used(GAP);
    return l.includes(stay) && !now.includes(stay) ? stay : l.find(r => !calm1.includes(r)) || l.find(r => !now.includes(r));
  };
  // One treatment, or several directly after each other. Says who does each one and where, or why it does not work.
  const lineUp = (i, t, items, skip, name) => {
    const list = []; let at1 = t;
    for (const x of items) {
      const s = service(x.sid), last = list.at(-1), able = x.who !== 'any' ? [x.who] : last && s.who.includes(last.who) ? [last.who, ...s.who.filter(w => w !== last.who)] : s.who, who = able.find(w => !clash(i, at1, s, w, skip, name));
      if (!who) { const why = new Set(able.map(w => clash(i, at1, s, w, skip, name))), text = why.size === 1 ? [...why][0] : `Nobody who does this is free at ${clock(at1)}.`; return { why: items.length > 1 ? `${s.name} at ${clock(at1)}: ${text}` : text }; }
      list.push({ t: at1, who, room: roomAt(i, at1, s, skip, last?.room || bk?.room), s }); at1 += s.len;
    }
    return { list, who: list[0].who, room: list[0].room, end: at1 };
  };
  // Nearest free time before and after, for each person who can do the first treatment
  const near = (i, t, items, skip, name) => {
    const found = [], [x0, ...rest] = items, add = (x, w) => { if (x !== undefined && !found.some(f => f.t === x && (f.who === w || x0.who === 'any'))) found.push({ t: x, who: w, far: Math.abs(x - t) + (x0.who !== 'any' && w !== x0.who ? 5 : 0) }); };
    const steps = []; for (let x = OPEN; x < CLOSE; x += 15) steps.push(x);
    for (const w of service(x0.sid).who) {
      const free = steps.filter(x => lineUp(i, x, [{ ...x0, who: w }, ...rest], skip, name).list);
      add(free.filter(x => x <= t).pop(), w); add(free.find(x => x >= t), w);
    }
    return found.sort((a, b) => a.far - b.far).slice(0, 3);
  };
  // What is in the booking form now
  const items = () => bk.sid ? [{ sid: bk.sid, who: bk.who }, ...bk.more] : [];
  const soon3 = () => {
    const out = [];
    for (let t = OPEN; t < CLOSE && out.length < 3; t += 15) { const f = lineUp(bk.day, t, items(), bk.ids, bk.name); if (f.list && !(out.length && t - out.at(-1).t < 60)) out.push({ t, who: f.who }); }
    return out;
  };
  const verdict = () => {
    const l = items(); if (!l.length) return null;
    if (bk.t == null) return { idle: 'First free times', other: soon3() };
    const f = lineUp(bk.day, bk.t, l, bk.ids, bk.name);
    return f.list ? f : { ...f, other: near(bk.day, bk.t, l, bk.ids, bk.name) };
  };
  const ghosts = () => {
    if (!bk || bk.day !== state.date || bk.t == null) return []; const name = bk.name || 'New appointment';
    if (!bk.sid) return bk.who !== 'any' || bk.room ? [{ who: bk.who, room: bk.room, t: bk.t, len: 60, name }] : [];
    return (verdict().list || []).map(x => ({ who: x.who, room: x.room, t: x.t, len: x.s.len, name }));
  };
  const nextDay = () => { for (let i = bk.day + 1; DATES[i]; i++) { const f = near(i, bk.t ?? OPEN, items(), bk.ids, bk.name)[0]; if (f) return { ...f, day: i }; } };
  const offer = (o, day) => `<button type="button" class="btn" data-slot="${day} ${o.t} ${o.who}">${day !== bk.day ? `${DATES[day].full}, ` : ''}${items().length > 1 ? during(o.t, o.t + items().reduce((n, x) => n + service(x.sid).len, 0)) : clock(o.t)}<span>${staff(o.who).short}</span></button>`;
  const roomSay = r => r.replace('Doctor', 'the doctor');
  const answer = () => {
    const a = verdict(); if (!a) return '';
    const where = roomSay;
    if (a.list?.length > 1) return `<div class="answer"><p>${icon('check')}<span>Free from ${clock(bk.t)} to ${clock(a.end)}.</span></p><ol class="plan1">${a.list.map(x => `<li><time>${clock(x.t)}</time><span><b>${x.s.name}</b><small>${staff(x.who).short}, ${where(x.room)}</small></span></li>`).join('')}</ol></div>`;
    if (a.list) return `<div class="answer"><p>${icon('check')}<span>${clock(bk.t)} is free with ${staff(a.who).short}, in ${where(a.room)}.</span></p></div>`;
    const far = !a.other.length && nextDay();
    return `<div class="answer ${a.why ? 'no' : 'idle'}"><p>${a.why ? icon('triangle-alert') : ''}<span>${a.why ? `${esc(a.why)}${a.other.length ? ' Free instead:' : ''}` : a.other.length ? a.idle : DATES[bk.day].shut ? 'The clinic is closed that day.' : 'No free time left that day.'}</span></p>${a.other.map(o => offer(o, bk.day)).join('')}${far ? offer(far, far.day) : ''}</div>`;
  };

  /* ---------- Booking, walk-ins and moving ---------- */
  // A field with everybody in it: tap to see all patients, type to make the list shorter. The last line adds somebody new.
  const LISTS = { 'bk-name': ['bk-found', 'known', 'bknew'], payer: ['payer-found', 'payer', 'newpayer'], 'cl-name': ['cl-found', 'callwho', ''] };
  let openList = ''; // the id of the field whose list is open
  const isNumber = q => /^[\d\s+()-]{3,}$/.test(q);
  const nameRows = (id, val) => {
    if (openList !== id) return ''; const [, key, add] = LISTS[id], q = (val || '').trim(), l = (q ? seek(q) : [...D().people]).sort((a, b) => a.name.localeCompare(b.name)), same = !!named(q);
    if (!l.length && !add) return ''; const plus = add && q && !(same && add !== 'bknew') ? `<li><button type="button" class="addnew" data-do="${add}">${icon('user-plus')}<span><b>${same ? 'Somebody else with this name' : 'Add as a new patient'}</b><small>${isNumber(q) ? 'With the number ' : ''}${esc(q)}</small></span></button></li>` : '';
    return `<ul class="found folks ${q ? 'typed' : ''}">${l.slice(0, 60).map(p => `<li><button type="button" data-${key}="${p.id}"><b>${esc(p.name)}</b><small>${p.phone}. ${esc(lastSeen(p))}</small></button></li>`).join('')}${plus}</ul>`;
  };
  const nameField = (id, val, more = '') => `<div class="combo"><input type="text" id="${id}" value="${esc(val || '')}" role="combobox" aria-expanded="${openList === id}" aria-controls="${LISTS[id][0]}" aria-autocomplete="list" autocomplete="off" placeholder="Choose or type a name" ${more}><button type="button" class="dropall" data-names="${id}" tabindex="-1" aria-label="Show all patients">${icon('chevron-down')}</button><div class="under" id="${LISTS[id][0]}">${nameRows(id, val)}</div></div>`;
  const setList = (id, on) => { const was = openList; openList = on ? id : ''; for (const x of new Set([was, id])) { const f = x && $(x); if (f) { $(LISTS[x][0]).innerHTML = nameRows(x, f.value); f.setAttribute('aria-expanded', openList === x); } } };
  document.addEventListener('click', e => { const f = e.target.closest?.('.combo>input'), b = e.target.closest?.('[data-names]'); if (f && openList !== f.id) setList(f.id, 1); if (b) { const id = b.dataset.names, on = openList !== id; $(id).focus({ preventScroll: true }); setList(id, on); } });
  for (const kind of ['pointerdown', 'focusin']) document.addEventListener(kind, e => { if (openList && !e.target.closest?.('.combo,#tour')) setList(openList, 0); });
  document.addEventListener('keydown', e => {
    const box = e.target.closest?.('.combo'); if (!box) return; const id = box.querySelector('input').id, rows = () => [...box.querySelectorAll('.folks button')], at = rows().indexOf(e.target);
    if (e.key === 'Escape' && openList) { e.preventDefault(); e.stopPropagation(); setList(id, 0); $(id).focus({ preventScroll: true }); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (openList !== id) setList(id, 1); const l = rows(), n = at + (e.key === 'ArrowDown' ? 1 : -1); (n < 0 ? $(id) : l[Math.min(n, l.length - 1)])?.focus(); }
    if (e.key === 'Enter' && e.target.id === id && openList && rows().length) { e.preventDefault(); rows()[0].focus(); }
  }, true);
  const freshName = () => !bk.known && (bk.fresh || ['phone', 'twin'].includes(bk.err) || bk.name.trim().length > 1 && !isNumber(bk.name) && !seek(bk.name).length); // ask for the number only when it is somebody new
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
    if (x) { bk.find = ''; bk.cat = ''; choose(x.dataset.treat); }
  });
  document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'bk-service' && e.target.matches('input')) { e.preventDefault(); if (e.target.value.trim()) $('bk-list').querySelector('[data-treat]')?.click(); } });
  // Choosing a treatment fills the place that is open: the first one, a changed one, or one more
  const choose = sid => {
    const k = bk.pick ?? 0, l = items();
    if (l.some((x, j) => x.sid === sid && j !== k)) { bk.err = 'twice'; return drawBook('bk-service'); }
    const x = { sid, who: l[k] ? l[k].who : bk.sid ? 'any' : bk.who }; bk.pick = null;
    setBook(k ? { more: Object.assign([...bk.more], { [k - 1]: x }) } : x, k ? 'bk-add' : 'bk-service');
    document.querySelector('#panel .answer')?.scrollIntoView({ block: 'nearest', behavior: quiet() ? 'instant' : 'smooth' }); // the free times are what comes next
  };
  // Somebody who walked in and starts within half an hour is already here
  const arrives = () => bk.from === 'Walk-in' && !bk.day && bk.t != null && bk.t - NOW <= 30 && bk.mode === 'new';
  const monthSeen = () => document.querySelector('.inmonth')?.scrollIntoView({ block: 'nearest', behavior: quiet() ? 'instant' : 'smooth' });
  const drawBook = focusId => {
    const move = bk.mode === 'move', join = bk.mode === 'join', fixed = move || join, bad = k => bk.err === k ? ' aria-invalid="true" aria-describedby="bk-err"' : '', err = (k, text) => bk.err === k ? `<p class="err" id="bk-err" role="alert">${text}</p>` : '';
    const l = items(), few = l.length > 1, a = verdict(), times = []; for (let t = OPEN; t < CLOSE - 15; t += 15) if (bk.day || t >= NOW) times.push(t); if (bk.t != null && !times.includes(bk.t)) times.push(bk.t); times.sort((x, y) => x - y);
    const go = a?.list ? arrives() ? `Book and check in, ${clock(bk.t)}` : `${move ? 'Move to' : 'Book'} ${few && !move ? `${l.length} treatments, ` : ''}${bk.day !== 0 || move ? `${DATES[bk.day].wd} ${DATES[bk.day].n}, ` : ''}${clock(bk.t)}${few ? '' : ` with ${staff(a.who).short}`}` : move ? 'Move appointment' : join ? 'Add treatment' : 'Book appointment';
    const keep = $('panel').scrollTop, picking = !l.length || bk.pick != null, at = !l.length ? 0 : bk.pick;
    const picker = `<label for="bk-service">${at ? 'One more treatment' : 'Treatment'}</label><div class="search">${icon('search')}<input type="text" id="bk-service" value="${esc(bk.find || '')}" placeholder="Search the menu" autocomplete="off"${bad('service')}${bad('twice')}></div>${err('service', 'Choose a treatment.')}${err('twice', 'This treatment is already in the visit.')}<div id="bk-list">${treatments()}</div>${l.length ? '<button type="button" class="btn plain" data-do="nopick">Never mind</button>' : ''}`;
    const card = (x, k) => { const s = service(x.sid), pk = packFor(bk.name, x.sid, bk.day), id = few || picking ? `bk-ch${k}` : 'bk-service'; return `<div class="chosen"><div><b>${s.name}</b><small>${s.gift ? `${s.len} min` : `${s.len} min, ${costs(s)}`}</small>${few && a?.list?.[k] ? `<small class="slot1">${during(a.list[k].t, a.list[k].t + s.len)}, ${staff(a.list[k].who).short}</small>` : ''}</div><button type="button" class="btn plain" id="${id}" data-retreat="${k}">Change</button>${few ? `<button type="button" class="icon" id="bk-rm${k}" data-untreat="${k}" aria-label="Remove ${esc(s.name)}">${icon('x')}</button>` : ''}</div>${s.med ? `<p class="uses first1">${icon('stethoscope')}Needs the doctor’s assessment and a signed consent first.</p>` : ''}${pk ? `<p class="uses">${icon('package')}Uses one session of the ${esc(pk.title)}. Nothing to pay.</p>` : ''}`; };
    const who = (x, k) => { const s = service(x.sid), n = k || ''; return s.who.length > 1 ? `<fieldset class="field"><legend>With${few ? ` <span>(${s.name})</span>` : ''}</legend><div class="picks">${['any', ...s.who].map(w => `<label><input type="radio" name="who${n}" id="w${n}-${w}" value="${w}"${w === x.who ? ' checked' : ''}><span>${w === 'any' ? 'Anyone free' : staff(w).short}</span></label>`).join('')}</div></fieldset>` : ''; };
    $('panel').innerHTML = `<form class="panel" id="book" novalidate autocomplete="off">${panelHead(move ? `Move ${esc(bk.name)}` : join ? `One more for ${esc(firstOf({ patient: bk.name }))}` : 'New appointment')}<div class="pbody">
      ${move ? `<p>${l.map(x => service(x.sid).name).join(' and ')}, now on ${dayOf(bk.id) ? DATES[dayOf(bk.id)].full : 'today'} at ${clock(visit(bk.ids[0]).t)}.</p>` : join ? '' : `<div class="field">${bk.known ? `<label>Patient</label><div class="chosen"><div><b>${esc(bk.name)}</b><small>${esc(bk.phone)}</small></div><button type="button" class="btn plain" data-do="change">Change</button></div>` : `<label for="bk-name">Patient</label>${err('name', 'Who is it? Tap a name, or type a new one.')}${err('pick', 'Which one? Tap the name below, or add a new patient.')}${nameField('bk-name', bk.name, `${bad('name')}${bad('pick')}`)}`}</div>
      <div class="field" id="bk-new"${freshName() ? '' : ' hidden'}><label for="bk-phone">Mobile number <span>(new patient)</span></label><input type="tel" id="bk-phone" value="${esc(bk.phone)}" placeholder="0917 000 0000"${bad('phone')}>${err('phone', 'Enter a mobile number, like 0917 123 4567.')}${bk.err === 'twin' ? `<div class="answer no" role="alert"><p>${icon('triangle-alert')}<span>This number belongs to ${esc(twin('', bk.phone).name)}.</span></p><button type="button" class="btn" data-known="${twin('', bk.phone).id}">Use ${esc(twin('', bk.phone).name)}</button></div>` : ''}${waTicks('bk', bk)}</div>`}
      ${move ? '' : `<div class="field" id="bk-pick">${l.length && !(at === 0 && picking && !few) ? `<label>Treatment${few ? `s <span>(one after the other, ${howLong(l.reduce((n, x) => n + service(x.sid).len, 0))})</span>` : ''}</label>${l.map((x, k) => picking && k === at ? '' : card(x, k)).join('')}` : ''}${picking ? picker : join ? '' : `<button type="button" class="btn plain more1" id="bk-add" data-do="addtreat">${icon('plus')}Add another treatment</button>`}</div>`}
      <div class="two field"><div><label for="bk-day">Day</label><button type="button" class="pickd" id="bk-day" data-pop="bkday" aria-expanded="${pop === 'bkday'}"${join ? ' disabled' : ''}>${bk.day ? `${DATES[bk.day].wd} ${date(DATES[bk.day].iso).replace(/ \d{4}$/, '')}` : 'Today'}${icon('chevron-down')}</button></div><div><label for="bk-time">${few ? 'Start time' : 'Time'}</label><select id="bk-time"${bad('time')}><option value="">Choose</option>${times.map(t => `<option value="${t}"${t === bk.t ? ' selected' : ''}>${clock(t)}</option>`).join('')}</select></div>${pop === 'bkday' ? `<div class="inmonth">${month(bk.day, 'bkday')}</div>` : ''}</div>${err('time', a?.why ? 'That time is taken. Pick one of the free times.' : 'Choose a time.')}
      ${l.map(who).join('')}<div class="field" aria-live="polite">${answer()}</div>
      ${fixed ? '' : `<fieldset class="field" id="bk-from"${bad('from')}><legend>How did they book?${bk.known ? ' <span>(optional)</span>' : ''}</legend><div class="picks">${SOURCES.map((x, k) => `<label><input type="radio" name="from" id="fr-${k}" value="${x}"${x === bk.from ? ' checked' : ''}><span>${x}</span></label>`).join('')}</div>${err('from', 'Tap one. It shows the owner what brings new patients.')}${arrives() ? `<p class="uses">${icon('door-open')}They are here, so this checks them in too.</p>` : ''}${bk.jumped && !bk.day && bk.from === 'Walk-in' ? `<p class="uses">${icon('calendar-days')}A walk-in is for today, so the day is now today.</p>` : ''}</fieldset>
      <label for="bk-note">Note <span>(optional)</span></label><textarea id="bk-note">${esc(bk.note)}</textarea>`}</div>
      <div class="pfoot"><button class="btn main big" id="bk-save">${go}</button></div></form>`;
    $('panel').scrollTop = keep;
    if (focusId === 'bk-service' && !bk.err && $('bk-u0')) focusId = 'bk-u0'; // no keyboard over the list
    if (focusId) $(focusId)?.focus({ preventScroll: focusId !== 'bk-save' && !bk.err });
  };
  let bkFrom = '';
  const openBook = b => {
    if (page()[0] !== 'appointments') { next = () => openBook(b); location.hash = 'appointments'; return; }
    resume = null; pop = ''; bkFrom = document.activeElement?.closest?.('[id]')?.id || '';
    bk = { name: '', phone: '', known: false, sid: '', who: 'any', more: [], pick: null, from: '', t: null, note: '', err: '', ...b };
    if (bk.mode === 'move') { const l = partsOf(visit(bk.id)).filter(x => MOVES.includes(x.status)), of = x => ({ sid: sidOf(x), who: x.who }); bk.ids = l.map(x => x.id); Object.assign(bk, of(l[0]), { more: l.slice(1).map(of) }); }
    state.date = bk.day;
    drawBook(); show(!wide()); draw();
    $(bk.mode === 'move' ? 'bk-day' : bk.known ? $('bk-u0') ? 'bk-u0' : 'bk-service' : 'bk-name').focus({ preventScroll: true });
  };
  const setBook = (change, focusId) => {
    Object.assign(bk, change, { err: '' });
    const ok = x => ({ ...x, who: x.who !== 'any' && !service(x.sid).who.includes(x.who) ? 'any' : x.who });
    if (bk.sid) { bk.who = ok(bk).who; bk.more = bk.more.map(ok); }
    if (!bk.day && bk.t != null && bk.t < NOW) bk.t = null;
    // A walk-in without a time yet gets the first free one today
    if ((change.from || change.sid || change.more) && bk.from === 'Walk-in' && bk.t == null && bk.sid) { const day = bk.day; bk.day = 0; const f = soon3()[0]; if (f) { bk.t = f.t; bk.jumped = !!day; } else bk.day = day; }
    state.date = bk.day;
    drawBook(focusId || document.activeElement?.id); draw();
  };
  const saveBook = () => {
    const l = items(), fail = (k, id) => { bk.err = k; openList = id === 'bk-name' ? id : ''; drawBook(id); $(id)?.scrollIntoView({ block: 'center' }); }, fresh1 = bk.mode === 'new'; let name = bk.name.trim().replace(/\s+/g, ' ');
    if (fresh1 && !bk.known && !bk.fresh && named(name)) { const p = named(name); name = p.name; Object.assign(bk, { name, known: true, phone: p.phone }); }
    if (fresh1 && !bk.known && named(name) && mobile(bk.phone) && !twin('', bk.phone)) name = another(name);
    const a = verdict();
    if (!name || fresh1 && !bk.known && !/\p{L}/u.test(name)) return fail('name', 'bk-name');
    if (fresh1 && !bk.known && !freshName()) return fail('pick', 'bk-name');
    if (fresh1 && !bk.known) { if (!mobile(bk.phone)) return fail('phone', 'bk-phone'); bk.phone = mobile(bk.phone); }
    if (fresh1 && !bk.known) { if (twin('', bk.phone)) return fail('twin', 'bk-phone'); }
    if (!l.length) return fail('service', 'bk-service');
    if (!a.list) return fail('time', 'bk-time');
    if (fresh1 && !bk.known && !bk.from) return fail('from', 'fr-0');
    before = JSON.stringify(state);
    const day = bk.day, few = l.length > 1, when = `${day ? DATES[day].full : 'today'} at ${clock(bk.t)}${few ? '' : ` with ${staff(a.who).short}`}`;
    let said, first;
    if (bk.mode === 'move') {
      const vs = bk.ids.map(visit); if (dayOf(vs[0].id) !== day) splitOff(vs);
      vs.forEach((v, k) => putAt(v, day, a.list[k])); first = vs[0]; tellDesk('moved', first); said = `Moved ${name} to ${when}.`;
    } else {
      const with1 = bk.join && visit(bk.join), here = arrives() || with1 && !day && !['booked', 'unsure'].includes(with1.status);
      if (!byName(name) && !with1) addPerson({ name, phone: bk.phone, source: bk.from, wa: bk.wa, offers: bk.wa && bk.offers });
      const made = a.list.map(({ s, t, who, room }) => {
        const k = packFor(name, s.id, day), v = { id: 'n' + (state.n = (state.n || 0) + 1), t, len: s.len, who, patient: name, phone: bk.phone, service: s.name, short: s.short, price: k ? 0 : s.price, pack: k?.id || '', status: here ? 'here' : with1 ? with1.status : 'booked', pay: k ? 'Uses one package session' : 'To pay on the day', note: bk.note.trim(), from: with1 ? with1.from : bk.from, room };
        dayVisits(day).push(v); return v;
      });
      first = made[0];
      if (with1) { with1.group ||= with1.id; first.group = with1.group; } else if (few) made.forEach(v => { v.group = first.id; });
      said = with1 ? `Added ${first.service} for ${name}, ${clock(first.t)} with ${staff(first.who).short}.` : here ? `${name} is booked and checked in, ${clock(first.t)} with ${staff(first.who).short}.` : `Booked ${name}${few ? `, ${made.length} treatments` : ''}, ${when}.`;
    }
    if (bk.mode === 'new') tellDesk('new', first); if (bk.join) tellDesk('added', first);
    const c = bk.call && D().calls.find(x => x.id === bk.call); if (c) Object.assign(c, { done: NOW, by: by(), said: `${c.said ? c.said + '. ' : ''}Booked for ${when}.` });
    state.date = day; bk = null;
    after1(said, first.id);
  };
  // Somebody is correcting a field: what was wrong with it is no longer true, so the message and the red go at once
  document.addEventListener('input', e => { const f = e.target, m = f.getAttribute('aria-invalid') && $(f.getAttribute('aria-describedby')); if (!m) return; m.textContent = ''; f.removeAttribute('aria-invalid'); });
  document.addEventListener('input', e => {
    if (!bk) return;
    const { id, value } = e.target;
    if (id === 'bk-name') { bk.name = value; bk.fresh = false; if (['pick', 'name'].includes(bk.err)) bk.err = ''; setList(id, 1); $('bk-new').hidden = !freshName(); }
    if (id === 'bk-service') { bk.find = value; $('bk-list').innerHTML = treatments(); }
    if (id === 'bk-phone') bk.phone = value;
    if (id === 'bk-note') bk.note = value;
  });
  document.addEventListener('change', e => {
    if (!bk) return;
    const { id, value, name } = e.target;
    if (name === 'from') setBook({ from: value }, id);
    if (id === 'bk-wa' || id === 'bk-offers') { bk[id.slice(3)] = e.target.checked; if (id === 'bk-wa') tickOffers('bk', bk); }
    if (id === 'bk-time') setBook({ t: value ? +value : null });
    const w = name.match(/^who(\d*)$/); if (w) setBook(+w[1] ? { more: bk.more.map((x, k) => k === w[1] - 1 ? { ...x, who: value } : x) } : { who: value });
  });
  const onScreen = all => [...all].find(e => e.getClientRects().length); // the one that is on the screen
  const shutPop = () => { const all = [...document.querySelectorAll(`[data-pop="${pop}"]`)]; pop = ''; document.querySelectorAll('.pop').forEach(x => x.remove()); all.forEach(t => t.setAttribute('aria-expanded', 'false')); return onScreen(all); };
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && bk && pop === 'bkday') { e.preventDefault(); pop = ''; drawBook('bk-day'); return; } if (e.key === 'Escape' && pop) { e.preventDefault(); shutPop()?.focus(); return; } if (e.key === 'Escape' && $('panel').open && $('panel').classList.contains('beside')) $('panel').close(); });

  /* ---------- Dragging an appointment to another time, person or day ---------- */
  const mayDrag = v => !care() && state.date >= 0 && MOVES.includes(v.status);
  let drag = null, dropped = 0; // on a phone, keep the finger on the appointment for a moment first, so scrolling still works
  const say1 = (text, bad) => { let x = $('dragsay'); if (!text) return x?.remove(); if (!x) { x = document.createElement('div'); x.id = 'dragsay'; x.setAttribute('role', 'status'); document.body.append(x); } x.className = `${bad ? 'no' : ''} ${drag && drag.y > innerHeight * .6 ? 'high' : ''}`; if (x.textContent !== text) x.textContent = text; };
  // Treatments of one visit move together. Only the one that is dragged changes person.
  const roomWhy = (i, t, s, room, skip) => {
    if (inDoctors(s) !== (room === ROOMS[3])) return inDoctors(s) ? `${s.name} is done in the doctor’s room.` : 'Only the doctor’s treatments are done in the doctor’s room.';
    const x = dayVisits(i).find(v => v.room === room && !skip.includes(v.id) && v.status !== 'noshow' && v.t < t + s.len && v.t + v.len > t); return x ? `${room} is used by ${x.patient} from ${clock(x.t)} to ${clock(x.t + x.len)}.` : '';
  };
  const landing = () => {
    const { v, vs, who, t, room } = drag, day = state.date, ids = vs.map(x => x.id), list = [];
    for (const x of vs) {
      const s = serviceOf(x), w = x === v ? who : x.who, at1 = x.t + t - v.t, why = s.who.includes(w) ? clash(day, at1, s, w, ids, x.patient) || (room && x === v ? roomWhy(day, at1, s, room, ids) : '') : `${staff(w).short} does not do ${s.name}.`;
      if (why) return { why }; list.push({ t: at1, who: w, room: roomAt(day, at1, s, ids, room && x === v ? room : x.room) });
    }
    return { list };
  };
  const paintDrag = () => {
    document.querySelectorAll('.ghost').forEach(x => x.remove()); document.querySelectorAll('.lifted').forEach(x => x.classList.remove('lifted'));
    const { v, vs, t, who, over } = drag; vs.forEach(x => document.querySelector(`.cal [data-visit="${x.id}"]`)?.classList.add('lifted'));
    if (over) return say1(over.id === 'week' ? 'Drop it on a day that opens' : `Hold here to open ${over}`);
    if (t == null) return say1('');
    const l = drag.plan = landing(); vs.forEach(x => { const w = x === v ? who : x.who, at1 = x.t + t - v.t, col = document.querySelector(`.col[data-col="${drag.room ? x === v ? drag.room : x.room : w}"]`), g = document.createElement('div'); g.className = `ghost drop1 ${l.why ? 'no' : ''}`; g.style.cssText = `--t:${pct(at1)};--l:${x.len / 7.2}`; g.innerHTML = `<b>${clock(at1)}</b><br>${esc(x.patient)}`; col.append(g); });
    say1(l.why || `${state.date ? `${DATES[state.date].wd} ${DATES[state.date].n}, ` : ''}${clock(t)} ${drag.room ? `in ${roomSay(drag.room)}` : `with ${staff(who).short}`}`, !!l.why);
  };
  const aimDrag = () => {
    const { x, y } = drag, over = document.elementFromPoint(x, y)?.closest?.('#week [data-date],#wk-next,#wk-prev'), to = over && !over.disabled ? +over.dataset.date : null;
    if (to !== drag.to) { clearTimeout(drag.wait); drag.to = to; if (to !== null && to >= 0 && to !== state.date) drag.wait = setTimeout(() => { if (!drag) return; $('dragkeep') || document.body.insertAdjacentHTML('beforeend', '<div id="dragkeep" hidden></div>'); $('dragkeep').append(drag.el); state.date = to; draw(); drag.to = null; aimDrag(); }, 500); }
    drag.over = to === null ? '' : to < 0 ? 'another day. This one has passed' : to === state.date ? '' : DATES[to].full;
    if (over) { drag.t = null; return paintDrag(); }
    const cols = [...document.querySelectorAll('.col')], box = $('cal')?.getBoundingClientRect(); if (!cols.length || DATES[state.date].shut || y < box.top - 60 || y > box.bottom + 60) { drag.t = null; return paintDrag(); }
    const c = cols.reduce((a, b) => { const far = e => { const r = e.getBoundingClientRect(); return Math.max(r.left - x, x - r.right, 0); }; return far(b) < far(a) ? b : a; }), r = c.getBoundingClientRect();
    if (byRoom()) { drag.who = drag.v.who; drag.room = c.dataset.col; } else drag.who = c.dataset.col; drag.t = Math.max(OPEN, Math.min(CLOSE - drag.v.len, OPEN + Math.round((y - drag.off - r.top) / r.height * (CLOSE - OPEN) / 15) * 15)); paintDrag();
  };
  // Near the upper or lower edge the calendar scrolls along
  const roll = () => { if (!drag?.on) return; const c = $('cal'), r = c?.getBoundingClientRect(); if (r && !drag.over && drag.t != null) { const top = r.top + 70, by = drag.y < top ? drag.y - top : drag.y > r.bottom - 50 ? drag.y - r.bottom + 50 : 0; if (by) { const was = c.scrollTop; c.scrollTop += Math.max(-14, Math.min(14, by / 4)); if (c.scrollTop !== was) aimDrag(); } const h = c, b = r, side =  drag.x > b.right - 36 ? 7 : drag.x < b.left + 36 ? -7 : 0; if (side) { const was = h.scrollLeft; h.scrollLeft += side; if (h.scrollLeft !== was) aimDrag(); } } requestAnimationFrame(roll); };
  const lift = () => { if (!drag || drag.on) return; drag.on = true; document.body.classList.add('dragging'); hideToast(); if (drag.touch) navigator.vibrate?.(12); document.querySelectorAll('.hint').forEach(h => { h.hidden = true; }); aimDrag(); requestAnimationFrame(roll); };
  const letGo = () => { const d = drag; clearTimeout(d?.hold); clearTimeout(d?.wait); drag = null; if (d?.on) { dropped = Date.now(); document.body.classList.remove('dragging'); say1(''); $('dragkeep')?.remove(); document.querySelectorAll('.ghost').forEach(x => x.remove()); document.querySelectorAll('.lifted').forEach(x => x.classList.remove('lifted')); } return d; };
  document.addEventListener('pointerdown', e => {
    const el = e.target.closest?.('.cal .slot.grabs'); if (!el || bk || drag || e.button || tour && !(now1()?.free && aim()?.contains(el)) || !$('panel').classList.contains('beside') && $('panel').open) return;
    const v = visit(el.dataset.visit), vs = partsOf(v).filter(x => MOVES.includes(x.status)), touch = e.pointerType !== 'mouse';
    drag = { el, v, vs, touch, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, off: e.clientY - el.getBoundingClientRect().top + 2, from: state.date, t: null, to: null, id: e.pointerId };
    if (touch) drag.hold = setTimeout(lift, 380);
  });
  document.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return; const far = Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0); drag.x = e.clientX; drag.y = e.clientY;
    if (drag.on) return aimDrag();
    if (drag.touch) { if (far > 10) letGo(); } else if (far > 5) lift();
  });
  document.addEventListener('touchmove', e => { if (drag?.on && e.cancelable) e.preventDefault(); }, { passive: false });
  document.addEventListener('contextmenu', e => { if (drag?.touch) e.preventDefault(); });
  const dragBack = () => { const d = letGo(); if (d?.on && d.from !== state.date) { state.date = d.from; draw(); } };
  document.addEventListener('pointercancel', e => { if (drag && e.pointerId === drag.id) dragBack(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && drag?.on) { e.preventDefault(); e.stopImmediatePropagation(); dragBack(); } }, true);
  document.addEventListener('pointerup', e => {
    if (!drag || e.pointerId !== drag.id) return; if (drag.on) aimDrag(); const plan1 = drag.on && drag.t != null ? drag.plan : null, d = letGo(); if (!d.on) return;
    const day = state.date, { v, vs } = d, back = () => { if (d.from !== state.date) { state.date = d.from; draw(); } };
    if (!plan1) return back();
    if (plan1.why) { back(); return toast(`Not moved. ${plan1.why}`, '', 1); }
    if (day === d.from && d.t === v.t && d.who === v.who && (!d.room || d.room === v.room)) return;
    if (tour) { tour.used = 1; tourEl.classList.add('used'); } before = JSON.stringify({ ...state, date: d.from }); if (day !== d.from) splitOff(vs); const moved1 = day !== d.from || d.t !== v.t || d.who !== v.who; vs.forEach((x, k) => putAt(x, day, plan1.list[k])); if (moved1) tellDesk('moved', v);
    after1(`Moved ${v.patient}${vs.length > 1 ? `, ${vs.length} treatments,` : ''} to ${day ? DATES[day].full : 'today'}, ${clock(v.t)} ${d.room ? `in ${roomSay(v.room)}` : `with ${staff(v.who).short}`}.`, v.id);
  });
  addEventListener('click', e => { if (Date.now() - dropped < 120) { e.stopPropagation(); e.preventDefault(); } }, true); // letting go is not a tap

  // Pointing at an empty time shows what a click would book
  const timeAt = (c, e) => { const r = c.getBoundingClientRect(), t = OPEN + Math.floor((e.clientY - r.top) / r.height * 24) * 30; return t >= CLOSE || state.date < 0 || (!state.date && t < NOW) ? 0 : t; };
  document.addEventListener('pointermove', e => {
    if (e.pointerType === 'touch' || drag?.on) return;
    const c = e.target.classList?.contains('col') ? e.target : null, t = c && timeAt(c, e);
    document.querySelectorAll('.hint').forEach(h => { const on = t && h.parentNode === c; h.hidden = !on; if (on) { h.style.cssText = `--t:${pct(t)};--l:${30 / 7.2}`; h.textContent = `Book ${clock(t)}`; } });
  });

  /* ---------- Reminders for tomorrow ---------- */
  const comes = () => dayVisits(1).filter(v => partsOf(v)[0] === v && !(v.online && v.status === 'unsure')), toRemind = () => comes().filter(v => !D().reminded[v.id]); // one message for each person. An online request needs a yes first
  // No treatment names: other people may see the patient's phone.
  const WORDS = 'Hi {name}, this is Max Beaut Alabang. We look forward to seeing you tomorrow, {day}, at {time}. Please reply YES to confirm, or tell us if you need another time.';
  const firstOf = v => v.patient.split(' ')[0];
  const fill = (w, v) => w.replace(/\{(name|day|time)\}/g, (_, k) => ({ name: firstOf(v), day: DATES[1].full, time: clock(v.t) })[k]);
  // Edits are kept with blanks for the name, day and time, so they stay right if the visit moves or the wording is used for everyone.
  const blanks = (text, v) => text.split(DATES[1].full).join('{day}').split(clock(v.t)).join('{time}').replace(new RegExp(`(?<!\\p{L})${firstOf(v).replace(/[\\^$.*+?()[\]{}|\/]/g, '\\$&')}(?!\\p{L})`, 'gu'), '{name}');
  const shared = () => D().wording || WORDS;
  const words = v => fill(D().texts[v.id] ?? shared(), v);
  const agreed = v => !!(byName(v.patient) || v).wa, waLeft = () => toRemind().filter(agreed);
  let rmOpen = null;
  const openRemind = focusId => {
    const l = comes().sort((a, b) => a.t - b.t), sent = l.filter(v => D().reminded[v.id]).length;
    if (!l.some(v => v.id === rmOpen)) rmOpen = (toRemind().sort((a, b) => a.t - b.t)[0] || l[0])?.id;
    $('panel').innerHTML = `<div class="panel">${panelHead('Remind tomorrow’s patients')}<div class="pbody">${l.length ? `<div class="sent"><span class="pips" aria-hidden="true">${l.map(v => `<i class="${D().reminded[v.id] ? 'on' : ''}"></i>`).join('')}</span>${sent} of ${l.length} done</div>${waLeft().length ? `<button class="btn main big waall" id="wa-all" data-do="waall">${icon('message-circle')}Send ${waLeft().length > 1 ? `all ${waLeft().length}` : 'the last one'} on WhatsApp</button>` : ''}
      <ul class="remind">${l.map(v => { const on = v.id === rmOpen, did = D().reminded[v.id], own = D().texts[v.id] != null; return `<li class="${on ? 'open' : ''}"><button class="line" id="o-${v.id}" data-rm="${v.id}" aria-expanded="${on}"><span class="mark ${did ? 'did' : ''}">${did ? icon('check') : initials(v.patient)}</span><span class="what"><strong>${esc(v.patient)}</strong><small>${clock(v.t)}, <span class="nowrap">${esc(v.phone || byName(v.patient)?.phone || '')}</span>${v.status === 'unsure' && !agreed(v) && !did ? ', no WhatsApp' : ''}</small></span>${v.status === 'unsure' ? '<span class="tag warn">Not confirmed</span>' : did ? `<span class="tag ok">${did === 'wa' ? 'Sent' : 'Copied'}</span>` : agreed(v) ? '' : '<span class="tag">No WhatsApp</span>'}</button>
        ${on ? `<div class="edit"><label for="rm-text">Message <span>(you can change it)</span></label><textarea id="rm-text" rows="6" aria-describedby="copy-err">${esc(words(v))}</textarea><p class="err" id="copy-err" role="alert"></p>
        ${agreed(v) ? did === 'wa' ? '' : `<button class="btn big" id="wa-${v.id}" data-wa="${v.id}">${icon('message-circle')}Send on WhatsApp</button>` : `<p class="hintline">${icon('phone')}<span>Has not agreed to WhatsApp messages. Call, or ask first.</span></p>${byName(v.patient) ? `<button class="btn big" id="wy-${v.id}" data-agree="${v.id}">Agrees now</button>` : ''}`}<button class="btn big ${agreed(v) ? 'plain' : ''}" id="r-${v.id}" data-copy="${v.id}">${icon('copy')}${did === true ? 'Copy again' : 'Copy message'}</button><div class="own" id="rm-own"${own ? '' : ' hidden'}><button class="btn" data-do="wordall">Use this wording for everyone</button><button class="btn plain" data-do="wordback">Undo my changes</button></div>
        ${v.status === 'unsure' && did ? `<button class="btn big" data-yes="${v.id}">They said yes</button>` : ''}</div>` : ''}</li>`; }).join('')}</ul>${D().wording ? '<button class="btn plain wide" data-do="wordfirst">Go back to the original wording</button>' : ''}<p class="note">A copied message can go into Viber, Messenger or a text. In this practice version nothing is really sent.</p>` : '<p>Nobody is booked for tomorrow yet.</p>'}</div></div>`;
    show(true);
    if (focusId) $(focusId)?.focus({ preventScroll: true });
  };
  const again = focusId => { const top = $('panel').scrollTop; draw(); openRemind(focusId); $('panel').scrollTop = top; const f = focusId && $(focusId); f?.scrollIntoView({ block: 'nearest' }); };
  document.addEventListener('input', e => {
    if (e.target.id !== 'rm-text') return;
    const v = visit(rmOpen), w = blanks(e.target.value, v); if (w === shared()) delete D().texts[v.id]; else D().texts[v.id] = w;
    $('rm-own').hidden = D().texts[v.id] == null; $('copy-err').textContent = '';
  });
  const sendWa = ids => { const empty = ids.find(id => !words(visit(id)).trim()); if (empty) { rmOpen = empty; again('rm-text'); $('copy-err').textContent = 'The message is empty. Write something first.'; return; } hideToast(); ids.forEach(id => { D().reminded[id] = 'wa'; }); ping('good'); rmOpen = (toRemind().sort((a, b) => a.t - b.t)[0] || visit(rmOpen)).id; again('o-' + rmOpen); };
  document.addEventListener('click', e => { const x = e.target.closest?.('[data-wa]'), y = e.target.closest?.('[data-agree]'); if (x) sendWa([x.dataset.wa]); if (y) { hideToast(); byName(visit(y.dataset.agree).patient).wa = true; again('wa-' + y.dataset.agree); } });
  const copyFor = async id => {
    const text = words(visit(id)); let ok = false;
    if (!text.trim()) { $('copy-err').textContent = 'The message is empty. Write something first.'; return $('rm-text').focus(); }
    try { await navigator.clipboard.writeText(text); ok = true; } catch { $('rm-text').select(); try { ok = document.execCommand('copy'); } catch {} }
    if (!ok) { $('copy-err').textContent = 'This browser blocked copying. The message is selected, so copy it by hand.'; return $('rm-text').select(); }
    hideToast(); D().reminded[id] ||= true;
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
  // Copies first and never waits, so a second tap finds nothing left to do
  const copied = (text, from) => { let ok = false; const x = from || Object.assign(document.createElement('textarea'), { value: text }); if (!from) document.body.append(x); try { x.select(); ok = document.execCommand('copy'); } catch {} if (!from) x.remove(); try { navigator.clipboard?.writeText(text).catch(() => {}); ok ||= !!navigator.clipboard; } catch {} return ok; };
  const declineWeb = id => { const v = visit(id); if (v?.status !== 'unsure') return; const i = dayOf(id), n = v.patient, ok = copied(`Hi ${firstOf(v)}, this is Max Beaut Alabang. Sorry, we cannot take your appointment ${i ? `on ${DATES[i].full}` : 'today'} at ${clock(v.t)}. Which other day or time suits you?`); cancelVisit(id, 1); toast(`Declined ${n}.${ok ? ' The message is copied, so paste it to the patient.' : ' Now tell the patient.'}`); };
  document.addEventListener('click', e => { const n = e.target.closest?.('[data-webno]'), w = e.target.closest?.('[data-webis]'); if (n) declineWeb(n.dataset.webno); if (w) { const [id, pid1] = w.dataset.webis.split(' '), p = person(pid1); hideToast(); partsOf(visit(id)).forEach(v => { v.patient = p.name; }); const b = bill(id); if (b) b.patient = p.name; openVisit(id); draw(); } });
  const confirmWeb = async id => {
    if (visit(id)?.status !== 'unsure') return; const ok = copied($('on-text').value, $('on-text'));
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
    const f = e.target.closest?.('[data-flip]'), y = e.target.closest?.('[data-webyes]'); if (y) confirmWeb(y.dataset.webyes); if (!f) return; hideToast();
    const k = f.dataset.flip, o = D().online, on = f.getAttribute('aria-checked') !== 'true'; f.setAttribute('aria-checked', on); // only the switch changes, nothing is redrawn
    if (k === 'on' || k === 'prices') o[k] = +on; else { o.hide = on ? o.hide.filter(x => x !== k) : [...o.hide, k]; const g = f.closest('.grp'), l = [...g.querySelectorAll('.flip')]; g.querySelector('summary small').textContent = shown(l.filter(x => x.getAttribute('aria-checked') === 'true').length, l.length); }
  });

  // The patient chooses a treatment, a day and a time. Only times that really work are shown, and never why another one is taken.
  const blankOb = () => ({ sid: '', day: null, t: null, from: 0, name: '', phone: '', wa: false, offers: false, err: '', done: null }); let obk = blankOb();
  const AHEAD = 28, NOTICE = 120; // up to four weeks ahead, at least two hours before
  const freeTimes = (i, s) => { const out = []; if (!DATES[i].shut) for (let t = OPEN; t < CLOSE; t += 30) { if (!i && t < NOW + NOTICE) continue; const who = s.who.find(w => !clash(i, t, s, w)); if (who) out.push({ t, who }); } return out; };
  const openDays = s => Array.from({ length: AHEAD }, (_, i) => i).filter(i => freeTimes(i, s).length);
  const bookPage = () => {
    const o = D().online, b = obk, s = service(b.sid), top = `<header class="ptop1"><img src="brand/logo.png" alt="Max Beaut Advanced Aesthetics, Alabang" width="104" height="104"><h1 tabindex="-1" id="h1">${b.done ? 'We have your request' : 'Book an appointment'}</h1><ul class="meta"><li>${icon('map-pin')}Parkway Corporate Center, Alabang</li><li>${icon('clock')}${clock(OPEN)} to ${clock(CLOSE)}</li></ul><p class="try1">Practice page. Please use a made-up name and number.</p></header>`;
    const foot = `<footer class="pubfoot"><p>Practice version. Nothing is really booked.</p>${state.in && care() ? '' : `<button class="btn plain" data-do="asdesk">${icon('calendar-days')}See it as the front desk</button>`}<button class="btn plain" data-do="leavebook">${icon('arrow-left')}Back to the app</button></footer>`;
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
    return wrap(`${one}${chosen(`${wdOf(b.day)}, ${date(DATES[b.day].iso, 1)}`, clock(b.t), 2)}<form class="card pcard" id="ask1" novalidate><h2>Who is coming?</h2><div class="field"><label for="ob-name">Your name</label><input type="text" id="ob-name" autocomplete="name" maxlength="60" value="${esc(b.name)}"${bad('name')}>${say('name', 'Please type your name.')}</div><div class="field"><label for="ob-phone">Mobile number</label><input type="tel" id="ob-phone" autocomplete="tel" placeholder="0917 000 0000" value="${esc(b.phone)}"${bad('phone')}>${say('phone', 'Please type a mobile number, like 0917 123 4567.')}</div><div class="field agree"><label class="tick"><input type="checkbox" id="ob-wa"${b.wa ? ' checked' : ''}><span>Remind me on WhatsApp</span></label><label class="tick"><input type="checkbox" id="ob-offers"${b.offers ? ' checked' : ''}${b.wa ? '' : ' disabled'}><span>Also send me offers</span></label></div>${say('again', 'We already have your request for this time. We will message you.')}${say('many', 'You already asked for 3 times. Please wait for our message first.')}<button class="btn main big" id="ob-go">Request this time</button><p class="note">We use your number for this appointment, and for what you tick here. You can always say stop.</p></form>`);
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
  document.addEventListener('change', e => { if (e.target.id === 'ob-wa') { obk.wa = e.target.checked; tickOffers('ob', obk); } if (e.target.id === 'ob-offers') obk.offers = e.target.checked; });
  const askFor = () => {
    const s = service(obk.sid), fail = (k, id) => { obk.err = k; draw(id); ping('oops'); };
    if (!/\p{L}.*\p{L}/u.test(obk.name)) return fail('name', 'ob-name');
    const phone = mobile(obk.phone), name = obk.name.trim().replace(/\s+/g, ' ').slice(0, 60); if (!phone) return fail('phone', 'ob-phone');
    const mine = webAsks().filter(x => x.v.phone === phone); if (mine.some(x => x.i === obk.day && x.v.t < obk.t + s.len && x.v.t + x.v.len > obk.t)) return fail('again', 'ob-go'); if (mine.length > 2) return fail('many', 'ob-go');
    const f = freeTimes(obk.day, s).find(x => x.t === obk.t); if (!f) { obk.t = null; if (!freeTimes(obk.day, s).length) toDay(); return fail('gone', 'h1'); }
    // Same name but another number: kept apart until the front desk has asked
    const like = [...D().people.map(p => ({ n: p.name, ph: p.phone })), ...webAsks().map(x => ({ n: x.v.patient, ph: x.v.phone }))].filter(x => low(core(x.n)) === low(name)), patient = (like.find(x => digits(x.ph) === digits(phone)) || {}).n || (like.length ? another(name) : name);
    dayVisits(obk.day).push({ id: 'o' + Date.now().toString(36), t: f.t, len: s.len, who: f.who, patient, phone, service: s.name, short: s.short, price: s.price, pack: '', status: 'unsure', online: 1, wa: obk.wa, offers: obk.offers, from: 'Google Maps', pay: 'To pay on the day', room: roomAt(obk.day, f.t, s) });
    obk = { sid: '', day: null, t: null, from: 0, name: '', phone: '', wa: false, offers: false, err: '', done: { service: s.name, when: `${wdOf(obk.day)}, ${date(DATES[obk.day].iso, 1)}, ${clock(f.t)}`, phone } };
    hideToast(); draw(); scrollTo(0, 0); $('h1').focus({ preventScroll: true }); ping('good');
  };

  /* ---------- Patients ---------- */
  const person = id => D().people.find(p => p.id === id);
  const byName = n => D().people.find(p => p.name === n);
  const digits = s => s.replace(/\D/g, '');
  // A Philippine mobile number, also when it is typed as +63 or without the first zero. Anything else gives ''
  const mobile = s => { if (/[^\d\s+().\/-]/.test(s || '')) return ''; let n = digits(s || '').replace(/^00/, ''); n = /^639\d{9}$/.test(n) ? '0' + n.slice(2) : /^9\d{9}$/.test(n) ? '0' + n : n; return /^09\d{9}$/.test(n) ? `${n.slice(0, 4)} ${n.slice(4, 7)} ${n.slice(7)}` : ''; };
  // Two people can have the same name. The second one gets a number behind it, so nobody lands in somebody else's record.
  const low = s => s.trim().replace(/\s+/g, ' ').toLowerCase(), core = n => n.replace(/ \(\d+\)$/, ''), named = n => D().people.find(p => low(p.name) === low(n));
  const another = n => { const used = new Set([...D().people.map(p => low(p.name)), ...SPAN.filter(i => i >= 0).flatMap(i => dayVisits(i).map(v => low(v.patient)))]); let k = 2; while (used.has(low(`${n} (${k})`))) k++; return `${n} (${k})`; };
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
  const seek = (q, list = D().people) => { const s = q.trim().toLowerCase(), n = digits(s); return s ? list.filter(p => p.name.toLowerCase().includes(s) || (n.length > 2 && !care() && digits(p.phone).includes(n))) : list; };
  const dots = (used, total) => `<span class="dots" aria-hidden="true">${Array.from({ length: total }, (_, i) => `<i class="${i < used ? 'on' : ''}"></i>`).join('')}</span>`;
  const packWord = p => { const k = p.packs.find(k => !punches(p, k).over && punches(p, k).left) || p.packs.find(k => punches(p, k).over && punches(p, k).left); if (!k) return ''; const s = punches(p, k); return s.over ? '<span class="tag bad">Package expired</span>' : `${dots(s.used.length, k.total)}<span class="n">${s.left} left</span>`; };
  const patientRows = () => {
    const l = seek(state.q, D().people.filter(FILTER[state.filter][1])).sort((a, b) => a.name.localeCompare(b.name));
    if (!l.length) return state.q.trim() ? `<div class="clear"><div><h3>No patient called “${esc(state.q.trim())}”${state.filter === 'all' ? '' : ' in this list'}</h3><p>${care() ? 'Check the spelling, or ask the front desk.' : 'Check the spelling, or try the mobile number.'}</p>${care() ? '' : state.filter === 'all' ? '<button class="btn" data-do="newfrom">Add as a new patient</button>' : '<button class="btn" data-filter="all">Search all patients</button>'}</div></div>` : `<div class="clear"><span class="mark">${icon('check')}</span><div><h3>Nobody in this list</h3><p>${state.filter === 'call' ? 'Everyone who is due has a booking.' : 'Patients appear here when they are booked for today.'}</p></div></div>`;
    return `<ul class="lines">${l.map(p => { const why = state.filter === 'call' && toCall(p); return `<li><a class="line person" href="#patients/${p.id}"><span class="face">${initials(p.name)}</span><span class="what"><strong>${esc(p.name)}</strong>${care() ? medic() && p.born ? `<small>Born ${date(p.born, 1)}</small>` : '' : `<small>${p.phone}</small>`}</span><span class="seen ${why ? 'why' : ''}">${why ? `<span class="tag warn">${why}</span>` : esc(lastSeen(p))}</span><span class="pk">${packWord(p)}</span>${icon('chevron-right')}</a></li>`; }).join('')}</ul>`;
  };
  const patients = () => `<div class="bar"><div class="head"><h1 tabindex="-1" id="h1">Patients</h1></div>${care() ? '' : `<div class="does"><button class="btn main" id="addp" data-do="addp">${icon('user-plus')}New patient</button></div>`}</div>
    <div class="bar find"><div class="search">${icon('search')}<label class="sr" for="q">Search by name${care() ? '' : ' or mobile number'}</label><input type="text" id="q" value="${esc(state.q)}" placeholder="${care() ? 'Name' : 'Name or mobile number'}" autocomplete="off"></div><div class="seg" role="group" aria-label="Show">${Object.entries(FILTER).filter(([k]) => k !== 'call' || !care()).map(([k, [n, f]]) => { const c = D().people.filter(f).length; return `<button id="f-${k}" data-filter="${k}" aria-pressed="${state.filter === k}">${n}${c ? ` <span class="${k === 'call' ? 'count' : 'num'}">${c}</span>` : ''}</button>`; }).join('')}</div></div>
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
    const gone1 = v => { const b = v.iso ? null : D().bills[v.group || v.id], n = b && partsOf(v)[0] === v ? -sum(sums(b).pays.filter(x => x.amount < 0)) : 0; return n ? `, ${peso(n)} given back` : ''; };
    const cash = !care(), all = visitsOf(p), day = iso => iso === TODAY ? 'Today' : date(iso);
    const line1 = ({ v, iso }, pay) => `<li><button class="line" data-visit="${v.id}"><time class="day2">${iso > TODAY ? `${new Date(iso).toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'short' })} ${date(iso).replace(/ \d{4}$/, '')}` : day(iso)}${v.iso ? '' : `<small>${clock(v.t)}</small>`}</time><span class="what"><strong>${esc(v.service)}</strong><small>${staff(v.who).name}${pay && cash ? gone1(v) : ''}</small></span>${v.status === 'booked' || pay && v.status === 'done' ? '' : `<span class="tag ${look(v)[1]}">${look(v)[0]}</span>`}${pay && cash && v.status === 'done' ? `<span class="amt">${v.pack ? 'Package' : money(v.price)}</span>` : ''}${icon('chevron-right')}</button></li>`;
    const bought = ({ iso, t, name, price, key }) => `<li><button class="line" data-bought1="${key}"><time class="day2">${day(iso)}${t ? `<small>${clock(t)}</small>` : ''}</time><span class="what"><strong>${esc(name)}</strong><small>Bought</small></span><span class="amt">${money(price)}</span>${icon('chevron-right')}</button></li>`;
    const ahead = all.filter(x => !OVER.includes(x.v.status)).map(({ v, i }) => ({ v, iso: dayIso(i) }));
    const gone = [...all.filter(x => OVER.includes(x.v.status)).map(({ v, i }) => ({ v, iso: dayIso(i), t: v.t })), ...p.past.map((x, k) => { const v = pastOf(p, k); return { v, iso: x.date, t: v.t }; }),
      ...(cash ? [...Object.values(D().bills).filter(b => b.done && whoPays(b) === p.name && lines(b).some(l => l.i !== undefined)).map(b => { const l = lines(b).filter(x => x.i !== undefined); return { iso: TODAY, t: b.done, name: l.map(x => x.name).join(', '), price: b.visit ? r2(l.reduce((a, x) => a + x.price, 0)) : sums(b).total, key: b.id }; }), ...p.packs.filter(k => k.price && k.bought < TODAY).map(k => ({ iso: k.bought, name: k.title, price: k.price, key: k.id }))] : [])].sort((a, b) => a.iso === b.iso ? (b.t || 0) - (a.t || 0) : a.iso < b.iso ? 1 : -1), show = state.history ? gone : gone.slice(0, 5);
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
      <form id="addnote" class="inset"><label for="cnote">Add a note</label><textarea id="cnote" aria-describedby="cnote-err">${esc(unsaved[p.id] || '')}</textarea><p class="err" id="cnote-err" role="alert"></p><button class="btn">Sign and save</button></form><p class="note">A signed note stays as it is. Add a new one to correct it.</p></section>`;
  };
  const meta = l => `<ul class="meta">${l.filter(Boolean).map(([ic, t]) => `<li>${icon(ic)}${t}</li>`).join('')}</ul>`;
  const patientPage = p => {
    const age = p.born ? Math.floor((Date.parse(TODAY) - Date.parse(p.born)) / 31557600000) : 0, call = toCall(p), active = p.packs.filter(k => punches(p, k).left), finished = p.packs.filter(k => !punches(p, k).left);
    const all = visitsOf(p), year = p.past.filter(x => x.date.startsWith(TODAY.slice(0, 4))), doneNow = all.filter(x => !x.i && ['done', 'unbilled'].includes(x.v.status)), owes = all.filter(x => x.v.status === 'unbilled'), owed = [...new Set(owes.map(x => bill(x.v.id)))].reduce((a, b) => a + sums(b).due, 0);
    const spent = year.filter(x => !x.pack).reduce((a, x) => a + service(x.sid).price, 0) + p.packs.filter(k => k.bought.startsWith(TODAY.slice(0, 4)) && k.bought !== TODAY).reduce((a, k) => a + k.price, 0) + sum(D().payments.filter(x => bill(x.bill)?.patient === p.name));
    const warn = [p.alert && ['shield-alert', state.role === 'doctor' ? 'Read the medical notes before any treatment.' : 'Ask the nurse or doctor before any treatment.'], !p.signed && ['file-text', 'Privacy notice not signed yet.', '<button class="btn" data-do="sign">Mark as signed</button>'], call && [care() ? 'calendar-days' : 'phone', call + '.'], owed && !care() && ['receipt-text', `${peso(owed)} to pay.`, `<a class="btn" href="#checkout/${owes[0].v.id}">Take payment</a>`, 1]].filter(Boolean);
    return `<div class="crumb"><a class="btn plain" href="#${backTo()}">${icon('arrow-left')}${placeName(backTo())}</a></div>
      <div class="bar who"><span class="face big">${initials(p.name)}</span><div class="head"><h1 tabindex="-1" id="h1">${esc(p.name)}</h1>${meta([!care() && ['phone', p.phone], age && state.role !== 'therapist' && ['cake', `${age} years`], ['calendar-days', `Since ${new Date(p.since + '-01').toLocaleDateString('en-GB', { timeZone: 'UTC', month: 'short', year: 'numeric' })}`]])}</div><div class="does">${care() ? '' : `<button class="btn" id="edit" data-do="edit">${icon('pencil')}Edit</button>${owner() ? `<button class="btn" data-callfor="${p.id}">${icon('phone')}Ask desk to call</button>` : ''}<button class="btn main" data-bookfor="${p.id}">${icon('calendar-plus')}Book appointment</button>`}</div></div>
      ${warn.length ? `<ul class="heads">${warn.map(([ic, text, act = '', bad]) => `<li class="${bad ? 'bad' : ''}">${icon(ic)}<span>${text}</span>${act}</li>`).join('')}</ul>` : ''}
      <div class="grid duo"><div class="stack">${active.map(k => punchCard(p, k)).join('')}${visitCards(p)}</div><div class="stack">${state.role === 'doctor' ? privateCard(p) : ''}
      ${state.role === 'owner' ? `<section class="card"><h2>This year</h2><div class="inset">${facts([['Paid', money(spent), 1], ['Visits', year.length + doneNow.length], ...(owed ? [['Not paid yet', money(owed)]] : [])])}</div></section>` : ''}
      <section class="card"><h2>Details</h2><div class="inset">${facts([...(care() ? [] : [['Mobile', p.phone]]), ...(state.role === 'therapist' ? [] : [['Birthday', p.born ? new Date(p.born).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' }) : 'Not given']]), ...(care() ? [] : [['Heard about us', esc(p.source || 'Not asked')], ['WhatsApp', waWord(p)]]), ['Privacy notice', p.signed ? 'Signed' : 'Not signed yet']])}</div>${!active.length || finished.length ? `<p class="note">${finished.length ? `Finished: ${finished.map(k => `${esc(k.title)}, ${k.total} of ${k.total} used`).join('. ')}.` : 'No package yet.'}</p>` : ''}${care() ? '' : `<button class="btn soft wide" data-sell="${p.id}">${icon('package')}Sell a package</button>`}</section>
      ${state.role === 'doctor' ? '' : privateCard(p)}</div></div>${practice()}`;
  };

  /* ---------- WhatsApp: nobody gets a message without saying yes ---------- */
  // Two separate questions: messages about their own appointments, and offers. The second one needs the first.
  const waWord = p => p.wa ? p.offers ? 'Reminders and offers' : 'Reminders only' : 'Not agreed';
  const waTicks = (at, x) => `<div class="field agree"><label class="tick"><input type="checkbox" id="${at}-wa"${x.wa ? ' checked' : ''}><span>Agrees to reminders on WhatsApp</span></label><label class="tick"><input type="checkbox" id="${at}-offers"${x.wa && x.offers ? ' checked' : ''}${x.wa ? '' : ' disabled'}><span>Also wants to hear about offers</span></label></div>`;
  const tickOffers = (at, x) => { const o = $(at + '-offers'); o.disabled = !x.wa; if (!x.wa) { o.checked = false; x.offers = false; } };

  /* ---------- New patient and editing ---------- */
  let pf = null;
  const twin = (name, phone, skip) => D().people.find(x => x.id !== skip && (mobile(phone) && digits(x.phone) === digits(mobile(phone)) || name.trim() && x.name.toLowerCase() === name.trim().toLowerCase()));
  const twinBox = () => { const t = pf && twin(pf.name, pf.phone, pf.id); return t ? `<div class="answer no"><p>${icon('triangle-alert')}<span>${esc(t.name)} is already a patient with ${digits(t.phone) === digits(mobile(pf.phone)) ? 'this number' : 'this name'}.</span></p><a class="btn" href="#patients/${t.id}">Open that record<span>${t.phone}</span></a>${!pf.id && digits(t.phone) !== digits(mobile(pf.phone)) ? '<button type="button" class="btn" data-do="namesake">Somebody else with this name</button>' : ''}</div>` : ''; };
  const drawPerson = focusId => {
    const bad = k => pf.err === k ? ' aria-invalid="true" aria-describedby="pf-err"' : '', err = (k, t) => pf.err === k ? `<p class="err" id="pf-err" role="alert">${t}</p>` : '';
    $('panel').innerHTML = `<form class="panel" id="person" novalidate autocomplete="off">${panelHead(pf.id ? 'Edit details' : 'New patient')}<div class="pbody">
      <div class="field"><label for="pf-name">Full name</label><input type="text" id="pf-name" value="${esc(pf.name)}"${bad('name')}>${err('name', 'Enter the patient’s name.')}</div>
      <div class="field"><label for="pf-phone">Mobile number</label><input type="tel" id="pf-phone" value="${esc(pf.phone)}" placeholder="0917 000 0000"${bad('phone')}>${err('phone', 'Enter a mobile number, like 0917 123 4567.')}</div>
      ${waTicks('pf', pf)}<div id="twin" class="field" aria-live="polite">${twinBox()}</div>
      <div class="field"><label for="pf-born">Birthday <span>(optional)</span></label><input type="date" id="pf-born" value="${pf.born || ''}" max="${TODAY}"></div>
      <div class="field"><label for="pf-source">How did they hear about the clinic? <span>(optional)</span></label><select id="pf-source"><option value="">Not asked</option>${SOURCES.map(s => `<option${s === pf.source ? ' selected' : ''}>${s}</option>`).join('')}</select></div>
      <label class="tick"><input type="checkbox" id="pf-signed"${pf.signed ? ' checked' : ''}><span>The patient has read and signed the privacy notice</span></label></div>
      <div class="pfoot"><button class="btn main big">${pf.id ? 'Save changes' : 'Add patient'}</button></div></form>`;
    if (focusId) $(focusId).focus();
  };
  const openPerson = p => { pf = { name: '', phone: '', born: '', source: '', signed: false, wa: false, offers: false, ...p, err: '' }; drawPerson(); show(true); $('pf-name').focus(); };
  const addPerson = x => { const p = { id: 'p' + D().people.length, born: '', since: TODAY.slice(0, 7), source: '', signed: false, wa: false, offers: false, clinical: null, packs: [], past: [], ...x }; const n = digits(p.phone); p.phone = `${n.slice(0, 4)} ${n.slice(4, 7)} ${n.slice(7)}`; D().people.push(p); return p; };
  const savePerson = () => {
    const fail = k => { pf.err = k; drawPerson('pf-' + k); };
    pf.name = pf.name.trim().replace(/\s+/g, ' ');
    if (!pf.name) return fail('name');
    if (!mobile(pf.phone)) return fail('phone'); pf.phone = mobile(pf.phone);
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
    if (id === 'cnote') unsaved[pid()] = value;
    if (id === 'q') { state.q = value; $('found').innerHTML = patientRows(); }
    if (pf && /^pf-(name|phone|born)$/.test(id)) { pf[id.slice(3)] = value; if (id !== 'pf-born') $('twin').innerHTML = twinBox(); }
  });
  document.addEventListener('change', e => { if (pf && e.target.id === 'pf-source') pf.source = e.target.value; if (pf && e.target.id === 'pf-signed') pf.signed = e.target.checked; if (pf && e.target.id === 'pf-wa') { pf.wa = e.target.checked; tickOffers('pf', pf); } if (pf && e.target.id === 'pf-offers') pf.offers = e.target.checked; });

  /* ---------- Checkout: one bill for each visit or sale ---------- */
  const HOW = { Cash: 'banknote', GCash: 'smartphone', Card: 'credit-card', 'Bank transfer': 'landmark' };
  const FREE_PCT = 10; // the front desk may give this much without asking
  const r2 = n => Math.round(n * 100) / 100;
  const product = id => PRODUCTS.find(x => x.id === id), plan = id => PACKAGES.find(x => x.id === id);
  const sidOf = v => serviceOf(v)?.id;
  const bill = id => { const v = visit(id), key = v ? v.group || v.id : id; if (v) D().bills[key] ||= { id: key, visit: key, patient: v.patient, items: [] }; const b = D().bills[key]; return b && (!b.visit || v) ? b : null; };
  const ofVisit = b => b.visit ? visit(b.visit) : null, onBill = b => partsOf(ofVisit(b)); // onBill: every treatment of the visit
  // A discount is either waiting with the owner (still a task) or already decided (kept on the bill)
  const asked = b => D().tasks.find(t => t.kind === 'discount' && (t.bill || t.visit) === b.id);
  const refunding = b => D().tasks.find(t => t.kind === 'refund' && t.bill === b.id);
  const covers = (ref, v) => [plan(ref).sid, plan(ref).also].includes(sidOf(v));
  const newPack = (b, v) => v && !v.pack && b.first !== false ? b.items.find(x => x.kind === 'pack' && covers(x.ref, v)) : null; // a package sold now that already pays for this treatment
  const lines = b => {
    const out = [], all = onBill(b);
    for (const v of all) { if (v.status === 'noshow') continue; const sv = serviceOf(v), k = v.pack && byName(v.patient)?.packs.find(x => x.id === v.pack), first = newPack(b, v); out.push({ v: v.id, name: v.service, sub: k ? `One session of the ${k.title}` : first ? 'First session of the new package' : `${staff(v.who).short}, ${dayOf(v.id) ? `${DATES[dayOf(v.id)].wd} ${DATES[dayOf(v.id)].n}, ` : ''}${clock(v.t)}`, price: v.pack || first ? 0 : v.full || v.price, icon: k || first ? 'package' : 'sparkles', free: !!(k || first), ...(sv?.per ? { count: v.n || 1, qty: v.n || 1, per: sv } : {}) }); }
    b.items.forEach((x, i) => { const d = x.kind === 'pack' ? plan(x.ref) : x.kind === 'product' ? product(x.ref) : x; out.push({ i, kind: x.kind, qty: x.qty || 1, name: d.name, sub: x.kind === 'pack' ? `${plural(d.total, 'session')}, ${d.months} months${d.gift ? `, ${d.gift.total} free LED sessions` : ''}` : x.kind === 'product' ? `${peso(d.price)} each` : 'Package', price: d.price * (x.qty || 1), deal: isDeal(x), icon: x.kind === 'product' ? 'shopping-bag' : 'package' }); });
    return out;
  };
  const isDeal = x => x.kind === 'pack' && !!plan(x.ref).offer; // a promotion: the price is final, no other discount comes on top
  const sums = b => {
    const sub = r2(lines(b).reduce((a, l) => a + l.price, 0)), deals = r2(b.items.filter(isDeal).reduce((a, x) => a + plan(x.ref).price * (x.qty || 1), 0)), may = r2(sub - deals), o = b.off, cutBy = o?.state === 'ok' ? cutOn(o, may) : 0, total = r2(sub - cutBy);
    const pays = D().payments.filter(p => p.bill === b.id), paid = r2(sum(pays));
    return { sub, may, deals, cutBy, total, pays, paid, due: b.done ? 0 : Math.max(0, r2(total - paid)), over: b.done ? 0 : Math.max(0, r2(paid - total)) };
  };
  const dueOf = v => sums(bill(v.id)).due;
  const partPaid = v => v.status === 'unbilled' && sums(bill(v.id)).paid > 0;
  // While the owner thinks about a discount, the desk can already take the lower price. The rest waits.
  const want = b => { const { due, may } = sums(b), ask = asked(b); return ask ? Math.max(0, r2(due - cutOn(ask, may))) : due; };
  const held = b => !!b && !b.done && !!asked(b) && sums(b).due > 0 && !want(b);
  const loose = b => !b.done && sums(b).over > 0 && !asked(b), ended = b => !!b.was || !!b.visit && onBill(b).every(v => v.status === 'noshow');
  const keepMoney = v => { const b = bill(v.id); if (!sums(b).pays.length && !b.items.length) return; b.was = `Cancelled: ${onBill(b).map(x => x.service).join(', ')}`; b.visit = ''; b.off = null; };
  const reopen = b => { if (b?.done) { b.done = 0; if (sums(b).over > 0) b.just = false; else b.done = NOW; } return b && sums(b).over; }; // paid before, but the treatment does not happen: the money waits in Checkout
  const comesNext = b => { const p = byName(b.patient); return p && visitsOf(p).map(x => x.v).find(v => v.status !== 'noshow' && !OVER.includes(v.status) && bill(v.id) !== b && !bill(v.id).done && want(bill(v.id)) > 0); };
  const drafts = () => Object.values(D().bills).filter(b => !b.visit && !b.done && (b.items.length || sums(b).paid));
  const toPay = () => [...new Set(D().visits.filter(v => v.status === 'unbilled' && !waits(v)).sort((a, b) => a.t - b.t).map(v => bill(v.id))), ...drafts()];
  const what = b => lines(b).map(l => l.name).join(', ') || b.was || (b.visit ? onBill(b).map(v => v.service).join(', ') : 'New sale');
  const whoPays = b => b.patient || 'No name';
  const face = (n, big) => `<span class="face ${big || ''}">${n ? initials(n) : icon('shopping-bag')}</span>`;

  /* ---------- Checkout: who is paying ---------- */
  const billRow = (b, tag) => { const s = sums(b), v = ['now', 'here'].map(k => onBill(b).find(x => x.status === k)).find(Boolean) || ofVisit(b), ask = asked(b), nudge = !owner() && D().tasks.some(t => t.asked && t.visit === b.id); return `<li><a class="line person" href="#checkout/${b.id}">${face(b.patient)}<span class="what"><strong>${esc(whoPays(b))}</strong><small>${esc(what(b))}</small></span>${nudge ? '<span class="tag warn">The owner is asking</span>' : held(b) ? '<span class="tag warn">Owner to decide</span>' : ask ? `<span class="tag warn">${owner() ? `Approve ${offAmt(ask)} off?` : `Asked for ${offAmt(ask)} off`}</span>` : s.paid && s.due ? '<span class="tag warn">Part paid</span>' : tag && v ? `<span class="tag ${look(v)[1]}">${look(v)[0]}</span>` : ''}<span class="amt">${s.due ? money(want(b)) : s.paid ? 'Paid ahead' : lines(b).some(l => l.free) ? 'Package' : money(0)}</span>${tag ? icon('chevron-right') : `<span class="btn go1">${s.due ? 'Take payment' : 'Finish'}</span>`}</a></li>`; };
  const checkout = () => {
    const now = toPay().filter(want), fix = Object.values(D().bills).filter(b => (!b.visit || visit(b.visit)) && (held(b) || loose(b) || sums(b).pays.some(lost))), soon = [...new Set(D().visits.filter(v => (['now', 'here'].includes(v.status) || waits(v)) && !bill(v.id).done && !held(bill(v.id)) && !loose(bill(v.id))).sort((a, b) => a.t - b.t).map(v => bill(v.id)))], paidList = Object.values(D().bills).filter(b => b.done && (!b.visit || visit(b.visit)) && !fix.includes(b)).sort((a, b) => b.done - a.done);
    return `<div class="bar"><div class="head"><h1 tabindex="-1" id="h1">Checkout</h1></div><div class="does"><button class="btn main" id="sale" data-do="sale">${icon('plus')}New sale</button></div></div>
      <div class="stack payrows">${fix.length ? `<section class="card"><h2>To sort out</h2><ul class="lines">${fix.map(b => `<li><a class="line person" href="#checkout/${b.id}">${face(b.patient)}<span class="what"><strong>${esc(whoPays(b))}</strong><small>${loose(b) ? esc(what(b)) : held(b) ? `${sums(b).paid ? `Paid ${peso(sums(b).paid)}. ` : ''}The ${offAmt(asked(b))} discount needs the owner’s OK` : `${sums(b).pays.find(lost).how} payment never arrived`}</small></span>${loose(b) ? `<span class="tag warn">${refunding(b) ? 'Owner to decide' : 'To give back'}</span>` : held(b) ? '<span class="tag warn">Owner to decide</span>' : '<span class="tag bad">Not found</span>'}<span class="amt">${money(loose(b) ? sums(b).over : held(b) ? sums(b).due : sums(b).pays.find(lost).amount)}</span>${icon('chevron-right')}</a></li>`).join('')}</ul></section>` : ''}<section class="card"><h2>Ready to pay ${count(now.length)}</h2>${now.length ? `<ul class="lines">${now.map(b => billRow(b)).join('')}</ul>` : `<div class="clear"><span class="mark">${icon('check')}</span><div><h3>Everyone has paid</h3><p>Patients appear here when their treatment is finished.</p></div></div>`}</section>
      <div class="grid ${soon.length ? 'even' : ''}">${soon.length ? `<section class="card"><h2>Still in the clinic</h2><ul class="lines">${soon.map(b => billRow(b, 1)).join('')}</ul></section>` : ''}
      <section class="card"><h2>Paid today ${paidList.length ? `<span class="num">${paidList.length}</span>` : ''}</h2>${paidList.length ? `<ul class="lines">${paidList.map(b => { const s = sums(b), back = s.pays.some(p => p.amount < 0); return `<li><a class="line person" href="#checkout/${b.id}">${face(b.patient)}<span class="what"><strong>${esc(whoPays(b))}</strong><small>${esc(what(b))}</small></span>${s.pays.some(p => p.unchecked) ? '<span class="tag warn">Not checked</span>' : back ? '<span class="tag">Refunded</span>' : !b.invoice && s.total ? '<span class="tag warn">No invoice</span>' : ''}<span class="ways-used">${[...new Set(s.pays.map(p => p.how))].map(h => `<span title="${h}">${icon(HOW[h])}<span class="sr">${h}</span></span>`).join('')}</span><span class="amt">${s.pays.length ? money(s.paid) : 'Package'}</span></a></li>`; }).join('')}</ul>` : '<p class="note">No payments yet today.</p>'}</section></div></div>${practice()}`;
  };

  /* ---------- A photo with a payment: the transfer screenshot, or the card slip ---------- */
  // Pictures stay out of the state, because Undo copies the state. In this practice version they never leave the device.
  const PHOTOS = new Map([['sample', SLIP]]);
  const shrink = file => new Promise((ok, no) => { const u = URL.createObjectURL(file), im = new Image(), end = f => { URL.revokeObjectURL(u); f(); }; im.onerror = () => end(no); im.onload = () => end(() => { const k = Math.min(1, 1400 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas'), g = c.getContext('2d'); c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k)); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height); ok(c.toDataURL('image/jpeg', .82)); }); im.src = u; });
  const photoWord = how => how === 'Card' ? 'card slip' : how === 'GCash' ? 'GCash transfer' : 'bank transfer';
  const photoAdd = (at, text, cls = '') => `<label class="btn shotadd ${cls}"><input type="file" accept="image/*" id="ph-${at}" data-photo="${at}">${icon('image-plus')}<span>${text}</span></label>`;
  const photoPic = (at, id, cls = '') => !PHOTOS.has(id) ? '' : `<button type="button" class="shot ${cls}" data-shot="${at}" aria-label="See the photo"><img src="${PHOTOS.get(id)}" alt="Photo of the payment"></button>`;
  const addPhoto = async (file, at) => {
    const own = at === 'pay', p = !own && D().payments.find(x => x.id === at), oops = text => { ping('oops'); if (own) { pay.err = ['photo', text]; draw('ph-pay'); } else if ($('shot-err')) $('shot-err').textContent = text; };
    let data; try { if (!file.type.startsWith('image/')) throw 0; data = await shrink(file); } catch { return oops('This file could not be opened. Use a photo or a screenshot.'); }
    const same = D().payments.find(x => x.id !== at && x.photo && PHOTOS.get(x.photo) === data); if (same) return oops(`This photo is already used for ${whoPays(bill(same.bill))}, ${peso(same.amount)}. Ask for the right one.`);
    const id = 'f' + PHOTOS.size; PHOTOS.set(id, data);
    if (own) { if (!$('pay') || pay.how === 'Cash') return; pay.photo = id; if (pay.err[0] === 'photo' || pay.err[0] === 'ref') pay.err = ''; draw('shot-off'); } else if (p) { before = JSON.stringify(state); p.photo = id; const was = before; draw(); openShot(at); toast('Photo saved with the payment.'); before = was; }
  };
  document.addEventListener('change', e => { const at = e.target.dataset?.photo, file = at && e.target.files[0]; if (file) { e.target.value = ''; addPhoto(file, at); } }, true);
  document.addEventListener('paste', e => { const file = [...e.clipboardData?.files || []].find(x => x.type.startsWith('image/')), at = $('shot-view')?.dataset.at || ($('pay') && !$('panel').open && pay.how !== 'Cash' ? 'pay' : ''); if (file && at) { e.preventDefault(); addPhoto(file, at); } });
  const openShot = at => {
    const own = at === 'pay', p = own ? { ...pay, amount: amount(pay.got ?? want(cur())) } : D().payments.find(x => x.id === at), seen1 = PHOTOS.has(p.photo), who = own ? whoPays(cur()) : whoPays(bill(p.bill)), t = !own && D().tasks.find(t => t.payment === at), can = own || !shutDay();
    $('panel').innerHTML = `<div class="panel">${panelHead(seen1 ? `Photo of the ${photoWord(p.how)}` : `Add a photo of the ${photoWord(p.how)}`)}<div class="pbody" id="shot-view" data-at="${at}">${seen1 ? `<img class="bigshot" src="${PHOTOS.get(p.photo)}" alt="Photo of the payment from ${esc(who)}">` : ''}${facts([['Patient', esc(who)], ['Amount', money(p.amount), 1], ...(p.ref ? [['Reference', `Ending in ${esc(p.ref)}`]] : [])])}<p class="err" id="shot-err" role="alert"></p></div>
      <div class="pfoot">${t && owner() && p.unchecked ? `<button type="button" class="btn main big" data-task="${t.id}">Check this payment</button>` : ''}${can ? photoAdd(at, seen1 ? 'Use another photo' : 'Choose or take a photo', seen1 ? 'big' : 'main big') : ''}<button type="button" class="btn big" data-do="close">Close</button></div></div>`;
    show(true);
  };
  document.addEventListener('click', e => { const x = e.target.closest?.('[data-shot]'); if (x) openShot(x.dataset.shot); });

  /* ---------- Checkout: one bill ---------- */
  let pay = { how: 'Cash', got: null, ref: '', seen: false, err: '' };
  const amount = s => { const x = String(s).replace(/₱|php|%|\s/gi, ''); return /^\d{1,3}(,\d{3})+(\.\d*)?$|^\d*\.?\d*$/.test(x) ? r2(parseFloat(x.replace(/,/g, '')) || 0) : 0; };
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
    return `<form id="pay" novalidate autocomplete="off"><fieldset class="field"><legend>How do they want to pay?</legend><div class="ways">${Object.entries(HOW).map(([h, ic]) => `<label><input type="radio" name="how" id="how-${ic}" value="${h}"${h === pay.how ? ' checked' : ''}><span>${icon(ic)}${h}</span></label>`).join('')}</div></fieldset>
      <div class="field"><label for="pay-got">${cash ? 'Cash received' : 'Amount'}</label><div class="pesos"><span aria-hidden="true">₱</span><input type="text" inputmode="decimal" id="pay-got" value="${esc(val)}"${bad('got')}></div>${err('got')}${cash ? `<div class="mini quick">${notes(due).map((n, i) => `<button type="button" class="btn" data-got="${n}" aria-pressed="${n === v.got}">${i || n !== due ? `₱${plain(n)}` : 'Exact'}</button>`).join('')}</div>` : ''}</div>
      ${cash ? '' : `<div class="field shots">${pay.photo ? `${photoPic('pay', pay.photo)}<span>${icon('check')}Photo added</span><button type="button" class="btn plain" id="shot-off" data-do="nophoto">Remove</button>` : `${photoAdd('pay', `Add photo of the ${photoWord(pay.how)}`)}<small>or paste a screenshot here</small>`}${err('photo')}</div>`}
      ${proof(pay.how) ? `<div class="field"><label for="pay-ref">Last 4 digits of the reference${pay.photo ? ' <span>(optional)</span>' : ''}</label><input type="text" inputmode="numeric" maxlength="4" id="pay-ref" value="${esc(pay.ref)}"${bad('ref')}>${err('ref')}</div><label class="tick field"><input type="checkbox" id="pay-seen"${pay.seen ? ' checked' : ''}><span>I can see the money in the clinic’s ${pay.how === 'GCash' ? 'GCash' : 'bank account'}</span></label><p class="hintline" id="pay-ask"${pay.seen ? ' hidden' : ''}>${icon('clock')}Not visible yet? ${owner() ? 'It goes on your Today list to check later.' : 'The owner will be asked to check it.'}</p>` : pay.how === 'Card' ? `<p class="hintline">${icon('credit-card')}Charge the card terminal first, then record it here.</p>` : ''}
      <div class="change" id="change" aria-live="polite">${v.box}</div>${err('who')}<button class="btn main big" id="pay-go">${v.go}</button></form>`;
  };
  const lost = p => D().tasks.some(t => t.payment === p.id && t.missing);
  const splitBar = s => `<div class="split" aria-hidden="true">${s.pays.filter(p => p.amount > 0).map(p => `<span class="m${Object.keys(HOW).indexOf(p.how) + 1}" style="flex:${p.amount}"></span>`).join('')}${s.due ? `<span class="rest" style="flex:${s.due}"></span>` : ''}</div>`;
  const payRows = (s, b) => s.pays.map(p => `<li>${icon(p.amount < 0 ? 'undo-2' : HOW[p.how])}<span>${p.amount < 0 ? `Refund, ${p.how === 'Cash' ? 'cash' : p.how}` : p.how}<small>${clock(p.t || b.done || NOW)}, ${esc(p.by || 'Front desk')}${p.ref ? `<br>Ending in ${esc(p.ref)}` : ''}</small></span>${PHOTOS.has(p.photo) ? photoPic(p.id, p.photo) : p.how !== 'Cash' && p.amount > 0 && !shutDay() ? `<button type="button" class="icon" data-shot="${p.id}" aria-label="Add a photo of the ${photoWord(p.how)}" title="Add a photo">${icon('image-plus')}</button>` : ''}${lost(p) ? '<span class="tag bad">Not found</span>' : p.unchecked ? owner() && !shutDay() && D().tasks.some(t => t.payment === p.id) ? `<button type="button" class="btn small" data-task="${D().tasks.find(t => t.payment === p.id).id}">Check it</button>` : '<span class="tag warn">Not checked</span>' : ''}<b>${money(p.amount)}</b></li>`).join('');
  const nr = n => `<span class="nr" aria-hidden="true">${n === 'ok' ? icon('check') : n}</span>`; // the steps of a payment
  const giveBack = b => {
    if (shutDay()) return ''; const r = refunding(b), v = comesNext(b);
    return `${r ? owner() ? `<button type="button" class="btn main big" data-task="${r.id}">Answer the refund request</button>` : '' : `<button type="button" class="btn main big" id="refund" data-do="refund">${owner() ? 'Give a refund' : 'Ask for a refund'}</button>`}${!r && v && loose(b) ? `<button type="button" class="btn big" id="use-next" data-usenext="${v.id}">Use it for ${dayOf(v.id) ? `${DATES[dayOf(v.id)].wd} ${DATES[dayOf(v.id)].n}` : 'today'}, ${clock(v.t)}</button>` : ''}${lines(b).length || r || v ? '' : '<p class="note">Or keep it for the next visit: book it, then come back here.</p>'}`;
  };
  document.addEventListener('click', e => { const x = e.target.closest?.('[data-usenext]'); if (!x) return; const b = cur(), to = bill(x.dataset.usenext); before = JSON.stringify(state); const was = before, n = sums(b).over; D().payments.forEach(p => { if (p.bill === b.id) p.bill = to.id; }); D().tasks.forEach(t => { if (t.bill === b.id) t.bill = to.id; }); if (!b.visit) delete D().bills[b.id]; goTo(`checkout/${to.id}`, () => { toast(`${peso(n)} now counts for this visit.`); before = was; }); });
  const tillCard = b => {
    const s = sums(b), ask = asked(b), some = lines(b).length;
    if (b.done) {
      const back = refunding(b), last1 = s.pays.filter(p => p.amount > 0).at(-1), gave = last1?.got > last1?.amount ? last1 : null, left = s.paid;
      return `<section class="card till done"><span class="big-check">${icon('check')}</span><p class="lab">${!s.pays.length ? 'Nothing to pay' : left > 0 ? 'Paid' : 'Refunded'}</p>${s.pays.length ? `<p class="due">${money(left > 0 ? left : sum(s.pays.filter(p => p.amount > 0)))}</p>` : ''}
        ${gave && b.just ? `<div class="change"><span>Give change</span><b>${money(gave.got - gave.amount)}</b></div>` : ''}${s.pays.length ? `<ul class="got">${payRows(s, b)}</ul>` : ''}${s.pays.filter(lost).map(p => lostBox(p)).join('')}
        ${shutDay() && b.invoice ? facts([['Invoice', esc(b.invoice)]]) : s.total ? `<form id="invoice" novalidate autocomplete="off"><label for="inv">${b.invoice ? '' : nr(3)}Official invoice number</label><div class="join"><input type="text" id="inv" value="${esc(b.invoice || '')}" placeholder="From the invoice booklet" aria-describedby="inv-err"><button class="btn">Save</button></div><p class="err" id="inv-err" role="alert"></p></form>` : ''}
        ${b.just ? `<a class="btn main big" href="#${backTo()}">Back to ${placeName(backTo())}</a>` : ''}${b.patient && byName(b.patient) ? `<button class="btn big" data-bookfor="${byName(b.patient).id}">${icon('calendar-plus')}Book next appointment</button>` : ''}
        ${back ? owner() ? `<button class="btn big" data-task="${back.id}">Answer the refund request, ${peso(back.amount)}</button>` : `<p class="wait">${icon('clock')}Asked the owner for a refund of ${peso(back.amount)}</p>` : left > 0 && !shutDay() ? '<button class="btn plain big" id="refund" data-do="refund">Refund</button>' : ''}</section>`;
    }
    const extras = s.cutBy || s.paid, less = ask ? cutOn(ask, s.may) : 0, back1 = `<a class="btn main big" href="#${backTo()}">Back to ${placeName(backTo())}</a>`;
    const askBox = !ask || !less || shutDay() ? '' : owner() ? `<div class="answer ask"><p>${icon('tag')}<span>${esc(ask.by)} asks for ${offAmt(ask)} off. “${esc(ask.why)}”</span></p><div class="ifyes"><span>${peso(s.sub)} becomes</span><b>${money(s.sub - less)}</b></div><div class="mini"><button type="button" class="btn" data-okoff="${ask.id}">Approve</button><button type="button" class="btn" data-task="${ask.id}">Decline</button></div></div>`
      : `<div class="answer ask"><p>${icon('tag')}<span>${held(b) ? `The patient can go. ${peso(less)} waits for the owner’s answer, and this bill finishes by itself when they say yes.` : `Asked the owner for ${offAmt(ask)} off. No need to wait: take ${peso(want(b))} now. If they say no, ${peso(less)} is left to pay.`}</span></p><button type="button" class="btn" data-do="fullprice">Take the full price instead</button></div>`;
    return `<section class="card till"><h2>${loose(b) ? 'Money paid before' : `${nr(2)}Take the payment`}</h2><p class="lab">${s.over ? 'To give back' : !some ? 'Nothing on the bill yet' : held(b) ? s.paid ? 'Paid' : 'To pay now' : s.paid && !s.due ? 'Paid ahead' : s.paid ? 'Left to pay' : 'To pay'}</p>${some || s.over ? `<p class="due" id="due">${money(s.over ? s.over : held(b) || s.paid && !s.due ? s.paid : want(b))}</p>` : ''}
      ${pay.change ? `<div class="change"><span>Give change</span><b>${money(pay.change)}</b></div>` : ''}${s.paid ? splitBar(s) : ''}${extras ? `<ul class="got">${s.cutBy ? `<li>${icon('tag')}<span>${b.off.pesos ? 'Discount' : `${offAmt(b.off)} discount`}</span><b>${money(-s.cutBy)}</b></li>` : ''}${payRows(s, b)}</ul>` : ''}${s.pays.filter(lost).map(p => lostBox(p)).join('')}${s.over ? `<p class="wait">${icon('undo-2')}${b.was || (b.visit && onBill(b).every(v => v.status === 'noshow')) ? `${peso(s.over)} was paid ahead.` : `${peso(s.over)} was paid too much.`}${refunding(b) ? ` ${owner() ? 'A refund is waiting for your answer.' : 'Asked the owner for a refund.'}` : ''}</p>${giveBack(b)}` : ''}
      ${s.over ? '' : !some ? `<p class="hintline">${icon('plus')}Add a product or package first.</p>` : shutDay() ? `<p class="wait">${icon('lock')}Today is closed, so no more payments can be added to it.</p>` : held(b) ? askBox + back1 : s.due ? askBox + payForm(b) : `<button class="btn main big" data-do="settle">Finish</button>`}${s.over ? '' : s.sub || !some ? `<p class="next3">${nr(3)}Write the invoice number</p>` : ''}</section>`;
  };
  const billPage = b => {
    const v = ofVisit(b), p = byName(b.patient), ls = lines(b), s = sums(b), ask = asked(b), o = ask ? { ...ask, state: 'asked' } : b.off, vs = onBill(b), open = b.done ? [] : vs, ks = open.filter(v => !v.pack && !newPack(b, v)).map(v => [v, packFor(v.patient, sidOf(v), 0)]).filter(x => x[1]), mayFirst = open.filter(v => !v.pack && b.items.some(x => x.kind === 'pack' && covers(x.ref, v)));
    const sized = s.paid ? [] : open.filter(v => serviceOf(v)?.from && !v.pack), tail = v => v === vs[0] ? '' : '-' + v.id, few = vs.length > 1;
    const item = l => l.per && !b.done && !s.paid ? `<li><span class="mark">${icon(l.icon)}</span><span class="what"><strong>${esc(l.name)}</strong><small>₱${plain(l.per.price)} per ${l.per.per}</small></span><span class="step"><button class="icon" id="less-v${tail(visit(l.v))}" data-count="${l.v} ${l.count - 1}" aria-label="One less"${l.count < 2 ? ' disabled' : ''}>${icon('minus')}</button><b>${l.count}</b><button class="icon" id="more-v${tail(visit(l.v))}" data-count="${l.v} ${l.count + 1}" aria-label="One more">${icon('plus')}</button></span><span class="amt">${money(l.price)}</span></li>` : `<li><span class="mark">${icon(l.icon)}</span><span class="what"><strong>${esc(l.name)}</strong><small>${esc(l.sub)}</small>${l.deal && !b.done ? `<span class="tag deal">Offer, final price</span>` : ''}</span>${l.i !== undefined && !b.done ? `<span class="step">${l.kind === 'product' ? `<button class="icon" id="less-${l.i}" data-qty="${l.i} -1" aria-label="${l.qty > 1 ? 'One less' : 'Remove'} ${esc(l.name)}">${icon(l.qty > 1 ? 'minus' : 'trash-2')}</button><b>${l.qty}</b><button class="icon" id="more-${l.i}" data-qty="${l.i} 1" aria-label="One more ${esc(l.name)}">${icon('plus')}</button>` : `<button class="icon" data-qty="${l.i} -1" aria-label="Remove ${esc(l.name)}">${icon('trash-2')}</button>`}</span>` : l.qty > 1 ? `<span class="tag">× ${l.qty}</span>` : ''}<span class="amt">${l.free ? '<span class="tag ok">Package</span>' : money(l.price)}</span></li>`;
    return `<div class="crumb"><a class="btn plain" href="#${backTo()}">${icon('arrow-left')}${placeName(backTo())}</a>${!b.visit && !b.done && !s.paid && ls.length ? `<button class="btn plain" data-do="discard">${icon('trash-2')}Discard sale</button>` : ''}</div>
      ${b.patient ? `<div class="bar who">${face(b.patient, 'big')}<div class="head"><h1 tabindex="-1" id="h1">${esc(b.patient)}</h1>${meta([p && ['phone', p.phone], v && !b.done && ['calendar-days', `${dayOf(v.id) ? DATES[dayOf(v.id)].full : 'Today'}, ${clock(v.t)}`], b.done && ['clock', `Paid ${clock(b.done)}`], b.invoice && ['receipt-text', `Invoice ${esc(b.invoice)}`]])}</div><div class="does">${v ? `<button class="btn" id="appt" data-visit="${v.id}">Appointment</button>` : ''}${p ? `<a class="btn" href="#patients/${p.id}">Patient page</a>` : ''}</div></div>`
      : `<div class="bar"><div class="head"><h1 tabindex="-1" id="h1">${b.done ? 'Sale' : 'New sale'}</h1></div></div>${b.done ? '' : `<div class="payer"><label for="payer">Patient <span>(needed for packages)</span></label>${nameField('payer', b.find)}</div>`}`}
      <div class="grid duo"><section class="card bill"><h2>${b.done || loose(b) ? 'Bill' : `${nr(1)}Check the bill`}</h2><ul class="items">${ls.map(item).join('') || `<li class="none">${esc(b.was || (b.visit && loose(b) ? `Did not come: ${what(b)}` : 'Nothing on the bill yet'))}.</li>`}
      ${o && !(ask && !cutOn(ask, s.may)) ? `<li class="off ${o.state}"><span class="mark">${icon('tag')}</span><span class="what"><strong>${offAmt(o, s.may)} discount${o.state === 'ok' && !o.pesos && o.base < s.may ? ` on ₱${plain(o.base)}` : ''}</strong><small>${esc(o.why)}${o.said ? `<br>Owner: “${esc(o.said)}”` : ''}</small></span>${o.state === 'asked' ? `<span class="tag warn">${owner() ? 'Needs your OK' : 'Asked the owner'}</span>` : o.state === 'no' ? '<span class="tag bad">Declined</span>' : ''}${o.state === 'asked' || b.done || s.paid ? '' : `<button class="icon" data-do="nodiscount" aria-label="Remove discount">${icon('x')}</button>`}<span class="amt">${o.state === 'ok' ? money(-s.cutBy) : ''}</span></li>` : ''}</ul>
      ${sized.map(v => { const x = v === sized[0] ? '' : '-' + v.id; return `<form class="sized" id="sized${x}" data-sized="${v.id}" novalidate><label for="size-n${x}">Price for this size${few ? `, ${esc(v.service)}` : ''}</label><span class="pesos"><span aria-hidden="true">₱</span><input type="text" inputmode="decimal" id="size-n${x}" value="${plain(v.price)}" aria-describedby="size-err${x}"></span><button class="btn">Save</button><p class="err" id="size-err${x}" role="alert"></p></form>`; }).join('')}
      ${ks.map(([v, k]) => `<div class="offer">${dots(punches(p, k).used.length, k.total)}<span><b>${esc(k.title)}</b><small>${punches(p, k).open} left</small></span><button class="btn" data-usepack="${v.id} ${k.id}">Use one session</button></div>`).join('')}${open.filter(v => v.pack).map(v => `<button class="btn plain" data-usepack="${v.id} ">${few ? `Pay for the ${esc(v.service)} instead` : 'Pay for this visit instead'}</button>`).join('')}
      ${mayFirst.length ? `<label class="tick inset"><input type="checkbox" id="first"${b.first === false ? '' : ' checked'}><span>Use the first session for today’s ${mayFirst.map(v => esc(kind(v))).join(' and ')}</span></label>` : ''}
      ${b.done || shutDay() || loose(b) && ended(b) ? '' : `<div class="adders"><button class="btn" id="add-product" data-add="product">${icon('shopping-bag')}Add product</button><button class="btn" id="add-pack" data-add="pack">${icon('package')}Add package or offer</button>${ls.length && !o && s.may && !s.paid ? `<button class="btn" id="add-off" data-do="discount">${icon('tag')}Discount</button>` : ''}</div>`}${ls.length ? `<dl class="billsum"><div><dt>Total</dt><dd id="total">${money(s.total)}</dd></div>${ask && !b.done ? `<div class="maybe"><dt>If the owner agrees</dt><dd>${money(s.total - cutOn(ask, s.may))}</dd></div>` : ''}</dl>` : ''}</section>${tillCard(b)}</div>${practice()}`;
  };
  const placeName = h => { const [a, id] = h.split('/'); return a === 'patients' && person(id) ? esc(person(id).name) : a === 'checkout' && id ? 'Bill' : h === 'patients' ? 'All patients' : (PAGES.find(p => p[0] === a) || PAGES[4])[1]; };
  const cur = () => page()[0] === 'checkout' ? bill(pid()) : null;

  // Packages: the ones for today's treatment first, then the year-end offers or one group of the menu
  const packRow = s => `<li class="packs1"><b>${s.name}</b><div>${PACKAGES.filter(x => x.sid === s.id && !x.offer).map(x => `<button type="button" data-put="pack ${x.id}"><span>${x.total} sessions<small>Saves ₱${plain(s.price * x.total - x.price)}</small></span><b>₱${plain(x.price)}</b></button>`).join('')}</div></li>`;
  const offerRow = x => `<li><button class="line" data-put="pack ${x.id}"><span class="mark">${icon('sparkles')}</span><span class="what"><strong>${x.item}</strong><small>${plural(x.total, 'session')}${x.also ? ' each' : ''}, and ${x.gift.total} free LED</small></span><span class="amt">₱${plain(x.price)}</span></button></li>`;
  const drawAdd = cat => {
    const b = cur(), vs = onBill(b), mine = vs.map(serviceOf).filter(Boolean), today5 = mine.filter(s => s.s5), sold = SERVICES.filter(s => s.s5), groups = ['Year-end offers', ...new Set(sold.map(s => s.cat))];
    const fits = PACKAGES.filter(x => x.offer && vs.some(v => covers(x.id, v)));
    $('panel').innerHTML = `<div class="panel">${panelHead('Sell a package')}<div class="pbody">${today5.length || fits.length ? `<h3>For today’s treatment</h3><ul class="lines shop">${today5.map(packRow).join('')}${fits.map(offerRow).join('')}</ul><h3>All packages</h3>` : ''}<div class="cats" role="group" aria-label="Show">${groups.map(g => `<button type="button" id="sg-${groups.indexOf(g)}" data-shop="${g}" aria-pressed="${g === cat}">${g}</button>`).join('')}</div>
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
  const offTyped = () => { const { may: sub } = sums(cur()), n = off.n, pct = off.way === 'pct' ? n : n / sub * 100, over = pct > 100; return { sub, n, over, pct, less: over ? 0 : r2(sub * pct / 100), free: r2(sub * FREE_PCT / 100) }; };
  const offQuick = () => off.way === 'pct' ? [5, 10, 15, 20] : [100, 200, 500, 1000].filter(n => n < sums(cur()).may);
  const offView = () => {
    const { sub, n, over, pct, less, free } = offTyped(), big = !owner() && less > free, x = { price: sub, pct, pesos: off.way === 'pct' ? 0 : n };
    $('off-new').innerHTML = less ? `<span>New total<small>${off.way === 'pct' ? peso(less) : `${pct < 1 ? 'Under 1' : Math.round(pct)}%`} off</small></span><b>${money(r2(sums(cur()).sub - less))}</b>` : '';
    $('off-n-err').textContent = over ? off.way === 'pct' ? '100% is the most.' : `${sums(cur()).deals ? 'Without the offer, the' : 'The'} bill is only ${peso(sub)}.` : ''; if (over) $('off-n').setAttribute('aria-invalid', 'true'); else $('off-n').removeAttribute('aria-invalid');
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
      <div class="change field" id="off-new" aria-live="polite"></div>${sums(cur()).deals ? `<p class="hintline field" id="off-deal">${icon('sparkles')}<span>The offer on this bill keeps its price. The discount is for the other ${peso(sums(cur()).may)}.</span></p>` : ''}${owner() ? '' : '<p class="hintline field" id="off-ask" aria-live="polite"></p>'}
      <label for="off-why">Reason</label><textarea id="off-why" aria-describedby="off-err"></textarea><p class="err" id="off-err" role="alert"></p></div><div class="pfoot"><button class="btn main big" id="off-go"></button></div></form>`;
    offWay(); show(true);
  };
  document.addEventListener('input', e => {
    if (e.target.id !== 'off-n') return; const s = e.target.value, to = s.includes('%') ? 'pct' : /₱|php/i.test(s) ? 'pesos' : off.way; // "15%" or "₱200" typed in full also works
    off.n = amount(s); if (to !== off.way) { off.way = to; e.target.value = s.replace(/[^\d.,-]/g, ''); offWay(); } else offView();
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
    const vs = onBill(b), p = byName(b.patient), firsts = vs.map(v => [v, newPack(b, v)]), s = sums(b);
    if (!b.given) b.items.filter(x => x.kind === 'pack').forEach(x => {
      // One card for each treatment in it. The price is on the first card only, so nothing is counted twice.
      const d = plan(x.ref), cards = [{ title: d.also ? `${service(d.sid).name} year-end offer` : d.name, sid: d.sid, total: d.total, price: d.price }];
      if (d.also) cards.push({ title: `${service(d.also).name} year-end offer`, sid: d.also, total: d.total, price: 0 });
      if (d.gift) cards.push({ title: service(d.gift.sid).name, ...d.gift, price: 0 });
      cards.forEach(c => { const id = `${p.id}k${p.packs.length}`; p.packs.push({ id, ...c, bought: TODAY, ends: later(d.months) }); firsts.forEach(([v, first]) => { if (x === first && c.sid === sidOf(v) && !v.pack) { v.full = v.full || v.price; v.pack = id; v.price = 0; } }); });
    });
    b.given = true;
    for (const v of vs) {
      if (v.status === 'noshow') continue;
      if (b.off?.state === 'ok' && !v.pack) { v.full = v.full || v.price; v.price = r2(v.full - v.full * b.off.pct / 100); }
      if (v.status === 'unbilled') v.status = 'done';
      v.pay = v.pack ? 'Used one package session' : s.pays.length ? `Paid ${byWay(s)}` : 'No charge';
    }
    D().tasks = D().tasks.filter(t => !(t.kind === 'unbilled' && b.visit && t.visit === b.visit) && !(t.kind === 'discount' && (t.bill || t.visit) === b.id));
    Object.values(D().bills).forEach(x => { x.just = false; });
    b.done = NOW; b.just = true;
  };
  let tookAt = -1e4;
  const takePay = () => {
    if (performance.now() - tookAt < 900) return; // a second tap on the same button never takes the rest
    const b = cur(), due = want(b), got = payView(b).got, fail = (k, text) => { pay.err = [k, text]; draw(k === 'who' ? 'payer' : 'pay-' + k); };
    const size = [...document.querySelectorAll('[data-sized]')].find(x => r2(+x.querySelector('input').value.replace(/[₱,\s]/g, '')) !== visit(x.dataset.sized).price); if (size) return size.requestSubmit(); // a price was typed but not saved yet
    if (needsName(b)) return fail('who', 'Choose the patient first, so the package goes on their card.');
    if (!got) return fail('got', 'Type the amount in numbers, like 1,200.50.');
    if (pay.how !== 'Cash' && got > due) return fail('got', `Only ${peso(due)} is left to pay.`);
    if (proof(pay.how) && !/^\d{4}$/.test(pay.ref) && (pay.ref || !pay.photo)) return fail('ref', pay.photo ? 'Enter all 4 digits, or leave it empty.' : 'Enter the last 4 digits, or add a photo, so the payment can be found later.');
    const same4 = proof(pay.how) && pay.ref && !pay.photo && D().payments.find(x => x.how === pay.how && x.ref === pay.ref); if (same4) return fail('ref', `These 4 digits are already on ${esc(whoPays(bill(same4.bill)))}’s payment. Check them, or add a photo.`);
    before = JSON.stringify(state);
    const p = { id: 'q' + (state.n = (state.n || 0) + 1), bill: b.id, how: pay.how, amount: Math.min(got, due), t: NOW, by: by() };
    if (pay.how === 'Cash') D().close.counted = null; unsend();
    if (pay.how === 'Cash' && got > due) p.got = got;
    if (pay.photo && pay.how !== 'Cash') p.photo = pay.photo;
    if (proof(pay.how)) { p.ref = pay.ref; if (!pay.seen) { p.unchecked = true; D().tasks.push({ id: 'x' + p.id, kind: 'gcash', how: pay.how, patient: whoPays(b), payment: p.id, what: what(b), amount: p.amount, ref: pay.ref ? `ending in ${pay.ref}` : '', t: NOW }); } }
    D().payments.push(p); D().close.ok[p.how] = false; tookAt = performance.now();
    pay = { how: 'Cash', got: null, ref: '', seen: false, err: '', change: p.got ? r2(p.got - p.amount) : 0 };
    const s = sums(b); if (!s.due) finishBill(b);
    after1(held(b) ? `Took ${peso(p.amount)}. The owner decides about the last ${peso(s.due)}.` : s.due ? `Took ${peso(p.amount)}. ${peso(want(b))} left to pay.` : `${b.patient || 'Sale'}: paid.`);
  };
  const goneMoney = id => {
    const d = D(), p = d.payments.find(x => x.id === id), b = bill(p.bill), vs = onBill(b), back = vs.filter(v => v.status === 'done' && !v.pack); before = JSON.stringify(state); unsend();
    d.payments = d.payments.filter(x => x !== p); d.tasks = d.tasks.filter(t => t.payment !== id); d.close.ok[p.how] = false; b.done = 0; b.just = false; (back.length ? back : vs.filter(v => v.status === 'done').slice(0, 1)).forEach(v => { v.status = 'unbilled'; });
    const said = `Removed ${p.how} ${peso(p.amount)} from ${whoPays(b)}, it never arrived`; d.log.unshift({ t: NOW, said, note: '', go: `checkout/${b.id}` });
    const was = before, tell = () => { toast(`${peso(p.amount)} is to pay again.`); before = was; };
    $('panel').close(); if (cur()?.id === b.id) { draw(); tell(); } else { next = tell; location.hash = `checkout/${b.id}`; }
  };
  const settleFree = () => { const b = cur(); if (needsName(b)) { pay.err = ['who', '']; return draw('payer'); } before = JSON.stringify(state); finishBill(b); after1('Finished.'); };
  // The menu price of these is only where it starts: the size, or the number of pieces, decides
  const priceVisit = (v, n, more) => { const task = D().tasks.find(t => t.kind === 'unbilled' && t.visit === v.id); before = JSON.stringify(state); pay.got = null; Object.assign(v, more, { price: n }, v.full ? { full: n } : {}); if (task) task.price = n; };
  document.addEventListener('click', e => { const x = e.target.closest?.('[data-count]'); if (x && !x.disabled) { const [id, many] = x.dataset.count.split(' '), v = visit(id), n = Math.max(1, Math.min(99, +many)); priceVisit(v, r2(serviceOf(v).price * n), { n }); draw(x.id); } });
  document.addEventListener('submit', e => {
    if (!e.target.dataset.sized) return; e.preventDefault();
    const v = visit(e.target.dataset.sized), at = e.target.id.slice(5), n = r2(+$('size-n' + at).value.replace(/[₱,\s]/g, '')), min = serviceOf(v).price, bad = !(n > 0) ? 'Type the price.' : n < min ? `The menu starts at ₱${plain(min)}. To go lower, use Discount.` : n > 1e6 ? 'That is more than ₱1,000,000. Check the number.' : '';
    if (bad) { $('size-err' + at).textContent = bad; $('size-n' + at).setAttribute('aria-invalid', 'true'); return $('size-n' + at).focus(); }
    priceVisit(v, n); draw('size-n' + at); toast(`The price is now ${peso(n)}.`);
  });
  const usePack = (at, id) => { const v = visit(at); before = JSON.stringify(state); pay.got = null; if (id) { v.full = v.full || v.price; v.pack = id; v.price = 0; } else { v.pack = ''; v.full = 0; v.price = service(sidOf(v)).price * (v.n || 1); } draw('h1'); toast(id ? 'Using one package session.' : 'Back to the normal price.'); };
  const saveInvoice = (b = cur(), at = 'inv') => {
    const n = $(at).value.trim().replace(/^(no\.?|#)\s*/i, '').toUpperCase(), bare1 = x => String(x).toUpperCase().replace(/^0+/, ''), ok = /^(?=.*[1-9])[A-Z0-9][A-Z0-9 /-]{0,19}$/.test(n), twice = ok && Object.values(D().bills).find(x => x !== b && x.invoice && bare1(x.invoice) === bare1(n));
    if (!ok || twice) { $(at + '-err').textContent = n && !ok ? 'Type the number as it is in the booklet.' : n ? `Invoice ${n} is already used for ${whoPays(twice)}.` : 'Enter the number first.'; $(at).setAttribute('aria-invalid', 'true'); return $(at).focus(); }
    before = JSON.stringify(state); b.invoice = n; after1(`Saved invoice ${n}.`);
  };
  const paidBy = (s, h) => r2(sum(s.pays.filter(p => p.how === h)));
  const openRefund = () => {
    const b = cur(), s = sums(b), ways = [...new Set(s.pays.map(p => p.how))].filter(h => paidBy(s, h) > 0);
    $('panel').innerHTML = `<form class="panel" id="back" novalidate autocomplete="off">${panelHead(owner() ? 'Give a refund' : 'Ask for a refund')}<div class="pbody"><div class="field"><label for="back-amt">Amount to give back</label><div class="pesos"><span aria-hidden="true">₱</span><input type="text" inputmode="decimal" id="back-amt" value="${plain(s.over || s.paid)}" aria-describedby="back-amt-err"></div><p class="err" id="back-amt-err" role="alert"></p></div>
      <fieldset class="field"><legend>Give it back by</legend><div class="picks">${ways.map((h, i) => `<label><input type="radio" name="back" value="${h}"${i ? '' : ' checked'}><span>${h}</span></label>`).join('')}</div></fieldset>
      <label for="back-why">Reason</label><textarea id="back-why" aria-describedby="back-err"></textarea><p class="err" id="back-err" role="alert"></p>${b.items.some(x => x.kind === 'pack') ? `<p class="hintline">${icon('package')}Unused package sessions stay on the patient’s card for now.</p>` : ''}</div><div class="pfoot"><button class="btn main big">${owner() ? 'Give refund' : 'Send to the owner'}</button></div></form>`;
    show(true);
  };
  const gaveBack = (b, how) => { if (how === 'Cash') D().close.counted = null; D().close.ok[how] = false; unsend(); if (b && !b.done && !lines(b).length && !sums(b).paid) { b.done = NOW; b.just = false; } }; // nothing left to do for this one
  const saveRefund = f => {
    const b = cur(), s = sums(b), amt = amount($('back-amt').value), why = $('back-why').value.trim(), h = f.elements.back.value || f.querySelector('[name=back]:checked').value;
    $('back-amt-err').textContent = !amt ? 'Enter the amount.' : amt > s.paid ? `Only ${peso(s.paid)} can be given back.` : h !== 'Cash' && amt > paidBy(s, h) ? `Only ${peso(paidBy(s, h))} came by ${h}.` : ''; $('back-err').textContent = why ? '' : 'Write a short reason, so it can be explained later.';
    if ($('back-amt-err').textContent) return $('back-amt').focus(); if (!why) return $('back-why').focus();
    before = JSON.stringify(state);
    if (owner()) { D().payments.push({ how: h, amount: -amt, bill: b.id, t: NOW, by: by(), why }); gaveBack(b, h); return after1(`Refunded ${peso(amt)}.`); }
    D().tasks.unshift({ id: 'x' + (state.n = (state.n || 0) + 1), kind: 'refund', bill: b.id, patient: whoPays(b), what: what(b), paid: s.paid, amount: amt, how: h, why, by: by(), t: NOW });
    after1('Sent to the owner. It is now on their Today page.');
  };
  const newSale = patient => {
    let b = Object.values(D().bills).find(x => !x.visit && !x.done && !x.items.length && !sums(x).pays.length);
    if (!b) { const id = 's' + (state.n = (state.n || 0) + 1) + 'n'; b = D().bills[id] = { id, visit: '', items: [] }; }
    b.patient = patient || ''; b.find = '';
    if (patient) next = () => openAdd('pack');
    location.hash = 'checkout/' + b.id;
  };
  document.addEventListener('input', e => {
    const { id, value } = e.target, b = cur(); if (!b) return;
    if (id === 'payer') { b.find = value; setList(id, 1); }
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
    const asks = D().tasks.filter(t => t.kind === 'refund'), stray = Object.values(D().bills).filter(b => (!b.visit || visit(b.visit)) && loose(b) && !refunding(b));
    const left = [
      ...asks.map(t => ({ text: `${t.patient} asks for a refund`, n: t.amount, at: can ? `data-task="${t.id}"` : `href="#checkout/${t.bill}"` })), ...stray.map(b => ({ text: `${whoPays(b)}: money to give back`, n: sums(b).over, at: `href="#checkout/${b.id}"` })),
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
    const rows = [...k.unpaid.map(b => `<li><a class="line person" href="#checkout/${b.id}">${face(b.patient)}<span class="what"><strong>${esc(whoPays(b))}</strong><small>${esc(what(b))}, <b class="owes">not paid</b></small></span><span class="amt">${money(want(b))}</span>${icon('chevron-right')}</a></li>`),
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
  document.addEventListener('change', e => { const h = e.target.dataset.match; if (h) { hideToast(); D().close.ok[h] = e.target.checked; draw(e.target.id); } });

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
      const b = bill(p.bill), s = sums(b), raw = lines(b).filter(l => l.price), fixed = l => l.v ? visit(l.v).price : l.deal ? l.price : null, rest = raw.filter(l => fixed(l) === null).reduce((a, l) => a + l.price, 0), spare = r2(s.total - raw.reduce((a, l) => a + (fixed(l) || 0), 0)), ls = raw.map(l => ({ ...l, price: fixed(l) ?? r2(l.price * spare / rest) })).filter(l => l.price > 0), all = ls.reduce((a, l) => a + l.price, 0); let left = p.amount;
      const items = b.done && all ? ls.map((l, k) => { const part = k === ls.length - 1 ? r2(left) : r2(p.amount * l.price / all); left -= part; return { name: l.name, icon: l.icon, n: seen[b.id] ? 0 : l.qty || 1, amount: part }; }) : [{ name: EARLY, icon: 'clock', n: 1, amount: p.amount }];
      seen[b.id] = 1; return { i, t: p.t || b.done || NOW, patient: whoPays(b), how: p.how, amount: p.amount, items, at: `href="#checkout/${b.id}"` };
    });
  };
  const moneyIn = (a, z, upTo) => between(a, z).flatMap(i => takings(i).filter(x => !upTo || i < z || x.t <= upTo));
  const seenIn = (a, z, want) => between(a, Math.min(0, z)).flatMap(i => dayVisits(i).filter(want).map(v => ({ i, v, t: v.t, patient: v.patient, sub: v.service, amount: v.pack || v.status === 'noshow' ? null : v.status === 'done' ? v.price : v.full || v.price, at: `data-visit="${v.id}"` })));
  const over1 = v => ['done', 'unbilled'].includes(v.status);
  // One person counts once, even with two treatments
  const treated = (a, z) => seenIn(a, z, v => over1(v) && (!v.group || partsOf(v).find(over1) === v)).map(x => { const v = x.v; if (!v.group) return x; const l = partsOf(v).filter(over1); return { ...x, sub: l.map(y => y.service).join(', '), amount: l.every(y => y.pack) ? null : l.reduce((s, y) => s + (y.pack ? 0 : y.status === 'done' ? y.price : y.full || y.price), 0) }; });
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
    const came = treated(a, z), none = seenIn(a, z, v => v.status === 'noshow'), packs = seenIn(a, z, v => v.status === 'done' && v.pack);
    const stat = (name, n, cmd, f) => { const el = cmd && n ? 'button' : 'div'; return `<${el}${el === 'button' ? ` type="button" data-rp="${cmd}"` : ''} class="fig"><span>${name}</span><b>${up(n, f)}</b></${el}>`; };
    const ways = Object.keys(HOW).map((h, k) => [h, r2(sum(all.filter(p => p.how === h))), k + 1]).filter(w => w[1] > 0), sold = soldList(all).filter(s => s.amount > 0), most = sold[0]?.amount || 1, show = state.soldAll ? sold : sold.slice(0, 6);
    return `<div class="bar ahead reps">${r.up ? `<div class="crumb"><button class="btn plain" id="rep-up" data-rp="up">${icon('arrow-left')}${repName(r.up).title}</button></div>` : ''}<div class="popper pick"><div class="when ${n.title.length > 13 ? 'long' : ''}"><span class="leaf ${isNaN(n.leaf[1]) ? 'word' : ''}" aria-hidden="true"><b>${n.leaf[0]}</b><span>${n.leaf[1]}</span></span><div><h1 tabindex="-1" id="h1"><span class="sr">Reports, </span>${n.title}</h1><p>${n.sub}</p></div></div><button id="pickrep" data-pop="rep" aria-haspopup="true" aria-expanded="${pop === 'rep'}" aria-label="Choose another ${r.by === 'custom' ? 'range of days' : r.by}">${icon('chevron-down')}</button>${pop === 'rep' ? `<div class="pop" role="group" aria-label="Choose dates">${repPick()}</div>` : ''}</div>
      <div class="turn"><button class="icon" id="rep-prev" data-rp="go -1" aria-label="Earlier"${prev < SPAN[0] ? ' disabled' : ''}>${icon('chevron-left')}</button><button class="icon" id="rep-next" data-rp="go 1" aria-label="Later"${z >= 0 ? ' disabled' : ''}>${icon('chevron-right')}</button></div>
      <div class="popper range"><div class="seg" role="group" aria-label="Show">${[['day', 'Day'], ['week', 'Week'], ['month', 'Month']].map(([k, x]) => `<button id="by-${k}" data-rp="by ${k}" aria-pressed="${r.by === k}">${x}</button>`).join('')}<button id="by-custom" data-pop="repc" aria-haspopup="true" aria-expanded="${pop === 'repc'}" aria-pressed="${r.by === 'custom'}">Custom</button></div>${pop === 'repc' ? `<div class="pop right" role="group" aria-label="Choose the first and last day">${repPick()}</div>` : ''}</div></div>
      <section class="show" aria-labelledby="got"><div class="lead"><div><h2 id="got">Money received</h2><p class="hero">${up(total)}</p>${vs ? `<p class="vs ${vs.by < 0 ? 'less' : ''}"><i>${icon(vs.by < 0 ? 'trending-down' : 'trending-up')}</i><span>${vs.by ? `<b>${whole(Math.abs(vs.by))} ${vs.by < 0 ? 'less' : 'more'}</b> ${vs.text}` : `The same as ${vs.text.replace(/^than /, '')}`}</span></p>` : ''}${wait.length ? `<button class="btn await" data-ways="wait">${icon('clock')}${whole(sum(wait))} not checked yet</button>` : ''}</div>
        <div class="figs">${r.by === 'day' || a === z ? stat('Payments', all.length, 'all', 'n') : stat('Average day', full)}${stat('Patients treated', came.length, 'came', 'n')}${stat('Package sessions', packs.length, 'packs', 'n')}${stat('No-shows', none.length, 'none', 'n')}</div></div>
        ${state.asTable ? asTable(bs) : chart(bs)}<button class="btn plain swap" id="swap" data-rp="table">${icon(state.asTable ? 'chart-column' : 'list')}${state.asTable ? 'Show the chart' : 'Show as a table'}</button></section>
      ${all.length ? `<div class="grid halves"><section class="card"><h2>How people paid</h2><div class="split" aria-hidden="true">${ways.map(([, x, k]) => `<span class="w${k}" style="flex:${x}"></span>`).join('')}</div><ul class="mlist">${ways.map(([h, x, k]) => `<li><button type="button" class="mline" data-rp="way ${h}"><i class="w${k}"></i><span>${h}</span><small>${Math.round(x / total * 100) || '<1'}%</small><b>${up(x)}</b>${icon('chevron-right')}</button></li>`).join('')}</ul></section>
      <section class="card"><h2>What sold</h2><ul class="sold">${show.map((s, k) => `<li><button type="button" data-rp="sold ${esc(s.name)}"><span class="mark">${icon(s.icon)}</span><span class="nm">${esc(s.name)}</span><small>${s.n || ''}</small><b>${up(s.amount)}</b><span class="track" style="--v:${s.amount / most * 100}%;--d:${k * 60}ms"><i></i></span>${icon('chevron-right')}</button></li>`).join('')}</ul>${sold.length > 6 ? `<button class="btn soft wide" id="soldall" data-rp="soldall">${state.soldAll ? 'Show less' : `Show all ${sold.length}`}</button>` : ''}</section></div>` : ''}${learnCards(a, z)}${practice()}`;
  };
  // Marketing: what makes people book. One booking counts once, even with several treatments.
  const SRC = { Referral: 'users', Facebook: 'thumbs-up', Instagram: 'camera', 'Google Maps': 'map-pin', 'Walk-in': 'footprints' };
  const cameBy = (a, z) => { const l = seenIn(a, z, v => partsOf(v)[0] === v); return [...SOURCES, ''].map(n => { const s = l.filter(x => (x.v.from || '') === n); return { n, l: s, worth: r2(s.flatMap(x => partsOf(x.v)).reduce((t, v) => t + (v.status === 'done' && !v.pack ? v.price : 0), 0)) }; }).filter(s => s.l.length).sort((x, y) => y.l.length - x.l.length); };
  const middle = l => { const s = [...l].sort((a, b) => a - b); return s[s.length >> 1]; }; // the usual time: one forgotten End does not spoil it
  const timesOf = (a, z) => { const m = {}; seenIn(a, z, v => over1(v) && v.took).forEach(x => { (m[x.v.service] ||= []).push(x); }); return Object.entries(m).map(([n, l]) => ({ n, l, plan: l[0].v.len, usual: middle(l.map(x => x.v.took)) })).sort((x, y) => y.l.length - x.l.length || x.n.localeCompare(y.n)); };
  const learnCards = (a, z) => {
    const src = cameBy(a, z), all = src.reduce((t, s) => t + s.l.length, 0), top = src[0]?.l.length || 1, tm = timesOf(a, z), long = Math.max(1, ...tm.map(t => Math.max(t.usual, t.plan))), few = state.timeAll ? tm : tm.slice(0, 6); if (!all) return '';
    return `<div class="grid halves learn"><section class="card" id="cameby"><h2>How they booked</h2><ul class="sold src">${src.map((s, k) => `<li><button type="button" data-rp="from ${s.n}"><span class="mark">${icon(SRC[s.n] || 'users')}</span><span class="nm">${s.n || 'Not asked'}<em>${s.worth ? `${whole(s.worth)} in treatments` : 'Nothing paid yet'}</em></span><small>${Math.round(s.l.length / all * 100) || '<1'}%</small><b>${up(s.l.length, 'n')}</b><span class="track" style="--v:${s.l.length / top * 100}%;--d:${k * 60}ms"><i></i></span>${icon('chevron-right')}</button></li>`).join('')}</ul></section>
      <section class="card" id="howlong"><h2>How long treatments take</h2>${tm.length ? `<ul class="sold src">${few.map((t, k) => { const by = t.usual - t.plan; return `<li><button type="button" data-rp="time ${esc(t.n)}"><span class="mark">${icon('clock')}</span><span class="nm">${esc(t.n)}<em>${t.plan} min planned</em></span><small class="${by > t.plan * .1 ? 'late' : ''}">${by > 0 ? '+' : by < 0 ? '−' : ''}${by ? Math.abs(by) : 'on time'}</small><b>${t.usual} min</b><span class="track plan" style="--v:${t.usual / long * 100}%;--m:${t.plan / long * 100}%;--d:${k * 60}ms"><i></i></span>${icon('chevron-right')}</button></li>`; }).join('')}</ul>${tm.length > 6 ? `<button class="btn soft wide" id="timeall" data-rp="timeall">${state.timeAll ? 'Show less' : `Show all ${tm.length}`}</button>` : ''}` : '<p class="note">Nobody has finished a treatment yet.</p>'}</section></div>`;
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
    $('panel').innerHTML = `<div class="panel" data-list>${panelHead(esc(title))}<div class="pbody"><div class="ptotal first"><span>${plural(rows.length, rows[0]?.sub ? 'visit' : 'payment')}</span>${rows[0]?.sub ? '' : `<b>${peso(sum(rows))}</b>`}</div>${some.map(([i, l]) => `<h3 class="dayh">${i ? DATES[i].full : 'Today'}</h3><ul class="lines">${l.map(x => { const el = x.at.startsWith('href') ? 'a' : 'button'; return `<li><${el} class="line person" ${x.at}>${face(x.patient === 'No name' ? '' : x.patient)}<span class="what"><strong>${esc(x.patient)}</strong><small>${esc(x.sub || x.items.map(y => y.name).join(', '))}</small></span><span class="amt">${x.say || x.amount === null ? x.say || 'Package' : money(x.part ?? x.amount)}</span>${icon('chevron-right')}</${el}></li>`; }).join('')}</ul>`).join('')}${n < rows.length ? `<button class="btn big" data-rp="more">Show all ${rows.length}</button>` : ''}</div></div>`;
    show(true); $('panel').scrollTop = top || 0;
  };
  const listed = open => { const from = $('panel').open && $('panel').querySelector('[data-list]') && lister, top = $('panel').scrollTop; open(); if (from) { from.top = top; lister = from; $('panel').querySelector('.pbody').insertAdjacentHTML('afterbegin', `<button class="btn plain tolist" data-rp="list">${icon('arrow-left')}${esc(from.title)}</button>`); } };
  const repDo = text => {
    const [cmd, ...rest] = text.split(' '), arg = rest.join(' '), r = rep(), [a, z] = spanOf(r), n = repName(), all = () => moneyIn(a, z);
    const to = (x, id) => { state.rep = x; pop = ''; first1 = null; grow = true; state.soldAll = state.timeAll = false; draw(id); };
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
    if (cmd === 'came') openRows(`Patients treated, ${n.title}`, treated(a, z));
    if (cmd === 'packs') openRows(`Package sessions, ${n.title}`, seenIn(a, z, v => v.status === 'done' && v.pack));
    if (cmd === 'none') openRows(`No-shows, ${n.title}`, seenIn(a, z, v => v.status === 'noshow'));
    if (cmd === 'from') openRows(`${arg || 'Not asked'}, ${n.title}`, cameBy(a, z).find(s => s.n === arg).l);
    if (cmd === 'time') openRows(`${arg}, ${n.title}`, timesOf(a, z).find(t => t.n === arg).l.map(x => ({ ...x, sub: `${staff(x.v.who).short}, ${x.v.len} min planned`, say: `${x.v.took} min` })));
    if (cmd === 'timeall') { state.timeAll = !state.timeAll; draw('timeall'); }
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
    $('hello').innerHTML = `${art('day')}<div class="hbody"><h2 id="htitle" tabindex="-1">You are now ${care() ? `${role().who}, the ${role().job.toLowerCase()}` : owner() ? 'the owner' : 'at the front desk'}</h2><p>Would you like a short guide for this role? You can also open it later: ${toGuide()}.</p></div><div class="hfoot"><button class="btn plain" data-hello="x">Not now</button><button class="btn main big" data-hello="0">Show me the guide</button></div>`;
    if (!$('hello').open) $('hello').showModal(); $('htitle').focus({ preventScroll: true });
  };
  $('hello').addEventListener('close', () => draw(page()[0] === 'guide' ? 'h1' : undefined));

  const tourEl = $('tour'), shade = $('tshade'), ring = $('tring'), coach = $('coach');
  const now1 = () => tour?.ch.steps[tour.i], quiet = () => matchMedia('(prefers-reduced-motion:reduce)').matches;
  const ease1 = k => k < .5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2, mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
  // The way to a page, as the person will walk it later: the bar at the bottom of a phone, the three lines on a tablet, the side menu on a computer
  const tabbed = () => !!$('nav3').getClientRects().length, toGuide = () => tabbed() ? 'tap More, then Guide' : 'tap Guide in the menu';
  const road = on => {
    const home = role().pages[0], to = on.split('/')[0], name = PAGES.find(p => p[0] === to)[1]; if (to === home) return [];
    const phone = !$('nav').getClientRects().length, tab = tabbed() && $('nav3').querySelector(`a[href="#${to}"]`);
    if (tab) return [{ on: home, at: `#nav3 a[href="#${to}"]`, tap: 1, page: to, h: `Go to ${name}`, p: `Tap ${name} at the bottom of the screen.` }];
    return [...phone ? [{ on: home, at: '#open-menu', tap: 1, until: '#menu[open]', h: 'Open the menu', p: tabbed() ? 'Tap More at the bottom of the screen.' : 'Tap the three lines at the top.' }] : [],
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
      : `<span class="big-check">${icon('check')}</span><h2 id="ctitle" tabindex="-1">${more < 0 ? 'You finished the guide!' : 'Chapter done'}</h2><p>${more < 0 ? `You are ready to start. To see a chapter again, ${toGuide()}.` : ch.end}</p><div class="cfoot">${more >= 0 ? `<button class="btn main big" data-coach="more">Next: ${all[more].title}</button>` : ''}<button class="btn ${more < 0 ? 'main big' : 'plain'}" data-coach="leave">Back to the guide</button></div>`;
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
      if (!t.closest('#panel,#menu,.side,.top,.toast') && !(box && box !== document.body && innerWidth >= 700) && (r.top < 20 || r.bottom > room)) scrollBy({ top: r.top - top, behavior: 'instant' });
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
    D().told ||= seenDay(D().visits);
    const pub = location.hash === '#book'; document.body.classList.toggle('pub', pub); // the patients' page needs no sign-in
    if (pub) { document.body.classList.add('out'); document.body.classList.remove('night'); const f = focusId || document.activeElement?.id; $('view').innerHTML = bookPage(); if (f) $(f)?.focus({ preventScroll: true }); window.claude?.hot?.snapshot?.(() => tour ? JSON.parse(tour.back) : state); return; }
    document.body.classList.toggle('out', !state.in); if (!state.in) { document.body.classList.remove('night'); grow = true; }
    if (!state.in) { const f = focusId || document.activeElement?.id; $('view').innerHTML = gate(); if (f) $(f)?.focus({ preventScroll: true }); window.claude?.hot?.snapshot?.(() => tour ? JSON.parse(tour.back) : state); return; }
    const p = page(), n = urgent().length, tp = toPay().filter(want).length, todo1 = state.role === 'desk' ? toDesk().length + webAsks().length : 0, new1 = care() ? news1(role().staff).length : 0;
    const keep = focusId || document.activeElement?.id, old = { date: $('cal') ? state.shown : null, top: $('cal')?.scrollTop, reach: $('reach')?.scrollLeft };
    $('view').innerHTML = p[0] === 'today' ? today() : p[0] === 'appointments' ? appointments() : p[0] === 'patients' ? (person(pid()) ? patientPage(person(pid())) : patients()) : p[0] === 'checkout' ? (cur() ? billPage(cur()) : checkout()) : p[0] === 'myday' ? myday() : p[0] === 'reports' ? reports() : p[0] === 'online' ? onlinePage() : p[0] === 'guide' ? guidePage() : closing();
    const lit = p[0] === 'reports'; document.body.classList.toggle('night', lit); $('view').classList.toggle('grow', lit && grow); if (lit && grow) climb(); grow = !lit;
    // On a phone the first four pages are always in sight at the bottom, and the rest is under More
    const his1 = PAGES.filter(p => p[0] !== 'guide' && role().pages.includes(p[0])), main4 = his1.slice(0, 4), out4 = x => !main4.some(m => m[0] === x);
    const links = (l, mark) => l.map(([id, name, ic]) => `<li${mark && !out4(id) ? ' class="intab"' : ''}><a href="#${id}"${id === p[0] ? ' aria-current="page"' : ''}>${icon(ic)}${name}${id === 'today' && n ? `<b aria-label="${plural(n, 'task')} waiting">${n}</b>` : id === 'appointments' && todo1 ? `<b aria-label="${todo1} to answer">${todo1}</b>` : id === 'myday' && new1 ? `<b aria-label="${new1} new for you">${new1}</b>` : id === 'checkout' && tp ? `<b aria-label="${tp} ready to pay">${tp}</b>` : ''}</a></li>`).join('');
    $('nav').innerHTML = links(his1); $('nav2').innerHTML = links(his1, 1); $('nav3').innerHTML = links(main4); $('open-menu').classList.toggle('on', out4(p[0]));
    $('where').textContent = p[1]; const foot = `<div class="sidefoot">${guideLink()}${sndBtn()}</div>`; $('me').innerHTML = foot + tryAs('role'); $('me2').innerHTML = foot + tryAs('role2'); $('view').classList.toggle('roomy', p[0] === 'appointments');
    fit(); place(old); state.shown = state.date;
    if (keep && $('view').contains($(keep))) $(keep).focus({ preventScroll: true });
    window.claude?.hot?.snapshot?.(() => tour ? JSON.parse(tour.back) : state);
  };
  const toast = (text, go, still) => {
    ping(still ? 'news' : /: paid\.$|^Took |^Finished|day is closed|^Sent to the owner/.test(text) ? 'paid' : 'good');
    $('toast-undo').hidden = !!still;
    $('toast-text').textContent = text;
    $('toast-go').hidden = !go; if (go) { $('toast-go').href = '#' + go; const b = D().bills[go.split('/')[1]]; $('toast-go').textContent = b && loose(b) ? 'Open bill' : 'Take payment'; }
    $('toast').classList.remove('off');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function off() { if ($('toast').contains(document.activeElement)) toastTimer = setTimeout(off, 3000); else $('toast').classList.add('off'); }, 10000);
  };
  document.addEventListener('keydown', e => {
    if (e.key !== 'Tab' || e.shiftKey || $('toast').classList.contains('off') || $('panel').open) return; const l = [...$('toast').querySelectorAll('.btn:not([hidden])')], at = document.activeElement;
    if (at?.id === 'h1' && l.length && !at.dataset.told) { e.preventDefault(); at.dataset.told = 1; l[0].focus(); } else if (at === l.at(-1) && $('h1')) { e.preventDefault(); $('h1').dataset.told = 1; $('h1').focus({ preventScroll: true }); }
  });
  // Counting the drawer: Enter goes to the next box, and finishes after the last one
  document.addEventListener('keydown', e => { if (e.key !== 'Enter' || !e.target.matches?.('.pieces input')) return; const l = [...document.querySelectorAll('.pieces input')], n = l[l.indexOf(e.target) + 1]; if (n) { e.preventDefault(); n.focus(); n.select(); } });
  const hideToast = () => { clearTimeout(toastTimer); $('toast').classList.add('off'); before = null; };

  const finish = (t, yes, note) => {
    before = JSON.stringify(state);
    const said = settle(t, yes, note);
    $('panel').close(); draw(); ($('needs') || $('h1')).focus({ preventScroll: true }); toast(said + '.');
  };

  const leaveNothing = () => { next = null; resume = null; openList = ''; Object.assign(state, { q: '', filter: 'all', only: '', see: '', news: state.news }); obk = blankOb(); $('panel').close(); $('panel').innerHTML = ''; };
  const becomes = (as, home) => {
    if (as !== state.role || home) leaveNothing();
    state.role = as; pop = ''; trail = []; hideToast(); $('menu').close(); $('panel').close(); keepIn(as);
    // Someone who treats finished a patient: whoever takes the money hears about it
    const n = state.news && visit(state.news); let hear = !care() && n && n.status === 'unbilled' && !waits(n) && page()[0] !== 'close' ? () => toast(`${n.patient} is finished. ${peso(want(bill(n.id)))} to pay.`, `checkout/${n.id}`, 1) : null, rings = as === 'desk' ? toDesk().filter(c => !c.rang) : []; if (!care()) state.news = '';
    if (rings.length) { rings.forEach(c => { c.rang = 1; }); const c = rings[0]; hear ||= () => toast(rings.length > 1 ? `${rings.length} new notes from the owner.` : ['call', 'text'].includes(c.kind) ? `The owner asks you to ${c.kind === 'call' ? 'call' : 'message'} ${c.patient}.` : `The owner: ${callLine(c).toLowerCase().replace(/ (am|pm)$/, x => x.toUpperCase())}, ${c.patient}.`, page()[0] === 'appointments' ? '' : 'appointments', 1); }
    if (care()) { const l = news1(role().staff).filter(g => !(D().rang ||= {})[`${as} ${g.kind} ${g.list.map(x => `${x.id} ${x.v?.t}`)}`]); l.forEach(g => { D().rang[`${as} ${g.kind} ${g.list.map(x => `${x.id} ${x.v?.t}`)}`] = 1; }); if (l.length) hear = () => toast(l.length > 1 ? `${l.length} changes to your day.` : `${l[0].patient}: ${newsWord(l[0]).toLowerCase().replace(/ (am|pm)$/, x => x.toUpperCase())}.`, page()[0] === 'myday' ? '' : 'myday', 1); }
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
    bystaff: () => { state.cols = ''; draw('v-staff'); },
    byroom: () => { state.cols = 'room'; draw('v-room'); },
    'new': () => openBook({ mode: 'new', day: Math.max(0, state.date) }),
    showall: () => { state.only = ''; draw('count'); },
    remind: () => { rmOpen = null; openRemind(); },
    waall: () => sendWa(waLeft().map(v => v.id)),
    wordall: () => { D().wording = D().texts[rmOpen]; D().texts = {}; again('r-' + rmOpen); },
    wordback: () => { delete D().texts[rmOpen]; again('rm-text'); },
    wordfirst: () => { D().wording = ''; again('r-' + rmOpen); },
    sale: () => newSale(),
    discard: () => { before = JSON.stringify(state); const was = before; delete D().bills[cur().id]; goTo('checkout', () => { toast('Sale discarded.'); before = was; }); },
    discount: () => openOff(),
    nodiscount: () => { before = JSON.stringify(state); const b = cur(); if (b.off.state === 'ok') onBill(b).forEach(v => { if (!v.pack && v.full) v.price = v.full; }); b.off = null; pay.got = null; draw('h1'); toast('Discount removed.'); },
    fullprice: () => { before = JSON.stringify(state); const b = cur(), t = asked(b); D().tasks = D().tasks.filter(x => x !== t); pay.got = null; draw('h1'); toast('Discount request withdrawn.'); },
    settle: () => settleFree(),
    signout: () => { leaveNothing(); state.in = 0; pop = who = pin = ''; tries = TRIES; trail = []; hideToast(); $('menu').close(); $('panel').close(); keepIn(''); draw(); $('h1').focus({ preventScroll: true }); scrollTo(0, 0); },
    copylink: async () => { let ok = true; try { await navigator.clipboard.writeText(LINK); } catch { ok = false; } $('cl-say').textContent = ok ? 'Copied' : 'Copy it by hand'; setTimeout(() => { if ($('cl-say')) $('cl-say').textContent = 'Copy link'; }, 2500); },
    bookagain: () => { obk.done = null; draw(); $('h1').focus({ preventScroll: true }); },
    leavebook: () => { obk.done = null; location.hash = state.in && owner() ? 'online' : ''; if (!location.hash) draw(); },
    asdesk: () => { if (state.role !== 'desk') leaveNothing(); state.role = 'desk'; state.in = 1; state.date = 0; keepIn('desk'); location.hash = 'appointments'; },
    forgot: () => tellMe('Forgot your PIN?', who === 'owner' ? [['smartphone', 'You get a code on your own phone.'], ['lock', 'Type it here and choose a new PIN.']] : [['store', 'Ask an owner. They can clear your PIN in a few seconds.'], ['lock', 'You choose a new one yourself, so nobody else knows it.']]),
    notlisted: () => tellMe('My name is not here', [['store', 'An owner adds new people, with their job and mobile number.'], ['smartphone', 'The first time on a phone or computer, you type a code sent to that number.'], ['check', 'After that, your name is on this page.']]),
    refund: () => openRefund(),
    recount: () => { D().close.counted = null; draw('p-1000'); },
    out: () => openOut(),
    skip: () => { state.day = 'evening'; DO.reset(); },
    newpayer: () => { const b = cur(), q = b.find.trim(); setList('payer', 0); openPerson({ ...(isNumber(q) ? { phone: q } : { name: q }), forBill: b.id }); },
    addp: () => openPerson(),
    namesake: () => { pf.name = another(pf.name.trim().replace(/\s+/g, ' ')); drawPerson('pf-name'); },
    weblist: () => openWeb(),
    newfrom: () => openPerson(/\d{3}/.test(state.q) ? { phone: state.q } : { name: state.q.trim() }),
    edit: () => openPerson(person(pid())),
    sign: () => { before = JSON.stringify(state); const p = person(pid()); p.signed = true; after1(`${p.name} signed the privacy notice.`); },
    history: () => { state.history = !state.history; draw('history'); },
    addtreat: () => { bk.find = ''; bk.cat = ''; bk.err = ''; bk.pick = items().length; drawBook('bk-service'); $('bk-pick').scrollIntoView({ block: 'nearest', behavior: quiet() ? 'instant' : 'smooth' }); },
    nophoto: () => { pay.photo = ''; draw('ph-pay'); },
    nopick: () => { bk.pick = null; bk.find = ''; bk.err = ''; drawBook('bk-add'); },
    change: () => { bk.name = ''; bk.known = false; bk.fresh = false; bk.phone = ''; setBook({}, 'bk-name'); setList('bk-name', 1); },
    bknew: () => { openList = ''; bk.fresh = true; bk.err = ''; if (isNumber(bk.name)) { bk.phone = bk.name; bk.name = ''; } drawBook(bk.name ? 'bk-phone' : 'bk-name'); $('bk-new').scrollIntoView({ block: 'nearest' }); },
    close: () => $('panel').close(),
    callother: () => { Object.assign(cf, { pid: '', name: '', phone: '' }); drawAsk('cl-name'); setList('cl-name', 1); },
    'close-menu': () => $('menu').close(),
    all: () => { state.all = true; draw('needs'); },
    earlier: () => { state.earlier = !state.earlier; draw('earlier'); },
    reset: () => { const { view, date } = state; const { role } = state; unsaved = {}; state = { ...fresh(state.day), view, date, role, in: 1 }; hideToast(); draw('reset'); scrollTo(0, 0); },
    sound: () => { snd = !snd; try { localStorage.setItem('mb-sound', snd ? 'on' : 'off'); } catch {} document.querySelectorAll('.snd').forEach(b => { b.setAttribute('aria-pressed', !!snd); b.title = snd ? 'Sound is on' : 'Sound is off'; b.querySelector('use').setAttribute('href', snd ? '#i-volume-2' : '#i-volume-x'); }); if (snd) ping('good'); },
    undo: () => { ping('undo'); if ($('panel').open && !(bk && bk.mode === 'new')) { bk = null; resume = null; $('panel').close(); } if (before) { const { role, in: signed } = state; state = { ...JSON.parse(before), role, in: signed }; setClock(state.day); } pay.got = null; hideToast(); draw(); $('h1').focus({ preventScroll: true }); },
  };

  // A panel that is sliding away takes no more taps or typing
  for (const kind of ['click', 'input', 'change', 'submit']) document.addEventListener(kind, e => { const d = e.target.closest?.('dialog'); if (d && !d.open) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  let tapped = null; const nameOf = b => b ? b.id || JSON.stringify({ ...b.dataset }) + b.textContent : '';
  document.addEventListener('click', e => {
    const b = e.target.closest?.('button,a,label'), was = tapped; if (!e.detail || e.target.matches?.('input')) return;
    tapped = { x: e.clientX, y: e.clientY, at: performance.now(), who: nameOf(b) };
    if (b && was && tapped.at - was.at < 400 && Math.hypot(was.x - e.clientX, was.y - e.clientY) < 14 && was.who !== tapped.who) { e.preventDefault(); e.stopImmediatePropagation(); tapped.who = was.who; }
  }, true);
  document.addEventListener('click', e => {
    if ((e.target.id === 'panel' && !bk) || e.target.id === 'menu') return e.target.close(); // tap outside
    const b = e.target.closest('button,a'), out = pop && pop !== 'bkday' && !e.target.closest('.pop,[data-pop]');
    if (out) shutPop();
    if (!b) { if (out) return; const c = e.target.closest('.col'), t = c && timeAt(c, e); if (t && byRoom()) bk ? bk.mode !== 'join' && setBook({ day: state.date, t, room: c.dataset.col }) : openBook({ mode: 'new', day: state.date, t, room: c.dataset.col }); else if (t) bk ? bk.mode !== 'join' && setBook({ day: state.date, t, who: bk.sid && !service(bk.sid).who.includes(c.dataset.col) ? bk.who : c.dataset.col }) : openBook({ mode: 'new', day: state.date, t, who: c.dataset.col }); return; }
    const { do: act, task, visit: vis, settle: how, day, date, status, move, cancel, known, slot: sl, copy: cp, yes, filter, longer, bookfor, rm, add, put, qty, got, payer, usepack, sell, redo, pop: small, mon: turn, bkday, only, as, who: w1, key: k1, see, spot, ways, jump, gone, okoff, bought, bought1, rp, rep: rday, more1 } = b.dataset;
    if (b.dataset.tour) startTour(+b.dataset.tour);
    else if (b.dataset.hello) b.dataset.hello === 'x' ? $('hello').close() : hello(+b.dataset.hello);
    else if (rp) repDo(rp);
    else if (rday) repDay(+rday);
    else if (act) DO[act]();
    else if (small) { pop = pop === small ? '' : small; mon = null; first1 = null; if (small === 'bkday') { drawBook('bk-day'); monthSeen(); } else { draw(b.id); $(b.id)?.focus(); if (pop) (onScreen(document.querySelectorAll('.pop [aria-pressed=true]')) || onScreen(document.querySelectorAll('.pop button:not(:disabled)')))?.focus({ preventScroll: true }); } }
    else if (turn) { mon = turn; if (pop === 'bkday') { drawBook(b.id); monthSeen(); } else draw(b.id); }
    else if (bkday) { pop = ''; setBook({ day: +bkday }, 'bk-day'); }
    else if (only !== undefined) { state.only = only; pop = ''; draw('count'); const f = only && $('cal') && dayVisits(state.date).filter(v => kindOf(v) === only).sort((a, b) => a.t - b.t)[0]; if (f) peek(f.t, f.len); }
    else if (as) becomes(as);
    else if (w1 !== undefined) { if (busy) return; const was = who; who = w1; pin = ''; tries = TRIES; draw(); (w1 ? $('key-1') : $('who-' + was))?.focus({ preventScroll: true }); scrollTo(0, 0); }
    else if (k1) key(k1);
    else if (b.dataset.look) { state.look = b.dataset.look; draw(b.id); }
    else if (see && page()[0] === 'today') { state.see = state.see === see ? '' : see; draw('see-' + see); document.querySelector('.reach .slot:not(.dim)')?.scrollIntoView({ block: 'nearest', inline: 'center' }); }
    else if (see) { state.date = 0; state.only = see; goTo('appointments', () => { const f = $('cal') && D().visits.filter(v => kindOf(v) === see).sort((a, b) => a.t - b.t)[0]; if (f) peek(f.t, f.len); }); }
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
    else if (payer) { openList = ''; cur().patient = person(payer).name; pay.err = ''; draw('h1'); }
    else if (usepack !== undefined) usePack(...usepack.split(' '));
    else if (sell) newSale(person(sell).name);
    else if (longer) openMore(...longer.split(' '));
    else if (bookfor) { const [id, sid = ''] = bookfor.split(' '), p = person(id); openBook({ mode: 'new', day: 0, name: p.name, phone: p.phone, known: true, sid }); }
    else if (date && +date === state.date && !state.date && $('cal') && !pop) toNow(1);
    else if (date) { const inPop = !!b.closest('.pop'); pop = ''; state.only = ''; state.date = +date; draw(inPop ? 'pickday' : b.id); if (!$(b.id)?.matches(':enabled')) $('d' + date)?.focus({ preventScroll: true }); if (bk && bk.mode !== 'join' && +date >= 0) setBook({ day: +date }); }
    else if (status) setStatus(...status.split(' '));
    else if (move) openBook({ mode: 'move', id: move, name: visit(move).patient, known: true, day: dayOf(move) });
    else if (more1) { const v = visit(more1), l = partsOf(v), end = Math.max(...l.map(x => x.t + x.len)), day = dayOf(more1); openBook({ mode: 'join', join: v.id, name: v.patient, phone: v.phone || '', known: true, day, t: day || end >= NOW ? end : null }); }
    else if (b.dataset.retreat) { bk.find = ''; bk.cat = ''; bk.err = ''; if (items().length > 1) { bk.pick = +b.dataset.retreat; drawBook('bk-service'); } else setBook({ sid: '', pick: null }, 'bk-service'); }
    else if (b.dataset.untreat) { const l = items().filter((_, k) => k !== +b.dataset.untreat); setBook({ ...l[0], more: l.slice(1), pick: null }, 'bk-service'); }
    else if (redo) { const v = visit(redo); openBook({ mode: 'new', day: 0, name: v.patient, phone: v.phone || byName(v.patient)?.phone || '', known: true, sid: sidOf(v) }); }
    else if (cancel) cancelVisit(...cancel.split(' '));
    else if (known) { const p = person(known); openList = ''; bk.name = p.name; bk.phone = p.phone; bk.known = true; bk.err = ''; setBook({}, 'bk-service'); }
    else if (sl) { const [d, t, w] = sl.split(' '); setBook({ day: +d, t: +t, who: w }, 'bk-save'); }
    else if (cp) copyFor(cp);
    else if (rm) { rmOpen = rm; again('o-' + rm); }
    else if (yes) { hideToast(); partsOf(visit(yes)).forEach(v => { v.status = 'booked'; acceptWeb(v); }); rmOpen = toRemind().sort((a, b) => a.t - b.t)[0]?.id || yes; again('r-' + rmOpen); }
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
    if (id === 'callform') saveAsk(); if (id === 'ask1') askFor(); if (id === 'book') saveBook(); if (id === 'person') savePerson(); if (id === 'more') saveMore(e.target);
    if (id === 'addnote') {
      const text = $('cnote').value.trim(), p = person(pid());
      if (!text) { $('cnote-err').textContent = 'Write the note first.'; return $('cnote').focus(); }
      before = JSON.stringify(state);
      p.clinical ||= { allergies: 'Not asked yet', conditions: 'Not asked yet', medicines: 'Not asked yet', skin: 'Not assessed yet', notes: [] };
      p.clinical.notes.unshift([TODAY, by(), text]); delete unsaved[p.id]; draw(); toast('Note signed and saved.');
    } });
  document.addEventListener('toggle', e => { if (e.target.id === 'log') state.logOpen = e.target.open; }, true);
  $('open-menu').addEventListener('click', () => $('menu').showModal());
  $('menu').addEventListener('click', e => { if (e.target.closest('a')) $('menu').close(); }); // also when it is the page already open
  $('menu').addEventListener('close', () => { if (pop === 'role') shutPop(); });
  addEventListener('hashchange', e => { if (tour && !tour.nav && !tour.touched && !tour.used) return endTour(); if (tour) { tour.nav = 0; tour.came = page()[0]; } const was = new URL(e.oldURL).hash.slice(1) || role().pages[0]; const to = location.hash.slice(1), at = trail.indexOf(to); if (was === 'book') obk = blankOb(); if (at >= 0) trail = trail.slice(0, at); else if (!to.includes('/')) trail = []; else if (was !== to && role().pages.includes(was.split('/')[0])) trail.push(was); hideToast(); resume = null; state.see = ''; $('menu').close(); $('panel').close(); draw(); state.history = false; pay = { how: 'Cash', got: null, ref: '', seen: false, err: '' }; scrollTo(0, 0); if ($('cal') && !bk) state.date ? 0 : toNow(); ($('q') && wide() ? $('q') : $('h1')).focus({ preventScroll: true }); if (next) { const go = next; next = null; go(); } });

  const start = old => { if (old?.data?.made === 3 && old.data.days?.[SPAN[0]] && old.data.shop && old.data.online) { state = old; if (!ROLES[state.role]) state.role = 'owner'; setClock(state.day); } else { let as = new URLSearchParams(location.search).get('as'); try { as ||= sessionStorage.getItem('mb-as'); } catch {} if (ROLES[as]) { state.role = as; state.in = 1; } } draw(); };
  window.claude?.hot?.ready ? window.claude.hot.ready(start) : start();
}
